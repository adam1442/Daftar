// No JavaScript commands: only the app's Rust code can ask for an installation.
fn main() {
    tauri_plugin::Builder::new(&[])
        .android_path("android")
        .build();
}
