//! User folders for grouping inspections and playbooks.
//! Lives at `<data>/meta/folders.json` so a live crawler cannot clobber it.

use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::BTreeMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

const NAME_MAX: usize = 80;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Folder {
    pub id: String,
    pub name: String,
    pub created_at: String,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct Assignments {
    #[serde(default)]
    pub audits: BTreeMap<String, String>,
    #[serde(default)]
    pub plans: BTreeMap<String, String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Stored {
    #[serde(default = "one")]
    pub version: u32,
    #[serde(default)]
    pub folders: Vec<Folder>,
    #[serde(default)]
    pub assignments: Assignments,
}

fn one() -> u32 {
    1
}

#[derive(Debug, Serialize)]
pub struct Library {
    pub folders: Vec<Folder>,
    pub assignments: Assignments,
}

fn file(data_dir: &Path) -> PathBuf {
    data_dir.join("meta").join("folders.json")
}

fn is_safe_id(id: &str) -> bool {
    !id.is_empty()
        && id
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
}

fn empty() -> Stored {
    Stored {
        version: 1,
        folders: Vec::new(),
        assignments: Assignments::default(),
    }
}

fn load(data_dir: &Path) -> Result<Stored, String> {
    let path = file(data_dir);
    if !path.is_file() {
        return Ok(empty());
    }
    let raw = fs::read_to_string(&path).map_err(|_| "Folder list is unreadable.".to_string())?;
    serde_json::from_str(&raw).map_err(|_| "Folder list is unreadable.".to_string())
}

fn save(data_dir: &Path, data: &Stored) -> Result<(), String> {
    let path = file(data_dir);
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    let body = serde_json::to_string_pretty(data).map_err(|e| e.to_string())?;
    fs::write(path, body).map_err(|e| e.to_string())
}

fn view(data: Stored) -> Library {
    Library {
        folders: data.folders,
        assignments: data.assignments,
    }
}

fn clean_name(name: &str) -> Result<String, String> {
    let next = name.split_whitespace().collect::<Vec<_>>().join(" ");
    if next.is_empty() {
        return Err("Name the folder.".into());
    }
    if next.chars().count() > NAME_MAX {
        return Err("Folder name is too long.".into());
    }
    Ok(next)
}

fn assert_unique(data: &Stored, name: &str, except: Option<&str>) -> Result<(), String> {
    let lower = name.to_ascii_lowercase();
    let taken = data.folders.iter().any(|folder| {
        except != Some(folder.id.as_str()) && folder.name.to_ascii_lowercase() == lower
    });
    if taken {
        Err("A folder with that name already exists.".into())
    } else {
        Ok(())
    }
}

fn now_iso() -> String {
    let secs = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);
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

fn new_id() -> String {
    let n = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    let mix = n.wrapping_mul(0x9E37_79B9_7F4A_7C15_u128);
    format!(
        "{:08x}-{:04x}-4{:03x}-{:04x}-{:012x}",
        (mix >> 96) as u32,
        ((mix >> 80) as u16),
        ((mix >> 64) as u16) & 0x0fff,
        0x8000 | (((mix >> 48) as u16) & 0x3fff),
        mix & 0x0000_ffff_ffff_ffff
    )
}

fn map_for<'a>(data: &'a mut Stored, kind: &str) -> Result<&'a mut BTreeMap<String, String>, String> {
    match kind {
        "audits" => Ok(&mut data.assignments.audits),
        "plans" => Ok(&mut data.assignments.plans),
        _ => Err("Unknown list.".into()),
    }
}

pub fn list(data_dir: &Path) -> Result<Library, String> {
    Ok(view(load(data_dir)?))
}

pub fn create(data_dir: &Path, name: &str) -> Result<Folder, String> {
    let mut data = load(data_dir)?;
    let name = clean_name(name)?;
    assert_unique(&data, &name, None)?;
    let folder = Folder {
        id: new_id(),
        name,
        created_at: now_iso(),
    };
    data.folders.push(folder.clone());
    save(data_dir, &data)?;
    Ok(folder)
}

pub fn rename(data_dir: &Path, id: &str, name: &str) -> Result<Folder, String> {
    if !is_safe_id(id) {
        return Err("Folder not found".into());
    }
    let mut data = load(data_dir)?;
    let name = clean_name(name)?;
    assert_unique(&data, &name, Some(id))?;
    let folder = data
        .folders
        .iter_mut()
        .find(|folder| folder.id == id)
        .ok_or("Folder not found")?;
    folder.name = name;
    let out = folder.clone();
    save(data_dir, &data)?;
    Ok(out)
}

pub fn delete(data_dir: &Path, id: &str) -> Result<(), String> {
    if !is_safe_id(id) {
        return Err("Folder not found".into());
    }
    let mut data = load(data_dir)?;
    let before = data.folders.len();
    data.folders.retain(|folder| folder.id != id);
    if data.folders.len() == before {
        return Err("Folder not found".into());
    }
    data.assignments.audits.retain(|_, folder_id| folder_id != id);
    data.assignments.plans.retain(|_, folder_id| folder_id != id);
    save(data_dir, &data)
}

pub fn assign(
    data_dir: &Path,
    kind: &str,
    item_id: &str,
    folder_id: Option<&str>,
) -> Result<Library, String> {
    if !is_safe_id(item_id) {
        return Err("Item not found".into());
    }
    let mut data = load(data_dir)?;
    if let Some(folder_id) = folder_id {
        if !is_safe_id(folder_id) || !data.folders.iter().any(|folder| folder.id == folder_id) {
            return Err("Folder not found".into());
        }
        map_for(&mut data, kind)?.insert(item_id.to_string(), folder_id.to_string());
    } else {
        map_for(&mut data, kind)?.remove(item_id);
    }
    save(data_dir, &data)?;
    Ok(view(data))
}

pub fn unassign(data_dir: &Path, kind: &str, item_id: &str) {
    let _ = assign(data_dir, kind, item_id, None);
}

pub fn copy_assignment(data_dir: &Path, kind: &str, from_id: &str, to_id: &str) {
    if !is_safe_id(from_id) || !is_safe_id(to_id) {
        return;
    }
    let Ok(mut data) = load(data_dir) else {
        return;
    };
    let folder_id = {
        let Ok(map) = map_for(&mut data, kind) else {
            return;
        };
        map.get(from_id).cloned()
    };
    let Some(folder_id) = folder_id else {
        return;
    };
    if let Ok(map) = map_for(&mut data, kind) {
        map.insert(to_id.to_string(), folder_id);
    }
    let _ = save(data_dir, &data);
}

/// Used by tests and the invoke layer when a Value is easier to hand back.
pub fn list_value(data_dir: &Path) -> Result<Value, String> {
    serde_json::to_value(list(data_dir)?).map_err(|e| e.to_string())
}
