//! Baseline inspections per target+script run key.
//! Lives at `<data>/meta/baselines.json`.

use serde::{Deserialize, Serialize};
use serde_json::Value;
use sha2::{Digest, Sha256};
use std::collections::BTreeMap;
use std::fs;
use std::path::{Path, PathBuf};

#[derive(Debug, Clone, Serialize, Deserialize)]
struct Stored {
    #[serde(default = "one")]
    version: u32,
    #[serde(default)]
    audits: BTreeMap<String, String>,
}

fn one() -> u32 {
    1
}

fn file(data_dir: &Path) -> PathBuf {
    data_dir.join("meta").join("baselines.json")
}

fn load(data_dir: &Path) -> Result<Stored, String> {
    let path = file(data_dir);
    if !path.is_file() {
        return Ok(Stored {
            version: 1,
            audits: BTreeMap::new(),
        });
    }
    let raw = fs::read_to_string(&path).map_err(|_| "Baseline list is unreadable.".to_string())?;
    serde_json::from_str(&raw).map_err(|_| "Baseline list is unreadable.".to_string())
}

fn save(data_dir: &Path, data: &Stored) -> Result<(), String> {
    let path = file(data_dir);
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    fs::write(path, serde_json::to_string_pretty(data).map_err(|e| e.to_string())?)
        .map_err(|e| e.to_string())
}

pub fn set_baseline(data_dir: &Path, run_key: &str, audit_id: &str) -> Result<(), String> {
    let mut data = load(data_dir)?;
    data.audits.insert(run_key.to_string(), audit_id.to_string());
    save(data_dir, &data)
}

pub fn get_baseline(data_dir: &Path, run_key: &str) -> Option<String> {
    load(data_dir)
        .ok()
        .and_then(|data| data.audits.get(run_key).cloned())
}

pub fn audit_run_key(audit: &Value) -> String {
    let url = audit
        .get("targetUrl")
        .and_then(Value::as_str)
        .unwrap_or_default()
        .trim();
    let script = audit
        .get("script")
        .and_then(Value::as_str)
        .unwrap_or_default()
        .trim();
    let body = format!("{url}\n{script}");
    let digest = Sha256::digest(body.as_bytes());
    hex_prefix(&digest, 16)
}

fn hex_prefix(bytes: &[u8], len: usize) -> String {
    bytes
        .iter()
        .map(|byte| format!("{byte:02x}"))
        .collect::<String>()
        .chars()
        .take(len)
        .collect()
}
