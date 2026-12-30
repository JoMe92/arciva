//! The names of the files in folders, remembered for as long as the folders stay the same.
//!
//! A list of photos needs those of thousands of folders, again each time it is opened.
//! Asking whether a folder has changed takes a quarter of the time of reading it.

use std::collections::{HashMap, HashSet};
use std::ffi::{OsStr, OsString};
use std::fs::Metadata;
use std::sync::{Arc, LazyLock, RwLock};
use std::time::{Duration, SystemTime};

pub type Names = Arc<[OsString]>;

/// Some file systems only note every other second when a folder has changed. Until then,
/// another change could look like the last one.
const SETTLED: Duration = Duration::from_secs(10);
/// More are not remembered, which would need about 200 bytes for each.
const MOST_FOLDERS: usize = 50_000;

/// Another one means that files came or went.
type State = (u64, i64, i64);

#[derive(Default)]
struct Known {
    folders: HashMap<OsString, (State, Names)>,
    /// Most folders have files with the same names, so these are kept only once.
    names: HashSet<Names>,
}

static KNOWN: LazyLock<RwLock<Known>> = LazyLock::new(Default::default);

#[cfg(unix)]
fn state(folder: &Metadata) -> Option<State> {
    use std::os::unix::fs::MetadataExt;
    Some((folder.ino(), folder.mtime(), folder.mtime_nsec()))
}

/// Other systems may note a change later than it happens.
#[cfg(not(unix))]
fn state(_: &Metadata) -> Option<State> {
    None
}

fn read(folder: &OsStr) -> Vec<OsString> {
    let files = std::fs::read_dir(folder).into_iter().flatten();
    let mut names: Vec<_> = files.filter_map(|f| Some(f.ok()?.file_name())).collect();
    names.sort_unstable();
    names
}

/// The names of the files in a folder. There are none if the folder is missing.
pub fn names(folder: OsString) -> Names {
    // Without a reliable state there can be no cache hit. Asking for metadata
    // would add one filesystem request per photo, even on a network drive.
    if !cfg!(unix) {
        return read(&folder).into();
    }
    // Before the folder is read: what changes in between leads to another state.
    let now = SystemTime::now();
    let Ok(metadata) = std::fs::metadata(&folder) else {
        return Names::default();
    };
    let settled = metadata
        .modified()
        .ok()
        .and_then(|changed| now.duration_since(changed).ok())
        .is_some_and(|age| age > SETTLED);
    let Some(state) = state(&metadata).filter(|_| settled) else {
        return read(&folder).into();
    };
    // Nothing behind the lock can be left half done, so a panic elsewhere does no harm.
    let known = KNOWN.read().unwrap_or_else(|e| e.into_inner());
    if let Some((_, names)) = known.folders.get(&folder).filter(|(s, _)| *s == state) {
        return names.clone();
    }
    drop(known);

    let names = read(&folder);
    let mut known = KNOWN.write().unwrap_or_else(|e| e.into_inner());
    if known.folders.len() >= MOST_FOLDERS {
        *known = Known::default();
    }
    let names = match known.names.get(names.as_slice()) {
        Some(same) => same.clone(),
        None => {
            let names = Names::from(names);
            known.names.insert(names.clone());
            names
        }
    };
    known.folders.insert(folder, (state, names.clone()));
    names
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;
    #[cfg(unix)]
    use std::fs::File;
    #[cfg(unix)]
    use std::path::Path;

    #[test]
    fn new_and_missing_folders() {
        let folder = std::env::temp_dir().join(format!("arciva-new-{}", std::process::id()));
        fs::create_dir(&folder).unwrap();
        let found = || names(folder.as_os_str().to_owned()).to_vec();
        assert!(found().is_empty());
        fs::write(folder.join("grid.jpg"), "").unwrap();
        assert_eq!(found(), ["grid.jpg"]);
        fs::remove_dir_all(&folder).unwrap();
        assert!(found().is_empty());
    }

    #[cfg(unix)]
    fn set_age(folder: &Path, seconds: u64) {
        let time = SystemTime::now() - Duration::from_secs(seconds);
        File::open(folder).unwrap().set_modified(time).unwrap();
    }

    #[cfg(unix)]
    #[test]
    fn changes_are_seen_at_once() {
        let root = std::env::temp_dir().join(format!("arciva-folders-{}", std::process::id()));
        let folder = root.join("a");
        fs::create_dir_all(&folder).unwrap();
        let path = folder.as_os_str();
        let is_known = || KNOWN.read().unwrap().folders.contains_key(path);
        let found = || names(path.to_owned()).to_vec();

        // It may change again within the same moment.
        assert!(found().is_empty());
        assert!(!is_known());
        fs::write(folder.join("2.jpg"), "").unwrap();
        assert_eq!(found(), ["2.jpg"]);

        set_age(&folder, 3600);
        assert_eq!(found(), ["2.jpg"]);
        assert!(is_known());
        assert_eq!(found(), ["2.jpg"]);
        fs::write(folder.join("1.jpg"), "").unwrap();
        assert_eq!(found(), ["1.jpg", "2.jpg"]);

        set_age(&folder, 1800);
        assert_eq!(found().len(), 2);
        fs::remove_file(folder.join("2.jpg")).unwrap();
        assert_eq!(found(), ["1.jpg"]);

        fs::remove_dir_all(&root).unwrap();
        assert!(found().is_empty());
    }
}
