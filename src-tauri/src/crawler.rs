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
    pub description: Option<String>,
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

/// A separate Chromium window is opt-in; scripted runs, pauses included,
/// stream into the app's live panel instead.
fn headed_run(input: &StartAuditInput) -> bool {
    input.headed.unwrap_or(false)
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
    command.arg(&script);
    if input.source == "app" || target_url.starts_with("app:") {
        command.arg("--app").arg(target_url);
    } else {
        command.arg("--url").arg(target_url);
    }
    command
        .arg("--max-pages")
        .arg(input.max_pages.unwrap_or(4).to_string())
        .arg("--interact")
        .arg(if input.interact.unwrap_or(true) { "1" } else { "0" })
        .arg("--headed")
        .arg(if headed_run(input) { "1" } else { "0" })
        .current_dir(crawler_dir)
        .env("PROBE_DATA_DIR", data_dir)
        .env("PROBE_BROWSER", "auto")
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    if let Some(label) = input.label.as_deref().filter(|l| !l.trim().is_empty()) {
        command.arg("--label").arg(label);
    }
    if let Some(description) = input
        .description
        .as_deref()
        .filter(|text| !text.trim().is_empty())
    {
        command.arg("--description").arg(description);
    }
    if let Some(script) = input.script.as_deref().filter(|s| !s.trim().is_empty()) {
        command.arg("--script").arg(script);
    }
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        if !headed_run(input) {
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

    if first_line.trim().is_empty() {
        // The sidecar died before it could print anything: show its stderr,
        // which is the only place the real reason (a missing module, a bad
        // path) ever appears.
        let mut text = String::new();
        let _ = BufReader::new(stderr).read_to_string(&mut text);
        let _ = child.wait();
        let reason = text
            .lines()
            .map(str::trim)
            .find(|line| line.starts_with("Error") || line.contains("Error:"))
            .or_else(|| text.lines().map(str::trim).find(|line| !line.is_empty()))
            .unwrap_or("no output");
        return Err(format!(
            "The inspection sidecar exited before creating the audit ({reason}). Check that Node.js 18+ is installed; the sidecar is {}.",
            script.display()
        ));
    }

    // Keep draining both pipes so the crawler never blocks on a full buffer.
    std::thread::spawn(move || drain(reader, "crawler"));
    std::thread::spawn(move || drain(BufReader::new(stderr), "crawler!"));
    std::thread::spawn(move || {
        let _ = child.wait();
    });
    let value: Value = serde_json::from_str(first_line.trim())
        .map_err(|_| format!("Unexpected output from the inspection sidecar: {}", first_line.trim()))?;
    if let Some(error) = value.get("error").and_then(Value::as_str) {
        return Err(error.to_string());
    }
    Ok(value)
}

/// Runs the drafter. The sidecar prints `{ "phase": … }` lines while it works
/// and then one `{ "script": … }` or `{ "error": … }`; each phase is handed to
/// `on_phase` as it arrives so the UI can show what is happening.
pub fn draft_steps(
    node: &Path,
    crawler_dir: &Path,
    input: &DraftStepsInput,
    on_phase: &dyn Fn(Value),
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

    let mut child = command
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| format!("Could not start the inspection sidecar: {e}"))?;
    let stdout = child.stdout.take().expect("stdout is piped");
    let stderr = child.stderr.take().expect("stderr is piped");
    // Collect stderr on the side so a crash still yields a readable message.
    let stderr_task = std::thread::spawn(move || {
        let mut text = String::new();
        let _ = BufReader::new(stderr).read_to_string(&mut text);
        text
    });

    let mut outcome: Option<Result<String, String>> = None;
    for line in BufReader::new(stdout).lines().map_while(Result::ok) {
        let line = line.trim();
        if line.is_empty() {
            continue;
        }
        let Ok(value) = serde_json::from_str::<Value>(line) else {
            continue;
        };
        if let Some(phase) = value.get("phase") {
            on_phase(phase.clone());
            continue;
        }
        if let Some(error) = value.get("error").and_then(Value::as_str) {
            outcome = Some(Err(error.to_string()));
            break;
        }
        if let Some(script) = value.get("script").and_then(Value::as_str) {
            outcome = Some(Ok(script.to_string()));
            break;
        }
    }
    let _ = child.wait();
    let stderr_text = stderr_task.join().unwrap_or_default();

    outcome.unwrap_or_else(|| {
        Err(if stderr_text.trim().is_empty() {
            "The model did not return a script.".into()
        } else {
            stderr_text
                .lines()
                .next()
                .unwrap_or(stderr_text.trim())
                .to_string()
        })
    })
}

fn drain<R: Read>(reader: BufReader<R>, tag: &str) {
    for line in reader.lines().map_while(Result::ok) {
        eprintln!("[{tag}] {line}");
    }
}
