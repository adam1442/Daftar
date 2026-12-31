//! Bridge to `android/SharePlugin.kt`: share or view one file from the app cache.

use serde::Serialize;
use tauri::{
    plugin::{Builder, PluginHandle, TauriPlugin},
    AppHandle, Manager, Runtime,
};

struct SharePlugin<R: Runtime>(PluginHandle<R>);

#[derive(Serialize)]
struct SharePayload {
    path: String,
    mime: Option<String>,
    mode: String,
}

pub fn init<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("daftar-share")
        .setup(|app, api| {
            let handle = api.register_android_plugin("app.daftar.workspace", "SharePlugin")?;
            app.manage(SharePlugin(handle));
            Ok(())
        })
        .build()
}

#[tauri::command]
pub async fn share_file<R: Runtime>(
    app: AppHandle<R>,
    name: String,
    mime: Option<String>,
    mode: String,
) -> Result<(), String> {
    if name.is_empty() || name.starts_with('.') || name.contains(['/', '\\']) {
        return Err("invalid file name".into());
    }
    let dir = app.path().app_cache_dir().map_err(|e| e.to_string())?;
    let payload = SharePayload {
        path: dir.join("shared").join(name).to_string_lossy().into_owned(),
        mime,
        mode,
    };
    app.state::<SharePlugin<R>>()
        .0
        .run_mobile_plugin::<serde_json::Value>("share", payload)
        .map(|_| ())
        .map_err(|e| e.to_string())
}
