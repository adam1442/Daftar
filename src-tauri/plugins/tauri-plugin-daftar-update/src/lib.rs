//! Bridge to `android/.../UpdatePlugin.kt`. Empty on every other platform.
#![cfg(target_os = "android")]

use serde::{Deserialize, Serialize};
use tauri::{
    plugin::{Builder, PluginHandle, TauriPlugin},
    AppHandle, Manager, Runtime,
};

struct Installer<R: Runtime>(PluginHandle<R>);

#[derive(Serialize)]
struct Payload {
    path: String,
}

#[derive(Deserialize)]
struct Response {
    status: String,
}

pub enum Outcome {
    /// The user has to allow installs from this app first.
    Permission,
    /// The system installer is on screen.
    Installer,
}

pub fn init<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("daftar-update")
        .setup(|app, api| {
            let handle = api.register_android_plugin("app.daftar.update", "UpdatePlugin")?;
            app.manage(Installer(handle));
            Ok(())
        })
        .build()
}

pub fn install<R: Runtime>(app: &AppHandle<R>, path: String) -> Result<Outcome, String> {
    let response: Response = app
        .state::<Installer<R>>()
        .0
        .run_mobile_plugin("install", Payload { path })
        .map_err(|error| error.to_string())?;
    Ok(if response.status == "permission" {
        Outcome::Permission
    } else {
        Outcome::Installer
    })
}
