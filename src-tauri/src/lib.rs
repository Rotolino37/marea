use std::fs;
use std::path::PathBuf;
use tauri::{AppHandle, Manager};

const DB_FILE: &str = "marea.db";

/// Cartella dei dati: il plugin SQL salva il database nella cartella di configurazione dell'app
/// (su Windows %APPDATA%\io.github.rotolino37.marea).
fn data_dir(app: &AppHandle) -> Result<PathBuf, String> {
    app.path().app_config_dir().map_err(|e| e.to_string())
}

#[tauri::command]
fn data_path(app: AppHandle) -> Result<String, String> {
    Ok(data_dir(&app)?.join(DB_FILE).to_string_lossy().into_owned())
}

/// Copia del database nella sottocartella "backups", con data e motivo nel nome.
#[tauri::command]
fn backup_db(app: AppHandle, tag: String) -> Result<String, String> {
    let dir = data_dir(&app)?;
    let src = dir.join(DB_FILE);
    if !src.exists() {
        return Ok(String::new());
    }
    let out_dir = dir.join("backups");
    fs::create_dir_all(&out_dir).map_err(|e| e.to_string())?;
    let safe: String = tag.chars().filter(|c| c.is_ascii_alphanumeric() || *c == '-' || *c == '_').take(40).collect();
    let stamp = chrono::Local::now().format("%Y%m%d-%H%M%S");
    let dst = out_dir.join(format!("marea-{stamp}-{safe}.db"));
    fs::copy(&src, &dst).map_err(|e| e.to_string())?;
    Ok(dst.to_string_lossy().into_owned())
}

/// Esporta una copia del database nel percorso scelto dall'utente.
#[tauri::command]
fn export_db(app: AppHandle, dest: String) -> Result<(), String> {
    let src = data_dir(&app)?.join(DB_FILE);
    fs::copy(&src, PathBuf::from(dest)).map(|_| ()).map_err(|e| e.to_string())
}

const RELEASES: &str = "https://github.com/Rotolino37/marea/releases/download/";

/// Scarica il programma di installazione della nuova versione, lo avvia e chiude l'app.
/// Accetta solo file delle release ufficiali del progetto su GitHub.
#[tauri::command]
async fn install_update(app: AppHandle, url: String) -> Result<(), String> {
    if !url.starts_with(RELEASES) || !url.to_lowercase().ends_with(".exe") {
        return Err("indirizzo dell'aggiornamento non valido".into());
    }
    if !cfg!(target_os = "windows") {
        return Err("installazione automatica disponibile solo su Windows".into());
    }
    let resp = tauri_plugin_http::reqwest::get(&url).await.map_err(|e| e.to_string())?;
    if !resp.status().is_success() {
        return Err(format!("download non riuscito (HTTP {})", resp.status().as_u16()));
    }
    let bytes = resp.bytes().await.map_err(|e| e.to_string())?;
    if bytes.len() < 1_000_000 || &bytes[..2] != b"MZ" {
        return Err("il file scaricato non è un programma di installazione".into());
    }
    let name = url.rsplit('/').next().unwrap_or("marea-setup.exe").to_string();
    let path = std::env::temp_dir().join(name);
    fs::write(&path, &bytes).map_err(|e| e.to_string())?;
    // /P: installazione con sola barra di avanzamento · /R: riapre Marea al termine
    std::process::Command::new(&path).args(["/P", "/R"]).spawn().map_err(|e| e.to_string())?;
    app.exit(0);
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_sql::Builder::default().build())
        .plugin(tauri_plugin_http::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(tauri::generate_handler![data_path, backup_db, export_db, install_update])
        .run(tauri::generate_context!())
        .expect("errore durante l'avvio di Marea");
}
