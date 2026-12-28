#[cfg(windows)]
use std::{fs, os::windows::fs::MetadataExt, path::Path};
#[cfg(windows)]
use tauri::Manager;

#[cfg(windows)]
fn is_link(meta: &fs::Metadata) -> bool {
    const FILE_ATTRIBUTE_REPARSE_POINT: u32 = 0x400;
    meta.file_attributes() & FILE_ATTRIBUTE_REPARSE_POINT != 0
}

#[cfg(windows)]
fn cache_dir(root: &Path) -> std::io::Result<std::path::PathBuf> {
    let mut path = root.to_owned();
    for part in ["", "EBWebView", "Default", "Cache", "Cache_Data"] {
        if !part.is_empty() {
            path.push(part);
        }
        let meta = fs::symlink_metadata(&path)?;
        if !meta.is_dir() || is_link(&meta) {
            return Err(std::io::ErrorKind::InvalidData.into());
        }
    }
    Ok(path)
}

#[cfg(windows)]
fn disk_bytes(root: &Path) -> std::io::Result<u64> {
    let mut bytes = 0;
    for entry in fs::read_dir(cache_dir(root)?)? {
        let meta = entry?.metadata()?;
        if meta.is_file() && !is_link(&meta) {
            bytes += meta.len();
        }
    }
    Ok(bytes)
}

#[tauri::command]
pub async fn cache_size(window: tauri::WebviewWindow) -> Option<u64> {
    #[cfg(windows)]
    {
        let root = window.path().app_local_data_dir().ok()?;
        tauri::async_runtime::spawn_blocking(move || disk_bytes(&root).ok())
            .await
            .ok()
            .flatten()
    }
    #[cfg(not(windows))]
    {
        let _ = window;
        None
    }
}

#[tauri::command]
pub async fn clear_cache(window: tauri::WebviewWindow) -> Result<(), String> {
    #[cfg(not(windows))]
    {
        let _ = window;
        Err("Unsupported platform".into())
    }
    #[cfg(windows)]
    {
        use webview2_com::{
            ClearBrowsingDataCompletedHandler,
            Microsoft::Web::WebView2::Win32::{
                ICoreWebView2Profile2, ICoreWebView2_13,
                COREWEBVIEW2_BROWSING_DATA_KINDS_DISK_CACHE,
            },
        };
        use windows_core::Interface;

        let root = window
            .path()
            .app_local_data_dir()
            .map_err(|e| e.to_string())?;
        cache_dir(&root).map_err(|e| e.to_string())?;
        let expected = root.join("EBWebView/Default");
        let (tx, mut rx) = tokio::sync::mpsc::channel(1);
        window
            .with_webview(move |webview| {
                // WebView2 owns deletion. Never grant the caller a path or a browsing-data mask.
                let completed = tx.clone();
                let start = || -> windows_core::Result<()> {
                    let handler =
                        ClearBrowsingDataCompletedHandler::create(Box::new(move |result| {
                            let _ = completed.try_send(result.map_err(|e| e.to_string()));
                            Ok(())
                        }));
                    unsafe {
                        let view: ICoreWebView2_13 = webview.controller().CoreWebView2()?.cast()?;
                        let active = view.Profile()?;
                        let mut path = windows_core::PWSTR::null();
                        active.ProfilePath(&mut path)?;
                        if Path::new(&webview2_com::take_pwstr(path)) != expected {
                            return Err(windows_core::Error::from(windows_core::HRESULT(
                                0x80070005u32 as i32,
                            )));
                        }
                        let profile: ICoreWebView2Profile2 = active.cast()?;
                        profile.ClearBrowsingData(
                            COREWEBVIEW2_BROWSING_DATA_KINDS_DISK_CACHE,
                            &handler,
                        )
                    }
                };
                if let Err(err) = start() {
                    let _ = tx.try_send(Err(err.to_string()));
                }
            })
            .map_err(|e| e.to_string())?;
        tokio::time::timeout(std::time::Duration::from_secs(30), rx.recv())
            .await
            .map_err(|e| e.to_string())?
            .ok_or("WebView2 closed")?
    }
}

#[cfg(all(test, windows))]
#[test]
fn counts_only_webview_disk_cache() {
    let root = std::env::temp_dir().join(format!("kumix-cache-test-{}", std::process::id()));
    fs::create_dir(&root).unwrap();
    let profile = root.join("EBWebView/Default");
    let cache = profile.join("Cache/Cache_Data");
    fs::create_dir_all(&cache).unwrap();
    fs::write(cache.join("data_0"), b"abc").unwrap();
    fs::write(profile.join("Cookies"), b"private").unwrap();
    assert_eq!(disk_bytes(&root).unwrap(), 3);
    fs::remove_dir_all(root).unwrap();
}
