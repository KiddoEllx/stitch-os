#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod backend;
mod background;
mod enhance;
mod export;
mod portable;
mod projects;
mod quantize;
mod raster;
mod reference;
mod separation;
mod thin;
mod trace;

use backend::{Backend, Status};
use std::sync::{Arc, Mutex};
use tauri::ipc::{InvokeBody, Request, Response};
use tauri::Manager;

type Supervisor = Arc<Mutex<Backend>>;

#[tauri::command]
async fn system_status(state: tauri::State<'_, Supervisor>) -> Result<Status, String> {
    let backend = state.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        backend
            .lock()
            .map_err(|_| "Backend supervisor unavailable")?
            .status()
    })
    .await
    .map_err(|err| format!("Backend task failed: {err}"))?
}

#[tauri::command]
async fn stitch_preview(
    state: tauri::State<'_, Supervisor>,
    request: Request<'_>,
) -> Result<Response, String> {
    let kind = request
        .headers()
        .get("x-preview-kind")
        .and_then(|v| v.to_str().ok())
        .ok_or("Missing preview type")?
        .to_owned();
    let InvokeBody::Raw(data) = request.body() else {
        return Err("Expected project bytes".into());
    };
    if matches!(kind.as_str(), "restore" | "workspace-size") {
        if data.len() > 16 * 1024 * 1024 {
            return Err("History source exceeds 16 MiB.".into());
        }
    } else if data.len() > 12 * 1024 * 1024 {
        return Err("Choose a project JSON up to 12 MiB.".into());
    }
    let data = data.clone();
    let backend = state.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        let session = backend
            .lock()
            .map_err(|_| "Backend supervisor unavailable")?
            .session()?;
        session.preview(&kind, &data).map(Response::new)
    })
    .await
    .map_err(|e| e.to_string())?
}

fn main() {
    tauri::Builder::default()
        .manage(Arc::new(Mutex::new(Backend::default())))
        .manage(export::Exports::default())
        .manage(projects::Projects::default())
        .invoke_handler(tauri::generate_handler![
            system_status,
            stitch_preview,
            reference::import_reference,
            reference::enhance_reference,
            reference::trace_reference,
            projects::open_project,
            projects::write_project,
            projects::release_project,
            projects::recovery_files,
            export::prepare_dst,
            export::discard_dst,
            export::save_dst
        ])
        .build(tauri::generate_context!())
        .expect("Failed to initialize STITCH OS")
        .run(|app, event| {
            if let tauri::RunEvent::Exit = event {
                if let Ok(mut service) = app.state::<Supervisor>().lock() {
                    service.stop();
                }
            }
        });
}
