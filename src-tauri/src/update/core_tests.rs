use super::*;
use std::ffi::OsStr;
use tempfile::tempdir;
use zip::write::SimpleFileOptions;

fn make_zip(path: &Path, entries: &[(&str, &[u8])]) {
    let mut writer = zip::ZipWriter::new(File::create(path).expect("create zip"));
    for (name, data) in entries {
        writer
            .start_file(*name, SimpleFileOptions::default())
            .expect("entry");
        writer.write_all(data).expect("data");
    }
    writer.finish().expect("finish");
}

#[test]
fn versions_are_strict_and_never_downgrade() {
    assert!(is_newer("1.10.0", "1.9.9"));
    assert!(!is_newer("1.0.0", "1.0.0"));
    assert!(!is_newer("0.9.0", "1.0.0"));
    for bad in ["1.0", "1.0.0-rc", "1.0.0/..", "v2.0.0", "+2.0.0", ""] {
        assert_eq!(parse_version(bad), None, "{bad}");
    }
}

#[test]
fn only_github_hosts_over_https() {
    assert!(is_allowed_url(&asset_url(
        "1.2.0",
        &windows_package("1.2.0")
    )));
    assert!(is_allowed_url(
        "https://release-assets.githubusercontent.com/x?sig=1"
    ));
    for bad in [
        "http://github.com/a",
        "https://github.com.evil.example/a",
        "https://evil.example/github.com",
        "https://github.com@evil.example/a",
        "https://github.com:8443/a",
        "/relative",
    ] {
        assert!(!is_allowed_url(bad), "{bad}");
    }
}

#[test]
fn checksum_list() {
    let hash = "AB".repeat(32);
    let sums = format!("\u{feff}{hash}  a.zip\r\n{}  *b.apk\n", "1".repeat(64));
    assert_eq!(expected_hash(&sums, "a.zip"), Some("ab".repeat(32)));
    assert_eq!(expected_hash(&sums, "b.apk"), Some("1".repeat(64)));
    assert_eq!(expected_hash(&sums, "c"), None);
    assert_eq!(expected_hash("1234  a.zip", "a.zip"), None);
    let conflicting = format!("{hash}  a.zip\n{}  a.zip", "2".repeat(64));
    assert_eq!(expected_hash(&conflicting, "a.zip"), None);
}

#[test]
fn hashing_copy() {
    let mut out = Vec::new();
    let hash = copy_hashing(&b"abc"[..], &mut out, 10, |_| {}).expect("copy");
    assert_eq!(
        hash,
        "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"
    );
    assert_eq!(out, b"abc");
    assert_eq!(
        copy_hashing(&b"abc"[..], io::sink(), 2, |_| {}),
        Err(UpdateError::InvalidPackage)
    );
}

#[test]
fn zip_slip_names_are_rejected() {
    for bad in [
        "../x",
        "a/../../x",
        "/etc/x",
        "C:/x",
        "..\\x",
        "a//b",
        "data./x",
        "",
    ] {
        assert_eq!(safe_components(bad), None, "{bad}");
    }
    assert_eq!(
        safe_components("Daftar\\Daftar.exe"),
        Some(vec!["Daftar".into(), "Daftar.exe".into()])
    );

    let dir = tempdir().expect("temp");
    let zip = dir.path().join("p.zip");
    make_zip(&zip, &[("Daftar.exe", b"MZ"), ("../evil", b"x")]);
    assert_eq!(
        extract_app_files(&zip, &dir.path().join("staged")),
        Err(UpdateError::InvalidPackage)
    );
    assert!(!dir.path().join("evil").exists());
}

#[test]
fn only_app_files_are_extracted() {
    let dir = tempdir().expect("temp");
    let zip = dir.path().join("p.zip");
    let staged = dir.path().join("staged");
    make_zip(
        &zip,
        &[
            ("Daftar-1.1.0/Daftar.exe", b"MZ new"),
            ("Daftar-1.1.0/portable.flag", b""),
            ("Daftar-1.1.0/data/db", b"x"),
            ("Daftar-1.1.0/README.txt", b"read"),
        ],
    );
    let files = extract_app_files(&zip, &staged).expect("extract");
    assert_eq!(files, ["README.txt", "Daftar.exe"]);
    assert!(!staged.join("portable.flag").exists());
    assert!(!staged.join("data").exists());

    make_zip(&zip, &[("Daftar.exe", b"not an exe")]);
    assert!(extract_app_files(&zip, &staged).is_err());
    make_zip(&zip, &[("README.txt", b"no exe")]);
    assert!(extract_app_files(&zip, &staged).is_err());
}

fn install_dir() -> (tempfile::TempDir, PathBuf, PathBuf) {
    let dir = tempdir().expect("temp");
    let app = dir.path().to_path_buf();
    let work = app.join(".daftar-update");
    let staged = work.join("staged");
    fs::create_dir_all(&staged).expect("staging");
    fs::create_dir_all(app.join("data")).expect("data");
    for (path, text) in [
        (app.join("data/db"), "notes"),
        (app.join("portable.flag"), "flag"),
        (app.join("MyDaftar.exe"), "old"),
        (staged.join("Daftar.exe"), "new"),
        (staged.join("README.txt"), "readme"),
    ] {
        fs::write(path, text).expect("write");
    }
    (dir, app, staged)
}

fn read(path: PathBuf) -> String {
    fs::read_to_string(path).expect("read")
}

#[test]
fn swap_keeps_user_data_and_cleans_up() {
    let (_dir, app, staged) = install_dir();
    let exe = OsStr::new("MyDaftar.exe");
    swap_files(&staged, &app, exe, &["README.txt", "Daftar.exe"]).expect("swap");
    assert_eq!(read(app.join("MyDaftar.exe")), "new");
    assert_eq!(read(app.join("MyDaftar.exe.old")), "old");
    assert!(cleanup(&app, exe, &app.join(".daftar-update")));
    assert!(!app.join("MyDaftar.exe.old").exists());
    assert!(!app.join(".daftar-update").exists());
    assert_eq!(read(app.join("data/db")), "notes");
    assert_eq!(read(app.join("portable.flag")), "flag");
}

#[test]
fn failed_swap_rolls_back() {
    let (_dir, app, staged) = install_dir();
    fs::write(app.join("README.txt"), "old readme").expect("write");
    fs::remove_file(staged.join("Daftar.exe")).expect("remove");
    let exe = OsStr::new("MyDaftar.exe");
    assert!(swap_files(&staged, &app, exe, &["README.txt", "Daftar.exe"]).is_err());
    assert_eq!(read(app.join("MyDaftar.exe")), "old");
    assert_eq!(read(app.join("README.txt")), "old readme");
}

#[test]
fn cleanup_never_removes_the_only_copy() {
    let (_dir, app, _staged) = install_dir();
    fs::rename(app.join("MyDaftar.exe"), app.join("MyDaftar.exe.old")).expect("rename");
    cleanup(
        &app,
        OsStr::new("MyDaftar.exe"),
        &app.join(".daftar-update"),
    );
    assert!(app.join("MyDaftar.exe.old").exists());
}
