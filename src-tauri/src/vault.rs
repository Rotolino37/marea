//! Archivio cifrato e accessi alternativi.
//!
//! La cifratura (AES-256-GCM, chiave dati avvolta dalla password con PBKDF2) avviene nell'app con
//! WebCrypto: qui ci sono solo i file, la protezione di Windows (DPAPI) per Windows Hello e OIDC,
//! la verifica di Windows Hello e il flusso OIDC con redirect locale.

#[allow(unused_imports)]
use base64::{engine::general_purpose::{STANDARD, URL_SAFE_NO_PAD}, Engine};
use serde_json::{json, Value};
use std::fs;
use std::io::{Read, Write};
use std::path::PathBuf;
use tauri::{AppHandle, Manager};

pub const HEADER: &str = "vault.json";
pub const DATA: &str = "marea.db.enc";
pub const PLAIN: &str = "marea.db";

fn dir(app: &AppHandle) -> Result<PathBuf, String> {
    app.path().app_config_dir().map_err(|e| e.to_string())
}

fn write_atomic(path: &PathBuf, bytes: &[u8]) -> Result<(), String> {
    let tmp = path.with_extension("tmp");
    fs::write(&tmp, bytes).map_err(|e| e.to_string())?;
    fs::rename(&tmp, path).map_err(|e| e.to_string())
}

fn raw_body(req: &tauri::ipc::Request) -> Result<Vec<u8>, String> {
    match req.body() {
        tauri::ipc::InvokeBody::Raw(b) => Ok(b.clone()),
        _ => Err("dati attesi in formato binario".into()),
    }
}

/// Se esiste l'archivio cifrato, un eventuale database in chiaro rimasto (eliminazione non riuscita) viene rimosso.
#[tauri::command]
pub fn vault_exists(app: AppHandle) -> Result<bool, String> {
    let d = dir(&app)?;
    let on = d.join(HEADER).exists() && d.join(DATA).exists();
    if on {
        for name in [PLAIN, "marea.db-wal", "marea.db-shm", "marea.db-journal", "mcp-snapshot.json"] {
            let p = d.join(name);
            if p.exists() { shred(&p); }
        }
    }
    Ok(on)
}

#[tauri::command]
pub fn vault_header(app: AppHandle) -> Result<String, String> {
    fs::read_to_string(dir(&app)?.join(HEADER)).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn vault_write_header(app: AppHandle, header: String) -> Result<(), String> {
    serde_json::from_str::<Value>(&header).map_err(|e| e.to_string())?;
    let d = dir(&app)?;
    fs::create_dir_all(&d).map_err(|e| e.to_string())?;
    write_atomic(&d.join(HEADER), header.as_bytes())
}

/// Dati cifrati (vettore di inizializzazione + testo cifrato), restituiti come ArrayBuffer.
#[tauri::command]
pub fn vault_read_data(app: AppHandle) -> Result<tauri::ipc::Response, String> {
    let b = fs::read(dir(&app)?.join(DATA)).map_err(|e| e.to_string())?;
    Ok(tauri::ipc::Response::new(b))
}

#[tauri::command]
pub fn vault_write_data(app: AppHandle, request: tauri::ipc::Request) -> Result<(), String> {
    let bytes = raw_body(&request)?;
    if bytes.len() < 28 { return Err("dati cifrati non validi".into()); }
    let d = dir(&app)?;
    fs::create_dir_all(&d).map_err(|e| e.to_string())?;
    write_atomic(&d.join(DATA), &bytes)
}

/// Database in chiaro, per la migrazione verso l'archivio cifrato.
#[tauri::command]
pub fn plain_db_read(app: AppHandle) -> Result<tauri::ipc::Response, String> {
    let p = dir(&app)?.join(PLAIN);
    let wal = dir(&app)?.join("marea.db-wal");
    if fs::metadata(&wal).map(|m| m.len() > 0).unwrap_or(false) {
        return Err("il database è ancora aperto: chiudi e riapri Marea, poi riprova".into());
    }
    let b = if p.exists() { fs::read(p).map_err(|e| e.to_string())? } else { vec![] };
    Ok(tauri::ipc::Response::new(b))
}

#[tauri::command]
pub fn plain_db_write(app: AppHandle, request: tauri::ipc::Request) -> Result<(), String> {
    let bytes = raw_body(&request)?;
    if !bytes.starts_with(b"SQLite format 3\0") { return Err("non è un database SQLite".into()); }
    write_atomic(&dir(&app)?.join(PLAIN), &bytes)
}

/// Sovrascrive e rimuove un file (per quanto possibile su SSD e file system moderni).
fn shred(p: &PathBuf) {
    if let Ok(meta) = fs::metadata(p) {
        if let Ok(mut f) = fs::OpenOptions::new().write(true).open(p) {
            let zeros = vec![0u8; 64 * 1024];
            let mut left = meta.len();
            while left > 0 {
                let n = left.min(zeros.len() as u64) as usize;
                if f.write_all(&zeros[..n]).is_err() { break; }
                left -= n as u64;
            }
            let _ = f.sync_all();
        }
        let _ = fs::remove_file(p);
    }
}

/// Dopo la cifratura: elimina il database in chiaro, i file di appoggio e (se richiesto) le copie in "backups".
#[tauri::command]
pub fn plain_db_remove(app: AppHandle, backups: bool) -> Result<u32, String> {
    let d = dir(&app)?;
    let mut n = 0;
    for name in [PLAIN, "marea.db-wal", "marea.db-shm", "marea.db-journal", "mcp-snapshot.json"] {
        let p = d.join(name);
        if p.exists() { shred(&p); n += 1; }
    }
    if d.join(PLAIN).exists() { return Err("il database in chiaro è ancora in uso: chiudi e riapri Marea per completare".into()); }
    if backups {
        if let Ok(rd) = fs::read_dir(d.join("backups")) {
            for e in rd.flatten() {
                let p = e.path();
                if p.extension().map(|x| x == "db").unwrap_or(false) { shred(&p); n += 1; }
            }
        }
    }
    Ok(n)
}

#[tauri::command]
pub fn vault_remove(app: AppHandle) -> Result<(), String> {
    let d = dir(&app)?;
    for name in [HEADER, DATA] { let p = d.join(name); if p.exists() { fs::remove_file(p).map_err(|e| e.to_string())?; } }
    Ok(())
}

// ---------- protezione di Windows (DPAPI) e Windows Hello ----------

#[cfg(windows)]
mod win {
    use windows::core::HSTRING;
    use windows::Security::Credentials::UI::{UserConsentVerificationResult, UserConsentVerifier, UserConsentVerifierAvailability};
    use windows::Win32::Foundation::{LocalFree, HLOCAL, HWND};
    use windows::Win32::Security::Cryptography::{CryptProtectData, CryptUnprotectData, CRYPT_INTEGER_BLOB, CRYPTPROTECT_UI_FORBIDDEN};
    use windows::Win32::System::WinRT::IUserConsentVerifierInterop;

    const ENTROPY: &[u8] = b"io.github.rotolino37.marea/vault/v1";

    fn blob(b: &[u8]) -> CRYPT_INTEGER_BLOB { CRYPT_INTEGER_BLOB { cbData: b.len() as u32, pbData: b.as_ptr() as *mut u8 } }

    pub fn protect(data: &[u8]) -> Result<Vec<u8>, String> {
        let input = blob(data);
        let ent = blob(ENTROPY);
        let mut out = CRYPT_INTEGER_BLOB::default();
        unsafe {
            CryptProtectData(&input, &HSTRING::from("Marea"), Some(&ent), None, None, CRYPTPROTECT_UI_FORBIDDEN, &mut out).map_err(|e| e.to_string())?;
            let v = std::slice::from_raw_parts(out.pbData, out.cbData as usize).to_vec();
            let _ = LocalFree(Some(HLOCAL(out.pbData as _)));
            Ok(v)
        }
    }

    pub fn unprotect(data: &[u8]) -> Result<Vec<u8>, String> {
        let input = blob(data);
        let ent = blob(ENTROPY);
        let mut out = CRYPT_INTEGER_BLOB::default();
        unsafe {
            CryptUnprotectData(&input, None, Some(&ent), None, None, CRYPTPROTECT_UI_FORBIDDEN, &mut out).map_err(|e| e.to_string())?;
            let v = std::slice::from_raw_parts(out.pbData, out.cbData as usize).to_vec();
            let _ = LocalFree(Some(HLOCAL(out.pbData as _)));
            Ok(v)
        }
    }

    pub fn hello_available() -> bool {
        UserConsentVerifier::CheckAvailabilityAsync()
            .and_then(|op| op.join())
            .map(|a| a == UserConsentVerifierAvailability::Available)
            .unwrap_or(false)
    }

    /// Chiede a Windows Hello (volto, impronta o PIN) di confermare l'identità, con la finestra di Marea come proprietaria.
    pub fn hello_verify(hwnd: isize, message: &str) -> Result<bool, String> {
        let msg = HSTRING::from(message);
        let res = unsafe {
            let interop: IUserConsentVerifierInterop = windows::core::factory::<UserConsentVerifier, IUserConsentVerifierInterop>().map_err(|e| e.to_string())?;
            let op: windows_future::IAsyncOperation<UserConsentVerificationResult> =
                interop.RequestVerificationForWindowAsync(HWND(hwnd as _), &msg).map_err(|e| e.to_string())?;
            op.join().map_err(|e| e.to_string())?
        };
        Ok(res == UserConsentVerificationResult::Verified)
    }
}

#[cfg(windows)]
fn window_handle(app: &AppHandle) -> Result<isize, String> {
    let w = app.get_webview_window("main").ok_or("finestra non trovata")?;
    let h = w.hwnd().map_err(|e| e.to_string())?;
    Ok(h.0 as isize)
}

#[tauri::command]
pub async fn hello_available() -> bool {
    #[cfg(windows)]
    { tauri::async_runtime::spawn_blocking(win::hello_available).await.unwrap_or(false) }
    #[cfg(not(windows))]
    { false }
}

/// Verifica con Windows Hello e protegge la chiave dati con DPAPI. Restituisce il blob in base64.
#[tauri::command]
pub async fn hello_enroll(app: AppHandle, key: String, message: String) -> Result<String, String> {
    #[cfg(windows)]
    {
        let hwnd = window_handle(&app)?;
        let raw = STANDARD.decode(key).map_err(|e| e.to_string())?;
        tauri::async_runtime::spawn_blocking(move || {
            if !win::hello_verify(hwnd, &message)? { return Err("verifica annullata".to_string()); }
            win::protect(&raw).map(|b| STANDARD.encode(b))
        }).await.map_err(|e| e.to_string())?
    }
    #[cfg(not(windows))]
    { let _ = (app, key, message); Err("Windows Hello è disponibile solo su Windows".into()) }
}

/// Sblocco con Windows Hello: la chiave esce solo se la verifica riesce.
#[tauri::command]
pub async fn hello_unlock(app: AppHandle, blob: String, message: String) -> Result<String, String> {
    #[cfg(windows)]
    {
        let hwnd = window_handle(&app)?;
        let raw = STANDARD.decode(blob).map_err(|e| e.to_string())?;
        tauri::async_runtime::spawn_blocking(move || {
            if !win::hello_verify(hwnd, &message)? { return Err("verifica annullata".to_string()); }
            win::unprotect(&raw).map(|b| STANDARD.encode(b))
        }).await.map_err(|e| e.to_string())?
    }
    #[cfg(not(windows))]
    { let _ = (app, blob, message); Err("Windows Hello è disponibile solo su Windows".into()) }
}

/// Protegge la chiave per l'accesso OIDC (legata all'utente di Windows).
#[tauri::command]
pub fn dpapi_protect(key: String) -> Result<String, String> {
    #[cfg(windows)]
    { let raw = STANDARD.decode(key).map_err(|e| e.to_string())?; win::protect(&raw).map(|b| STANDARD.encode(b)) }
    #[cfg(not(windows))]
    { let _ = key; Err("disponibile solo su Windows".into()) }
}

// ---------- OIDC: authorization code + PKCE con redirect su 127.0.0.1 ----------

#[derive(serde::Deserialize)]
pub struct OidcParams {
    issuer: String,
    client_id: String,
    client_secret: Option<String>,
    port: u16,
    scopes: Option<String>,
    verifier: String,
    challenge: String,
    state: String,
    nonce: String,
}

fn http() -> Result<tauri_plugin_http::reqwest::Client, String> {
    tauri_plugin_http::reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(20))
        .user_agent(concat!("Marea/", env!("CARGO_PKG_VERSION")))
        .build()
        .map_err(|e| e.to_string())
}

fn page(ok: bool) -> String {
    let (title, text) = if ok { ("Accesso riuscito", "Puoi chiudere questa scheda e tornare a Marea.") } else { ("Accesso non riuscito", "Torna a Marea e riprova.") };
    let body = format!("<!doctype html><meta charset=utf-8><title>{title}</title><body style=\"font-family:system-ui;display:grid;place-items:center;height:90vh;color:#123\"><div><h1 style=\"font-size:22px\">{title}</h1><p>{text}</p></div>");
    format!("HTTP/1.1 200 OK\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}", body.len(), body)
}

/// Attende il redirect del provider sulla porta locale e restituisce il codice.
fn wait_code(listener: std::net::TcpListener, state: &str) -> Result<String, String> {
    listener.set_nonblocking(false).map_err(|e| e.to_string())?;
    let deadline = std::time::Instant::now() + std::time::Duration::from_secs(300);
    loop {
        if std::time::Instant::now() > deadline { return Err("tempo scaduto: accesso non completato".into()); }
        let (mut s, _) = listener.accept().map_err(|e| e.to_string())?;
        let _ = s.set_read_timeout(Some(std::time::Duration::from_secs(5)));
        let mut buf = [0u8; 8192];
        let n = s.read(&mut buf).unwrap_or(0);
        let req = String::from_utf8_lossy(&buf[..n]);
        let path = req.lines().next().and_then(|l| l.split_whitespace().nth(1)).unwrap_or("/");
        if !path.starts_with("/callback") { let _ = s.write_all(b"HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\nConnection: close\r\n\r\n"); continue; }
        let url = tauri_plugin_http::reqwest::Url::parse(&format!("http://127.0.0.1{path}")).map_err(|e| e.to_string())?;
        let q: std::collections::HashMap<String, String> = url.query_pairs().into_owned().collect();
        let ok = q.get("state").map(|s| s == state).unwrap_or(false) && q.contains_key("code");
        let _ = s.write_all(page(ok).as_bytes());
        if let Some(err) = q.get("error") { return Err(format!("il provider ha rifiutato l'accesso: {err} {}", q.get("error_description").cloned().unwrap_or_default())); }
        if !ok { return Err("risposta del provider non valida".into()); }
        return Ok(q["code"].clone());
    }
}

/// Accesso OIDC completo. Restituisce le informazioni del token di identità (sub, nome, email).
#[tauri::command]
pub async fn oidc_login(app: AppHandle, p: OidcParams) -> Result<Value, String> {
    let issuer = p.issuer.trim_end_matches('/').to_string();
    if !issuer.starts_with("https://") && !issuer.starts_with("http://127.0.0.1") && !issuer.starts_with("http://localhost") {
        return Err("l'indirizzo del provider deve usare https".into());
    }
    let client = http()?;
    let disc_raw = client.get(format!("{issuer}/.well-known/openid-configuration")).send().await.map_err(|e| e.to_string())?
        .bytes().await.map_err(|e| e.to_string())?;
    let disc: Value = serde_json::from_slice(&disc_raw).map_err(|e| format!("configurazione OIDC non leggibile: {e}"))?;
    let auth_ep = disc["authorization_endpoint"].as_str().ok_or("authorization_endpoint mancante")?.to_string();
    let token_ep = disc["token_endpoint"].as_str().ok_or("token_endpoint mancante")?.to_string();
    if disc["issuer"].as_str().map(|s| s.trim_end_matches('/')) != Some(issuer.as_str()) { return Err("l'issuer dichiarato dal provider non corrisponde".into()); }

    let listener = std::net::TcpListener::bind(("127.0.0.1", p.port)).map_err(|e| format!("porta {} occupata: {e}", p.port))?;
    let redirect = format!("http://127.0.0.1:{}/callback", p.port);
    let mut url = tauri_plugin_http::reqwest::Url::parse(&auth_ep).map_err(|e| e.to_string())?;
    url.query_pairs_mut()
        .append_pair("response_type", "code")
        .append_pair("client_id", &p.client_id)
        .append_pair("redirect_uri", &redirect)
        .append_pair("scope", p.scopes.as_deref().unwrap_or("openid profile email"))
        .append_pair("state", &p.state)
        .append_pair("nonce", &p.nonce)
        .append_pair("code_challenge", &p.challenge)
        .append_pair("code_challenge_method", "S256");
    use tauri_plugin_opener::OpenerExt;
    app.opener().open_url(url.as_str(), None::<&str>).map_err(|e| e.to_string())?;

    let state = p.state.clone();
    let code = tauri::async_runtime::spawn_blocking(move || wait_code(listener, &state)).await.map_err(|e| e.to_string())??;

    let mut form = vec![
        ("grant_type", "authorization_code".to_string()), ("code", code), ("redirect_uri", redirect),
        ("client_id", p.client_id.clone()), ("code_verifier", p.verifier.clone()),
    ];
    if let Some(s) = p.client_secret.as_ref().filter(|s| !s.is_empty()) { form.push(("client_secret", s.clone())); }
    let resp = client.post(&token_ep).form(&form).send().await.map_err(|e| e.to_string())?;
    let status = resp.status();
    let tok: Value = serde_json::from_slice(&resp.bytes().await.map_err(|e| e.to_string())?).map_err(|e| e.to_string())?;
    if !status.is_success() { return Err(format!("scambio del codice rifiutato: {}", tok["error_description"].as_str().or(tok["error"].as_str()).unwrap_or("errore"))); }
    // token ricevuto direttamente dal token endpoint via TLS: la verifica TLS vale come verifica dell'emittente (OIDC Core 3.1.3.7)
    let idt = tok["id_token"].as_str().ok_or("id_token mancante")?;
    let payload = idt.split('.').nth(1).ok_or("id_token non valido")?;
    let claims: Value = serde_json::from_slice(&URL_SAFE_NO_PAD.decode(payload.trim_end_matches('=')).map_err(|e| e.to_string())?).map_err(|e| e.to_string())?;
    if claims["iss"].as_str().map(|s| s.trim_end_matches('/')) != Some(issuer.as_str()) { return Err("emittente del token non valido".into()); }
    let aud_ok = match &claims["aud"] { Value::String(s) => s == &p.client_id, Value::Array(a) => a.iter().any(|x| x.as_str() == Some(&p.client_id)), _ => false };
    if !aud_ok { return Err("destinatario del token non valido".into()); }
    if claims["nonce"].as_str() != Some(p.nonce.as_str()) { return Err("nonce del token non valido".into()); }
    let now = chrono::Utc::now().timestamp();
    if claims["exp"].as_i64().map(|e| e < now - 60).unwrap_or(true) { return Err("token scaduto".into()); }
    Ok(json!({ "sub": claims["sub"], "name": claims["name"], "preferred_username": claims["preferred_username"], "email": claims["email"] }))
}

/// Sblocco OIDC: la chiave protetta da Windows esce solo dopo un accesso riuscito con lo stesso utente.
#[tauri::command]
pub async fn oidc_unlock(app: AppHandle, p: OidcParams, sub: String, blob: String) -> Result<String, String> {
    let info = oidc_login(app, p).await?;
    if info["sub"].as_str() != Some(sub.as_str()) { return Err("l'utente OIDC non è quello configurato".into()); }
    #[cfg(windows)]
    { let raw = STANDARD.decode(blob).map_err(|e| e.to_string())?; win::unprotect(&raw).map(|b| STANDARD.encode(b)) }
    #[cfg(not(windows))]
    { let _ = blob; Err("disponibile solo su Windows".into()) }
}
