//! In-app update: `update_download` fetches and verifies the package of a newer release,
//! `update_apply` installs it (portable Windows: swap files and restart; Android: system installer).

// The file-swapping half is only used on desktop.
#[cfg_attr(target_os = "android", allow(dead_code))]
pub mod core;

use std::{
    path::PathBuf,
    sync::{
        atomic::{AtomicBool, Ordering},
        Mutex,
    },
};

use serde::Serialize;
use tauri::{ipc::Channel, AppHandle, Manager, Runtime};

use self::core::UpdateError;

struct Staged {
    package: PathBuf,
    hash: String,
}

#[derive(Default)]
pub struct UpdateState {
    staged: Mutex<Option<Staged>>,
    busy: AtomicBool,
}

struct BusyGuard<'a>(&'a AtomicBool);

impl<'a> BusyGuard<'a> {
    fn acquire(flag: &'a AtomicBool) -> Result<Self, UpdateError> {
        if flag.swap(true, Ordering::SeqCst) {
            return Err(UpdateError::Busy);
        }
        Ok(Self(flag))
    }
}

impl Drop for BusyGuard<'_> {
    fn drop(&mut self) {
        self.0.store(false, Ordering::SeqCst);
    }
}

#[derive(Clone, Serialize)]
pub struct Progress {
    received: u64,
    total: u64,
}

/// Folder beside the portable executable, on the same volume so that renames are atomic.
#[cfg(desktop)]
const WORK_DIR: &str = ".daftar-update";

/// The running executable and its folder, only for the portable edition on Windows.
#[cfg(desktop)]
fn portable_install() -> Result<(PathBuf, PathBuf), UpdateError> {
    if !cfg!(windows) {
        return Err(UpdateError::Unsupported);
    }
    let exe = std::env::current_exe().map_err(|_| UpdateError::Apply)?;
    let dir = exe.parent().ok_or(UpdateError::Apply)?.to_path_buf();
    if !dir.join("portable.flag").is_file() {
        return Err(UpdateError::NotPortable);
    }
    Ok((exe, dir))
}

fn download<R: Runtime>(
    app: &AppHandle<R>,
    version: &str,
    on_progress: &Channel<Progress>,
) -> Result<Staged, UpdateError> {
    if !core::is_newer(version, env!("CARGO_PKG_VERSION")) {
        return Err(UpdateError::InvalidPackage);
    }
    #[cfg(desktop)]
    let (name, dir) = {
        let _ = app;
        (
            core::windows_package(version),
            portable_install()?.1.join(WORK_DIR),
        )
    };
    #[cfg(mobile)]
    let (name, dir) = (
        core::android_package(version),
        app.path()
            .app_cache_dir()
            .map_err(|_| UpdateError::Permission)?
            .join("updates"),
    );
    // Old or partial downloads are useless.
    let _ = std::fs::remove_dir_all(&dir);
    let (package, hash) = core::download_verified(version, &name, &dir, |received, total| {
        let _ = on_progress.send(Progress { received, total });
    })?;
    Ok(Staged { package, hash })
}

/// Swaps the files and starts the new executable; the caller then exits.
#[cfg(desktop)]
fn apply<R: Runtime>(app: &AppHandle<R>, staged: &Staged) -> Result<&'static str, UpdateError> {
    let (exe, dir) = portable_install()?;
    let exe_name = exe.file_name().ok_or(UpdateError::Apply)?;
    let staging = dir.join(WORK_DIR).join("staged");
    let files = core::extract_app_files(&staged.package, &staging)?;
    let swapped = core::swap_files(&staging, &dir, exe_name, &files)?;
    // Otherwise the new process would hand over to this one and quit.
    tauri_plugin_single_instance::destroy(app);
    if std::process::Command::new(&exe)
        .current_dir(&dir)
        .spawn()
        .is_err()
    {
        swapped.rollback();
        return Err(UpdateError::Apply);
    }
    app.exit(0);
    Ok("restarting")
}

#[cfg(target_os = "android")]
fn apply<R: Runtime>(app: &AppHandle<R>, staged: &Staged) -> Result<&'static str, UpdateError> {
    let path = staged.package.to_string_lossy().into_owned();
    match tauri_plugin_daftar_update::install(app, path) {
        Ok(tauri_plugin_daftar_update::Outcome::Permission) => Ok("permission"),
        Ok(tauri_plugin_daftar_update::Outcome::Installer) => Ok("installer"),
        Err(_) => Err(UpdateError::Install),
    }
}

#[cfg(all(mobile, not(target_os = "android")))]
fn apply<R: Runtime>(_: &AppHandle<R>, _: &Staged) -> Result<&'static str, UpdateError> {
    Err(UpdateError::Unsupported)
}

#[tauri::command]
pub async fn update_download<R: Runtime>(
    app: AppHandle<R>,
    version: String,
    on_progress: Channel<Progress>,
) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<UpdateState>();
        let _busy = BusyGuard::acquire(&state.busy)?;
        let staged = download(&app, &version, &on_progress)?;
        *state.staged.lock().map_err(|_| UpdateError::Apply)? = Some(staged);
        Ok(())
    })
    .await
    .map_err(|_| UpdateError::Apply.code().to_owned())?
    .map_err(|error: UpdateError| error.code().to_owned())
}

#[tauri::command]
pub async fn update_apply<R: Runtime>(app: AppHandle<R>) -> Result<&'static str, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<UpdateState>();
        let _busy = BusyGuard::acquire(&state.busy)?;
        let slot = state.staged.lock().map_err(|_| UpdateError::Apply)?;
        let staged = slot.as_ref().ok_or(UpdateError::Apply)?;
        // Checked again: the file has been sitting on disk since the download.
        if core::file_sha256(&staged.package)? != staged.hash {
            return Err(UpdateError::Checksum);
        }
        apply(&app, staged)
    })
    .await
    .map_err(|_| UpdateError::Apply.code().to_owned())?
    .map_err(|error: UpdateError| error.code().to_owned())
}

/// Deletes `*.old` and the work folder after an update. The previous process may still be exiting,
/// so this retries for a while in the background.
#[cfg(desktop)]
pub fn cleanup_after_update() {
    let Ok((exe, dir)) = portable_install() else {
        return;
    };
    std::thread::spawn(move || {
        let Some(exe_name) = exe.file_name() else {
            return;
        };
        for _ in 0..10 {
            if core::cleanup(&dir, exe_name, &dir.join(WORK_DIR)) {
                break;
            }
            std::thread::sleep(std::time::Duration::from_secs(1));
        }
    });
}
