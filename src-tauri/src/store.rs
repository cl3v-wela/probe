//! Reads and writes the same on-disk layout the Node side uses:
//! `<data>/audits/<id>/audit.json` plus screenshots, and `<data>/plans/<id>.json`.
//! Audits are only ever written by the crawler; plans are written here.

use serde_json::Value;
use std::fs;
use std::path::{Path, PathBuf};

pub fn audits_dir(data_dir: &Path) -> PathBuf {
    data_dir.join("audits")
}

pub fn plans_dir(data_dir: &Path) -> PathBuf {
    data_dir.join("plans")
}

fn is_safe_id(id: &str) -> bool {
    !id.is_empty()
        && id
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
}

fn read_json(path: &Path) -> Option<Value> {
    let raw = fs::read_to_string(path).ok()?;
    serde_json::from_str(&raw).ok()
}

fn created_at(value: &Value) -> &str {
    value
        .get("createdAt")
        .and_then(Value::as_str)
        .unwrap_or_default()
}

fn sort_newest_first(items: &mut [Value]) {
    items.sort_by(|a, b| created_at(b).cmp(created_at(a)));
}

pub fn get_audit(data_dir: &Path, id: &str) -> Option<Value> {
    if !is_safe_id(id) {
        return None;
    }
    read_json(&audits_dir(data_dir).join(id).join("audit.json"))
}

pub fn list_audits(data_dir: &Path) -> Vec<Value> {
    let Ok(entries) = fs::read_dir(audits_dir(data_dir)) else {
        return Vec::new();
    };
    let mut audits: Vec<Value> = entries
        .flatten()
        .filter_map(|entry| read_json(&entry.path().join("audit.json")))
        .collect();
    sort_newest_first(&mut audits);
    audits
}

pub fn get_plan(data_dir: &Path, id: &str) -> Option<Value> {
    if !is_safe_id(id) {
        return None;
    }
    read_json(&plans_dir(data_dir).join(format!("{id}.json")))
}

pub fn list_plans(data_dir: &Path) -> Vec<Value> {
    let Ok(entries) = fs::read_dir(plans_dir(data_dir)) else {
        return Vec::new();
    };
    let mut plans: Vec<Value> = entries
        .flatten()
        .filter(|entry| {
            entry
                .path()
                .extension()
                .map(|ext| ext == "json")
                .unwrap_or(false)
        })
        .filter_map(|entry| read_json(&entry.path()))
        .collect();
    sort_newest_first(&mut plans);
    plans
}

pub fn raw_steps(data_dir: &Path, id: &str) -> Option<String> {
    if !is_safe_id(id) {
        return None;
    }
    fs::read_to_string(audits_dir(data_dir).join(id).join("steps.raw.txt"))
        .ok()
        .map(|body| body.trim().to_string())
        .filter(|body| !body.is_empty())
}

pub fn request_continue(data_dir: &Path, id: &str) -> Result<(), String> {
    if !is_safe_id(id) {
        return Err("Invalid audit id".into());
    }
    let dir = audits_dir(data_dir).join(id);
    if !dir.join("audit.json").is_file() {
        return Err("Audit not found".into());
    }
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    fs::write(dir.join("continue"), "1").map_err(|e| e.to_string())
}

pub fn request_stop(data_dir: &Path, id: &str) -> Result<(), String> {
    if !is_safe_id(id) {
        return Err("Invalid audit id".into());
    }
    let dir = audits_dir(data_dir).join(id);
    if !dir.join("audit.json").is_file() {
        return Err("Audit not found".into());
    }
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    fs::write(dir.join("stop"), "1").map_err(|e| e.to_string())
}

pub fn rename_audit(data_dir: &Path, id: &str, label: &str) -> Result<Value, String> {
    let next = label.trim();
    if next.is_empty() {
        return Err("Name the inspection.".into());
    }
    let mut audit = get_audit(data_dir, id).ok_or("Inspection not found")?;
    audit["label"] = Value::String(next.to_string());
    let dir = audits_dir(data_dir).join(id);
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let body = serde_json::to_string_pretty(&audit).map_err(|e| e.to_string())?;
    fs::write(dir.join("audit.json"), body).map_err(|e| e.to_string())?;
    Ok(audit)
}

pub fn rename_plan(data_dir: &Path, id: &str, app_name: &str) -> Result<Value, String> {
    let next = app_name.trim();
    if next.is_empty() {
        return Err("Name the playbook.".into());
    }
    let mut plan = get_plan(data_dir, id).ok_or("Playbook not found")?;
    plan["appName"] = Value::String(next.to_string());
    save_plan(data_dir, &plan)?;
    Ok(plan)
}

pub fn save_plan(data_dir: &Path, plan: &Value) -> Result<(), String> {
    let id = plan
        .get("id")
        .and_then(Value::as_str)
        .filter(|id| is_safe_id(id))
        .ok_or("Plan is missing a valid id")?;
    let dir = plans_dir(data_dir);
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let body = serde_json::to_string_pretty(plan).map_err(|e| e.to_string())?;
    fs::write(dir.join(format!("{id}.json")), body).map_err(|e| e.to_string())
}
