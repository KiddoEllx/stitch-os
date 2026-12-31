use serde::{Deserialize, Serialize};
use std::{
    io::{BufRead, BufReader},
    path::Path,
    process::{Child, Command, Stdio},
    sync::mpsc,
    thread,
    time::{Duration, Instant},
};

#[derive(Clone, Deserialize)]
pub struct Session {
    port: u16,
    token: String,
}

impl Session {
    pub fn preview(&self, kind: &str, data: &[u8]) -> Result<Vec<u8>, String> {
        if !matches!(
            kind,
            "motif"
                | "hole"
                | "line"
                | "transform"
                | "path"
                | "layers"
                | "properties"
                | "threads"
                | "profile"
                | "restore"
                | "project"
                | "workspace"
                | "serialize"
                | "workspace-size"
                | "dst"
                | "dst-strict"
        ) {
            return Err("Unknown preview request".into());
        }
        let agent: ureq::Agent = ureq::Agent::config_builder()
            .proxy(None)
            .max_redirects(0)
            .http_status_as_error(false)
            .timeout_global(Some(Duration::from_secs(90)))
            .build()
            .into();
        let mut response = agent
            .post(format!(
                "http://127.0.0.1:{}/api/v1/preview/{kind}",
                self.port
            ))
            .header("Authorization", format!("Bearer {}", self.token))
            .send(data)
            .map_err(|_| {
                "Backend unavailable. Return to the dashboard and retry the connection."
            })?;
        let bytes = response
            .body_mut()
            .with_config()
            .limit(16 * 1024 * 1024)
            .read_to_vec()
            .map_err(|_| "Preview incomplete or over 16 MiB. Try a smaller project.")?;
        match response.status().as_u16() {
            200 => Ok(bytes),
            413 | 422 => Err(String::from_utf8_lossy(&bytes).into_owned()),
            _ => Err("Cannot build preview. Check the project and backend connection.".into()),
        }
    }
}

#[derive(Serialize, Deserialize)]
pub struct Status {
    version: String,
    environment: String,
    system: String,
    python: String,
    sqlite: String,
    database_connected: bool,
}

struct Service {
    child: Child,
    session: Session,
}

fn shutdown(child: &mut Child) {
    // Dropping our sole writer signals EOF even if the webview is gone.
    drop(child.stdin.take());
    let deadline = Instant::now() + Duration::from_secs(4);
    loop {
        match child.try_wait() {
            Ok(Some(_)) => return,
            Ok(None) if Instant::now() < deadline => thread::sleep(Duration::from_millis(50)),
            _ => break,
        }
    }
    if let Err(err) = child.kill().and_then(|_| child.wait()) {
        eprintln!("Could not reap the STITCH OS backend: {err}");
    }
}

impl Drop for Service {
    fn drop(&mut self) {
        shutdown(&mut self.child);
    }
}

impl Service {
    fn start(root: &Path, database: Option<&Path>) -> Result<Self, String> {
        let python = if cfg!(windows) {
            ".venv/Scripts/python.exe"
        } else {
            ".venv/bin/python"
        };
        let mut command = Command::new(root.join(python));
        command
            .current_dir(root)
            .args(["-m", "app"])
            .stdin(Stdio::piped())
            .stdout(Stdio::piped());
        if let Some(path) = database {
            command
                .env("STITCH_DATABASE", path)
                .env("STITCH_ENV", "test");
        }
        #[cfg(windows)]
        {
            use std::os::windows::process::CommandExt;
            command.creation_flags(0x08000000); // CREATE_NO_WINDOW
        }
        let mut child = command.spawn().map_err(|e| {
            format!("Cannot launch Python. Check backend/.venv and its dependencies. {e}")
        })?;
        let output = child.stdout.take().expect("stdout is piped");
        let (sender, receiver) = mpsc::channel();
        thread::spawn(move || {
            let mut line = String::new();
            let result = BufReader::new(output)
                .read_line(&mut line)
                .map_err(|e| format!("Cannot read backend startup message: {e}"))
                .and_then(|_| {
                    serde_json::from_str::<Session>(&line)
                        .map_err(|_| "Backend failed to start. Check the terminal log.".to_owned())
                });
            // The receiver can disappear on timeout.
            let _ = sender.send(result);
        });
        match receiver
            .recv_timeout(Duration::from_secs(60))
            .map_err(|e| format!("Backend startup failed: {e}"))
            .and_then(|s| s)
        {
            Ok(session) => Ok(Self { child, session }),
            Err(e) => {
                shutdown(&mut child);
                Err(e)
            }
        }
    }

    fn status(&mut self) -> Result<Status, String> {
        if let Some(code) = self.child.try_wait().map_err(|e| e.to_string())? {
            return Err(format!("Python exited with {code}. Retry to restart it."));
        }
        let agent: ureq::Agent = ureq::Agent::config_builder()
            .proxy(None)
            .max_redirects(0)
            .timeout_global(Some(Duration::from_secs(4)))
            .build()
            .into();
        let port = self.session.port;
        let mut response = agent
            .get(format!("http://127.0.0.1:{port}/api/v1/system/status"))
            .header("Authorization", format!("Bearer {}", self.session.token))
            .call()
            .map_err(|e| format!("Cannot reach the local backend: {e}"))?;
        if response.status() != 200 {
            return Err(format!("Unexpected backend status: {}", response.status()));
        }
        let status: Status = response
            .body_mut()
            .read_json()
            .map_err(|e| format!("Invalid backend response: {e}"))?;
        if status.version != env!("CARGO_PKG_VERSION") {
            return Err("Backend and desktop versions differ. Restart after updating.".to_owned());
        }
        Ok(status)
    }
}

#[derive(Default)]
pub struct Backend {
    service: Option<Service>,
    reinitialize: bool,
}

impl Backend {
    pub fn session(&mut self) -> Result<Session, String> {
        if self.service.is_none() {
            self.status()?;
        }
        Ok(self
            .service
            .as_ref()
            .expect("service initialized")
            .session
            .clone())
    }

    pub fn stop(&mut self) {
        self.service = None;
    }

    pub fn status(&mut self) -> Result<Status, String> {
        let root = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../backend");
        self.check(&root, None)
    }

    fn check(&mut self, root: &Path, db: Option<&Path>) -> Result<Status, String> {
        if self.reinitialize {
            self.stop();
        }
        if self.service.is_none() {
            self.service = Some(Service::start(root, db)?);
        }
        let result = self.service.as_mut().expect("service initialized").status();
        self.reinitialize = matches!(&result, Ok(s) if !s.database_connected);
        if result.is_err() {
            // A subsequent retry should also re-run SQLite initialization.
            self.stop();
        }
        result
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn missing_python_is_actionable() {
        let mut backend = Backend::default();
        let error = backend
            .check(Path::new("missing-backend"), None)
            .err()
            .unwrap();
        assert!(error.contains("backend/.venv"));
    }

    #[test]
    fn real_backend_round_trip_and_restart() {
        let root = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../backend");
        let db = std::env::temp_dir().join(format!("stitch-{}.sqlite3", std::process::id()));
        let mut backend = Backend::default();
        let first = backend.check(&root, Some(&db)).unwrap();
        assert_eq!(first.environment, "test");
        assert!(first.database_connected);
        let session = backend.session().unwrap();
        let bytes = session.preview("hole", &[]).unwrap();
        let saved = session.preview("serialize", &bytes).unwrap();
        assert_eq!(session.preview("workspace", &saved).unwrap(), bytes);
        assert!(session.preview("workspace", b"{}").is_err());
        let view: serde_json::Value = serde_json::from_slice(&bytes).unwrap();
        assert_eq!(view["plan"]["commands"].as_array().unwrap().len(), 64);
        let edit = serde_json::json!({
            "source": view["edit_source"],
            "revision": view["revision"],
            "object_ids": ["tatami"],
            "matrix": [1,0,0,1,2,0]
        });
        let revised = session
            .preview("transform", &serde_json::to_vec(&edit).unwrap())
            .unwrap();
        let after: serde_json::Value = serde_json::from_slice(&revised).unwrap();
        assert_eq!(after["plan"]["source_revision"], 2);
        assert_eq!(after["revision"], 2);
        assert!(session.preview("transform", b"{}").is_err());
        let append = serde_json::json!({
            "source": after["edit_source"],
            "revision": 2,
            "target": {"layer_id":"pattern","thread_id":"A","stitch_length_mm":2.5},
            "path": {"kind":"vector_path","closed":false,"segments":[
                {"kind":"line","start":{"x":0,"y":0},"end":{"x":20,"y":0}}
            ]}
        });
        let bytes = session
            .preview("path", &serde_json::to_vec(&append).unwrap())
            .unwrap();
        let drawn: serde_json::Value = serde_json::from_slice(&bytes).unwrap();
        assert_eq!(drawn["plan"]["source_revision"], 3);
        assert_eq!(
            drawn["edit_source"]["design"]["layers"][0]["objects"][1]["id"],
            "path-1"
        );
        assert!(session.preview("path", b"{}").is_err());
        let settings = serde_json::json!({
            "source": drawn["edit_source"], "revision": 3,
            "object_ids": ["path-1"], "properties": {"stitch_length_mm": 2}
        });
        let bytes = session
            .preview("properties", &serde_json::to_vec(&settings).unwrap())
            .unwrap();
        let changed: serde_json::Value = serde_json::from_slice(&bytes).unwrap();
        assert_eq!(changed["plan"]["source_revision"], 4);
        assert_eq!(
            changed["edit_source"]["design"]["layers"][0]["objects"][1]["parameters"]
                ["stitch_length_mm"],
            2.0
        );
        assert!(session.preview("properties", b"{}").is_err());
        let duplicate = serde_json::json!({
            "source": drawn["edit_source"], "revision": 3,
            "active_id": "A", "thread_action": "duplicate", "thread_id": "A"
        });
        let bytes = session
            .preview("threads", &serde_json::to_vec(&duplicate).unwrap())
            .unwrap();
        let palette: serde_json::Value = serde_json::from_slice(&bytes).unwrap();
        assert_eq!(palette["revision"], 4);
        assert_ne!(palette["palette"]["threads"][1]["id"], "A");
        assert_eq!(
            palette["palette"]["threads"][1]["color"],
            palette["palette"]["threads"][0]["color"]
        );
        assert!(session.preview("threads", b"{}").is_err());
        let ties = serde_json::json!({
            "source": view["edit_source"], "revision": view["revision"],
            "profile": "workspace-v2"
        });
        let bytes = session
            .preview("profile", &serde_json::to_vec(&ties).unwrap())
            .unwrap();
        let locked: serde_json::Value = serde_json::from_slice(&bytes).unwrap();
        assert_eq!(locked["edit_source"]["profile"], "workspace-v2");
        assert_eq!(locked["provenance"][0]["role"], "TIE_IN");
        assert!(session.preview("profile", b"{}").is_err());
        let restored = session
            .preview(
                "restore",
                &serde_json::to_vec(&view["edit_source"]).unwrap(),
            )
            .unwrap();
        let original: serde_json::Value = serde_json::from_slice(&restored).unwrap();
        assert_eq!(original["plan"], view["plan"]);
        assert_eq!(original["edit_source"], view["edit_source"]);
        assert!(session.preview("restore", b"{}").is_err());
        let hide = serde_json::json!({
            "source": drawn["edit_source"], "revision": 3,
            "action": "visibility", "layer_id": "pattern"
        });
        let hidden = session
            .preview("layers", &serde_json::to_vec(&hide).unwrap())
            .unwrap();
        let empty: serde_json::Value = serde_json::from_slice(&hidden).unwrap();
        assert_eq!(empty["design"]["revision"], 4);
        assert!(empty.get("plan").is_none());
        assert!(session.preview("layers", b"{}").is_err());
        assert!(session
            .preview("project", b"bad")
            .unwrap_err()
            .contains("Invalid JSON"));
        assert!(session.preview("../status", &[]).is_err());
        backend.service.as_mut().unwrap().child.stdin.take();
        assert!(backend
            .service
            .as_mut()
            .unwrap()
            .child
            .wait()
            .unwrap()
            .success());
        assert!(backend.check(&root, Some(&db)).is_err());
        assert!(backend.check(&root, Some(&db)).unwrap().database_connected);
        backend.stop();
        std::fs::remove_file(db).unwrap();
    }
}
