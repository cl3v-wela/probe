//! Reads and writes the same on-disk layout the Node side uses:
//! `<data>/audits/<id>/audit.json` plus screenshots, and `<data>/plans/<id>.json`.
//! Audits are only ever written by the crawler; plans are written here.

use serde_json::Value;
use std::fs;
use std::path::{Path, PathBuf};
use std::thread;
use std::time::{Duration, SystemTime};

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

fn is_safe_filename(name: &str) -> bool {
    name.len() > 4
        && name.to_ascii_lowercase().ends_with(".png")
        && !name.contains("..")
        && name
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '.' || c == '_' || c == '-')
}

fn encode_base64(bytes: &[u8]) -> String {
    const TABLE: &[u8] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut out = String::with_capacity(((bytes.len() + 2) / 3) * 4);
    for chunk in bytes.chunks(3) {
        let a = chunk[0] as u32;
        let b = chunk.get(1).copied().unwrap_or(0) as u32;
        let c = chunk.get(2).copied().unwrap_or(0) as u32;
        let n = (a << 16) | (b << 8) | c;
        out.push(TABLE[((n >> 18) & 63) as usize] as char);
        out.push(TABLE[((n >> 12) & 63) as usize] as char);
        out.push(if chunk.len() > 1 {
            TABLE[((n >> 6) & 63) as usize] as char
        } else {
            '='
        });
        out.push(if chunk.len() > 2 {
            TABLE[(n & 63) as usize] as char
        } else {
            '='
        });
    }
    out
}

pub fn read_audit_file(data_dir: &Path, id: &str, filename: &str) -> Result<String, String> {
    if !is_safe_id(id) || !is_safe_filename(filename) {
        return Err("File not found".into());
    }
    let path = audits_dir(data_dir).join(id).join(filename);
    let bytes = fs::read(path).map_err(|_| "File not found".to_string())?;
    Ok(encode_base64(&bytes))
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

/// A run is alive while its sidecar keeps touching `heartbeat`. Past this
/// window nobody would ever act on a stop flag, so readers mark the run
/// stopped themselves. Mirrors DEAD_AFTER_MS in src/lib/audit/store.ts.
const DEAD_AFTER: Duration = Duration::from_secs(15);
const ORPHAN_NOTE: &str = "Stopped — Probe was closed while this run was in progress.";

fn is_live_status(status: &str) -> bool {
    status == "queued" || status == "running" || status == "waiting"
}

fn audit_status(audit: &Value) -> &str {
    audit.get("status").and_then(Value::as_str).unwrap_or("")
}

fn last_seen(dir: &Path) -> Option<SystemTime> {
    ["heartbeat", "audit.json"]
        .iter()
        .filter_map(|name| fs::metadata(dir.join(name)).ok()?.modified().ok())
        .max()
}

/// Marks a live audit whose process has stopped reporting as stopped, on disk
/// and in the returned value. Anything else passes through untouched.
fn reconcile_dead(dir: &Path, mut audit: Value) -> Value {
    if !is_live_status(audit_status(&audit)) {
        return audit;
    }
    let Some(seen) = last_seen(dir) else {
        return audit;
    };
    let stale = seen
        .elapsed()
        .map(|age| age > DEAD_AFTER)
        .unwrap_or(false);
    if !stale {
        return audit;
    }
    audit["status"] = Value::String("stopped".into());
    audit["progress"] = Value::String(ORPHAN_NOTE.into());
    if let Some(obj) = audit.as_object_mut() {
        obj.remove("error");
        obj.remove("liveUrl");
    }
    if let Ok(body) = serde_json::to_string_pretty(&audit) {
        let _ = fs::write(dir.join("audit.json"), body);
    }
    let _ = fs::remove_file(dir.join("stop"));
    let _ = fs::remove_file(dir.join("continue"));
    audit
}

/// The pin lives in its own marker file so a running sidecar, which rewrites
/// audit.json from memory, cannot clobber it. Mirrors favoriteFile in
/// src/lib/audit/store.ts.
fn with_favorite(dir: &Path, mut audit: Value) -> Value {
    if dir.join("favorite").exists() {
        audit["favorite"] = Value::Bool(true);
    } else if let Some(obj) = audit.as_object_mut() {
        obj.remove("favorite");
    }
    audit
}

pub fn get_audit(data_dir: &Path, id: &str) -> Option<Value> {
    if !is_safe_id(id) {
        return None;
    }
    let dir = audits_dir(data_dir).join(id);
    let path = dir.join("audit.json");
    for attempt in 0..4 {
        if let Some(value) = read_json(&path) {
            return Some(reconcile_dead(&dir, with_favorite(&dir, value)));
        }
        if attempt < 3 {
            thread::sleep(Duration::from_millis(40));
        }
    }
    None
}

fn is_favorite(audit: &Value) -> bool {
    audit
        .get("favorite")
        .and_then(Value::as_bool)
        .unwrap_or(false)
}

fn sort_audits_for_list(items: &mut [Value]) {
    items.sort_by(|a, b| {
        let fav = is_favorite(b).cmp(&is_favorite(a));
        if fav != std::cmp::Ordering::Equal {
            return fav;
        }
        created_at(b).cmp(created_at(a))
    });
}

fn audit_summary(audit: &Value) -> Value {
    let finding_count = audit
        .get("findings")
        .and_then(Value::as_array)
        .map(|items| items.len())
        .unwrap_or(0);
    serde_json::json!({
        "id": audit.get("id").cloned().unwrap_or(Value::Null),
        "createdAt": audit.get("createdAt").cloned().unwrap_or(Value::Null),
        "targetUrl": audit.get("targetUrl").cloned().unwrap_or(Value::Null),
        "label": audit.get("label").cloned().unwrap_or(Value::Null),
        "description": audit.get("description").cloned().unwrap_or(Value::Null),
        "favorite": is_favorite(audit),
        "status": audit.get("status").cloned().unwrap_or(Value::Null),
        "score": audit.get("score").cloned().unwrap_or(Value::Null),
        "releaseCall": audit.get("releaseCall").cloned().unwrap_or(Value::Null),
        "findingCount": finding_count,
    })
}

fn plan_summary(plan: &Value) -> Value {
    let case_count = plan
        .get("cases")
        .and_then(Value::as_array)
        .map(|items| items.len())
        .unwrap_or(0);
    serde_json::json!({
        "id": plan.get("id").cloned().unwrap_or(Value::Null),
        "createdAt": plan.get("createdAt").cloned().unwrap_or(Value::Null),
        "appName": plan.get("appName").cloned().unwrap_or(Value::Null),
        "platform": plan.get("platform").cloned().unwrap_or(Value::Null),
        "kind": plan.get("kind").cloned().unwrap_or(Value::Null),
        "caseCount": case_count,
    })
}

fn page_result(items: Vec<Value>, total: usize, offset: usize) -> Value {
    let has_more = offset + items.len() < total;
    serde_json::json!({
        "items": items,
        "total": total,
        "hasMore": has_more,
    })
}

fn audits_index_path(data_dir: &Path) -> PathBuf {
    data_dir.join("meta").join("audits-index.json")
}

fn load_audit_summaries_from_index(data_dir: &Path) -> Option<Vec<Value>> {
    let raw = fs::read_to_string(audits_index_path(data_dir)).ok()?;
    let parsed: Value = serde_json::from_str(&raw).ok()?;
    let items = parsed.get("items")?.as_object()?;
    let mut summaries: Vec<Value> = items.values().cloned().collect();
    sort_audits_for_list(&mut summaries);
    Some(summaries)
}

fn reconcile_live_summaries(data_dir: &Path, summaries: &mut [Value]) {
    for summary in summaries.iter_mut() {
        let status = summary
            .get("status")
            .and_then(Value::as_str)
            .unwrap_or_default();
        if !is_live_status(status) {
            continue;
        }
        let Some(id) = summary.get("id").and_then(Value::as_str) else {
            continue;
        };
        if let Some(audit) = get_audit(data_dir, id) {
            *summary = audit_summary(&audit);
        }
    }
}

pub fn list_audits_page(data_dir: &Path, offset: usize, limit: usize) -> Value {
    if let Some(mut all) = load_audit_summaries_from_index(data_dir) {
        reconcile_live_summaries(data_dir, &mut all);
        let total = all.len();
        let items: Vec<Value> = all.into_iter().skip(offset).take(limit).collect();
        return page_result(items, total, offset);
    }
    let mut all = list_audits(data_dir);
    sort_audits_for_list(&mut all);
    let total = all.len();
    let items: Vec<Value> = all
        .into_iter()
        .skip(offset)
        .take(limit)
        .map(|audit| audit_summary(&audit))
        .collect();
    page_result(items, total, offset)
}

pub fn get_audit_live(data_dir: &Path, id: &str) -> Option<Value> {
    let audit = get_audit(data_dir, id)?;
    Some(serde_json::json!({
        "id": audit.get("id").cloned().unwrap_or(Value::Null),
        "status": audit.get("status").cloned().unwrap_or(Value::Null),
        "progress": audit.get("progress").cloned().unwrap_or(Value::Null),
        "currentUrl": audit.get("currentUrl").cloned().unwrap_or(Value::Null),
        "liveUrl": audit.get("liveUrl").cloned().unwrap_or(Value::Null),
        "updatedAt": audit.get("updatedAt").cloned().unwrap_or(Value::Null),
        "criteria": audit.get("criteria").cloned().unwrap_or(Value::Null),
        "error": audit.get("error").cloned().unwrap_or(Value::Null),
        "targetUrl": audit.get("targetUrl").cloned().unwrap_or(Value::Null),
        "label": audit.get("label").cloned().unwrap_or(Value::Null),
        "script": audit.get("script").cloned().unwrap_or(Value::Null),
        "headed": audit.get("headed").cloned().unwrap_or(Value::Null),
    }))
}

fn plans_index_path(data_dir: &Path) -> PathBuf {
    data_dir.join("meta").join("plans-index.json")
}

fn load_plan_summaries_from_index(data_dir: &Path) -> Option<Vec<Value>> {
    let raw = fs::read_to_string(plans_index_path(data_dir)).ok()?;
    let parsed: Value = serde_json::from_str(&raw).ok()?;
    let items = parsed.get("items")?.as_object()?;
    let mut summaries: Vec<Value> = items.values().cloned().collect();
    summaries.sort_by(|a, b| created_at(b).cmp(created_at(a)));
    Some(summaries)
}

pub fn list_plans_page(data_dir: &Path, offset: usize, limit: usize) -> Value {
    if let Some(all) = load_plan_summaries_from_index(data_dir) {
        let total = all.len();
        let items: Vec<Value> = all.into_iter().skip(offset).take(limit).collect();
        return page_result(items, total, offset);
    }
    let all = list_plans(data_dir);
    let total = all.len();
    let items: Vec<Value> = all
        .into_iter()
        .skip(offset)
        .take(limit)
        .map(|plan| plan_summary(&plan))
        .collect();
    page_result(items, total, offset)
}

pub fn list_audits(data_dir: &Path) -> Vec<Value> {
    let Ok(entries) = fs::read_dir(audits_dir(data_dir)) else {
        return Vec::new();
    };
    let mut audits: Vec<Value> = entries
        .flatten()
        .filter_map(|entry| {
            let dir = entry.path();
            read_json(&dir.join("audit.json"))
                .map(|audit| reconcile_dead(&dir, with_favorite(&dir, audit)))
        })
        .collect();
    sort_newest_first(&mut audits);
    audits
}

/// Allowed while a run is live; it only touches the marker, not the run.
pub fn favorite_audit(data_dir: &Path, id: &str, favorite: bool) -> Result<Value, String> {
    if !is_safe_id(id) {
        return Err("Inspection not found".into());
    }
    let dir = audits_dir(data_dir).join(id);
    let audit = get_audit(data_dir, id).ok_or("Inspection not found")?;
    let marker = dir.join("favorite");
    if favorite {
        fs::write(&marker, "1").map_err(|e| e.to_string())?;
    } else {
        let _ = fs::remove_file(&marker);
    }
    Ok(with_favorite(&dir, audit))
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
    // get_audit marks a dead run stopped on the way through; then there is
    // nothing left to signal and the flag would only confuse a future rerun.
    let audit = get_audit(data_dir, id).ok_or("Audit not found")?;
    if !is_live_status(audit_status(&audit)) {
        return Ok(());
    }
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    fs::write(dir.join("stop"), "1").map_err(|e| e.to_string())
}

pub fn delete_audit(data_dir: &Path, id: &str) -> Result<(), String> {
    if !is_safe_id(id) {
        return Err("Inspection not found".into());
    }
    let audit = get_audit(data_dir, id).ok_or("Inspection not found")?;
    let status = audit.get("status").and_then(Value::as_str).unwrap_or("");
    if status == "queued" || status == "running" || status == "waiting" {
        return Err("Stop the inspection before deleting it.".into());
    }
    fs::remove_dir_all(audits_dir(data_dir).join(id)).map_err(|e| e.to_string())
}

pub fn delete_plan(data_dir: &Path, id: &str) -> Result<(), String> {
    if !is_safe_id(id) {
        return Err("Playbook not found".into());
    }
    let path = plans_dir(data_dir).join(format!("{id}.json"));
    if !path.is_file() {
        return Err("Playbook not found".into());
    }
    fs::remove_file(path).map_err(|e| e.to_string())
}

pub fn audit_script(data_dir: &Path, id: &str) -> Result<String, String> {
    if !is_safe_id(id) {
        return Err("Inspection not found".into());
    }
    if let Some(raw) = raw_steps(data_dir, id) {
        return Ok(raw);
    }
    let audit = get_audit(data_dir, id).ok_or("Inspection not found")?;
    Ok(audit
        .get("script")
        .and_then(Value::as_str)
        .unwrap_or("")
        .to_string())
}

pub fn update_audit(
    data_dir: &Path,
    id: &str,
    label: &str,
    description: Option<&str>,
    target_url: &str,
    script: &str,
    raw: &str,
    headed: bool,
) -> Result<Value, String> {
    if !is_safe_id(id) {
        return Err("Inspection not found".into());
    }
    let mut audit = get_audit(data_dir, id).ok_or("Inspection not found")?;
    let status = audit.get("status").and_then(Value::as_str).unwrap_or("");
    if status == "queued" || status == "running" || status == "waiting" {
        return Err("Stop the inspection before editing it.".into());
    }
    let label = label.trim();
    if label.is_empty() {
        return Err("Name the inspection.".into());
    }
    let target_url = target_url.trim();
    if target_url.is_empty() {
        return Err("Enter a URL or app path.".into());
    }
    audit["label"] = Value::String(label.to_string());
    let description = description
        .unwrap_or("")
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ");
    if description.is_empty() {
        audit.as_object_mut().map(|obj| obj.remove("description"));
    } else {
        let clipped: String = description.chars().take(200).collect();
        audit["description"] = Value::String(clipped);
    }
    audit["targetUrl"] = Value::String(target_url.to_string());
    audit["headed"] = Value::Bool(headed);
    if script.trim().is_empty() {
        audit.as_object_mut().map(|obj| obj.remove("script"));
    } else {
        audit["script"] = Value::String(script.to_string());
    }
    let dir = audits_dir(data_dir).join(id);
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let body = serde_json::to_string_pretty(&audit).map_err(|e| e.to_string())?;
    fs::write(dir.join("audit.json"), body).map_err(|e| e.to_string())?;
    let raw_path = dir.join("steps.raw.txt");
    if raw.trim().is_empty() {
        let _ = fs::remove_file(raw_path);
    } else {
        fs::write(raw_path, raw).map_err(|e| e.to_string())?;
    }
    Ok(audit)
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

pub fn set_run_key(data_dir: &Path, id: &str, run_key: &str) -> Result<(), String> {
    if !is_safe_id(id) {
        return Err("Inspection not found".into());
    }
    let mut audit = get_audit(data_dir, id).ok_or("Inspection not found")?;
    audit["runKey"] = serde_json::Value::String(run_key.to_string());
    let dir = audits_dir(data_dir).join(id);
    let body = serde_json::to_string_pretty(&audit).map_err(|e| e.to_string())?;
    fs::write(dir.join("audit.json"), body).map_err(|e| e.to_string())
}

pub fn set_source_audit(data_dir: &Path, id: &str, source_id: &str) -> Result<(), String> {
    if !is_safe_id(id) || !is_safe_id(source_id) {
        return Err("Inspection not found".into());
    }
    let mut audit = get_audit(data_dir, id).ok_or("Inspection not found")?;
    audit["sourceAuditId"] = Value::String(source_id.to_string());
    let dir = audits_dir(data_dir).join(id);
    let body = serde_json::to_string_pretty(&audit).map_err(|e| e.to_string())?;
    fs::write(dir.join("audit.json"), body).map_err(|e| e.to_string())
}
