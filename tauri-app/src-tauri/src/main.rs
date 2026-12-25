#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use serde_json::{json, Map, Value};
use std::fs;
use std::path::PathBuf;
use std::sync::Mutex;
use std::time::Duration;
use tauri::webview::PageLoadEvent;
use tauri::{AppHandle, Manager, State, WebviewWindow, WindowEvent};

// Zero-dependency Windows 1ms scheduler timer + above-normal priority boost
#[cfg(target_os = "windows")]
mod win_perf {
    #[link(name = "winmm")]
    extern "system" {
        fn timeBeginPeriod(u_period: u32) -> u32;
        fn timeEndPeriod(u_period: u32) -> u32;
    }

    #[link(name = "kernel32")]
    extern "system" {
        fn GetCurrentProcess() -> *mut std::ffi::c_void;
        fn SetPriorityClass(h_process: *mut std::ffi::c_void, dw_priority_class: u32) -> i32;
    }

    const ABOVE_NORMAL_PRIORITY_CLASS: u32 = 0x0000_8000;

    pub struct PerfGuard(bool);

    impl PerfGuard {
        pub fn activate() -> Self {
            unsafe {
                let ok = timeBeginPeriod(1) == 0;
                let _ = SetPriorityClass(GetCurrentProcess(), ABOVE_NORMAL_PRIORITY_CLASS);
                Self(ok)
            }
        }
    }

    impl Drop for PerfGuard {
        fn drop(&mut self) {
            if self.0 {
                unsafe {
                    timeEndPeriod(1);
                }
            }
        }
    }
}

struct ProfileStore {
    path: PathBuf,
    data: Value,
    last_written: String,
    dirty: bool,
    writes: u64,
}

struct ProfileState(Mutex<ProfileStore>);

fn default_profile() -> Value {
    json!({
        "driverName": "Driver",
        "level": 1,
        "xp": 0,
        "credits": 50000,
        "totalDistanceKm": 0.0,
        "topSpeedKmh": 0.0,
        "bestTrapKmh": 0.0,
        "racesCompleted": 0,
        "wins": 0,
        "unlockedAchievements": [],
        "ownedDesktopCars": [],
        "leaderboard": [],
        "completedChallenges": [],
        "livery": "stock",
        "reflectionMode": "standard",
        "engineAudio": "v8",
        "audioEnabled": false,
        "audioVolume": 0.25,
        "perfMode": "balanced",
        "favoriteCarId": 0,
        "telemetryVisible": false
    })
}

fn init_profile_store(app: &AppHandle) -> ProfileStore {
    let dir = app
        .path()
        .app_data_dir()
        .unwrap_or_else(|_| PathBuf::from("."));
    let _ = fs::create_dir_all(&dir);
    let path = dir.join("profile.json");

    let mut base = default_profile();
    let mut raw_loaded = String::new();
    if let Ok(raw) = fs::read_to_string(&path) {
        raw_loaded = raw.clone();
        if let Ok(Value::Object(stored)) = serde_json::from_str::<Value>(&raw) {
            if let Some(base_obj) = base.as_object_mut() {
                for (k, v) in stored {
                    base_obj.insert(k, v);
                }
            }
        }
    }

    ProfileStore {
        path,
        data: base,
        last_written: raw_loaded,
        dirty: false,
        writes: 0,
    }
}

fn write_atomic(store: &mut ProfileStore) -> Result<(), String> {
    if !store.dirty {
        return Ok(());
    }
    let serialized = serde_json::to_string(&store.data).map_err(|e| e.to_string())?;
    if serialized == store.last_written {
        store.dirty = false;
        return Ok(());
    }
    if let Some(parent) = store.path.parent() {
        fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    let tmp = store.path.with_extension("json.tmp");
    fs::write(&tmp, &serialized).map_err(|e| e.to_string())?;
    if fs::rename(&tmp, &store.path).is_err() {
        fs::write(&store.path, &serialized).map_err(|e| e.to_string())?;
        let _ = fs::remove_file(&tmp);
    }
    store.last_written = serialized;
    store.dirty = false;
    store.writes += 1;
    Ok(())
}

#[tauri::command]
fn get_version(app: AppHandle) -> String {
    app.package_info().version.to_string()
}

#[tauri::command]
fn get_profile(state: State<'_, ProfileState>) -> Value {
    state
        .0
        .lock()
        .map(|s| s.data.clone())
        .unwrap_or_else(|_| default_profile())
}

#[tauri::command]
fn save_profile(state: State<'_, ProfileState>, patch: Option<Value>) -> Result<Value, String> {
    let mut store = state.0.lock().map_err(|_| "profile lock poisoned".to_string())?;
    let mut current = match store.data.clone() {
        Value::Object(map) => map,
        _ => Map::new(),
    };
    if let Some(Value::Object(updates)) = patch {
        for (k, v) in updates {
            current.insert(k, v);
        }
    }
    store.data = Value::Object(current);
    store.dirty = true;
    // Skip blocking disk write when serialized snapshot is identical
    let _ = write_atomic(&mut store);
    Ok(store.data.clone())
}

#[tauri::command]
fn flush_profile(state: State<'_, ProfileState>) -> Result<bool, String> {
    let mut store = state.0.lock().map_err(|_| "profile lock poisoned".to_string())?;
    let had_dirty = store.dirty;
    write_atomic(&mut store)?;
    Ok(had_dirty)
}

#[tauri::command]
fn reset_profile(state: State<'_, ProfileState>) -> Result<Value, String> {
    let mut store = state.0.lock().map_err(|_| "profile lock poisoned".to_string())?;
    store.data = default_profile();
    store.dirty = true;
    write_atomic(&mut store)?;
    Ok(store.data.clone())
}

#[tauri::command]
fn get_system_info(window: WebviewWindow, state: State<'_, ProfileState>) -> Value {
    let threads = std::thread::available_parallelism()
        .map(|n| n.get())
        .unwrap_or(0);
    let inner = window.inner_size().ok().map(|s| json!({ "w": s.width, "h": s.height }));
    let scale = window.scale_factor().unwrap_or(1.0);
    let (data_dir, writes) = state
        .0
        .lock()
        .map(|s| (s.path.display().to_string(), s.writes))
        .unwrap_or_default();
    json!({
        "os": std::env::consts::OS,
        "arch": std::env::consts::ARCH,
        "cpuThreads": threads,
        "windowSize": inner,
        "scaleFactor": scale,
        "fullscreen": window.is_fullscreen().unwrap_or(false),
        "maximized": window.is_maximized().unwrap_or(false),
        "profilePath": data_dir,
        "diskWrites": writes,
        "timer1ms": cfg!(target_os = "windows")
    })
}

#[tauri::command]
fn toggle_fullscreen(window: WebviewWindow) -> Result<bool, String> {
    let next = !window.is_fullscreen().map_err(|e| e.to_string())?;
    window.set_fullscreen(next).map_err(|e| e.to_string())?;
    Ok(next)
}

#[tauri::command]
fn toggle_maximize(window: WebviewWindow) -> Result<bool, String> {
    let next = !window.is_maximized().map_err(|e| e.to_string())?;
    if next {
        window.maximize().map_err(|e| e.to_string())?;
    } else {
        window.unmaximize().map_err(|e| e.to_string())?;
    }
    Ok(next)
}

#[tauri::command]
fn set_always_on_top(window: WebviewWindow, enabled: bool) -> Result<(), String> {
    window.set_always_on_top(enabled).map_err(|e| e.to_string())
}

#[tauri::command]
fn set_title(window: WebviewWindow, text: String) -> Result<(), String> {
    let clipped: String = text.chars().take(120).collect();
    window.set_title(&clipped).map_err(|e| e.to_string())
}

#[tauri::command]
fn quit_app(app: AppHandle, state: State<'_, ProfileState>) {
    if let Ok(mut store) = state.0.lock() {
        let _ = write_atomic(&mut store);
    }
    app.exit(0);
}

fn reveal_window(window: &WebviewWindow) {
    if !window.is_visible().unwrap_or(true) {
        let _ = window.show();
        let _ = window.set_focus();
    }
}

fn main() {
    #[cfg(target_os = "windows")]
    let _perf_guard = win_perf::PerfGuard::activate();

    // Safer Linux WebKitGTK compositing defaults (respects user overrides)
    #[cfg(target_os = "linux")]
    {
        if std::env::var_os("WEBKIT_DISABLE_COMPOSITING_MODE").is_none() {
            std::env::set_var("WEBKIT_DISABLE_COMPOSITING_MODE", "0");
        }
    }

    tauri::Builder::default()
        .setup(|app| {
            let store = init_profile_store(app.handle());
            app.manage(ProfileState(Mutex::new(store)));

            // Safety fallback so window always appears even if page_load stalls
            let handle = app.handle().clone();
            std::thread::spawn(move || {
                std::thread::sleep(Duration::from_millis(1600));
                if let Some(w) = handle.get_webview_window("main") {
                    reveal_window(&w);
                }
            });
            Ok(())
        })
        .on_page_load(|webview, payload| {
            if matches!(payload.event(), PageLoadEvent::Finished) {
                if let Some(w) = webview.app_handle().get_webview_window(webview.label()) {
                    reveal_window(&w);
                }
            }
        })
        .on_window_event(|window, event| {
            if matches!(event, WindowEvent::CloseRequested { .. }) {
                if let Some(state) = window.try_state::<ProfileState>() {
                    if let Ok(mut store) = state.0.lock() {
                        let _ = write_atomic(&mut store);
                    }
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            get_version,
            get_profile,
            save_profile,
            flush_profile,
            reset_profile,
            get_system_info,
            toggle_fullscreen,
            toggle_maximize,
            set_always_on_top,
            set_title,
            quit_app
        ])
        .run(tauri::generate_context!())
        .expect("error while running VELOCE Tauri application");
}
