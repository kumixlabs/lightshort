use serde::Deserialize;
use tauri::WebviewWindow;

#[cfg_attr(not(windows), allow(dead_code))]
#[derive(Debug, Clone, Copy, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ButtonRect {
    pub left: i32,
    pub top: i32,
    pub right: i32,
    pub bottom: i32,
}

#[cfg(windows)]
mod win32 {
    use std::ffi::c_void;
    use std::sync::atomic::{AtomicBool, Ordering};
    use std::sync::{Arc, Mutex, OnceLock};

    use tauri::{AppHandle, Emitter, Manager, WebviewWindow};

    const WS_CHILD: u32 = 0x4000_0000;
    const WS_CLIPSIBLINGS: u32 = 0x0400_0000;
    const WS_VISIBLE: u32 = 0x1000_0000;
    const WS_EX_NOREDIRECTIONBITMAP: u32 = 0x0020_0000;

    const GWLP_USERDATA: i32 = -21;

    const SWP_NOSIZE: u32 = 0x0001;
    const SWP_NOMOVE: u32 = 0x0002;
    const SWP_NOACTIVATE: u32 = 0x0010;
    const SWP_SHOWWINDOW: u32 = 0x0040;
    const SWP_HIDEWINDOW: u32 = 0x0080;

    const WM_PAINT: u32 = 0x000F;
    const WM_ERASEBKGND: u32 = 0x0014;
    const WM_CANCELMODE: u32 = 0x001F;
    const WM_WINDOWPOSCHANGED: u32 = 0x0047;
    const WM_NCDESTROY: u32 = 0x0082;
    const WM_NCHITTEST: u32 = 0x0084;
    const WM_NCMOUSEMOVE: u32 = 0x00A0;
    const WM_NCLBUTTONDOWN: u32 = 0x00A1;
    const WM_NCLBUTTONUP: u32 = 0x00A2;
    const WM_SYSCOMMAND: u32 = 0x0112;
    const WM_CAPTURECHANGED: u32 = 0x0215;
    const WM_NCMOUSELEAVE: u32 = 0x02A2;

    const HTNOWHERE: isize = 0;
    const HTCLIENT: isize = 1;
    const HTMAXBUTTON: isize = 9;

    const SC_MAXIMIZE: usize = 0xF030;
    const SC_RESTORE: usize = 0xF120;

    const TME_LEAVE: u32 = 0x0000_0002;
    const TME_NONCLIENT: u32 = 0x0000_0010;

    const PARENT_SUBCLASS_ID: usize = 0x4B55_4D58;

    /// Top resize border (physical px) left clear when unmaximized so dragging
    /// the top edge still resizes the window normally.
    const TOP_RESIZE_BORDER_PX: i32 = 4;

    #[repr(C)]
    struct Point {
        x: i32,
        y: i32,
    }

    #[repr(C)]
    struct TrackMouseEvent {
        cb_size: u32,
        dw_flags: u32,
        hwnd_track: *mut c_void,
        dw_hover_time: u32,
    }

    #[repr(C)]
    struct WndClassExW {
        cb_size: u32,
        style: u32,
        lpfn_wnd_proc: unsafe extern "system" fn(*mut c_void, u32, usize, isize) -> isize,
        cb_cls_extra: i32,
        cb_wnd_extra: i32,
        h_instance: *mut c_void,
        h_icon: *mut c_void,
        h_cursor: *mut c_void,
        hbr_background: *mut c_void,
        lpsz_menu_name: *const u16,
        lpsz_class_name: *const u16,
        h_icon_sm: *mut c_void,
    }

    #[link(name = "kernel32")]
    unsafe extern "system" {
        fn GetModuleHandleW(lp_module_name: *const u16) -> *mut c_void;
    }

    #[link(name = "user32")]
    unsafe extern "system" {
        fn RegisterClassExW(lpwcx: *const WndClassExW) -> u16;
        fn CreateWindowExW(
            dw_ex_style: u32,
            lp_class_name: *const u16,
            lp_window_name: *const u16,
            dw_style: u32,
            x: i32,
            y: i32,
            n_width: i32,
            n_height: i32,
            hwnd_parent: *mut c_void,
            h_menu: *mut c_void,
            h_instance: *mut c_void,
            lp_param: *const c_void,
        ) -> *mut c_void;
        fn DefWindowProcW(hwnd: *mut c_void, msg: u32, wparam: usize, lparam: isize) -> isize;
        fn SetWindowPos(
            hwnd: *mut c_void,
            hwnd_insert_after: *mut c_void,
            x: i32,
            y: i32,
            cx: i32,
            cy: i32,
            u_flags: u32,
        ) -> i32;
        fn GetWindowLongPtrW(hwnd: *mut c_void, n_index: i32) -> isize;
        fn SetWindowLongPtrW(hwnd: *mut c_void, n_index: i32, dw_new_long: isize) -> isize;
        fn IsWindow(hwnd: *mut c_void) -> i32;
        fn IsZoomed(hwnd: *mut c_void) -> i32;
        fn GetParent(hwnd: *mut c_void) -> *mut c_void;
        fn ScreenToClient(hwnd: *mut c_void, lp_point: *mut Point) -> i32;
        fn ValidateRect(hwnd: *mut c_void, lp_rect: *const c_void) -> i32;
        fn TrackMouseEvent(lp_event_track: *mut TrackMouseEvent) -> i32;
        fn PostMessageW(hwnd: *mut c_void, msg: u32, wparam: usize, lparam: isize) -> i32;
    }

    #[link(name = "comctl32")]
    unsafe extern "system" {
        fn SetWindowSubclass(
            hwnd: *mut c_void,
            pfn_subclass: unsafe extern "system" fn(
                *mut c_void,
                u32,
                usize,
                isize,
                usize,
                usize,
            ) -> isize,
            uid_subclass: usize,
            dw_ref_data: usize,
        ) -> i32;
        fn RemoveWindowSubclass(
            hwnd: *mut c_void,
            pfn_subclass: unsafe extern "system" fn(
                *mut c_void,
                u32,
                usize,
                isize,
                usize,
                usize,
            ) -> isize,
            uid_subclass: usize,
        ) -> i32;
        fn DefSubclassProc(hwnd: *mut c_void, u_msg: u32, w_param: usize, l_param: isize) -> isize;
    }

    struct OverlayContext {
        app: AppHandle,
        hovered: AtomicBool,
        pressed: AtomicBool,
    }

    #[derive(Default)]
    struct HookInner {
        overlay_hwnd: usize,
        parent_hwnd: usize,
        rect: super::ButtonRect,
    }

    #[derive(Default)]
    pub struct SnapLayoutState {
        /// Shared Win32 handles + latest button rect, mutated only on the UI thread.
        inner: Arc<Mutex<HookInner>>,
    }

    fn class_name_utf16() -> &'static [u16] {
        static NAME: OnceLock<Vec<u16>> = OnceLock::new();
        NAME.get_or_init(|| {
            "KumixSnapLayoutOverlay\0"
                .encode_utf16()
                .collect::<Vec<u16>>()
        })
    }

    fn ensure_window_class(h_instance: *mut c_void) -> bool {
        static REGISTERED: OnceLock<bool> = OnceLock::new();
        *REGISTERED.get_or_init(|| {
            let wc = WndClassExW {
                cb_size: std::mem::size_of::<WndClassExW>() as u32,
                style: 0,
                lpfn_wnd_proc: overlay_wnd_proc,
                cb_cls_extra: 0,
                cb_wnd_extra: 0,
                h_instance,
                h_icon: std::ptr::null_mut(),
                h_cursor: std::ptr::null_mut(),
                hbr_background: std::ptr::null_mut(),
                lpsz_menu_name: std::ptr::null(),
                lpsz_class_name: class_name_utf16().as_ptr(),
                h_icon_sm: std::ptr::null_mut(),
            };
            unsafe { RegisterClassExW(&wc) != 0 }
        })
    }

    unsafe fn get_context<'a>(hwnd: *mut c_void) -> Option<&'a OverlayContext> {
        let raw = unsafe { GetWindowLongPtrW(hwnd, GWLP_USERDATA) } as *const OverlayContext;
        if raw.is_null() {
            None
        } else {
            Some(unsafe { &*raw })
        }
    }

    fn set_hovered(ctx: &OverlayContext, next: bool) {
        if ctx.hovered.swap(next, Ordering::Relaxed) != next {
            let _ = ctx.app.emit("snap-maximize-hover", next);
        }
    }

    fn adjusted_bounds(parent: *mut c_void, rect: super::ButtonRect) -> (i32, i32, i32, i32, bool) {
        let top_min = if unsafe { IsZoomed(parent) } != 0 {
            0
        } else {
            TOP_RESIZE_BORDER_PX
        };
        let left = rect.left.max(0);
        let top = rect.top.max(top_min);
        let width = (rect.right - left).max(0);
        let height = (rect.bottom - top).max(0);
        (left, top, width, height, width > 0 && height > 0)
    }

    unsafe extern "system" fn parent_subclass_proc(
        hwnd: *mut c_void,
        msg: u32,
        wparam: usize,
        lparam: isize,
        uid_subclass: usize,
        dw_ref_data: usize,
    ) -> isize {
        let state_ptr = dw_ref_data as *const Mutex<HookInner>;
        match msg {
            WM_WINDOWPOSCHANGED => {
                if !state_ptr.is_null() {
                    let inner = unsafe { &*state_ptr };
                    if let Ok(guard) = inner.lock() {
                        let overlay = guard.overlay_hwnd as *mut c_void;
                        if !overlay.is_null() && unsafe { IsWindow(overlay) } != 0 {
                            unsafe {
                                SetWindowPos(
                                    overlay,
                                    std::ptr::null_mut(),
                                    0,
                                    0,
                                    0,
                                    0,
                                    SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE,
                                );
                            }
                        }
                    }
                }
            }
            WM_NCHITTEST => {
                let def = unsafe { DefSubclassProc(hwnd, msg, wparam, lparam) };
                if def != HTCLIENT && def != HTNOWHERE {
                    return def;
                }
                if !state_ptr.is_null() {
                    let inner = unsafe { &*state_ptr };
                    if let Ok(guard) = inner.lock() {
                        let (left, top, width, height, visible) = adjusted_bounds(hwnd, guard.rect);
                        if visible {
                            let x = (lparam as i32 as i16) as i32;
                            let y = ((lparam >> 16) as i32 as i16) as i32;
                            let mut pt = Point { x, y };
                            if unsafe { ScreenToClient(hwnd, &mut pt) } != 0
                                && pt.x >= left
                                && pt.x < left + width
                                && pt.y >= top
                                && pt.y < top + height
                            {
                                return HTMAXBUTTON;
                            }
                        }
                    }
                }
                return def;
            }
            WM_NCDESTROY => {
                unsafe { RemoveWindowSubclass(hwnd, parent_subclass_proc, uid_subclass) };
                if !state_ptr.is_null() {
                    unsafe { drop(Arc::from_raw(state_ptr)) };
                }
            }
            _ => {}
        }
        unsafe { DefSubclassProc(hwnd, msg, wparam, lparam) }
    }

    unsafe extern "system" fn overlay_wnd_proc(
        hwnd: *mut c_void,
        msg: u32,
        wparam: usize,
        lparam: isize,
    ) -> isize {
        match msg {
            WM_ERASEBKGND => 1,
            WM_PAINT => {
                unsafe { ValidateRect(hwnd, std::ptr::null()) };
                0
            }
            WM_NCHITTEST => HTMAXBUTTON,
            WM_NCMOUSEMOVE => {
                if wparam as isize == HTMAXBUTTON {
                    if let Some(ctx) = unsafe { get_context(hwnd) } {
                        set_hovered(ctx, true);
                    }
                    let mut tme = TrackMouseEvent {
                        cb_size: std::mem::size_of::<TrackMouseEvent>() as u32,
                        dw_flags: TME_NONCLIENT | TME_LEAVE,
                        hwnd_track: hwnd,
                        dw_hover_time: 0,
                    };
                    unsafe { TrackMouseEvent(&mut tme) };
                }
                unsafe { DefWindowProcW(hwnd, msg, wparam, lparam) }
            }
            WM_NCMOUSELEAVE => {
                if let Some(ctx) = unsafe { get_context(hwnd) } {
                    ctx.pressed.store(false, Ordering::Relaxed);
                    set_hovered(ctx, false);
                }
                unsafe { DefWindowProcW(hwnd, msg, wparam, lparam) }
            }
            WM_NCLBUTTONDOWN => {
                if wparam as isize == HTMAXBUTTON {
                    if let Some(ctx) = unsafe { get_context(hwnd) } {
                        ctx.pressed.store(true, Ordering::Relaxed);
                    }
                    return 0;
                }
                unsafe { DefWindowProcW(hwnd, msg, wparam, lparam) }
            }
            WM_NCLBUTTONUP => {
                if wparam as isize == HTMAXBUTTON {
                    let was_pressed = unsafe { get_context(hwnd) }
                        .is_some_and(|ctx| ctx.pressed.swap(false, Ordering::Relaxed));
                    if was_pressed {
                        let parent = unsafe { GetParent(hwnd) };
                        if !parent.is_null() {
                            let cmd = if unsafe { IsZoomed(parent) } != 0 {
                                SC_RESTORE
                            } else {
                                SC_MAXIMIZE
                            };
                            unsafe { PostMessageW(parent, WM_SYSCOMMAND, cmd, 0) };
                        }
                    }
                    return 0;
                }
                unsafe { DefWindowProcW(hwnd, msg, wparam, lparam) }
            }
            WM_CAPTURECHANGED | WM_CANCELMODE => {
                if let Some(ctx) = unsafe { get_context(hwnd) } {
                    ctx.pressed.store(false, Ordering::Relaxed);
                }
                unsafe { DefWindowProcW(hwnd, msg, wparam, lparam) }
            }
            WM_NCDESTROY => {
                let raw =
                    unsafe { SetWindowLongPtrW(hwnd, GWLP_USERDATA, 0) } as *const OverlayContext;
                if !raw.is_null() {
                    unsafe { drop(Arc::from_raw(raw)) };
                }
                unsafe { DefWindowProcW(hwnd, msg, wparam, lparam) }
            }
            _ => unsafe { DefWindowProcW(hwnd, msg, wparam, lparam) },
        }
    }

    pub fn update_maximize_rect(
        window: &WebviewWindow,
        rect: super::ButtonRect,
    ) -> Result<(), String> {
        let Ok(parent_hwnd) = window.hwnd() else {
            return Ok(());
        };
        let parent_addr = parent_hwnd.0 as usize;
        if parent_addr == 0 {
            return Ok(());
        }

        let app_handle = window.app_handle().clone();
        let win_for_ui = window.clone();

        window
            .run_on_main_thread(move || {
                let parent = parent_addr as *mut c_void;
                let Some(state) = win_for_ui.try_state::<SnapLayoutState>() else {
                    return;
                };
                let Ok(mut guard) = state.inner.lock() else {
                    return;
                };

                guard.rect = rect;

                if guard.parent_hwnd != parent_addr {
                    let ref_ptr = Arc::into_raw(Arc::clone(&state.inner)) as usize;
                    if unsafe {
                        SetWindowSubclass(parent, parent_subclass_proc, PARENT_SUBCLASS_ID, ref_ptr)
                    } != 0
                    {
                        guard.parent_hwnd = parent_addr;
                    } else {
                        unsafe { drop(Arc::from_raw(ref_ptr as *const Mutex<HookInner>)) };
                    }
                }

                let (left, top, width, height, visible) = adjusted_bounds(parent, rect);

                let mut overlay = guard.overlay_hwnd as *mut c_void;
                let valid = !overlay.is_null()
                    && unsafe { IsWindow(overlay) } != 0
                    && unsafe { GetParent(overlay) } == parent;

                if !valid {
                    if !visible {
                        guard.overlay_hwnd = 0;
                        return;
                    }
                    let h_instance = unsafe { GetModuleHandleW(std::ptr::null()) };
                    if !ensure_window_class(h_instance) {
                        return;
                    }
                    let created = unsafe {
                        CreateWindowExW(
                            WS_EX_NOREDIRECTIONBITMAP,
                            class_name_utf16().as_ptr(),
                            std::ptr::null(),
                            WS_CHILD | WS_VISIBLE | WS_CLIPSIBLINGS,
                            left,
                            top,
                            width,
                            height,
                            parent,
                            std::ptr::null_mut(),
                            h_instance,
                            std::ptr::null(),
                        )
                    };
                    if created.is_null() {
                        return;
                    }
                    let ctx = Arc::new(OverlayContext {
                        app: app_handle,
                        hovered: AtomicBool::new(false),
                        pressed: AtomicBool::new(false),
                    });
                    unsafe {
                        SetWindowLongPtrW(created, GWLP_USERDATA, Arc::into_raw(ctx) as isize);
                    }
                    overlay = created;
                    guard.overlay_hwnd = overlay as usize;
                }

                let flags = if visible {
                    SWP_NOACTIVATE | SWP_SHOWWINDOW
                } else {
                    SWP_NOACTIVATE | SWP_HIDEWINDOW
                };
                unsafe {
                    SetWindowPos(
                        overlay,
                        std::ptr::null_mut(),
                        left,
                        top,
                        width,
                        height,
                        flags,
                    );
                }
            })
            .map_err(|e| e.to_string())?;
        Ok(())
    }
}

#[cfg(not(windows))]
mod win32 {
    use tauri::WebviewWindow;

    #[derive(Default)]
    pub struct SnapLayoutState {
        _private: (),
    }

    pub fn update_maximize_rect(
        _window: &WebviewWindow,
        _rect: super::ButtonRect,
    ) -> Result<(), String> {
        Ok(())
    }
}

pub use win32::SnapLayoutState;

/// Keeps a transparent Win32 hit-test overlay aligned with the HTML maximize
/// button so Windows 11 shows native Snap Layouts on hover.
#[tauri::command]
pub fn set_maximize_button_rect(window: WebviewWindow, rect: ButtonRect) -> Result<(), String> {
    win32::update_maximize_rect(&window, rect)
}
