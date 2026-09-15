//! A stable identity for this machine, so a license seat survives reinstalls
//! and cleared browser storage. The raw platform id never leaves the process
//! as-is: the webview hashes it before sending it to the license server.

use serde::Serialize;
use std::path::Path;
use std::process::Command;

#[derive(Serialize)]
pub struct DeviceIdentity {
    /// Platform machine id, or a generated id persisted in the data dir.
    pub id: String,
    /// Hostname, for the "which device is this" line in Settings.
    pub name: String,
}

pub fn identity(data_dir: &Path) -> DeviceIdentity {
    let id = platform_id()
        .filter(|id| id.len() >= 8)
        .unwrap_or_else(|| persisted_id(data_dir));
    DeviceIdentity {
        id,
        name: hostname(),
    }
}

#[cfg(target_os = "windows")]
fn platform_id() -> Option<String> {
    use std::os::windows::process::CommandExt;
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;
    let output = Command::new("reg")
        .args([
            "query",
            r"HKLM\SOFTWARE\Microsoft\Cryptography",
            "/v",
            "MachineGuid",
        ])
        .creation_flags(CREATE_NO_WINDOW)
        .output()
        .ok()?;
    let text = String::from_utf8_lossy(&output.stdout);
    // "    MachineGuid    REG_SZ    xxxxxxxx-xxxx-..."
    text.lines()
        .find(|line| line.contains("MachineGuid"))
        .and_then(|line| line.split_whitespace().last())
        .map(str::to_string)
}

#[cfg(target_os = "macos")]
fn platform_id() -> Option<String> {
    let output = Command::new("ioreg")
        .args(["-rd1", "-c", "IOPlatformExpertDevice"])
        .output()
        .ok()?;
    let text = String::from_utf8_lossy(&output.stdout);
    text.lines()
        .find(|line| line.contains("IOPlatformUUID"))
        .and_then(|line| line.split('"').nth(3))
        .map(str::to_string)
}

#[cfg(all(not(target_os = "windows"), not(target_os = "macos")))]
fn platform_id() -> Option<String> {
    ["/etc/machine-id", "/var/lib/dbus/machine-id"]
        .iter()
        .find_map(|path| std::fs::read_to_string(path).ok())
        .map(|id| id.trim().to_string())
        .filter(|id| !id.is_empty())
}

/// Fallback when the platform gives nothing: a random id written once next
/// to the audits, reused for as long as the data dir survives.
fn persisted_id(data_dir: &Path) -> String {
    let file = data_dir.join("device.id");
    if let Ok(existing) = std::fs::read_to_string(&file) {
        let trimmed = existing.trim();
        if trimmed.len() >= 8 {
            return trimmed.to_string();
        }
    }
    let fresh = random_id();
    let _ = std::fs::write(&file, &fresh);
    fresh
}

fn random_id() -> String {
    use std::collections::hash_map::RandomState;
    use std::hash::{BuildHasher, Hasher};
    let mut out = String::new();
    for _ in 0..4 {
        let mut hasher = RandomState::new().build_hasher();
        hasher.write_u128(std::time::UNIX_EPOCH.elapsed().map(|d| d.as_nanos()).unwrap_or(0));
        out.push_str(&format!("{:016x}", hasher.finish()));
    }
    out
}

fn hostname() -> String {
    std::env::var("COMPUTERNAME")
        .or_else(|_| std::env::var("HOSTNAME"))
        .ok()
        .filter(|name| !name.trim().is_empty())
        .or_else(|| {
            Command::new("hostname")
                .output()
                .ok()
                .map(|out| String::from_utf8_lossy(&out.stdout).trim().to_string())
                .filter(|name| !name.is_empty())
        })
        .unwrap_or_else(|| "This device".to_string())
}
