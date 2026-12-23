#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use serde_json::{json, Map, Value};
use std::fs;
use std::path::PathBuf;
use tauri::{AppHandle, Manager, WebviewWindow};

fn default_profile() -> Value {
    json!({
        "driverName": "Driver",
        "level": 1,
        "xp": 0,
        "credits": 25000,
        "totalDistanceKm": 0.0,
        "topSpeedKmh": 0.0,
        "racesCompleted": 0,
        "wins": 0,
        "unlockedAchievements": [],
        "favoriteCarId": 0,
        "unlockFps": false,
        "telemetryVisible": false
    })
}

fn profile_path(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir.join("profile.json"))
}

fn read_profile_value(app: &AppHandle) -> Value {
    let mut base = default_profile();
    if let Ok(path) = profile_path(app) {
        if let Ok(raw) = fs::read_to_string(path) {
            if let Ok(Value::Object(stored)) = serde_json::from_str::<Value>(&raw) {
                if let Some(base_obj) = base.as_object_mut() {
                    for (k, v) in stored {
                        base_obj.insert(k, v);
                    }
                }
            }
        }
    }
    base
}

#[tauri::command]
fn get_version(app: AppHandle) -> String {
    app.package_info().version.to_string()
}

#[tauri::command]
fn get_profile(app: AppHandle) -> Value {
    read_profile_value(&app)
}

#[tauri::command]
fn save_profile(app: AppHandle, patch: Option<Value>) -> Result<Value, String> {
    let mut current = match read_profile_value(&app) {
        Value::Object(map) => map,
        _ => Map::new(),
    };
    if let Some(Value::Object(updates)) = patch {
        for (k, v) in updates {
            current.insert(k, v);
        }
    }
    let merged = Value::Object(current);
    let path = profile_path(&app)?;
    let serialized = serde_json::to_string_pretty(&merged).map_err(|e| e.to_string())?;
    fs::write(path, serialized).map_err(|e| e.to_string())?;
    Ok(merged)
}

#[tauri::command]
fn toggle_fullscreen(window: WebviewWindow) -> Result<bool, String> {
    let next = !window.is_fullscreen().map_err(|e| e.to_string())?;
    window.set_fullscreen(next).map_err(|e| e.to_string())?;
    Ok(next)
}

#[tauri::command]
fn set_title(window: WebviewWindow, text: String) -> Result<(), String> {
    let clipped: String = text.chars().take(120).collect();
    window.set_title(&clipped).map_err(|e| e.to_string())
}

#[tauri::command]
fn quit_app(app: AppHandle) {
    app.exit(0);
}

fn main() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![
            get_version,
            get_profile,
            save_profile,
            toggle_fullscreen,
            set_title,
            quit_app
        ])
        .run(tauri::generate_context!())
        .expect("error while running VELOCE Tauri application");
}
