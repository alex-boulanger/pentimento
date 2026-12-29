#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::{
    io::{self, Read, Write},
    process::{Child, Command, Stdio},
    sync::Mutex,
};
use tauri::ipc::{InvokeBody, Request, Response};

static VISION: Mutex<Option<Worker>> = Mutex::new(None);

struct Worker(Child);

impl Worker {
    fn start() -> io::Result<Self> {
        #[cfg(debug_assertions)]
        let mut command = {
            let mut cmd = Command::new("uv");
            cmd.current_dir(concat!(env!("CARGO_MANIFEST_DIR"), "/../../vision"))
                .args(["run", "--locked", "python", "main.py"]);
            cmd
        };
        #[cfg(not(debug_assertions))]
        let mut command =
            Command::new(std::env::current_exe()?.with_file_name("pentimento-vision"));

        command
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .spawn()
            .map(Self)
    }

    fn analyze(&mut self, settings: &str, data: &[u8]) -> io::Result<Result<Response, String>> {
        let input = self.0.stdin.as_mut().unwrap();
        writeln!(input, "{settings}")?;
        input.write_all(data)?;
        let output = self.0.stdout.as_mut().unwrap();
        let mut header = [0; 4];
        output.read_exact(&mut header)?;
        let length = i32::from_le_bytes(header);
        if length == 0 || length.unsigned_abs() > 128 * 1024 * 1024 {
            return Err(io::Error::other("Invalid Vision response size"));
        }
        let mut bytes = vec![0; length.unsigned_abs() as usize];
        output.read_exact(&mut bytes)?;
        Ok(if length < 0 {
            Err(String::from_utf8_lossy(&bytes).into_owned())
        } else {
            Ok(Response::new(bytes))
        })
    }
}

impl Drop for Worker {
    fn drop(&mut self) {
        // EOF lets the packaged worker clean up its temporary files.
        drop(self.0.stdin.take());
        drop(self.0.stdout.take());
        let _ = self.0.wait();
    }
}

#[tauri::command]
async fn analyze(request: Request<'_>) -> Result<Response, String> {
    let InvokeBody::Raw(data) = request.body() else {
        return Err("Missing scan".into());
    };
    if data.len() > 64 * 1024 * 1024 {
        return Err("Scan exceeds 64 MiB.".into());
    }
    let mut settings: serde_json::Map<String, serde_json::Value> = request
        .headers()
        .get("x-settings")
        .and_then(|v| serde_json::from_slice(v.as_bytes()).ok())
        .ok_or("Invalid analysis settings")?;
    settings.insert("size".into(), data.len().into());
    let data = data.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let mut state = VISION.lock().map_err(|_| "Vision unavailable")?;
        if state.is_none() {
            *state = Some(Worker::start().map_err(|e| format!("Cannot start Vision: {e}"))?);
        }
        match state
            .as_mut()
            .unwrap()
            .analyze(&serde_json::Value::Object(settings).to_string(), &data)
        {
            Ok(result) => result,
            Err(e) => {
                *state = None;
                Err(format!("Vision stopped: {e}"))
            }
        }
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn save_plot(content: String, name: Option<String>, format: String) -> Result<(), String> {
    let (label, extension) = match format.as_str() {
        "svg" => ("SVG", "svg"),
        "gcode" => ("G-code", "gcode"),
        _ => return Err("Unknown plot format".into()),
    };
    let name = name
        .filter(|n| !n.is_empty() && n.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_'))
        .unwrap_or_else(|| "pentimento".into());
    if let Some(file) = rfd::AsyncFileDialog::new()
        .add_filter(label, &[extension])
        .set_file_name(format!("{name}.{extension}"))
        .save_file()
        .await
    {
        file.write(content.as_bytes())
            .await
            .map_err(|e| e.to_string())?;
    }
    Ok(())
}

fn main() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![analyze, save_plot])
        .build(tauri::generate_context!())
        .expect("Could not start Pentimento")
        .run(|_, event| {
            if let tauri::RunEvent::Exit = event {
                if let Ok(mut state) = VISION.lock() {
                    state.take();
                }
            }
        });
}
