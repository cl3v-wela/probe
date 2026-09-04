//! Launches the Node inspection sidecar (`crawler/crawler.cjs`).
//!
//! The sidecar prints the created audit as one JSON line, then keeps crawling
//! and writing progress to disk. We only wait for that first line.

use serde::Deserialize;
use serde_json::Value;
use std::io::{BufRead, BufReader, Read};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StartAuditInput {
    pub source: String,
    pub url: Option<String>,
    pub max_pages: Option<u32>,
    pub interact: Option<bool>,
    pub label: Option<String>,
    pub script: Option<String>,
    pub headed: Option<bool>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DraftStepsInput {
    pub url: String,
    pub goal: String,
    pub api_key: Option<String>,
    pub base_url: Option<String>,
    pub model: Option<String>,
}

pub const NODE_MISSING: &str = "Node.js was not found. Probe's inspector runs on Node.js 18 or newer: install it from nodejs.org, or set PROBE_NODE to the path of the node executable.";

/// Finds a usable `node`. GUI apps on macOS and Linux often start with a
/// minimal PATH, so the usual install locations are checked explicitly.
pub fn find_node() -> Option<PathBuf> {
    if let Some(explicit) = std::env::var_os("PROBE_NODE") {
        let path = PathBuf::from(explicit);
        if path.is_file() {
            return Some(path);
        }
    }

    let exe = if cfg!(windows) { "node.exe" } else { "node" };
    if let Some(paths) = std::env::var_os("PATH") {
        for dir in std::env::split_paths(&paths) {
            let candidate = dir.join(exe);
            if candidate.is_file() {
                return Some(candidate);
            }
        }
    }

    let mut candidates: Vec<PathBuf> = vec![
        "/usr/local/bin/node".into(),
        "/opt/homebrew/bin/node".into(),
        "/usr/bin/node".into(),
        "/snap/bin/node".into(),
        r"C:\Program Files\nodejs\node.exe".into(),
    ];
    if let Some(home) = std::env::var_os("HOME").or_else(|| std::env::var_os("USERPROFILE")) {
        let home = PathBuf::from(home);
        candidates.extend(nvm_nodes(&home.join(".nvm/versions/node")));
        candidates.push(home.join(".volta/bin/node"));
        candidates.push(home.join(".local/share/fnm/aliases/default/bin/node"));
    }
    candidates.into_iter().find(|path| path.is_file())
}

fn nvm_nodes(dir: &Path) -> Vec<PathBuf> {
    let Ok(entries) = std::fs::read_dir(dir) else {
        return Vec::new();
    };
    let mut versions: Vec<PathBuf> = entries.flatten().map(|e| e.path()).collect();
    // Newest version first; nvm directories are named like v20.11.0.
    versions.sort();
    versions.reverse();
    versions
        .into_iter()
        .map(|path| path.join("bin/node"))
        .collect()
}

pub fn start(
    node: &Path,
    crawler_dir: &Path,
    data_dir: &Path,
    target_url: &str,
    input: &StartAuditInput,
) -> Result<Value, String> {
    let script = crawler_dir.join("crawler.cjs");
    if !script.is_file() {
        return Err(format!(
            "The inspection sidecar is missing at {}. Run `npm run crawler:build`.",
            script.display()
        ));
    }

    let mut command = Command::new(node);
    command
        .arg(&script)
        .arg("--url")
        .arg(target_url)
        .arg("--max-pages")
        .arg(input.max_pages.unwrap_or(4).to_string())
        .arg("--interact")
        .arg(if input.interact.unwrap_or(true) { "1" } else { "0" })
        .arg("--headed")
        .arg(if input.headed.unwrap_or(false) { "1" } else { "0" })
        .current_dir(crawler_dir)
        .env("PROBE_DATA_DIR", data_dir)
        .env("PROBE_BROWSER", "auto")
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    if let Some(label) = input.label.as_deref().filter(|l| !l.trim().is_empty()) {
        command.arg("--label").arg(label);
    }
    if let Some(script) = input.script.as_deref().filter(|s| !s.trim().is_empty()) {
        command.arg("--script").arg(script);
    }
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        let headed = input.headed.unwrap_or(false)
            || input
                .script
                .as_deref()
                .is_some_and(|s| {
                    s.lines()
                        .any(|line| line.trim().to_ascii_lowercase() == "pause")
                });
        if !headed {
            command.creation_flags(CREATE_NO_WINDOW);
        }
    }

    let mut child = command
        .spawn()
        .map_err(|e| format!("Could not start the inspection sidecar: {e}"))?;
    let stdout = child.stdout.take().expect("stdout is piped");
    let stderr = child.stderr.take().expect("stderr is piped");

    let mut reader = BufReader::new(stdout);
    let mut first_line = String::new();
    reader
        .read_line(&mut first_line)
        .map_err(|e| format!("Could not read from the inspection sidecar: {e}"))?;

    // Keep draining both pipes so the crawler never blocks on a full buffer.
    std::thread::spawn(move || drain(reader, "crawler"));
    std::thread::spawn(move || drain(BufReader::new(stderr), "crawler!"));
    std::thread::spawn(move || {
        let _ = child.wait();
    });

    if first_line.trim().is_empty() {
        return Err("The inspection sidecar exited before creating the audit. Check that Node.js 18+ and Playwright are installed.".into());
    }
    let value: Value = serde_json::from_str(first_line.trim())
        .map_err(|_| format!("Unexpected output from the inspection sidecar: {}", first_line.trim()))?;
    if let Some(error) = value.get("error").and_then(Value::as_str) {
        return Err(error.to_string());
    }
    Ok(value)
}

pub fn draft_steps(
    node: &Path,
    crawler_dir: &Path,
    input: &DraftStepsInput,
) -> Result<String, String> {
    let script = crawler_dir.join("crawler.cjs");
    if !script.is_file() {
        return Err(format!(
            "The inspection sidecar is missing at {}. Run `npm run crawler:build`.",
            script.display()
        ));
    }

    let mut command = Command::new(node);
    command
        .arg(&script)
        .arg("--draft-steps")
        .arg("--url")
        .arg(&input.url)
        .current_dir(crawler_dir)
        .env("PROBE_BROWSER", "auto")
        .stdin(Stdio::null());
    if input.goal.len() > 4000 {
        command.env("PROBE_AI_GOAL", &input.goal);
    } else {
        command.arg("--goal").arg(&input.goal);
    }
    if let Some(base) = input.base_url.as_deref().filter(|v| !v.trim().is_empty()) {
        command.arg("--ai-base").arg(base);
    }
    if let Some(model) = input.model.as_deref().filter(|v| !v.trim().is_empty()) {
        command.arg("--ai-model").arg(model);
    }
    if let Some(key) = input.api_key.as_deref().filter(|v| !v.trim().is_empty()) {
        command.env("PROBE_AI_KEY", key);
    }
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        command.creation_flags(CREATE_NO_WINDOW);
    }

    let output = command
        .output()
        .map_err(|e| format!("Could not start the inspection sidecar: {e}"))?;
    let stdout = String::from_utf8_lossy(&output.stdout);
    let first_line = stdout.lines().next().unwrap_or("").trim();
    if first_line.is_empty() {
        let stderr = String::from_utf8_lossy(&output.stderr);
        return Err(if stderr.trim().is_empty() {
            "The model did not return a script.".into()
        } else {
            stderr.lines().next().unwrap_or(stderr.trim()).to_string()
        });
    }
    let value: Value = serde_json::from_str(first_line).map_err(|_| {
        format!("Unexpected output from the inspection sidecar: {first_line}")
    })?;
    if let Some(error) = value.get("error").and_then(Value::as_str) {
        return Err(error.to_string());
    }
    value
        .get("script")
        .and_then(Value::as_str)
        .map(str::to_string)
        .ok_or_else(|| "The model did not return a script.".into())
}

fn drain<R: Read>(reader: BufReader<R>, tag: &str) {
    for line in reader.lines().map_while(Result::ok) {
        eprintln!("[{tag}] {line}");
    }
}
