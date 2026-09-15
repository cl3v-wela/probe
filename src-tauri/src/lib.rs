mod backup;
mod crawler;
mod device;
mod sandbox;
mod store;

use crawler::{DraftStepsInput, StartAuditInput};
use serde_json::Value;
use std::path::PathBuf;
use tauri::{Emitter, Manager, State};

pub struct AppState {
    data_dir: PathBuf,
    crawler_dir: PathBuf,
    demo_url: String,
}

#[tauri::command]
fn audits_dir(state: State<'_, AppState>) -> String {
    store::audits_dir(&state.data_dir).to_string_lossy().into_owned()
}

#[tauri::command]
fn demo_url(state: State<'_, AppState>) -> String {
    state.demo_url.clone()
}

#[tauri::command]
fn device_identity(state: State<'_, AppState>) -> device::DeviceIdentity {
    device::identity(&state.data_dir)
}

#[tauri::command]
async fn backup_data(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
    path: String,
) -> Result<backup::Summary, String> {
    let data_dir = state.data_dir.clone();
    let version = app.package_info().version.to_string();
    tauri::async_runtime::spawn_blocking(move || {
        backup::backup(&data_dir, &PathBuf::from(path), &version)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn restore_data(
    state: State<'_, AppState>,
    path: String,
) -> Result<backup::Summary, String> {
    let data_dir = state.data_dir.clone();
    tauri::async_runtime::spawn_blocking(move || backup::restore(&data_dir, &PathBuf::from(path)))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn clear_data(state: State<'_, AppState>) -> Result<backup::Summary, String> {
    let data_dir = state.data_dir.clone();
    tauri::async_runtime::spawn_blocking(move || backup::clear(&data_dir))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
fn list_audits(state: State<'_, AppState>) -> Vec<Value> {
    store::list_audits(&state.data_dir)
}

#[tauri::command]
fn get_audit(state: State<'_, AppState>, id: String) -> Option<Value> {
    store::get_audit(&state.data_dir, &id)
}

#[tauri::command]
fn list_plans(state: State<'_, AppState>) -> Vec<Value> {
    store::list_plans(&state.data_dir)
}

#[tauri::command]
fn get_plan(state: State<'_, AppState>, id: String) -> Option<Value> {
    store::get_plan(&state.data_dir, &id)
}

#[tauri::command]
fn save_plan(state: State<'_, AppState>, plan: Value) -> Result<(), String> {
    store::save_plan(&state.data_dir, &plan)
}

#[derive(serde::Deserialize)]
#[serde(rename_all = "camelCase")]
struct UpdateAuditInput {
    label: String,
    target_url: String,
    script: String,
    raw: String,
    headed: bool,
}

#[tauri::command]
fn rename_audit(
    state: State<'_, AppState>,
    id: String,
    label: String,
) -> Result<Value, String> {
    store::rename_audit(&state.data_dir, &id, &label)
}

#[tauri::command]
fn favorite_audit(
    state: State<'_, AppState>,
    id: String,
    favorite: bool,
) -> Result<Value, String> {
    store::favorite_audit(&state.data_dir, &id, favorite)
}

#[tauri::command]
fn update_audit(
    state: State<'_, AppState>,
    id: String,
    input: UpdateAuditInput,
) -> Result<Value, String> {
    store::update_audit(
        &state.data_dir,
        &id,
        &input.label,
        &input.target_url,
        &input.script,
        &input.raw,
        input.headed,
    )
}

#[tauri::command]
fn audit_script(state: State<'_, AppState>, id: String) -> Result<String, String> {
    store::audit_script(&state.data_dir, &id)
}

#[tauri::command]
fn rename_plan(
    state: State<'_, AppState>,
    id: String,
    appName: String,
) -> Result<Value, String> {
    store::rename_plan(&state.data_dir, &id, &appName)
}

#[tauri::command]
fn delete_audit(state: State<'_, AppState>, id: String) -> Result<(), String> {
    store::delete_audit(&state.data_dir, &id)
}

#[tauri::command]
fn delete_plan(state: State<'_, AppState>, id: String) -> Result<(), String> {
    store::delete_plan(&state.data_dir, &id)
}

#[tauri::command]
fn read_audit_file(
    state: State<'_, AppState>,
    id: String,
    filename: String,
) -> Result<String, String> {
    store::read_audit_file(&state.data_dir, &id, &filename)
}

#[tauri::command]
async fn start_audit(
    state: State<'_, AppState>,
    input: StartAuditInput,
) -> Result<Value, String> {
    let (target_url, input) = if input.source == "demo" {
        let label = input
            .label
            .clone()
            .filter(|l| !l.trim().is_empty())
            .or_else(|| Some("Harbor (demo product)".to_string()));
        (state.demo_url.clone(), StartAuditInput { label, ..input })
    } else {
        let url = input
            .url
            .clone()
            .map(|u| u.trim().to_string())
            .filter(|u| !u.is_empty())
            .ok_or("Paste a URL to inspect.")?;
        (url, input)
    };

    let node = crawler::find_node().ok_or(crawler::NODE_MISSING)?;
    let crawler_dir = state.crawler_dir.clone();
    let data_dir = state.data_dir.clone();

    tauri::async_runtime::spawn_blocking(move || {
        crawler::start(&node, &crawler_dir, &data_dir, &target_url, &input)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
fn continue_audit(state: State<'_, AppState>, id: String) -> Result<(), String> {
    store::request_continue(&state.data_dir, &id)
}

#[tauri::command]
fn stop_audit(state: State<'_, AppState>, id: String) -> Result<(), String> {
    store::request_stop(&state.data_dir, &id)
}

#[tauri::command]
async fn rerun_audit(state: State<'_, AppState>, id: String) -> Result<Value, String> {
    let previous = store::get_audit(&state.data_dir, &id).ok_or("Audit not found")?;
    let url = previous
        .get("targetUrl")
        .and_then(Value::as_str)
        .filter(|url| !url.trim().is_empty())
        .ok_or("This inspection has no URL.")?
        .to_string();
    let script = store::raw_steps(&state.data_dir, &id).or_else(|| {
        previous
            .get("script")
            .and_then(Value::as_str)
            .map(str::to_string)
    });
    if script
        .as_deref()
        .is_some_and(|body| body.contains("[redacted]"))
    {
        return Err(
            "This run did not keep the password. Edit the steps, then inspect again.".into(),
        );
    }
    let input = StartAuditInput {
        source: "url".into(),
        url: Some(url.clone()),
        max_pages: previous
            .get("maxPages")
            .and_then(Value::as_u64)
            .map(|n| n as u32),
        interact: previous.get("interact").and_then(Value::as_bool),
        label: previous
            .get("label")
            .and_then(Value::as_str)
            .map(str::to_string),
        script,
        // Not carried over: older scripted runs had the window forced on.
        headed: None,
    };

    let node = crawler::find_node().ok_or(crawler::NODE_MISSING)?;
    let crawler_dir = state.crawler_dir.clone();
    let data_dir = state.data_dir.clone();

    tauri::async_runtime::spawn_blocking(move || {
        crawler::start(&node, &crawler_dir, &data_dir, &url, &input)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn draft_steps(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
    input: DraftStepsInput,
) -> Result<String, String> {
    let node = crawler::find_node().ok_or(crawler::NODE_MISSING)?;
    let crawler_dir = state.crawler_dir.clone();

    tauri::async_runtime::spawn_blocking(move || {
        crawler::draft_steps(&node, &crawler_dir, &input, &|phase| {
            // Forwarded to the webview; the frontend listens while the
            // command is in flight.
            let _ = app.emit("draft-progress", phase);
        })
    })
    .await
    .map_err(|e| e.to_string())?
}

fn crawler_dir(app: &tauri::App) -> PathBuf {
    if cfg!(debug_assertions) {
        PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("crawler")
    } else {
        app.path()
            .resource_dir()
            .map(|dir| plain_path(&dir).join("crawler"))
            .unwrap_or_else(|_| PathBuf::from("crawler"))
    }
}

/// Strips Windows' verbatim prefix (`\\?\C:\…` → `C:\…`). Tauri's resource
/// dir comes back in that form in release builds, and Node cannot load a
/// script from a verbatim path: it fails with EISDIR before printing anything.
fn plain_path(path: &std::path::Path) -> PathBuf {
    let text = path.to_string_lossy();
    if let Some(rest) = text.strip_prefix(r"\\?\UNC\") {
        PathBuf::from(format!(r"\\{rest}"))
    } else if let Some(rest) = text.strip_prefix(r"\\?\") {
        PathBuf::from(rest)
    } else {
        path.to_path_buf()
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .setup(|app| {
            let data_dir = plain_path(&app.path().app_data_dir()?);
            std::fs::create_dir_all(&data_dir)?;

            let dev_url = app.config().build.dev_url.as_ref().map(|u| u.to_string());
            let demo_url = sandbox::start(dev_url).map_err(std::io::Error::other)?;

            app.manage(AppState {
                data_dir,
                crawler_dir: crawler_dir(app),
                demo_url,
            });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            audits_dir,
            demo_url,
            device_identity,
            backup_data,
            restore_data,
            clear_data,
            list_audits,
            get_audit,
            list_plans,
            get_plan,
            save_plan,
            rename_audit,
            favorite_audit,
            update_audit,
            audit_script,
            rename_plan,
            delete_audit,
            delete_plan,
            read_audit_file,
            start_audit,
            continue_audit,
            stop_audit,
            rerun_audit,
            draft_steps,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Probe");
}
