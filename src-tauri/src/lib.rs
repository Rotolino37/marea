pub mod mcp;
pub mod vault;
pub mod markets;

use serde_json::{json, Value};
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

/// Fotografia del portafoglio per il connettore MCP. Scritta solo se il connettore è attivo.
#[tauri::command]
fn write_mcp_snapshot(app: AppHandle, json: String) -> Result<(), String> {
    serde_json::from_str::<Value>(&json).map_err(|e| e.to_string())?;
    let dir = data_dir(&app)?;
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let tmp = dir.join("mcp-snapshot.tmp");
    fs::write(&tmp, json).map_err(|e| e.to_string())?;
    fs::rename(&tmp, dir.join(mcp::SNAPSHOT)).map_err(|e| e.to_string())
}

#[tauri::command]
fn clear_mcp_snapshot(app: AppHandle) -> Result<(), String> {
    let p = data_dir(&app)?.join(mcp::SNAPSHOT);
    if p.exists() { fs::remove_file(p).map_err(|e| e.to_string())?; }
    Ok(())
}

fn claude_config_path() -> Option<PathBuf> {
    let base = if cfg!(target_os = "windows") {
        std::env::var_os("APPDATA").map(PathBuf::from)
    } else if cfg!(target_os = "macos") {
        std::env::var_os("HOME").map(|h| PathBuf::from(h).join("Library").join("Application Support"))
    } else {
        std::env::var_os("XDG_CONFIG_HOME").filter(|v| !v.is_empty()).map(PathBuf::from)
            .or_else(|| std::env::var_os("HOME").map(|h| PathBuf::from(h).join(".config")))
    }?;
    Some(base.join("Claude").join("claude_desktop_config.json"))
}

/// Percorso dell'eseguibile e stato della configurazione di Claude Desktop.
#[tauri::command]
fn mcp_info() -> Result<Value, String> {
    let exe = std::env::current_exe().map_err(|e| e.to_string())?.to_string_lossy().into_owned();
    let cfg = claude_config_path();
    let installed = cfg.as_ref().and_then(|p| fs::read_to_string(p).ok())
        .and_then(|t| serde_json::from_str::<Value>(&t).ok())
        .map(|v| v["mcpServers"]["marea"]["command"].as_str() == Some(exe.as_str()))
        .unwrap_or(false);
    Ok(json!({ "exe": exe, "claude_config": cfg.map(|p| p.to_string_lossy().into_owned()), "installed": installed }))
}

/// Aggiunge Marea ai server MCP di Claude Desktop, con copia di sicurezza del file originale.
#[tauri::command]
fn install_claude_config() -> Result<String, String> {
    let path = claude_config_path().ok_or("cartella di Claude Desktop non trovata")?;
    let exe = std::env::current_exe().map_err(|e| e.to_string())?.to_string_lossy().into_owned();
    let mut cfg: Value = if path.exists() {
        let text = fs::read_to_string(&path).map_err(|e| e.to_string())?;
        fs::write(path.with_extension("json.bak"), &text).map_err(|e| e.to_string())?;
        if text.trim().is_empty() { json!({}) } else { serde_json::from_str(&text).map_err(|e| format!("il file di Claude Desktop non è JSON valido: {e}"))? }
    } else {
        fs::create_dir_all(path.parent().unwrap()).map_err(|e| e.to_string())?;
        json!({})
    };
    if !cfg.is_object() { return Err("il file di Claude Desktop ha un formato inatteso".into()); }
    if !cfg["mcpServers"].is_object() { cfg["mcpServers"] = json!({}); }
    cfg["mcpServers"]["marea"] = json!({ "command": exe, "args": ["--mcp"] });
    fs::write(&path, serde_json::to_string_pretty(&cfg).unwrap()).map_err(|e| e.to_string())?;
    Ok(path.to_string_lossy().into_owned())
}

/// Copia di sicurezza in una cartella scelta dall'utente, mantenendo solo le ultime `keep`.
/// Con l'archivio cifrato copia i file cifrati, altrimenti il database.
#[tauri::command]
fn backup_to(app: AppHandle, dest: String, keep: u32) -> Result<String, String> {
    let src_dir = data_dir(&app)?;
    let out = PathBuf::from(&dest);
    fs::create_dir_all(&out).map_err(|e| e.to_string())?;
    let stamp = chrono::Local::now().format("%Y%m%d-%H%M%S").to_string();
    let enc = src_dir.join(vault::HEADER).exists();
    let files: Vec<(&str, String)> = if enc {
        vec![(vault::HEADER, format!("marea-{stamp}.vault.json")), (vault::DATA, format!("marea-{stamp}.db.enc"))]
    } else {
        vec![(DB_FILE, format!("marea-{stamp}.db"))]
    };
    for (src, name) in &files {
        let p = src_dir.join(src);
        if !p.exists() { return Err(format!("{src} non trovato")); }
        fs::copy(&p, out.join(name)).map_err(|e| e.to_string())?;
    }
    // rotazione: raggruppa per data nel nome
    let mut stamps: Vec<String> = fs::read_dir(&out).map_err(|e| e.to_string())?.flatten()
        .filter_map(|e| e.file_name().to_str().map(|s| s.to_string()))
        .filter(|n| n.starts_with("marea-") && (n.ends_with(".db") || n.ends_with(".db.enc") || n.ends_with(".vault.json")))
        .map(|n| n[6..21.min(n.len())].to_string())
        .collect();
    stamps.sort();
    stamps.dedup();
    let keep = keep.max(1) as usize;
    if stamps.len() > keep {
        for old in &stamps[..stamps.len() - keep] {
            for ext in [".db", ".db.enc", ".vault.json"] {
                let p = out.join(format!("marea-{old}{ext}"));
                if p.exists() { let _ = fs::remove_file(p); }
            }
        }
    }
    Ok(out.join(&files[0].1).to_string_lossy().into_owned())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_sql::Builder::default().build())
        .plugin(tauri_plugin_http::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_notification::init())
        .invoke_handler(tauri::generate_handler![data_path, backup_db, export_db, install_update, write_mcp_snapshot, clear_mcp_snapshot, mcp_info, install_claude_config, backup_to,
            vault::vault_exists, vault::vault_header, vault::vault_write_header, vault::vault_read_data, vault::vault_write_data,
            vault::plain_db_read, vault::plain_db_write, vault::plain_db_remove, vault::vault_remove,
            vault::hello_available, vault::hello_enroll, vault::hello_unlock, vault::dpapi_protect, vault::oidc_login, vault::oidc_unlock,
            markets::yahoo_summary, markets::yahoo_detail, markets::fetch_feeds])
        .run(tauri::generate_context!())
        .expect("errore durante l'avvio di Marea");
}
