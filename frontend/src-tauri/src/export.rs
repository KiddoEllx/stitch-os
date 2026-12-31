//! Keep file contents and the destination outside the webview.
use crate::Supervisor;
use serde::Deserialize;
use std::{
    fs::{self, OpenOptions},
    io::{self, Write},
    path::{Path, PathBuf},
    sync::{
        atomic::{AtomicU64, Ordering},
        Arc, Mutex,
    },
};
use tauri::ipc::{InvokeBody, Request};

#[derive(Deserialize)]
struct Summary {
    report: serde_json::Value,
    sheet: String,
}

struct Prepared {
    dst: Vec<u8>,
    sheet: Vec<u8>,
}

#[derive(Default)]
struct Pending {
    ticket: String,
    files: Option<Arc<Prepared>>,
    saving: bool,
}

type Slot = Arc<Mutex<Pending>>;
#[derive(Default)]
pub struct Exports(Slot);

const STALE: &str = "This export has expired. Open Export DST again.";

#[tauri::command]
pub async fn prepare_dst(
    state: tauri::State<'_, Supervisor>,
    exports: tauri::State<'_, Exports>,
    request: Request<'_>,
) -> Result<serde_json::Value, String> {
    let InvokeBody::Raw(bytes) = request.body() else {
        return Err("Missing plan".into());
    };
    if bytes.len() > 16 * 1024 * 1024 {
        return Err("Preview exceeds 16 MiB.".into());
    }
    let ticket = request
        .headers()
        .get("x-ticket")
        .and_then(|v| v.to_str().ok())
        .filter(|s| s.len() == 36)
        .ok_or("Invalid export ticket")?
        .to_owned();
    let kind = match request
        .headers()
        .get("x-trims")
        .and_then(|v| v.to_str().ok())
    {
        Some("three") => "dst",
        Some("reject") => "dst-strict",
        _ => return Err("Select a trim policy.".into()),
    };
    let slot = exports.0.clone();
    {
        let mut pending = slot.lock().map_err(|_| STALE)?;
        if pending.saving {
            return Err("Save already in progress.".into());
        }
        *pending = Pending {
            ticket: ticket.clone(),
            ..Default::default()
        };
    }
    let backend = state.inner().clone();
    let data = bytes.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let session = backend
            .lock()
            .map_err(|_| "Backend supervisor unavailable")?
            .session()?;
        let raw = session.preview(kind, &data)?;
        // One JSON line followed by the verified binary. No file bytes go back to JS.
        let split = raw
            .iter()
            .position(|&b| b == b'\n')
            .ok_or("Missing export data")?;
        let summary: Summary =
            serde_json::from_slice(&raw[..split]).map_err(|_| "Invalid export report")?;
        let dst = &raw[split + 1..];
        if dst.len() < 518
            || !dst.starts_with(b"LA:")
            || !dst.ends_with(&[0, 0, 0xf3])
            || summary.report["file_bytes"].as_u64() != Some(dst.len() as u64)
        {
            return Err("Incomplete DST. Prepare again.".into());
        }
        let mut pending = slot.lock().map_err(|_| STALE)?;
        if pending.ticket != ticket {
            return Err(STALE.into());
        }
        pending.files = Some(Arc::new(Prepared {
            dst: dst.to_vec(),
            sheet: summary.sheet.into_bytes(),
        }));
        Ok(summary.report)
    })
    .await
    .map_err(|_| "Export preparation interrupted")?
}

#[tauri::command]
pub fn discard_dst(exports: tauri::State<'_, Exports>, ticket: String) {
    if let Ok(mut pending) = exports.0.lock() {
        if pending.ticket == ticket {
            pending.ticket.clear();
            pending.files = None;
        }
    }
}

pub enum Dialog {
    Open,
    Reference,
    Project,
    Sheet,
    Dst,
}

#[cfg(windows)]
pub fn choose(owner: usize, kind: Dialog) -> Result<Option<PathBuf>, String> {
    use std::{ffi::OsString, os::windows::ffi::OsStringExt};
    use windows_sys::Win32::UI::Controls::Dialogs::*;
    let open = matches!(kind, Dialog::Open | Dialog::Reference);
    let (filter, extension) = match kind {
        Dialog::Reference => (
            "Reference images (*.png; *.jpg; *.jpeg)\0*.png;*.jpg;*.jpeg\0\0",
            "\0",
        ),
        Dialog::Sheet => ("Thread sheet (*.txt)\0*.txt\0\0", "txt\0"),
        Dialog::Dst => ("Tajima DST (*.dst)\0*.dst\0\0", "dst\0"),
        Dialog::Open => (
            "STITCH OS (*.stitchos; *.json)\0*.stitchos;*.json\0\0",
            "stitchos\0",
        ),
        Dialog::Project => (
            "Editable project (*.stitchos)\0*.stitchos\0\0",
            "stitchos\0",
        ),
    };
    let filter: Vec<u16> = filter.encode_utf16().collect();
    let ext: Vec<u16> = extension.encode_utf16().collect();
    let mut name = vec![0u16; 32768];
    let mut dialog = OPENFILENAMEW {
        lStructSize: std::mem::size_of::<OPENFILENAMEW>() as u32,
        hwndOwner: owner as _,
        lpstrFilter: filter.as_ptr(),
        nFilterIndex: 1,
        lpstrDefExt: ext.as_ptr(),
        lpstrFile: name.as_mut_ptr(),
        nMaxFile: name.len() as u32,
        Flags: OFN_EXPLORER
            | OFN_NOCHANGEDIR
            | OFN_PATHMUSTEXIST
            | OFN_HIDEREADONLY
            | if open {
                OFN_FILEMUSTEXIST
            } else {
                OFN_OVERWRITEPROMPT | OFN_NOREADONLYRETURN
            },
        ..Default::default()
    };
    // SAFETY: All UTF-16 buffers and the owner window live through this synchronous dialog.
    if unsafe {
        if open {
            GetOpenFileNameW(&mut dialog)
        } else {
            GetSaveFileNameW(&mut dialog)
        }
    } == 0
    {
        // SAFETY: Query on the same thread immediately after the failed dialog.
        return if unsafe { CommDlgExtendedError() } == 0 {
            Ok(None)
        } else {
            Err("Cannot show the file dialog.".into())
        };
    }
    let end = name
        .iter()
        .position(|&v| v == 0)
        .ok_or("Invalid filename")?;
    Ok(Some(PathBuf::from(OsString::from_wide(&name[..end]))))
}

#[cfg(not(windows))]
pub fn choose(_: usize, _: Dialog) -> Result<Option<PathBuf>, String> {
    Err("Native export requires Windows.".into())
}

pub fn replace(path: &Path, data: &[u8], check: impl FnOnce() -> io::Result<()>) -> io::Result<()> {
    static NEXT: AtomicU64 = AtomicU64::new(0);
    let tmp = path.with_file_name(format!(
        ".stitch-{}-{}.tmp",
        std::process::id(),
        NEXT.fetch_add(1, Ordering::Relaxed)
    ));
    let mut file = OpenOptions::new().create_new(true).write(true).open(&tmp)?;
    let result = file.write_all(data).and_then(|_| file.sync_all());
    drop(file);
    let result = result
        .and_then(|_| check())
        .and_then(|_| fs::rename(&tmp, path));
    if result.is_err() {
        let _ = fs::remove_file(&tmp);
    }
    result
}

fn save(
    slot: &Slot,
    ticket: &str,
    sheet: bool,
    pick: impl FnOnce() -> Result<Option<PathBuf>, String>,
) -> Result<bool, String> {
    let files = {
        let mut pending = slot.lock().map_err(|_| STALE)?;
        if pending.ticket != ticket || pending.saving {
            return Err(STALE.into());
        }
        let files = pending.files.clone().ok_or(STALE)?;
        pending.saving = true;
        files
    };
    let selected = pick();
    let mut pending = slot.lock().map_err(|_| STALE)?;
    pending.saving = false;
    if pending.ticket != ticket {
        return Err(STALE.into());
    }
    let Some(path) = selected? else {
        return Ok(false);
    };
    let ext = if sheet { "txt" } else { "dst" };
    if !path
        .extension()
        .is_some_and(|v| v.eq_ignore_ascii_case(ext))
        || path
            .file_name()
            .is_none_or(|s| s.to_string_lossy().contains(':'))
    {
        return Err(format!("Choose a filename ending in .{ext}."));
    }
    replace(&path, if sheet { &files.sheet } else { &files.dst }, || {
        Ok(())
    })
    .map_err(|_| "Save failed. Check folder permissions, disk space and open files.")?;
    Ok(true)
}

#[tauri::command]
pub async fn save_dst(
    window: tauri::Window,
    exports: tauri::State<'_, Exports>,
    ticket: String,
    sheet: bool,
) -> Result<bool, String> {
    #[cfg(windows)]
    let owner = window.hwnd().map_err(|_| "Window unavailable")?.0 as usize;
    #[cfg(not(windows))]
    let owner = {
        let _ = window;
        0
    };
    let slot = exports.0.clone();
    tauri::async_runtime::spawn_blocking(move || {
        save(&slot, &ticket, sheet, || {
            choose(owner, if sheet { Dialog::Sheet } else { Dialog::Dst })
        })
    })
    .await
    .map_err(|_| "Save interrupted")?
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn cancellation_stale_ticket_double_save_and_replacement() {
        let dir = std::env::temp_dir().join(format!(
            "stitch-save-{}-{}",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        fs::create_dir(&dir).unwrap();
        let path = dir.join("وردة.DST");
        fs::write(&path, b"old").unwrap();
        let slot = Arc::new(Mutex::new(Pending {
            ticket: "current".into(),
            files: Some(Arc::new(Prepared {
                dst: b"new".to_vec(),
                sheet: b"text".to_vec(),
            })),
            saving: false,
        }));
        let pick = || Ok(Some(path.clone()));
        assert!(!save(&slot, "current", false, || Ok(None)).unwrap());
        assert!(save(&slot, "old", false, pick).is_err());
        assert!(save(&slot, "current", true, pick).is_err());
        assert!(save(&slot, "current", false, || {
            assert!(save(&slot, "current", false, pick).is_err());
            slot.lock().unwrap().ticket = "other".into();
            pick()
        })
        .is_err());
        assert_eq!(fs::read(&path).unwrap(), b"old");
        #[cfg(windows)]
        {
            use std::os::windows::fs::OpenOptionsExt;
            let locked = OpenOptions::new()
                .read(true)
                .share_mode(1)
                .open(&path)
                .unwrap();
            assert!(save(&slot, "other", false, pick).is_err());
            drop(locked);
            assert_eq!(fs::read(&path).unwrap(), b"old");
            assert_eq!(fs::read_dir(&dir).unwrap().count(), 1);
            let original = fs::metadata(&path).unwrap().permissions();
            let mut denied = original.clone();
            denied.set_readonly(true);
            fs::set_permissions(&path, denied).unwrap();
            let error = save(&slot, "other", false, pick).unwrap_err();
            fs::set_permissions(&path, original).unwrap();
            assert!(error.contains("permissions"));
            assert_eq!(fs::read(&path).unwrap(), b"old");
            assert_eq!(fs::read_dir(&dir).unwrap().count(), 1);
        }
        assert!(save(&slot, "other", false, pick).unwrap());
        assert_eq!(fs::read(&path).unwrap(), b"new");
        fs::remove_file(path).unwrap();
        fs::remove_dir(dir).unwrap();
    }
}
