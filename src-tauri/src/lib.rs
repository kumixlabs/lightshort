mod cache;
mod snap_layout;
mod window_state;

use serde_json::json;
use std::collections::VecDeque;
use std::io::{BufRead, BufReader};
use std::path::{Component, Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use tauri::{Emitter, Manager};

#[derive(Default)]
struct ComposeState {
    render: Arc<Mutex<Render>>,
}

#[derive(Default)]
struct Render {
    child: Option<Child>,
    cancelled: bool,
    running: bool,
}

struct ComposeGuard(Arc<Mutex<Render>>);

impl Drop for ComposeGuard {
    fn drop(&mut self) {
        if let Ok(mut render) = self.0.lock() {
            *render = Render::default();
        }
    }
}

const MAX_STDERR_TAIL_BYTES: usize = 4000;

fn no_window(_cmd: &mut Command) {
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        _cmd.creation_flags(CREATE_NO_WINDOW);
    }
}

fn get_lightshort_config_path(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    let base = app.path().config_dir().map_err(|e| e.to_string())?;
    Ok(base.join(env!("CARGO_PKG_NAME")).join("config.json"))
}

#[tauri::command]
fn read_app_config(app: tauri::AppHandle) -> Result<Option<String>, String> {
    let config_path = get_lightshort_config_path(&app)?;
    if !config_path.exists() {
        return Ok(None);
    }
    std::fs::read_to_string(&config_path)
        .map(Some)
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn write_app_config(app: tauri::AppHandle, content: String) -> Result<(), String> {
    let config_path = get_lightshort_config_path(&app)?;
    if let Some(parent) = config_path.parent() {
        std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    let tmp = config_path.with_extension("json.tmp");
    std::fs::write(&tmp, content).map_err(|e| e.to_string())?;
    std::fs::rename(&tmp, &config_path).map_err(|e| {
        let _ = std::fs::remove_file(&tmp);
        e.to_string()
    })
}

#[tauri::command]
fn get_default_video_dir(app: tauri::AppHandle) -> Result<String, String> {
    let path = app.path().video_dir().map_err(|e| e.to_string())?;
    Ok(path.to_string_lossy().to_string())
}

#[tauri::command]
fn open_folder(path: String) -> Result<(), String> {
    let p = PathBuf::from(&path);
    if p.as_os_str().is_empty() {
        return Err("Folder path is empty".to_string());
    }
    if !p.exists() {
        std::fs::create_dir_all(&p).map_err(|e| e.to_string())?;
    }
    if !p.is_dir() {
        return Err("Target path is not a directory".to_string());
    }
    #[cfg(target_os = "windows")]
    {
        let mut cmd = Command::new("explorer");
        let win_path = path.replace('/', "\\");
        cmd.arg(&win_path);
        no_window(&mut cmd);
        cmd.spawn().map_err(|e| e.to_string())?;
    }
    #[cfg(target_os = "macos")]
    {
        Command::new("open")
            .arg(&path)
            .spawn()
            .map_err(|e| e.to_string())?;
    }
    #[cfg(target_os = "linux")]
    {
        Command::new("xdg-open")
            .arg(&path)
            .spawn()
            .map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[tauri::command]
async fn check_ffmpeg() -> Result<String, String> {
    // Both binaries are required: ffmpeg composes, ffprobe probes.
    tauri::async_runtime::spawn_blocking(|| {
        let find = |bin: &str| -> Option<String> {
            let mut cmd = Command::new(if cfg!(windows) { "where.exe" } else { "which" });
            cmd.arg(bin);
            no_window(&mut cmd);
            let out = cmd.output().ok()?;
            out.status.success().then(|| {
                String::from_utf8_lossy(&out.stdout)
                    .lines()
                    .next()
                    .unwrap_or("")
                    .trim()
                    .to_string()
            })
        };
        let ffmpeg = find("ffmpeg")
            .filter(|p| !p.is_empty())
            .ok_or("FFmpeg not found in system PATH")?;
        find("ffprobe")
            .filter(|p| !p.is_empty())
            .ok_or("FFprobe not found in system PATH")?;
        Ok(ffmpeg)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn probe(app: tauri::AppHandle, path: String) -> Result<serde_json::Value, String> {
    if path.trim().is_empty() || !Path::new(&path).is_file() {
        return Err("Video file does not exist".to_string());
    }
    let path_clone = path.clone();
    let parsed = tauri::async_runtime::spawn_blocking(move || {
        let mut cmd = Command::new("ffprobe");
        cmd.args([
            "-v",
            "error",
            "-show_entries",
            "stream=codec_type,width,height,avg_frame_rate,duration:format=duration",
            "-of",
            "json",
            &path_clone,
        ]);
        no_window(&mut cmd);
        let out = cmd
            .output()
            .map_err(|e| format!("failed to execute ffprobe: {e}"))?;
        if !out.status.success() {
            return Err(String::from_utf8_lossy(&out.stderr).trim().to_string());
        }
        parse_probe(&out.stdout)
    })
    .await
    .map_err(|e| e.to_string())??;
    let _ = app.state::<tauri::scope::Scopes>().allow_file(&path);
    Ok(parsed)
}

/// Parses `ffprobe -show_entries stream=codec_type,width,height,avg_frame_rate,duration:format=duration -of json`.
pub fn parse_probe(bytes: &[u8]) -> Result<serde_json::Value, String> {
    let info: serde_json::Value =
        serde_json::from_slice(bytes).map_err(|e| format!("ffprobe: invalid output: {e}"))?;
    let streams = info["streams"].as_array().cloned().unwrap_or_default();
    let video = streams
        .iter()
        .find(|s| s["codec_type"] == "video")
        .ok_or("ffprobe: no video stream")?;
    let w = video["width"].as_i64().ok_or("failed to parse width")?;
    let h = video["height"].as_i64().ok_or("failed to parse height")?;
    if w <= 0 || h <= 0 {
        return Err("ffprobe: invalid video dimensions".to_string());
    }
    // Some containers report "0/0"; the fps filter only needs a sane target.
    let fps = video["avg_frame_rate"]
        .as_str()
        .and_then(|s| match s.split_once('/') {
            Some((n, d)) => Some(n.parse::<f64>().ok()? / d.parse::<f64>().ok()?),
            None => s.parse().ok(),
        })
        .filter(|f| f.is_finite() && *f > 0.0)
        .unwrap_or(30.0);
    // Stream duration can be "N/A"; fall back to the container duration.
    // Without one the filtergraph would trim to nothing, so fail loudly instead.
    let dur = std::iter::once(video["duration"].as_str())
        .chain(std::iter::once(info["format"]["duration"].as_str()))
        .flatten()
        .filter_map(|s| s.parse::<f64>().ok())
        .find(|d| d.is_finite() && *d > 0.0)
        .ok_or("ffprobe: no duration")?;
    let audio = streams.iter().any(|s| s["codec_type"] == "audio");
    Ok(json!({ "w": w, "h": h, "fps": fps, "dur": dur, "audio": audio }))
}

fn progress_seconds(line: &str, pending: &mut Option<u64>) -> Option<f64> {
    let (key, value) = line.split_once('=')?;
    // Both keys carry microseconds, including the legacy out_time_ms.
    match key {
        "out_time_us" => *pending = value.parse().ok().or(*pending),
        "out_time_ms" if pending.is_none() => *pending = value.parse().ok(),
        "progress" => return pending.take().map(|us| us as f64 / 1_000_000.0),
        _ => {}
    }
    None
}

fn push_stderr_tail(lines: &mut VecDeque<String>, total_bytes: &mut usize, line: &str) {
    let mut entry = line.to_string();
    if entry.len() > MAX_STDERR_TAIL_BYTES {
        let mut start = entry.len() - MAX_STDERR_TAIL_BYTES;
        while !entry.is_char_boundary(start) {
            start += 1;
        }
        entry = entry.split_off(start);
    }
    let added = entry.len() + 1;
    lines.push_back(entry);
    *total_bytes += added;
    while *total_bytes > MAX_STDERR_TAIL_BYTES {
        if let Some(oldest) = lines.pop_front() {
            *total_bytes -= oldest.len() + 1;
        } else {
            break;
        }
    }
}

fn has_uri_scheme(value: &str) -> bool {
    let lower = value.trim().to_ascii_lowercase();
    lower.contains("://") || lower.starts_with("pipe:") || lower.starts_with("file:")
}

fn validate_ffmpeg_args(args: &[String]) -> Result<PathBuf, String> {
    let Some((output_str, flags)) = args.split_last() else {
        return Err("Missing FFmpeg arguments".to_string());
    };
    if flags.is_empty() || output_str.is_empty() || output_str.starts_with('-') {
        return Err("Invalid output path".to_string());
    }
    let output_path = PathBuf::from(output_str);
    if output_path
        .components()
        .any(|c| matches!(c, Component::ParentDir))
        || output_path
            .extension()
            .and_then(|ext| ext.to_str())
            .is_none_or(|ext| !ext.eq_ignore_ascii_case("mp4"))
    {
        return Err("Output must be a valid .mp4 file path".to_string());
    }

    let mut i = 0;
    let mut has_input = false;
    let mut has_filter = false;
    while i < flags.len() {
        match flags[i].as_str() {
            "-nostats" => i += 1,
            "-stream_loop" => {
                if flags.get(i + 1).map(String::as_str) != Some("-1") {
                    return Err("Invalid -stream_loop value".to_string());
                }
                i += 2;
            }
            "-i" => {
                let Some(input) = flags.get(i + 1) else {
                    return Err("Missing -i input path".to_string());
                };
                if input.is_empty() || has_uri_scheme(input) || !Path::new(input).is_file() {
                    return Err(format!("Input file does not exist: {input}"));
                }
                has_input = true;
                i += 2;
            }
            "-filter_complex" => {
                if flags.get(i + 1).is_none_or(|v| v.is_empty()) {
                    return Err("Missing -filter_complex value".to_string());
                }
                has_filter = true;
                i += 2;
            }
            "-map" => {
                match flags.get(i + 1).map(String::as_str) {
                    Some("[vout]" | "[aout]") => {}
                    _ => return Err("Invalid -map target".to_string()),
                }
                i += 2;
            }
            "-c:v" => {
                if flags.get(i + 1).map(String::as_str) != Some("libx264") {
                    return Err("Invalid video codec".to_string());
                }
                i += 2;
            }
            "-pix_fmt" => {
                if flags.get(i + 1).map(String::as_str) != Some("yuv420p") {
                    return Err("Invalid -pix_fmt value".to_string());
                }
                i += 2;
            }
            "-c:a" => {
                if flags.get(i + 1).map(String::as_str) != Some("aac") {
                    return Err("Invalid audio codec".to_string());
                }
                i += 2;
            }
            "-movflags" => {
                if flags.get(i + 1).map(String::as_str) != Some("+faststart") {
                    return Err("Invalid -movflags value".to_string());
                }
                i += 2;
            }
            "-progress" => {
                if flags.get(i + 1).map(String::as_str) != Some("pipe:1") {
                    return Err("Invalid -progress target".to_string());
                }
                i += 2;
            }
            "-crf" => {
                let valid = flags
                    .get(i + 1)
                    .and_then(|v| v.parse::<u32>().ok())
                    .is_some_and(|crf| crf <= 51);
                if !valid {
                    return Err("Invalid -crf value".to_string());
                }
                i += 2;
            }
            "-preset" | "-b:a" => {
                if flags
                    .get(i + 1)
                    .is_none_or(|v| v.is_empty() || v.starts_with('-'))
                {
                    return Err(format!("Missing or invalid value for {}", flags[i]));
                }
                i += 2;
            }
            other => return Err(format!("Unsupported FFmpeg argument: {other}")),
        }
    }

    if !has_input || !has_filter {
        return Err("Missing required FFmpeg input or filtergraph".to_string());
    }
    Ok(output_path)
}

fn publish_render(mut temp: tempfile::TempPath, output: &Path) -> std::io::Result<()> {
    let stem = output.file_stem().ok_or(std::io::ErrorKind::InvalidInput)?;
    let mut target = output.to_owned();
    let mut number = 1;
    loop {
        match temp.persist_noclobber(&target) {
            Ok(()) => return Ok(()),
            Err(e) if e.error.kind() == std::io::ErrorKind::AlreadyExists => {
                temp = e.path;
                number += 1;
                let mut name = stem.to_owned();
                name.push(format!(" ({number}).mp4"));
                target.set_file_name(name);
            }
            Err(e) => return Err(e.error),
        }
    }
}

#[tauri::command]
async fn compose(
    app: tauri::AppHandle,
    state: tauri::State<'_, ComposeState>,
    args: Vec<String>,
) -> Result<(), String> {
    let output_path = validate_ffmpeg_args(&args)?;
    if let Some(parent) = output_path.parent().filter(|p| !p.as_os_str().is_empty()) {
        std::fs::create_dir_all(parent)
            .map_err(|e| format!("Failed to prepare output directory: {e}"))?;
    }
    let guard = {
        let mut render = state.render.lock().map_err(|e| e.to_string())?;
        if render.running {
            return Err("Another render is already in progress".to_string());
        }
        render.running = true;
        ComposeGuard(Arc::clone(&state.render))
    };

    tauri::async_runtime::spawn_blocking(move || {
        let guard = guard;
        let temp = tempfile::Builder::new()
            .suffix(".mp4")
            .tempfile_in(output_path.parent().unwrap_or(Path::new(".")))
            .map_err(|e| format!("Failed to create temporary output: {e}"))?
            .into_temp_path();
        let mut cmd = Command::new("ffmpeg");
        cmd.arg("-y")
            .args(&args[..args.len() - 1])
            .arg(&temp)
            .stdin(Stdio::null())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped());
        no_window(&mut cmd);
        let (stdout, stderr) = {
            let mut render = guard.0.lock().map_err(|e| e.to_string())?;
            if render.cancelled {
                return Err("cancelled".to_string());
            }
            let mut child = cmd
                .spawn()
                .map_err(|e| format!("Failed to start ffmpeg: {e}"))?;
            let stdout = child.stdout.take().expect("piped stdout");
            let stderr = child.stderr.take().expect("piped stderr");
            render.child = Some(child);
            (stdout, stderr)
        };

        let err_handle = std::thread::spawn(move || {
            let mut lines = VecDeque::new();
            let mut total_bytes = 0usize;
            for line in BufReader::new(stderr).lines().map_while(Result::ok) {
                push_stderr_tail(&mut lines, &mut total_bytes, &line);
            }
            lines.into_iter().collect::<Vec<_>>().join("\n")
        });

        let mut pending = None;
        for line in BufReader::new(stdout).lines().map_while(Result::ok) {
            if let Some(s) = progress_seconds(&line, &mut pending) {
                let _ = app.emit("compose-progress", s);
            }
        }

        let tail = err_handle.join().unwrap_or_default();
        let mut render = guard.0.lock().map_err(|e| e.to_string())?;
        let status = render
            .child
            .as_mut()
            .expect("spawned ffmpeg")
            .wait()
            .map_err(|e| e.to_string())?;
        if render.cancelled {
            return Err("cancelled".to_string());
        }
        if !status.success() {
            return Err(format!("ffmpeg error:\n{tail}"));
        }
        publish_render(temp, &output_path).map_err(|e| format!("Failed to save render: {e}"))
    })
    .await
    .map_err(|e| e.to_string())?
}

fn kill_compose_process(state: &ComposeState) -> Result<(), String> {
    let mut render = state.render.lock().map_err(|e| e.to_string())?;
    if render.running && !render.cancelled {
        if let Some(child) = &mut render.child {
            child.kill().map_err(|e| e.to_string())?;
        }
        render.cancelled = true;
    }
    Ok(())
}

#[tauri::command]
fn cancel_compose(state: tauri::State<'_, ComposeState>) -> Result<(), String> {
    kill_compose_process(&state)
}

#[cfg(any(windows, test))]
fn is_portable_windows_exe(exe: &Path, pkg_name: &str) -> bool {
    let has_marker = exe
        .parent()
        .map(|dir| dir.join(format!("{pkg_name}.portable")))
        .is_some_and(|marker| marker.is_file());
    let has_portable_suffix = exe
        .file_name()
        .and_then(|name| name.to_str())
        .is_some_and(|name| name.to_ascii_lowercase().ends_with("-portable.exe"));
    has_marker || has_portable_suffix
}

/// Returns whether this build supports in-app updates (disabled in debug, non-AppImage Linux, or `.portable` / `-portable.exe` Windows builds).
#[tauri::command]
fn supports_in_app_updates() -> bool {
    if cfg!(debug_assertions) {
        return false;
    }
    #[cfg(target_os = "linux")]
    {
        if std::env::var_os("APPIMAGE").is_none() {
            return false;
        }
    }
    #[cfg(windows)]
    {
        if std::env::current_exe()
            .ok()
            .is_some_and(|exe| is_portable_windows_exe(&exe, env!("CARGO_PKG_NAME")))
        {
            return false;
        }
    }
    true
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        // Single instance: a second launch focuses the running window
        // instead of spawning a duplicate.
        .plugin(tauri_plugin_single_instance::init(|app, _argv, _cwd| {
            if let Some(window) = app.get_webview_window("main") {
                window_state::focus_window(&window);
            }
        }))
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .manage(ComposeState::default())
        .manage(snap_layout::SnapLayoutState::default())
        .manage(window_state::WindowStateManager::default())
        .setup(|app| {
            if let Some(window) = app.get_webview_window("main") {
                window_state::restore_window_state(&window);

                let win_clone = window.clone();
                window.on_window_event(move |event| match event {
                    tauri::WindowEvent::Resized(_) | tauri::WindowEvent::Moved(_) => {
                        window_state::update_window_geometry(&win_clone, false);
                    }
                    tauri::WindowEvent::CloseRequested { .. } | tauri::WindowEvent::Destroyed => {
                        window_state::update_window_geometry(&win_clone, true);
                    }
                    _ => {}
                });
            }

            Ok(())
        })
        .on_page_load(|webview, payload| {
            static INITIAL_FOCUS: AtomicBool = AtomicBool::new(false);
            if matches!(payload.event(), tauri::webview::PageLoadEvent::Finished)
                && !INITIAL_FOCUS.swap(true, Ordering::SeqCst)
            {
                if let Some(window) = webview.app_handle().get_webview_window(webview.label()) {
                    window_state::focus_window(&window);
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            probe,
            compose,
            cancel_compose,
            check_ffmpeg,
            read_app_config,
            write_app_config,
            get_default_video_dir,
            open_folder,
            supports_in_app_updates,
            snap_layout::set_maximize_button_rect,
            cache::cache_size,
            cache::clear_cache,
            window_state::reset_window_state,
        ])
        .build(tauri::generate_context!())
        .expect("error while building Tauri application")
        .run(|app, event| match event {
            tauri::RunEvent::Ready => {
                if let Some(window) = app.get_webview_window("main") {
                    window_state::focus_window(&window);
                }
            }
            tauri::RunEvent::Exit => {
                if let Some(compose) = app.try_state::<ComposeState>() {
                    let _ = kill_compose_process(&compose);
                }
                if let Some(window) = app.get_webview_window("main") {
                    window_state::update_window_geometry(&window, true);
                }
            }
            _ => {}
        });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_portable_windows_exe_detection() {
        let pkg = env!("CARGO_PKG_NAME");
        let portable_exe = Path::new("C:/Downloads/LightShort-0.2.2-windows-x64-portable.exe");
        assert!(is_portable_windows_exe(portable_exe, pkg));

        let temp_dir =
            std::env::temp_dir().join(format!("lightshort-portable-{}", std::process::id()));
        std::fs::create_dir_all(&temp_dir).unwrap();
        let marker = temp_dir.join(format!("{pkg}.portable"));
        std::fs::write(&marker, "").unwrap();
        assert!(is_portable_windows_exe(
            &temp_dir.join("LightShort.exe"),
            pkg
        ));
        let _ = std::fs::remove_dir_all(&temp_dir);

        let installed_exe = Path::new("C:/Program Files/LightShort/lightshort.exe");
        assert!(!is_portable_windows_exe(installed_exe, pkg));
    }

    #[test]
    fn test_push_stderr_tail_keeps_latest_lines() {
        let mut lines = VecDeque::new();
        let mut total = 0usize;
        for i in 0..200 {
            push_stderr_tail(
                &mut lines,
                &mut total,
                &format!("frame={i:04} bitrate=1234.5kbits/s speed=2.0x"),
            );
        }
        let joined = lines.into_iter().collect::<Vec<_>>().join("\n");
        assert!(joined.len() <= MAX_STDERR_TAIL_BYTES);
        assert!(joined.contains("frame=0199"));
        assert!(!joined.contains("frame=0000"));
    }

    #[test]
    fn progress_emits_once_per_report_in_seconds() {
        let mut pending = None;
        let reports = [
            "out_time_us=1250000",
            "out_time_ms=1250000",
            "progress=continue",
            "out_time_us=N/A",
            "progress=continue",
            "out_time_ms=2000000",
            "progress=end",
        ];
        let seconds: Vec<_> = reports
            .iter()
            .filter_map(|line| progress_seconds(line, &mut pending))
            .collect();
        assert_eq!(seconds, [1.25, 2.0]);
    }

    #[test]
    fn cancelling_stops_ffmpeg_and_releases_the_queue() {
        let mut cmd = Command::new("ffmpeg");
        cmd.args([
            "-v",
            "error",
            "-re",
            "-f",
            "lavfi",
            "-i",
            "color=s=32x32:d=5",
            "-f",
            "null",
            "-",
        ])
        .stdin(Stdio::null());
        no_window(&mut cmd);
        let child = match cmd.spawn() {
            Ok(child) => child,
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => return,
            Err(e) => panic!("{e}"),
        };
        let state = ComposeState::default();
        let guard = ComposeGuard(Arc::clone(&state.render));
        *state.render.lock().unwrap() = Render {
            child: Some(child),
            running: true,
            cancelled: false,
        };
        kill_compose_process(&state).unwrap();
        {
            let mut render = state.render.lock().unwrap();
            assert!(render.cancelled);
            assert!(!render.child.as_mut().unwrap().wait().unwrap().success());
        }
        drop(guard);
        let render = state.render.lock().unwrap();
        assert!(!render.running && !render.cancelled && render.child.is_none());
    }

    #[test]
    fn render_never_overwrites_existing_files() {
        let dir = tempfile::tempdir().unwrap();
        let output = dir.path().join("short.mp4");
        std::fs::write(&output, b"original").unwrap();
        for number in [2, 3] {
            let temp = tempfile::NamedTempFile::new_in(dir.path())
                .unwrap()
                .into_temp_path();
            std::fs::write(&temp, [number]).unwrap();
            publish_render(temp, &output).unwrap();
            let saved = dir.path().join(format!("short ({number}).mp4"));
            assert_eq!(std::fs::read(saved).unwrap(), [number]);
        }
        assert_eq!(std::fs::read(output).unwrap(), b"original");
        assert_eq!(dir.path().read_dir().unwrap().count(), 3);
    }

    #[test]
    fn failed_publish_removes_only_the_partial_render() {
        let dir = tempfile::tempdir().unwrap();
        let temp = tempfile::NamedTempFile::new_in(dir.path())
            .unwrap()
            .into_temp_path();
        let partial = temp.to_path_buf();
        let output = dir.path().join("missing/short.mp4");
        assert!(publish_render(temp, &output).is_err());
        assert!(!partial.exists());
        assert!(!output.exists());
    }

    #[test]
    fn test_validate_ffmpeg_args() {
        let temp_dir =
            std::env::temp_dir().join(format!("lightshort-ffmpeg-{}", std::process::id()));
        std::fs::create_dir_all(&temp_dir).unwrap();
        let input = temp_dir.join("main.mp4");
        std::fs::write(&input, b"mp4").unwrap();
        let out = temp_dir.join("out.mp4");

        let valid = vec![
            "-nostats".into(),
            "-stream_loop".into(),
            "-1".into(),
            "-i".into(),
            input.to_string_lossy().into_owned(),
            "-filter_complex".into(),
            "[0:v]null[vout];[0:a]anull[aout]".into(),
            "-map".into(),
            "[vout]".into(),
            "-map".into(),
            "[aout]".into(),
            "-c:v".into(),
            "libx264".into(),
            "-pix_fmt".into(),
            "yuv420p".into(),
            "-preset".into(),
            "medium".into(),
            "-crf".into(),
            "18".into(),
            "-c:a".into(),
            "aac".into(),
            "-b:a".into(),
            "192k".into(),
            "-movflags".into(),
            "+faststart".into(),
            "-progress".into(),
            "pipe:1".into(),
            "-nostats".into(),
            out.to_string_lossy().into_owned(),
        ];
        assert!(validate_ffmpeg_args(&valid).is_ok());

        for bad_uri in [
            "https://example.com/clip.mp4",
            "PIPE:0",
            "File:///etc/passwd",
        ] {
            let mut bad_url = valid.clone();
            bad_url[4] = bad_uri.into();
            assert!(validate_ffmpeg_args(&bad_url).is_err());
        }

        let mut bad_flag = valid.clone();
        bad_flag.insert(0, "-protocol_whitelist".into());
        assert!(validate_ffmpeg_args(&bad_flag).is_err());

        let mut bad_pix = valid.clone();
        bad_pix[14] = "yuv444p".into();
        assert!(validate_ffmpeg_args(&bad_pix).is_err());

        let mut bad_crf = valid.clone();
        bad_crf[18] = "abc".into();
        assert!(validate_ffmpeg_args(&bad_crf).is_err());

        let mut bad_out = valid.clone();
        *bad_out.last_mut().unwrap() = temp_dir
            .join("../escape.mp4")
            .to_string_lossy()
            .into_owned();
        assert!(validate_ffmpeg_args(&bad_out).is_err());

        let _ = std::fs::remove_dir_all(&temp_dir);
    }

    #[test]
    fn test_parse_probe_rejects_non_positive_dimensions() {
        let payload = br#"{"streams":[{"codec_type":"video","width":0,"height":1080,"avg_frame_rate":"30/1","duration":"2.0"}],"format":{"duration":"2.0"}}"#;
        assert!(parse_probe(payload).is_err());
    }
}
