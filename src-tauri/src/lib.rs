mod crawler;
mod sandbox;
mod store;

use crawler::StartAuditInput;
use serde_json::Value;
use std::path::PathBuf;
use tauri::{Manager, State};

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

fn crawler_dir(app: &tauri::App) -> PathBuf {
    if cfg!(debug_assertions) {
        PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("crawler")
    } else {
        app.path()
            .resource_dir()
            .map(|dir| dir.join("crawler"))
            .unwrap_or_else(|_| PathBuf::from("crawler"))
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .setup(|app| {
            let data_dir = app.path().app_data_dir()?;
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
            list_audits,
            get_audit,
            list_plans,
            get_plan,
            save_plan,
            start_audit,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Probe");
}
