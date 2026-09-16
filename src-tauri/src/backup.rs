//! Backup and restore of everything Probe stores: inspections (reports and
//! screenshots), favorites, and plans, as one zip file the user can carry to
//! another machine.
//!
//! Layout inside the archive mirrors the data dir:
//!   probe-backup.json      manifest: format version, when, counts
//!   audits/<id>/...        one folder per inspection
//!   plans/<id>.json        plans
//!   meta/folders.json      user folders and assignments
//!
//! Restore replaces the local data: the archive is unpacked next to the live
//! folders first and swapped in only once it has fully extracted, so a bad or
//! interrupted file cannot leave the data dir half-written.

use serde::Serialize;
use serde_json::{json, Value};
use std::fs::{self, File};
use std::io::{self, BufReader, BufWriter, Read, Write};
use std::path::{Component, Path, PathBuf};
use zip::write::SimpleFileOptions;
use zip::{CompressionMethod, ZipArchive, ZipWriter};

use crate::store;

pub const MANIFEST: &str = "probe-backup.json";
const FORMAT: u32 = 1;
const ROOTS: [&str; 3] = ["audits", "plans", "meta"];
/// Per-run transient markers; meaningless on another machine.
const SKIP_FILES: [&str; 3] = ["heartbeat", "stop", "continue"];

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Summary {
    pub audits: usize,
    pub plans: usize,
    pub files: usize,
    pub bytes: u64,
    pub path: String,
}

pub fn any_live(data_dir: &Path) -> bool {
    store::list_audits(data_dir).iter().any(|audit| {
        matches!(
            audit.get("status").and_then(Value::as_str),
            Some("queued") | Some("running") | Some("waiting")
        )
    })
}

pub fn backup(data_dir: &Path, target: &Path, app_version: &str) -> Result<Summary, String> {
    if any_live(data_dir) {
        return Err("An inspection is still running. Wait for it to finish or stop it, then back up.".into());
    }
    let file = File::create(target)
        .map_err(|e| format!("Could not create {}: {e}", target.display()))?;
    let mut zip = ZipWriter::new(BufWriter::new(file));
    let options = SimpleFileOptions::default()
        .compression_method(CompressionMethod::Deflated)
        .large_file(true);

    let mut files = 0usize;
    let mut audits = 0usize;
    let mut plans = 0usize;
    for root in ROOTS {
        let dir = data_dir.join(root);
        if !dir.is_dir() {
            continue;
        }
        for entry in fs::read_dir(&dir).map_err(|e| e.to_string())?.flatten() {
            let path = entry.path();
            if path.is_dir() {
                if root == "audits" && path.join("audit.json").is_file() {
                    audits += 1;
                }
            } else if root == "plans" && path.extension().is_some_and(|ext| ext == "json") {
                plans += 1;
            }
        }
        add_dir(&mut zip, &dir, Path::new(root), options, &mut files)
            .map_err(|e| format!("Could not add {root}: {e}"))?;
    }

    let manifest = json!({
        "format": FORMAT,
        "app": "probe",
        "appVersion": app_version,
        "createdAt": chrono_like_now(),
        "audits": audits,
        "plans": plans,
    });
    zip.start_file(MANIFEST, options).map_err(|e| e.to_string())?;
    zip.write_all(manifest.to_string().as_bytes())
        .map_err(|e| e.to_string())?;
    let writer = zip.finish().map_err(|e| e.to_string())?;
    let file = writer
        .into_inner()
        .map_err(|e| format!("Could not finish {}: {e}", target.display()))?;
    file.sync_all()
        .map_err(|e| format!("Could not finish {}: {e}", target.display()))?;

    let bytes = fs::metadata(target).map(|m| m.len()).unwrap_or(0);
    Ok(Summary {
        audits,
        plans,
        files,
        bytes,
        path: target.display().to_string(),
    })
}

fn add_dir(
    zip: &mut ZipWriter<BufWriter<File>>,
    dir: &Path,
    prefix: &Path,
    options: SimpleFileOptions,
    files: &mut usize,
) -> io::Result<()> {
    for entry in fs::read_dir(dir)?.flatten() {
        let path = entry.path();
        let name = entry.file_name();
        let rel = prefix.join(&name);
        if path.is_dir() {
            add_dir(zip, &path, &rel, options, files)?;
        } else if path.is_file() {
            if SKIP_FILES.iter().any(|skip| name == *skip) {
                continue;
            }
            // Zip entries always use forward slashes.
            let entry_name = rel
                .components()
                .map(|c| c.as_os_str().to_string_lossy())
                .collect::<Vec<_>>()
                .join("/");
            zip.start_file(entry_name, options)?;
            let mut source = File::open(&path)?;
            io::copy(&mut source, zip)?;
            *files += 1;
        }
    }
    Ok(())
}

pub fn clear(data_dir: &Path) -> Result<Summary, String> {
    if any_live(data_dir) {
        return Err("An inspection is still running. Wait for it to finish or stop it, then clear.".into());
    }
    let audits_dir = data_dir.join("audits");
    let plans_dir = data_dir.join("plans");
    let audits = count(&audits_dir, |p| p.is_dir() && p.join("audit.json").is_file());
    let plans = count(&plans_dir, |p| p.extension().is_some_and(|ext| ext == "json"));
    for name in [
        "audits",
        "plans",
        "meta",
        "restore.tmp",
        "audits.old",
        "plans.old",
        "meta.old",
    ] {
        let path = data_dir.join(name);
        if path.exists() {
            fs::remove_dir_all(&path)
                .map_err(|e| format!("Could not remove {}: {e}", path.display()))?;
        }
    }
    fs::create_dir_all(&audits_dir).map_err(|e| e.to_string())?;
    fs::create_dir_all(&plans_dir).map_err(|e| e.to_string())?;
    Ok(Summary {
        audits,
        plans,
        files: 0,
        bytes: 0,
        path: String::new(),
    })
}

pub fn restore(data_dir: &Path, source: &Path) -> Result<Summary, String> {
    if any_live(data_dir) {
        return Err("An inspection is still running. Wait for it to finish or stop it, then restore.".into());
    }
    let file = File::open(source)
        .map_err(|e| format!("Could not open {}: {e}", source.display()))?;
    let mut zip = ZipArchive::new(BufReader::new(file))
        .map_err(|_| "This is not a zip file.".to_string())?;

    // Refuse anything that is not a Probe backup before touching the disk.
    let manifest: Value = {
        let mut entry = zip
            .by_name(MANIFEST)
            .map_err(|_| "This zip is not a Probe backup (no probe-backup.json inside).".to_string())?;
        let mut text = String::new();
        entry.read_to_string(&mut text).map_err(|e| e.to_string())?;
        serde_json::from_str(&text).map_err(|_| "The backup manifest is unreadable.".to_string())?
    };
    let format = manifest.get("format").and_then(Value::as_u64).unwrap_or(0);
    if format == 0 || format > FORMAT as u64 {
        return Err(format!(
            "This backup was made by a newer Probe (format {format}). Update Probe, then restore."
        ));
    }

    // Unpack beside the live folders, then swap.
    let staging = data_dir.join("restore.tmp");
    let _ = fs::remove_dir_all(&staging);
    fs::create_dir_all(&staging).map_err(|e| e.to_string())?;
    let result = unpack(&mut zip, &staging);
    if let Err(error) = result {
        let _ = fs::remove_dir_all(&staging);
        return Err(error);
    }
    let files = result.unwrap_or(0);

    let mut audits = 0usize;
    let mut plans = 0usize;
    for root in ROOTS {
        let live = data_dir.join(root);
        let old = data_dir.join(format!("{root}.old"));
        let fresh = staging.join(root);
        let _ = fs::remove_dir_all(&old);
        if live.exists() {
            fs::rename(&live, &old)
                .map_err(|e| format!("Could not set aside the current {root}: {e}"))?;
        }
        if fresh.exists() {
            if let Err(error) = fs::rename(&fresh, &live) {
                // Put the old data back so nothing is lost.
                let _ = fs::rename(&old, &live);
                let _ = fs::remove_dir_all(&staging);
                return Err(format!("Could not move the restored {root} into place: {error}"));
            }
        } else {
            let _ = fs::create_dir_all(&live);
        }
        let _ = fs::remove_dir_all(&old);
        if root == "audits" {
            audits = count(&live, |p| p.is_dir() && p.join("audit.json").is_file());
        } else if root == "plans" {
            plans = count(&live, |p| p.extension().is_some_and(|ext| ext == "json"));
        }
    }
    let _ = fs::remove_dir_all(&staging);

    Ok(Summary {
        audits,
        plans,
        files,
        bytes: fs::metadata(source).map(|m| m.len()).unwrap_or(0),
        path: source.display().to_string(),
    })
}

fn unpack(zip: &mut ZipArchive<BufReader<File>>, staging: &Path) -> Result<usize, String> {
    let mut files = 0usize;
    for index in 0..zip.len() {
        let mut entry = zip.by_index(index).map_err(|e| e.to_string())?;
        let name = entry.name().to_string();
        if name == MANIFEST || entry.is_dir() {
            continue;
        }
        let rel = safe_relative(&name)
            .ok_or_else(|| format!("The backup contains an unsafe path: {name}"))?;
        let root = rel
            .components()
            .next()
            .map(|c| c.as_os_str().to_string_lossy().into_owned())
            .unwrap_or_default();
        if !ROOTS.contains(&root.as_str()) {
            continue; // Not ours; ignore rather than fail.
        }
        let target = staging.join(&rel);
        if let Some(parent) = target.parent() {
            fs::create_dir_all(parent).map_err(|e| e.to_string())?;
        }
        let mut out = File::create(&target)
            .map_err(|e| format!("Could not write {}: {e}", rel.display()))?;
        io::copy(&mut entry, &mut out).map_err(|e| e.to_string())?;
        files += 1;
    }
    Ok(files)
}

/// A zip entry name as a relative path with no traversal, no absolute parts,
/// and no drive prefixes. None when it cannot be trusted.
fn safe_relative(name: &str) -> Option<PathBuf> {
    let path = Path::new(name);
    let mut out = PathBuf::new();
    for component in path.components() {
        match component {
            Component::Normal(part) => {
                let text = part.to_string_lossy();
                if text.contains(':') || text.contains('\\') {
                    return None;
                }
                out.push(part);
            }
            Component::CurDir => {}
            _ => return None,
        }
    }
    if out.as_os_str().is_empty() {
        None
    } else {
        Some(out)
    }
}

fn count(dir: &Path, keep: impl Fn(&Path) -> bool) -> usize {
    fs::read_dir(dir)
        .map(|entries| entries.flatten().filter(|e| keep(&e.path())).count())
        .unwrap_or(0)
}

/// ISO-8601 UTC timestamp without pulling in a date crate.
fn chrono_like_now() -> String {
    let secs = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);
    // Civil-from-days (Howard Hinnant), good for any date we will see.
    let days = (secs / 86_400) as i64;
    let rem = secs % 86_400;
    let z = days + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z.rem_euclid(146_097);
    let yoe = (doe - doe / 1_460 + doe / 36_524 - doe / 146_096) / 365;
    let y = yoe + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    let y = if m <= 2 { y + 1 } else { y };
    format!(
        "{y:04}-{m:02}-{d:02}T{:02}:{:02}:{:02}Z",
        rem / 3600,
        (rem % 3600) / 60,
        rem % 60
    )
}
