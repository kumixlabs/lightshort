use serde::{Deserialize, Serialize};
use std::path::PathBuf;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Mutex;
use std::time::{SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Manager, PhysicalPosition, PhysicalSize, WebviewWindow};

const DEFAULT_WIDTH: f64 = 1180.0;
const DEFAULT_HEIGHT: f64 = 760.0;

#[derive(Debug, Serialize, Deserialize, Default, Clone)]
pub struct WindowState {
    pub width: u32,
    pub height: u32,
    pub x: i32,
    pub y: i32,
    pub maximized: bool,
}

pub struct WindowStateManager {
    state: Mutex<WindowState>,
    last_saved: AtomicU64,
}

impl Default for WindowStateManager {
    fn default() -> Self {
        Self {
            state: Mutex::new(WindowState::default()),
            last_saved: AtomicU64::new(0),
        }
    }
}

pub fn get_window_state_path(app: &AppHandle) -> Result<PathBuf, String> {
    let base = app.path().config_dir().map_err(|e| e.to_string())?;
    Ok(base.join(env!("CARGO_PKG_NAME")).join("window-state.json"))
}

pub fn restore_window_state(window: &WebviewWindow) {
    let app = window.app_handle();
    let state_path = match get_window_state_path(app) {
        Ok(p) => p,
        Err(_) => return,
    };

    let content = match std::fs::read_to_string(&state_path) {
        Ok(c) => c,
        Err(_) => return,
    };

    let state: WindowState = match serde_json::from_str(&content) {
        Ok(s) => s,
        Err(_) => return,
    };

    if let Some(mgr) = window.try_state::<WindowStateManager>() {
        if let Ok(mut current) = mgr.state.lock() {
            *current = state.clone();
        }
    }

    let monitors = window.available_monitors().unwrap_or_default();
    let overlapping = monitors.iter().find(|monitor| {
        let p = monitor.position();
        let s = monitor.size();
        let (x, y) = (i64::from(state.x), i64::from(state.y));
        let (mx, my) = (i64::from(p.x), i64::from(p.y));
        x < mx + i64::from(s.width)
            && x + i64::from(state.width) > mx
            && y < my + i64::from(s.height)
            && y + i64::from(state.height) > my
    });
    let fallback = window.primary_monitor().ok().flatten();
    if let Some(monitor) = overlapping.or(fallback.as_ref()) {
        let work_area = monitor.work_area();
        let area = work_area.size;
        if state.width > 0 && state.height > 0 && area.width > 0 && area.height > 0 {
            let width = state.width.min(area.width);
            let height = state.height.min(area.height);
            let _ = window.set_size(PhysicalSize::new(width, height));
            if overlapping.is_some() {
                let pos = work_area.position;
                let (x, y) = clamp_position_to_bounds(
                    &state,
                    pos.x,
                    pos.y,
                    area.width,
                    area.height,
                    width,
                    height,
                );
                let _ = window.set_position(PhysicalPosition::new(x, y));
            } else {
                let _ = window.center();
            }
        }
    }

    if state.maximized {
        let _ = window.maximize();
    }
}

pub fn update_window_geometry(window: &WebviewWindow, force_flush: bool) {
    let app = window.app_handle();
    let mgr = match window.try_state::<WindowStateManager>() {
        Some(m) => m,
        None => return,
    };

    let is_maximized = window.is_maximized().unwrap_or(false);
    let is_minimized = window.is_minimized().unwrap_or(false);
    let is_fullscreen = window.is_fullscreen().unwrap_or(false);

    if is_minimized || is_fullscreen {
        return;
    }

    let to_save = {
        let mut cur = match mgr.state.lock() {
            Ok(c) => c,
            Err(_) => return,
        };

        cur.maximized = is_maximized;

        if !is_maximized {
            if let Ok(size) = window.inner_size() {
                if size.width > 0 && size.height > 0 {
                    cur.width = size.width;
                    cur.height = size.height;
                }
            }
            if let Ok(pos) = window.outer_position() {
                cur.x = pos.x;
                cur.y = pos.y;
            }
        }

        cur.clone()
    };

    let now = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);

    let last = mgr.last_saved.load(Ordering::Relaxed);
    if force_flush || now.saturating_sub(last) >= 1 {
        mgr.last_saved.store(now, Ordering::Relaxed);
        if let Ok(path) = get_window_state_path(app) {
            if let Some(parent) = path.parent() {
                let _ = std::fs::create_dir_all(parent);
            }
            if let Ok(json) = serde_json::to_string(&to_save) {
                let tmp = path.with_extension("json.tmp");
                if std::fs::write(&tmp, json).is_ok() {
                    let _ = std::fs::rename(&tmp, &path);
                }
            }
        }
    }
}

fn clamp_position_to_bounds(
    state: &WindowState,
    work_x: i32,
    work_y: i32,
    work_w: u32,
    work_h: u32,
    width: u32,
    height: u32,
) -> (i32, i32) {
    let max_x = work_x.saturating_add(work_w.saturating_sub(width) as i32);
    let max_y = work_y.saturating_add(work_h.saturating_sub(height) as i32);
    (state.x.clamp(work_x, max_x), state.y.clamp(work_y, max_y))
}

fn default_window_size(app: &AppHandle) -> (f64, f64) {
    app.config()
        .app
        .windows
        .first()
        .filter(|w| w.width > 0.0 && w.height > 0.0)
        .map(|w| (w.width, w.height))
        .unwrap_or((DEFAULT_WIDTH, DEFAULT_HEIGHT))
}

/// Brings an existing or newly launched window to the foreground (also recovers
/// Windows NSIS updater relaunches spawned behind existing windows).
pub fn focus_window(window: &WebviewWindow) {
    let _ = window.unminimize();
    let _ = window.show();
    if !window.is_focused().unwrap_or(false) {
        #[cfg(windows)]
        {
            // Toggle topmost around `set_focus()` across the event loop so
            // `SetFocus` (queued asynchronously) executes while the window sits
            // at the top of Z-order.
            let _ = window.set_always_on_top(true);
            let _ = window.set_focus();
            let win = window.clone();
            let _ = window.run_on_main_thread(move || {
                let _ = win.set_always_on_top(false);
            });
        }
        #[cfg(not(windows))]
        {
            let _ = window.set_focus();
        }
    }
}

/// Reset persisted geometry and restore the default centered window layout.
#[tauri::command]
pub fn reset_window_state(app: AppHandle, window: WebviewWindow) -> Result<(), String> {
    let path = get_window_state_path(&app)?;
    if let Err(err) = std::fs::remove_file(path) {
        if err.kind() != std::io::ErrorKind::NotFound {
            return Err(err.to_string());
        }
    }
    if let Some(mgr) = window.try_state::<WindowStateManager>() {
        let mut cur = mgr.state.lock().map_err(|e| e.to_string())?;
        *cur = WindowState::default();
    }
    let (width, height) = default_window_size(&app);
    let _ = window.set_fullscreen(false);
    window.unmaximize().map_err(|e| e.to_string())?;
    window
        .set_size(tauri::LogicalSize::new(width, height))
        .map_err(|e| e.to_string())?;
    window.center().map_err(|e| e.to_string())?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_window_state_serde() {
        let state = WindowState {
            width: 1280,
            height: 800,
            x: 100,
            y: 50,
            maximized: true,
        };
        let json = serde_json::to_string(&state).unwrap();
        let parsed: WindowState = serde_json::from_str(&json).unwrap();
        assert_eq!(parsed.width, 1280);
        assert_eq!(parsed.height, 800);
        assert_eq!(parsed.x, 100);
        assert_eq!(parsed.y, 50);
        assert!(parsed.maximized);
    }

    #[test]
    fn test_clamp_position_to_bounds() {
        let state = WindowState {
            width: 1180,
            height: 760,
            x: -500,
            y: 2000,
            maximized: false,
        };
        assert_eq!(
            clamp_position_to_bounds(&state, 0, 0, 1920, 1040, 1180, 760),
            (0, 280)
        );
        let secondary = WindowState {
            width: 1180,
            height: 760,
            x: 2200,
            y: 120,
            maximized: false,
        };
        assert_eq!(
            clamp_position_to_bounds(&secondary, 1920, 40, 1920, 1040, 1180, 760),
            (2200, 120)
        );
    }
}
