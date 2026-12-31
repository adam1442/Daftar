//! Platform-independent part of the self-updater: URLs, download, checksum, zip extraction and the
//! file swap. It does not depend on Tauri, so it can be tested on any host.
//!
//! The webview only ever passes a version number; every URL is built here.

use std::{
    fs::{self, File},
    io::{self, Read, Write},
    path::{Path, PathBuf},
    time::Duration,
};

use sha2::{Digest, Sha256};

const RELEASE_BASE: &str = "https://github.com/adam1442/Daftar/releases/download";
const ALLOWED_HOSTS: &[&str] = &[
    "github.com",
    "objects.githubusercontent.com",
    "release-assets.githubusercontent.com",
    "github-releases.githubusercontent.com",
];
pub const CHECKSUMS_NAME: &str = "SHA256SUMS.txt";
pub const EXE_NAME: &str = "Daftar.exe";
/// The only files an update may write. `data/` and `portable.flag` are deliberately not here.
pub const APP_FILES: &[&str] = &[
    "README.txt",
    "Install-WebView2-Runtime.exe",
    "WebView2Loader.dll",
    EXE_NAME, // last: nothing else can fail after the executable has been swapped
];
pub const MAX_PACKAGE_BYTES: u64 = 300 * 1024 * 1024;
const MAX_CHECKSUMS_BYTES: u64 = 64 * 1024;
const MAX_FILE_BYTES: u64 = 200 * 1024 * 1024;
const MAX_REDIRECTS: usize = 5;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum UpdateError {
    Network,
    NotFound,
    Checksum,
    InvalidPackage,
    NotPortable,
    Permission,
    Busy,
    Unsupported,
    Apply,
    Install,
}

impl UpdateError {
    /// Must match `UPDATE_ERRORS` in `src/platform/types.ts`.
    pub fn code(self) -> &'static str {
        match self {
            Self::Network => "network",
            Self::NotFound => "not-found",
            Self::Checksum => "checksum",
            Self::InvalidPackage => "invalid-package",
            Self::NotPortable => "not-portable",
            Self::Permission => "permission",
            Self::Busy => "busy",
            Self::Unsupported => "unsupported",
            Self::Apply => "apply",
            Self::Install => "install",
        }
    }
}

pub fn parse_version(text: &str) -> Option<[u32; 3]> {
    let mut parts = text.split('.');
    let mut out = [0; 3];
    for slot in &mut out {
        let part = parts.next()?;
        if part.is_empty() || !part.bytes().all(|b| b.is_ascii_digit()) {
            return None;
        }
        *slot = part.parse().ok()?;
    }
    parts.next().is_none().then_some(out)
}

/// Downgrades and re-installs are refused.
pub fn is_newer(candidate: &str, current: &str) -> bool {
    matches!((parse_version(candidate), parse_version(current)), (Some(a), Some(b)) if a > b)
}

pub fn windows_package(version: &str) -> String {
    format!("Daftar-{version}-win-x64-portable.zip")
}

pub fn android_package(version: &str) -> String {
    format!("Daftar-{version}-android-universal.apk")
}

pub fn asset_url(version: &str, name: &str) -> String {
    format!("{RELEASE_BASE}/v{version}/{name}")
}

/// HTTPS on a GitHub host, without credentials or a custom port.
pub fn is_allowed_url(url: &str) -> bool {
    let Some(rest) = url.strip_prefix("https://") else {
        return false;
    };
    let authority = rest.split(['/', '?', '#']).next().unwrap_or("");
    ALLOWED_HOSTS.contains(&authority)
}

/// Opens a release file, following redirects by hand so that every hop is checked.
fn open(url: &str) -> Result<(impl Read, Option<u64>), UpdateError> {
    let agent: ureq::Agent = ureq::Agent::config_builder()
        .https_only(true)
        .max_redirects(0)
        .max_redirects_will_error(false)
        .http_status_as_error(false)
        .timeout_connect(Some(Duration::from_secs(20)))
        .timeout_recv_response(Some(Duration::from_secs(30)))
        // Upper bound for one whole file, so that a stalled connection cannot hang forever.
        .timeout_recv_body(Some(Duration::from_secs(30 * 60)))
        .build()
        .into();
    let mut url = url.to_owned();
    for _ in 0..=MAX_REDIRECTS {
        if !is_allowed_url(&url) {
            return Err(UpdateError::Network);
        }
        let response = agent
            .get(&url)
            .header("User-Agent", "Daftar-updater")
            .call()
            .map_err(|_| UpdateError::Network)?;
        let status = response.status().as_u16();
        let header = |name: &str| {
            response
                .headers()
                .get(name)
                .and_then(|value| value.to_str().ok())
                .map(str::to_owned)
        };
        match status {
            200 => {
                let length = header("content-length").and_then(|v| v.parse().ok());
                return Ok((response.into_body().into_reader(), length));
            }
            301 | 302 | 303 | 307 | 308 => url = header("location").ok_or(UpdateError::Network)?,
            404 => return Err(UpdateError::NotFound),
            _ => return Err(UpdateError::Network),
        }
    }
    Err(UpdateError::Network)
}

fn hex(bytes: &[u8]) -> String {
    bytes.iter().map(|b| format!("{b:02x}")).collect()
}

fn disk_error(error: io::Error) -> UpdateError {
    match error.kind() {
        io::ErrorKind::PermissionDenied | io::ErrorKind::StorageFull => UpdateError::Permission,
        _ => UpdateError::Apply,
    }
}

/// Streams `reader` into `writer` and returns the SHA-256 of what was written.
fn copy_hashing(
    mut reader: impl Read,
    mut writer: impl Write,
    max: u64,
    mut progress: impl FnMut(u64),
) -> Result<String, UpdateError> {
    let mut hasher = Sha256::new();
    let mut buffer = vec![0_u8; 64 * 1024];
    let mut done = 0_u64;
    loop {
        let read = match reader.read(&mut buffer) {
            Ok(0) => break,
            Ok(read) => read,
            Err(error) if error.kind() == io::ErrorKind::Interrupted => continue,
            Err(_) => return Err(UpdateError::Network),
        };
        done += read as u64;
        if done > max {
            return Err(UpdateError::InvalidPackage);
        }
        hasher.update(&buffer[..read]);
        writer.write_all(&buffer[..read]).map_err(disk_error)?;
        progress(done);
    }
    writer.flush().map_err(disk_error)?;
    Ok(hex(&hasher.finalize()))
}

pub fn file_sha256(path: &Path) -> Result<String, UpdateError> {
    let file = File::open(path).map_err(disk_error)?;
    copy_hashing(file, io::sink(), MAX_PACKAGE_BYTES, |_| {})
}

/// Reads `<hex>  <name>` lines (sha256sum format). Conflicting entries count as none.
pub fn expected_hash(sums: &str, name: &str) -> Option<String> {
    let mut found: Option<String> = None;
    for line in sums.trim_start_matches('\u{feff}').lines() {
        let mut parts = line.split_whitespace();
        let (Some(hash), Some(file), None) = (parts.next(), parts.next(), parts.next()) else {
            continue;
        };
        if file.trim_start_matches('*') != name {
            continue;
        }
        if hash.len() != 64 || !hash.bytes().all(|b| b.is_ascii_hexdigit()) {
            return None;
        }
        let hash = hash.to_ascii_lowercase();
        if found.as_ref().is_some_and(|other| *other != hash) {
            return None;
        }
        found = Some(hash);
    }
    found
}

/// Downloads `name` of release `version` into `dir` and verifies it against `SHA256SUMS.txt`.
/// Returns the file and its hash. A file that fails verification is deleted.
pub fn download_verified(
    version: &str,
    name: &str,
    dir: &Path,
    mut progress: impl FnMut(u64, u64),
) -> Result<(PathBuf, String), UpdateError> {
    let (reader, _) = open(&asset_url(version, CHECKSUMS_NAME))?;
    let mut sums = String::new();
    reader
        .take(MAX_CHECKSUMS_BYTES)
        .read_to_string(&mut sums)
        .map_err(|_| UpdateError::Network)?;
    let expected = expected_hash(&sums, name).ok_or(UpdateError::Checksum)?;

    let (reader, length) = open(&asset_url(version, name))?;
    fs::create_dir_all(dir).map_err(disk_error)?;
    let target = dir.join(name);
    let file = File::create(&target).map_err(disk_error)?;
    let total = length.unwrap_or(0);
    let mut reported = 0;
    let result = copy_hashing(reader, file, MAX_PACKAGE_BYTES, |done| {
        // Not one message per chunk: about every half megabyte is plenty for a progress bar.
        if done - reported >= 512 * 1024 || done == total {
            reported = done;
            progress(done, total);
        }
    });
    match result {
        Ok(actual) if actual == expected => Ok((target, actual)),
        other => {
            let _ = fs::remove_file(&target);
            Err(other.err().unwrap_or(UpdateError::Checksum))
        }
    }
}

/// Splits a zip entry name into components, or `None` if it could escape the target folder.
pub fn safe_components(name: &str) -> Option<Vec<String>> {
    // Windows PowerShell 5 writes backslashes as separators.
    let normal = name.replace('\\', "/");
    let trimmed = normal.strip_suffix('/').unwrap_or(&normal);
    trimmed
        .split('/')
        .map(|part| {
            let bad = part.is_empty() || part.ends_with(['.', ' ']) || part.contains([':', '\0']);
            (!bad).then(|| part.to_owned())
        })
        .collect()
}

/// Extracts the application files (and nothing else) into `staging`. The files may sit at the root of
/// the zip or inside one top-level folder. Any unsafe entry rejects the whole package.
pub fn extract_app_files(zip: &Path, staging: &Path) -> Result<Vec<&'static str>, UpdateError> {
    const BAD: UpdateError = UpdateError::InvalidPackage;
    let mut archive =
        zip::ZipArchive::new(File::open(zip).map_err(disk_error)?).map_err(|_| BAD)?;
    let mut entries = Vec::new();
    for index in 0..archive.len() {
        let entry = archive.by_index(index).map_err(|_| BAD)?;
        let name = entry.name().map_err(|_| BAD)?;
        let parts = safe_components(&name).ok_or(BAD)?;
        if entry
            .unix_mode()
            .is_some_and(|mode| mode & 0o170_000 == 0o120_000)
        {
            return Err(BAD); // symbolic link
        }
        if !entry.is_dir() && !name.ends_with('\\') {
            entries.push((index, parts));
        }
    }
    let mut roots = entries
        .iter()
        .filter_map(|(_, parts)| match parts.as_slice() {
            [name] if name == EXE_NAME => Some(Vec::new()),
            [dir, name] if name == EXE_NAME => Some(vec![dir.clone()]),
            _ => None,
        });
    let root = roots.next().ok_or(BAD)?;
    if roots.next().is_some() {
        return Err(BAD);
    }

    fs::create_dir_all(staging).map_err(disk_error)?;
    let mut extracted = Vec::new();
    for &wanted in APP_FILES {
        let mut matches = entries.iter().filter(|(_, parts)| {
            parts.len() == root.len() + 1
                && parts.starts_with(&root)
                && parts.last().is_some_and(|name| name == wanted)
        });
        let Some((index, _)) = matches.next() else {
            continue;
        };
        if matches.next().is_some() {
            return Err(BAD);
        }
        let entry = archive.by_index(*index).map_err(|_| BAD)?;
        let target = staging.join(wanted);
        let mut file = File::create(&target).map_err(disk_error)?;
        let written = io::copy(&mut entry.take(MAX_FILE_BYTES + 1), &mut file).map_err(|_| BAD)?;
        if written > MAX_FILE_BYTES {
            return Err(BAD);
        }
        file.sync_all().map_err(disk_error)?;
        extracted.push(wanted);
    }
    let mut magic = [0_u8; 2];
    File::open(staging.join(EXE_NAME))
        .and_then(|mut file| file.read_exact(&mut magic))
        .map_err(|_| BAD)?;
    if &magic != b"MZ" {
        return Err(BAD);
    }
    Ok(extracted)
}

fn old_path(target: &Path) -> PathBuf {
    let mut name = target.as_os_str().to_owned();
    name.push(".old");
    PathBuf::from(name)
}

/// Files already swapped, so that they can be put back.
#[derive(Debug)]
pub struct Swapped(Vec<(PathBuf, bool)>);

impl Swapped {
    pub fn rollback(&self) {
        for (target, existed) in self.0.iter().rev() {
            let _ = fs::remove_file(target);
            if *existed {
                let _ = fs::rename(old_path(target), target);
            }
        }
    }
}

/// Moves the staged files into `app_dir`; replaced files are renamed to `*.old` (Windows allows that
/// for a running executable). The new executable takes the current one's name, even if the user
/// renamed it. On any failure everything is restored.
pub fn swap_files(
    staging: &Path,
    app_dir: &Path,
    exe_name: &std::ffi::OsStr,
    files: &[&str],
) -> Result<Swapped, UpdateError> {
    let mut done = Swapped(Vec::new());
    for &file in files {
        let target = if file == EXE_NAME {
            app_dir.join(exe_name)
        } else {
            app_dir.join(file)
        };
        let step = || -> io::Result<bool> {
            let existed = target.exists();
            if existed {
                let backup = old_path(&target);
                if backup.exists() {
                    fs::remove_file(&backup)?;
                }
                fs::rename(&target, &backup)?;
            }
            if let Err(error) = fs::rename(staging.join(file), &target) {
                if existed {
                    let _ = fs::rename(old_path(&target), &target);
                }
                return Err(error);
            }
            Ok(existed)
        };
        match step() {
            Ok(existed) => done.0.push((target, existed)),
            Err(error) => {
                done.rollback();
                return Err(disk_error(error));
            }
        }
    }
    Ok(done)
}

/// Removes what an earlier update left behind. Returns false while a file is still locked.
pub fn cleanup(app_dir: &Path, exe_name: &std::ffi::OsStr, work_dir: &Path) -> bool {
    let mut clean = true;
    let names = APP_FILES
        .iter()
        .map(|name| app_dir.join(name))
        .chain(std::iter::once(app_dir.join(exe_name)));
    for target in names {
        let backup = old_path(&target);
        // Never delete the only copy.
        if target.exists() && backup.exists() {
            clean &= fs::remove_file(backup).is_ok();
        }
    }
    if work_dir.exists() {
        clean &= fs::remove_dir_all(work_dir).is_ok();
    }
    clean
}

#[cfg(test)]
#[path = "core_tests.rs"]
mod tests;
