#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod vault;

use base64::Engine;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::{
    collections::HashMap,
    fs,
    path::PathBuf,
    sync::{
        atomic::{AtomicBool, Ordering},
        Mutex,
    },
    time::{Duration, Instant},
};
use tauri::{Emitter, Manager};
use tauri_plugin_dialog::DialogExt;
use tauri_plugin_opener::OpenerExt;

struct NativeState {
    directory: PathBuf,
    storage: Mutex<()>,
    http: reqwest::Client,
    cache: Mutex<HashMap<String, (Instant, Value)>>,
    guard_close: AtomicBool,
}

#[derive(Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
struct Connection {
    url: String,
    publishable_key: String,
    #[serde(default)]
    username: String,
    #[serde(default)]
    login_email: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Settings {
    connection: Option<Connection>,
    tmdb_configured: bool,
    comic_vine_configured: bool,
}

fn settings(state: &NativeState) -> Result<Settings, String> {
    let path = state.directory.join("connection.json");
    let connection = if path.exists() {
        Some(
            serde_json::from_slice(
                &fs::read(path).map_err(|_| "Could not read your connection settings.")?,
            )
            .map_err(|_| "Your connection settings are damaged.")?,
        )
    } else {
        None
    };
    Ok(Settings {
        connection,
        tmdb_configured: state.directory.join("tmdb.vault").exists(),
        comic_vine_configured: state.directory.join("comicvine.vault").exists(),
    })
}

#[tauri::command]
fn read_settings(state: tauri::State<NativeState>) -> Result<Settings, String> {
    let _guard = state
        .storage
        .lock()
        .map_err(|_| "Credential storage is busy.")?;
    settings(&state)
}

fn validate_connection(connection: &Connection) -> Result<(), String> {
    let url = reqwest::Url::parse(&connection.url).map_err(|_| "Enter a valid Supabase URL.")?;
    let local = url.scheme() == "http" && matches!(url.host_str(), Some("127.0.0.1" | "localhost"));
    if (url.scheme() != "https" && !local)
        || url.host_str().is_none()
        || !url.username().is_empty()
        || url.password().is_some()
        || !matches!(url.path(), "" | "/")
        || url.query().is_some()
        || url.fragment().is_some()
    {
        return Err("Enter a valid Supabase URL.".into());
    }
    if connection.publishable_key.len() < 20
        || connection.publishable_key.len() > 4096
        || connection.publishable_key.starts_with("sb_secret_")
    {
        return Err(
            "Use your Supabase publishable key, never a secret or service role key.".into(),
        );
    }
    // Legacy service_role JWTs must not be used in a desktop client either.
    if !connection.publishable_key.starts_with("sb_publishable_") {
        let claims = connection
            .publishable_key
            .split('.')
            .nth(1)
            .and_then(|part| {
                base64::engine::general_purpose::URL_SAFE_NO_PAD
                    .decode(part)
                    .ok()
            })
            .and_then(|bytes| serde_json::from_slice::<Value>(&bytes).ok());
        if claims
            .as_ref()
            .and_then(|claims| claims.get("role"))
            .and_then(Value::as_str)
            != Some("anon")
        {
            return Err(
                "Use your Supabase publishable key, never a secret or service role key.".into(),
            );
        }
    }
    if connection.username.len() > 120 || connection.login_email.len() > 254 {
        return Err("Check your username and email.".into());
    }
    Ok(())
}

#[tauri::command]
fn save_settings(
    state: tauri::State<NativeState>,
    mut connection: Connection,
    tmdb_token: Option<String>,
    comic_vine_key: Option<String>,
) -> Result<Settings, String> {
    connection.url = connection.url.trim().trim_end_matches('/').to_string();
    connection.publishable_key = connection.publishable_key.trim().to_string();
    connection.username = connection.username.trim().to_string();
    connection.login_email = connection.login_email.trim().to_string();
    validate_connection(&connection)?;
    let _guard = state
        .storage
        .lock()
        .map_err(|_| "Credential storage is busy.")?;
    let previous = settings(&state)
        .ok()
        .and_then(|settings| settings.connection);
    if previous.as_ref() != Some(&connection) {
        vault::delete(&state.directory.join("session.vault"))?;
    }
    for (name, value) in [("tmdb", tmdb_token), ("comicvine", comic_vine_key)] {
        if let Some(value) = value {
            let value = value.trim();
            let path = state.directory.join(format!("{name}.vault"));
            if value.is_empty() {
                vault::delete(&path)?;
            } else {
                vault::write(&path, value)?;
            }
        }
    }
    let bytes =
        serde_json::to_vec_pretty(&connection).map_err(|_| "Could not save your connection.")?;
    fs::write(state.directory.join("connection.json"), bytes)
        .map_err(|_| "Could not save your connection.")?;
    state
        .cache
        .lock()
        .map_err(|_| "Catalog cache is busy.")?
        .clear();
    settings(&state)
}

#[tauri::command]
fn read_session(state: tauri::State<NativeState>) -> Result<Option<String>, String> {
    let _guard = state
        .storage
        .lock()
        .map_err(|_| "Credential storage is busy.")?;
    vault::read(&state.directory.join("session.vault"))
}

#[tauri::command]
fn write_session(state: tauri::State<NativeState>, value: String) -> Result<(), String> {
    let _guard = state
        .storage
        .lock()
        .map_err(|_| "Credential storage is busy.")?;
    vault::write(&state.directory.join("session.vault"), &value)
}

#[tauri::command]
fn delete_session(state: tauri::State<NativeState>) -> Result<(), String> {
    let _guard = state
        .storage
        .lock()
        .map_err(|_| "Credential storage is busy.")?;
    vault::delete(&state.directory.join("session.vault"))
}

fn catalog_key(state: &NativeState, name: &str) -> Result<Option<String>, String> {
    let _guard = state
        .storage
        .lock()
        .map_err(|_| "Credential storage is busy.")?;
    vault::read(&state.directory.join(format!("{name}.vault")))
}

async fn catalog_json(
    state: &NativeState,
    cache_key: String,
    request: reqwest::RequestBuilder,
) -> Result<Value, String> {
    {
        let cache = state.cache.lock().map_err(|_| "Catalog cache is busy.")?;
        if let Some((time, value)) = cache.get(&cache_key) {
            if time.elapsed() < Duration::from_secs(86400) {
                return Ok(value.clone());
            }
        }
    }
    let response = request
        .send()
        .await
        .map_err(|_| "The catalog did not respond. Try again or add the title manually.")?;
    let response = response
        .error_for_status()
        .map_err(|_| "The catalog did not respond. Try again or add the title manually.")?;
    let value: Value = response
        .json()
        .await
        .map_err(|_| "The catalog did not respond. Try again or add the title manually.")?;
    let mut cache = state.cache.lock().map_err(|_| "Catalog cache is busy.")?;
    if cache.len() >= 64 {
        cache.clear();
    }
    cache.insert(cache_key, (Instant::now(), value.clone()));
    Ok(value)
}

#[tauri::command]
async fn search_catalog(
    state: tauri::State<'_, NativeState>,
    kind: String,
    query: String,
    locale: String,
) -> Result<Value, String> {
    let query: String = query.trim().chars().take(180).collect();
    if query.chars().count() < 2 {
        return Ok(json!({"provider": "none", "data": {}}));
    }
    let spanish = locale == "es";
    let (provider, request) = match kind.as_str() {
        "movie" | "series" => {
            let Some(token) = catalog_key(&state, "tmdb")? else {
                return Ok(
                    json!({"provider": "none", "data": {}, "notice": "Movie and TV search is not configured. You can add titles manually."}),
                );
            };
            let media = if kind == "movie" { "movie" } else { "tv" };
            (
                "tmdb",
                state
                    .http
                    .get(format!("https://api.themoviedb.org/3/search/{media}"))
                    .bearer_auth(token)
                    .query(&[
                        ("query", query.as_str()),
                        ("language", if spanish { "es-ES" } else { "en-US" }),
                        ("include_adult", "false"),
                    ]),
            )
        }
        "game" => (
            "steam",
            state
                .http
                .get("https://store.steampowered.com/api/storesearch/")
                .query(&[
                    ("term", query.as_str()),
                    ("l", if spanish { "spanish" } else { "english" }),
                    ("cc", "US"),
                ]),
        ),
        "book" | "comic" => {
            let comic_key = if kind == "comic" {
                catalog_key(&state, "comicvine")?
            } else {
                None
            };
            if let Some(key) = comic_key {
                (
                    "comicvine",
                    state
                        .http
                        .get("https://comicvine.gamespot.com/api/search/")
                        .query(&[
                            ("api_key", key.as_str()),
                            ("format", "json"),
                            ("resources", "volume"),
                            ("limit", "12"),
                            ("query", query.as_str()),
                            ("field_list", "id,name,start_year,publisher,image"),
                        ]),
                )
            } else {
                (
                    "openlibrary",
                    state
                        .http
                        .get("https://openlibrary.org/search.json")
                        .query(&[
                            ("q", query.as_str()),
                            ("limit", "12"),
                            ("fields", "key,title,author_name,first_publish_year,cover_i"),
                        ]),
                )
            }
        }
        _ => return Err("Unknown catalog.".into()),
    };
    let data = catalog_json(
        &state,
        format!("search:{provider}:{kind}:{locale}:{query}"),
        request,
    )
    .await?;
    Ok(json!({"provider": provider, "data": data}))
}

#[tauri::command]
async fn catalog_backdrop(
    state: tauri::State<'_, NativeState>,
    kind: String,
    id: u32,
) -> Result<Value, String> {
    if id == 0 || id > 2147483647 || !matches!(kind.as_str(), "movie" | "series") {
        return Err("Invalid title.".into());
    }
    let Some(token) = catalog_key(&state, "tmdb")? else {
        return Ok(Value::Null);
    };
    let media = if kind == "movie" { "movie" } else { "tv" };
    let request = state
        .http
        .get(format!("https://api.themoviedb.org/3/{media}/{id}/images"))
        .bearer_auth(token)
        .query(&[("include_image_language", "null,en")]);
    catalog_json(&state, format!("backdrop:{kind}:{id}"), request).await
}

#[tauri::command]
async fn export_file(
    app: tauri::AppHandle,
    content: String,
    filename: String,
) -> Result<(), String> {
    if content.len() > 32 * 1024 * 1024 {
        return Err("Export is too large.".into());
    }
    let filename: String = filename
        .chars()
        .map(|c| {
            if c.is_control() || "<>:\"/\\|?*".contains(c) {
                '-'
            } else {
                c
            }
        })
        .take(180)
        .collect();
    tauri::async_runtime::spawn_blocking(move || {
        let Some(file) = app
            .dialog()
            .file()
            .set_file_name(&filename)
            .blocking_save_file()
        else {
            return Ok(());
        };
        let path = file
            .into_path()
            .map_err(|_| "Choose a file on this computer.")?;
        fs::write(path, content).map_err(|_| "Could not export. Try again.".into())
    })
    .await
    .map_err(|_| "Could not export. Try again.")?
}

#[tauri::command]
fn open_external(app: tauri::AppHandle, url: String) -> Result<(), String> {
    let parsed = reqwest::Url::parse(&url).map_err(|_| "Invalid link.")?;
    if !matches!(parsed.scheme(), "https" | "http")
        || !parsed.username().is_empty()
        || parsed.password().is_some()
    {
        return Err("Invalid link.".into());
    }
    app.opener()
        .open_url(parsed.as_str(), None::<&str>)
        .map_err(|_| "Could not open the link.".into())
}

#[tauri::command]
fn finish_close(app: tauri::AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.destroy();
    }
}

#[tauri::command]
fn set_window_theme(app: tauri::AppHandle, theme: String) {
    let theme = if theme == "light" {
        tauri::Theme::Light
    } else {
        tauri::Theme::Dark
    };
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.set_theme(Some(theme));
    }
}

#[tauri::command]
fn enable_close_guard(state: tauri::State<NativeState>) {
    state.guard_close.store(true, Ordering::Relaxed);
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _, _| {
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.unminimize();
                let _ = window.set_focus();
            }
        }))
        .plugin(tauri_plugin_window_state::Builder::default().build())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(tauri::generate_handler![
            read_settings,
            save_settings,
            read_session,
            write_session,
            delete_session,
            search_catalog,
            catalog_backdrop,
            export_file,
            open_external,
            finish_close,
            enable_close_guard,
            set_window_theme,
        ])
        .setup(|app| {
            let directory = app.path().app_config_dir()?;
            fs::create_dir_all(&directory)?;
            app.manage(NativeState {
                directory,
                storage: Mutex::new(()),
                http: reqwest::Client::builder()
                    .timeout(Duration::from_secs(12))
                    .redirect(reqwest::redirect::Policy::none())
                    .user_agent("tick/0.1 (desktop media checklist)")
                    .build()?,
                cache: Mutex::new(HashMap::new()),
                guard_close: AtomicBool::new(false),
            });
            let window = tauri::WebviewWindowBuilder::new(
                app,
                "main",
                tauri::WebviewUrl::App("index.html".into()),
            )
            .title("tick")
            .theme(Some(tauri::Theme::Dark))
            .inner_size(1440.0, 900.0)
            .min_inner_size(900.0, 620.0)
            .background_color(tauri::window::Color(10, 10, 10, 255))
            .on_navigation(|url| {
                matches!(url.scheme(), "tauri" | "about")
                    || (url.scheme() == "http" && url.host_str() == Some("tauri.localhost"))
                    || (cfg!(debug_assertions)
                        && url.scheme() == "http"
                        && url.host_str() == Some("127.0.0.1")
                        && url.port() == Some(1420))
            })
            .build()?;
            let handle = app.handle().clone();
            window.on_window_event(move |event| {
                if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                    if handle
                        .state::<NativeState>()
                        .guard_close
                        .load(Ordering::Relaxed)
                    {
                        api.prevent_close();
                        let _ = handle.emit("tick-close-requested", ());
                    }
                }
            });
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("Could not start tick");
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn connection_requires_public_key_and_safe_origin() {
        let mut connection = Connection {
            url: "https://example.supabase.co".into(),
            publishable_key: "sb_publishable_example_key".into(),
            username: String::new(),
            login_email: String::new(),
        };
        assert!(validate_connection(&connection).is_ok());
        connection.publishable_key = "sb_secret_never_in_a_client".into();
        assert!(validate_connection(&connection).is_err());
        connection.publishable_key = "sb_publishable_example_key".into();
        connection.url = "https://example.supabase.co/path".into();
        assert!(validate_connection(&connection).is_err());
        connection.url = "http://example.com".into();
        assert!(validate_connection(&connection).is_err());
    }
}
