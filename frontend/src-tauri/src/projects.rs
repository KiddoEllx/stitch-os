//! Only native dialogs grant project paths. A webview supplies opaque document
//! identities and committed snapshots, never a directory or a filename.
use crate::export::{choose, replace, Dialog};
use crate::{
    portable::{self, MAX},
    Supervisor,
};
use serde::Serialize;
use std::{
    collections::{HashMap, HashSet},
    fs::{self, File},
    io::{self, Read},
    path::{Path, PathBuf},
    sync::{Arc, Mutex},
    time::UNIX_EPOCH,
};
use tauri::ipc::{InvokeBody, Request, Response};
use tauri::Manager;

const STALE: &str = "Project session expired.";
const CONFLICT: &str = "external_change";
const FAILED: &str = "Save failed. Check disk space, file locks and permissions.";

struct Destination {
    path: PathBuf,
    previous: Vec<u8>,
}

#[derive(Default)]
struct Registry {
    destinations: HashMap<String, Destination>,
    drafts: HashMap<String, File>,
    retired: HashSet<String>,
}

#[derive(Default)]
pub struct Projects(Arc<Mutex<Registry>>);

fn owner(window: &tauri::Window) -> Result<usize, String> {
    #[cfg(windows)]
    return Ok(window.hwnd().map_err(|_| "Window unavailable")?.0 as usize);
    #[cfg(not(windows))]
    {
        let _ = window;
        Ok(0)
    }
}

fn recovery_root(window: &tauri::Window) -> Result<PathBuf, String> {
    window
        .path()
        .app_local_data_dir()
        .map(|root| root.join("Recovery"))
        .map_err(|_| "Local recovery storage unavailable.".into())
}

fn draft(root: &Path, id: &str) -> Result<PathBuf, String> {
    if id.len() != 36 || !id.bytes().all(|b| b.is_ascii_hexdigit() || b == b'-') {
        return Err(STALE.into());
    }
    Ok(root.join(format!("{id}.draft")))
}

// A second desktop must not recover or discard a live document. Lock a
// sibling since replacing a draft changes the file handle. Windows releases
// the handle and removes the lock even on abrupt process termination.
fn claim(path: &Path) -> Result<File, String> {
    let mut options = File::options();
    options.create(true).truncate(false).write(true);
    #[cfg(windows)]
    {
        use std::os::windows::fs::OpenOptionsExt;
        use windows_sys::Win32::Storage::FileSystem::FILE_FLAG_DELETE_ON_CLOSE;
        options
            .share_mode(0)
            .custom_flags(FILE_FLAG_DELETE_ON_CLOSE);
    }
    let file = options
        .open(path.with_extension("lock"))
        .map_err(|_| "Recovery storage unavailable or document open in another window.")?;
    #[cfg(not(windows))]
    file.try_lock()
        .map_err(|_| "Recovery copy already in use.")?;
    Ok(file)
}

fn read(path: &Path) -> io::Result<Vec<u8>> {
    read_bounded(File::open(path)?)
}

fn read_bounded(file: File) -> io::Result<Vec<u8>> {
    let mut bytes = Vec::new();
    file.take(MAX as u64 + 1).read_to_end(&mut bytes)?;
    if bytes.len() > MAX {
        return Err(io::Error::new(
            io::ErrorKind::InvalidData,
            "Project exceeds 16 MiB.",
        ));
    }
    Ok(bytes)
}

fn project_kind(path: &Path) -> Result<&'static str, String> {
    if path
        .file_name()
        .is_none_or(|name| name.to_string_lossy().contains(':'))
    {
        return Err("Invalid project name.".into());
    }
    match path.extension().and_then(|v| v.to_str()) {
        Some(v) if v.eq_ignore_ascii_case("stitchos") => Ok("workspace"),
        Some(v) if v.eq_ignore_ascii_case("json") => Ok("project"),
        _ => Err("Choose a .stitchos project or schema 1 .json file.".into()),
    }
}

#[tauri::command]
pub async fn open_project(
    window: tauri::Window,
    projects: tauri::State<'_, Projects>,
    state: tauri::State<'_, Supervisor>,
    id: String,
    recover: bool,
) -> Result<Response, String> {
    let owner = owner(&window)?;
    let recovery = draft(&recovery_root(&window)?, &id)?;
    let backend = state.inner().clone();
    let registry = projects.0.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let (path, kind) = if recover {
            (recovery, "workspace")
        } else {
            let Some(path) = choose(owner, Dialog::Open)? else {
                return Ok(Response::new(Vec::new()));
            };
            let kind = project_kind(&path)?;
            (path, kind)
        };
        let lock = recover.then(|| claim(&path)).transpose()?;
        let previous = read(&path).map_err(|e| format!("Cannot open project: {e}"))?;
        let (workspace, prefix) = if kind == "workspace" {
            portable::split(&previous, true)?
        } else {
            (previous.as_slice(), Vec::new())
        };
        let session = backend.lock().map_err(|_| STALE)?.session()?;
        let preview = session.preview(kind, workspace)?;
        // Windows names cannot contain a newline. Return only the display name.
        let mut bytes = if recover {
            vec![]
        } else {
            path.file_name()
                .ok_or(STALE)?
                .to_string_lossy()
                .as_bytes()
                .to_vec()
        };
        bytes.push(b'\n');
        bytes.extend(prefix);
        bytes.extend(preview);
        if kind == "workspace" {
            let mut files = registry.lock().map_err(|_| STALE)?;
            if files.destinations.contains_key(&id) || files.drafts.contains_key(&id) {
                return Err(STALE.into());
            }
            if let Some(lock) = lock {
                files.retired.remove(&id);
                files.drafts.insert(id, lock);
            } else {
                if files.retired.contains(&id) {
                    return Err(STALE.into());
                }
                files
                    .destinations
                    .insert(id, Destination { path, previous });
            }
        }
        Ok(Response::new(bytes))
    })
    .await
    .map_err(|_| "Open interrupted.")?
}

impl Registry {
    fn save(
        &mut self,
        id: &str,
        bytes: Vec<u8>,
        save_as: bool,
        pick: impl FnOnce() -> Result<Option<PathBuf>, String>,
    ) -> Result<Option<String>, String> {
        if self.retired.contains(id) {
            return Err(STALE.into());
        }
        let current = self.destinations.get(id);
        let path = match current {
            Some(dest) if !save_as => dest.path.clone(),
            _ => match pick()? {
                Some(path) => path,
                None => return Ok(None),
            },
        };
        if project_kind(&path)? != "workspace" {
            return Err("Choose a filename ending in .stitchos.".into());
        }
        let name = path
            .file_name()
            .ok_or(STALE)?
            .to_string_lossy()
            .into_owned();
        let prior = current.filter(|dest| {
            dest.path == path
                || fs::canonicalize(&path)
                    .is_ok_and(|p| Some(p) == fs::canonicalize(&dest.path).ok())
        });
        let selected = if prior.is_none() {
            match read(&path) {
                Ok(bytes) => Some(bytes),
                Err(e) if e.kind() == io::ErrorKind::NotFound => None,
                Err(_) => return Err(FAILED.into()),
            }
        } else {
            None
        };
        let expected = prior.map(|d| &d.previous).or(selected.as_ref());
        // Compare exact bytes after flushing the temporary file, immediately
        // before the rename. No timestamp or same-length shortcut.
        let mut conflict = false;
        let mut guard = None;
        replace(&path, &bytes, || {
            let mut options = File::options();
            options.read(true);
            #[cfg(windows)]
            {
                use std::os::windows::fs::OpenOptionsExt;
                use windows_sys::Win32::Storage::FileSystem::{FILE_SHARE_DELETE, FILE_SHARE_READ};
                options.share_mode(FILE_SHARE_READ | FILE_SHARE_DELETE);
            }
            let matches = match options.open(&path) {
                Ok(file) => {
                    // Keep competing writers out through the rename.
                    file.try_lock().map_err(io::Error::from)?;
                    let data = read_bounded(file.try_clone()?);
                    guard = Some(file);
                    data.is_ok_and(|data| expected == Some(&data))
                }
                Err(e) => e.kind() == io::ErrorKind::NotFound && expected.is_none(),
            };
            if !matches {
                conflict = true;
                return Err(io::Error::other(CONFLICT));
            }
            Ok(())
        })
        .map_err(|_| if conflict { CONFLICT } else { FAILED })?;
        self.destinations.insert(
            id.to_owned(),
            Destination {
                path,
                previous: bytes,
            },
        );
        Ok(Some(name))
    }
}

#[tauri::command]
pub async fn write_project(
    window: tauri::Window,
    projects: tauri::State<'_, Projects>,
    state: tauri::State<'_, Supervisor>,
    request: Request<'_>,
) -> Result<Option<String>, String> {
    let owner = owner(&window)?;
    let header = |key: &str| {
        request
            .headers()
            .get(key)
            .and_then(|s| s.to_str().ok())
            .ok_or(STALE)
    };
    let id = header("x-document")?.to_owned();
    let root = recovery_root(&window)?;
    let recovery = draft(&root, &id)?;
    let mode = header("x-mode")?.to_owned();
    let InvokeBody::Raw(data) = request.body() else {
        return Err("Missing workspace.".into());
    };
    if data.len() > portable::MAX_REQUEST {
        return Err("Preview exceeds 16 MiB.".into());
    }
    let snapshot = data.clone();
    let backend = state.inner().clone();
    let registry = projects.0.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let (preview, prefix) = portable::split(&snapshot, false)?;
        if preview.len() > MAX {
            return Err("Preview exceeds 16 MiB.".into());
        }
        let mut files = registry.lock().map_err(|_| STALE)?;
        if files.retired.contains(&id) {
            return Err(STALE.into());
        }
        let session = backend.lock().map_err(|_| STALE)?.session()?;
        let bytes = portable::assemble(prefix, session.preview("serialize", preview)?)?;
        match mode.as_str() {
            "auto" => {
                fs::create_dir_all(root).map_err(|_| FAILED)?;
                if let std::collections::hash_map::Entry::Vacant(entry) = files.drafts.entry(id) {
                    entry.insert(claim(&recovery)?);
                }
                replace(&recovery, &bytes, || Ok(())).map_err(|_| FAILED)?;
                Ok(None)
            }
            "save" | "as" => {
                files.save(&id, bytes, mode == "as", || choose(owner, Dialog::Project))
            }
            _ => Err(STALE.into()),
        }
    })
    .await
    .map_err(|_| "Save interrupted.")?
}

#[tauri::command]
pub async fn release_project(
    window: tauri::Window,
    projects: tauri::State<'_, Projects>,
    id: String,
    retire: bool,
    discard: bool,
) -> Result<(), String> {
    let path = draft(&recovery_root(&window)?, &id)?;
    let registry = projects.0.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let mut files = registry.lock().map_err(|_| STALE)?;
        if discard {
            let _claim = (!files.drafts.contains_key(&id) && path.exists())
                .then(|| claim(&path))
                .transpose()?;
            if let Err(e) = fs::remove_file(path) {
                if e.kind() != io::ErrorKind::NotFound {
                    return Err("Could not remove the recovery copy.".into());
                }
            }
            files.drafts.remove(&id);
        }
        if retire {
            files.drafts.remove(&id);
            files.destinations.remove(&id);
            files.retired.insert(id);
        }
        Ok(())
    })
    .await
    .map_err(|_| "Recovery cleanup interrupted.")?
}

#[derive(Serialize)]
pub struct Recovery {
    id: String,
    modified: u64,
}

#[tauri::command]
pub fn recovery_files(window: tauri::Window) -> Result<Vec<Recovery>, String> {
    let root = recovery_root(&window)?;
    let mut result = Vec::new();
    let entries = match fs::read_dir(&root) {
        Ok(entries) => entries,
        Err(e) if e.kind() == io::ErrorKind::NotFound => return Ok(result),
        Err(_) => return Err("Cannot list recovery files.".into()),
    };
    for entry in entries {
        let entry = entry.map_err(|_| "Cannot inspect recovery files.")?;
        let name = entry.file_name();
        let Some(id) = name.to_str().and_then(|s| s.strip_suffix(".draft")) else {
            continue;
        };
        if draft(&root, id).is_err() || !entry.file_type().is_ok_and(|t| t.is_file()) {
            continue;
        }
        if claim(&entry.path()).is_err() {
            continue;
        }
        let modified = entry
            .metadata()
            .and_then(|m| m.modified())
            .ok()
            .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
            .map_or(0, |d| d.as_secs());
        result.push(Recovery {
            id: id.into(),
            modified,
        });
    }
    result.sort_by_key(|r| std::cmp::Reverse(r.modified));
    Ok(result)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn interrupted_autosave_keeps_last_draft() {
        let root = std::env::temp_dir().join(format!("stitch-interrupt-{}", std::process::id()));
        fs::create_dir(&root).unwrap();
        let path = draft(&root, "8eed9bac-e616-43dc-acd2-545b68260edc").unwrap();
        replace(&path, b"prior", || Ok(())).unwrap();
        let error = replace(&path, b"new", || {
            // The temporary file is complete and flushed, but replacement has not run.
            assert_eq!(read(&path).unwrap(), b"prior");
            assert_eq!(fs::read_dir(&root).unwrap().count(), 2);
            Err(io::ErrorKind::Interrupted.into())
        })
        .unwrap_err();
        assert_eq!(error.kind(), io::ErrorKind::Interrupted);
        assert_eq!(read(&path).unwrap(), b"prior");
        assert_eq!(fs::read_dir(&root).unwrap().count(), 1);
        fs::remove_file(path).unwrap();
        fs::remove_dir(root).unwrap();
    }

    #[test]
    fn scoped_save_conflict_and_rollback() {
        let root = std::env::temp_dir().join(format!("stitch-project-{}", std::process::id()));
        fs::create_dir(&root).unwrap();
        assert!(draft(&root, "../outside").is_err());
        let recovery = draft(&root, "8eed9bac-e616-43dc-acd2-545b68260edc").unwrap();
        let owner = claim(&recovery).unwrap();
        assert!(claim(&recovery).is_err());
        drop(owner);
        drop(claim(&recovery).unwrap());
        #[cfg(not(windows))]
        fs::remove_file(recovery.with_extension("lock")).unwrap();
        assert!(project_kind(Path::new("name:stream.stitchos")).is_err());
        let path = root.join("وردة-刺繍.stitchos");
        let other = root.join("other.stitchos");
        let mut files = Registry::default();
        let id = "first";
        let pick = || Ok(Some(path.clone()));
        let bound = || panic!("Expected existing binding");
        assert!(files
            .save(id, vec![1], false, || Ok(None))
            .unwrap()
            .is_none());
        files.save(id, vec![1], true, pick).unwrap();
        assert!(files
            .save(id, vec![2], true, || Ok(None))
            .unwrap()
            .is_none());
        files.save(id, vec![2], false, bound).unwrap();
        assert_eq!(fs::read(&path).unwrap(), [2]);
        fs::write(&path, [3]).unwrap();
        assert_eq!(files.save(id, vec![4], false, bound).unwrap_err(), CONFLICT);
        assert_eq!(files.save(id, vec![4], true, pick).unwrap_err(), CONFLICT);
        assert_eq!(fs::read(&path).unwrap(), [3]);
        fs::write(&other, [6]).unwrap();
        #[cfg(windows)]
        {
            use std::os::windows::fs::OpenOptionsExt;
            let lock = File::options()
                .read(true)
                .share_mode(1)
                .open(&other)
                .unwrap();
            assert_eq!(
                files
                    .save(id, vec![5], true, || Ok(Some(other.clone())))
                    .unwrap_err(),
                FAILED
            );
            drop(lock);
            assert_eq!(fs::read(&other).unwrap(), [6]);
            assert_eq!(fs::read_dir(&root).unwrap().count(), 2);
            assert_eq!(files.destinations[id].path, path);
        }
        files
            .save(id, vec![7], true, || Ok(Some(other.clone())))
            .unwrap();
        assert_eq!(files.destinations[id].path, other);
        fs::remove_file(&other).unwrap();
        assert_eq!(files.save(id, vec![8], false, bound).unwrap_err(), CONFLICT);
        assert!(!other.exists());
        files.retired.insert(id.into());
        assert_eq!(files.save(id, vec![9], true, pick).unwrap_err(), STALE);
        fs::remove_file(path).unwrap();
        fs::remove_dir(root).unwrap();
    }
}
