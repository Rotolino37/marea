use serde::Deserialize;
use std::collections::HashMap;
use std::net::IpAddr;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, OnceLock};
use std::time::Duration;
use tauri::ipc::Channel;
use tauri_plugin_http::reqwest::{redirect::Policy, Client, Method, Url};

const MAX_BODY: usize = 1_000_000;
const MAX_REPLY: usize = 8_000_000;

fn running() -> &'static Mutex<HashMap<String, Arc<AtomicBool>>> {
    static R: OnceLock<Mutex<HashMap<String, Arc<AtomicBool>>>> = OnceLock::new();
    R.get_or_init(|| Mutex::new(HashMap::new()))
}

#[derive(Deserialize)]
pub struct AiRequest { url: String, method: String, headers: HashMap<String, String>, body: Option<String> }

fn local_host(host: &str) -> bool {
    let h = host.trim_start_matches('[').trim_end_matches(']').to_ascii_lowercase();
    if h == "localhost" || h.ends_with(".local") || h.ends_with(".lan") || h.ends_with(".home.arpa") { return true; }
    match h.parse::<IpAddr>() {
        Ok(IpAddr::V4(a)) => a.is_loopback() || a.is_private(),
        Ok(IpAddr::V6(a)) => a.is_loopback() || (a.segments()[0] & 0xfe00) == 0xfc00,
        Err(_) => false,
    }
}

pub fn allowed(raw: &str) -> Result<Url, String> {
    let u = Url::parse(raw).map_err(|_| "indirizzo non valido".to_string())?;
    if !u.username().is_empty() || u.password().is_some() { return Err("indirizzo non valido".into()); }
    match u.scheme() {
        "https" => Ok(u),
        "http" if u.host_str().is_some_and(local_host) => Ok(u),
        _ => Err("serve https, oppure un indirizzo della rete locale".into()),
    }
}

fn take_text(pending: &mut Vec<u8>) -> String {
    let end = match std::str::from_utf8(pending) {
        Ok(_) => pending.len(),
        Err(e) if e.error_len().is_none() => e.valid_up_to(),
        Err(_) => pending.len(),
    };
    let rest = pending.split_off(end);
    String::from_utf8_lossy(&std::mem::replace(pending, rest)).into_owned()
}

#[tauri::command]
pub async fn ai_request(id: String, req: AiRequest, on_chunk: Channel<String>) -> Result<u16, String> {
    let url = allowed(&req.url)?;
    if req.body.as_ref().is_some_and(|b| b.len() > MAX_BODY) { return Err("richiesta troppo grande".into()); }
    let method = if req.method == "GET" { Method::GET } else { Method::POST };
    let client = Client::builder().redirect(Policy::none()).connect_timeout(Duration::from_secs(15)).build().map_err(|e| e.to_string())?;
    let mut b = client.request(method, url);
    for (k, v) in &req.headers { b = b.header(k.as_str(), v.as_str()); }
    if let Some(body) = req.body { b = b.body(body); }
    let stop = Arc::new(AtomicBool::new(false));
    running().lock().map_err(|e| e.to_string())?.insert(id.clone(), stop.clone());
    let out = pump(b, &stop, &on_chunk).await;
    if let Ok(mut m) = running().lock() { m.remove(&id); }
    out
}

async fn pump(b: tauri_plugin_http::reqwest::RequestBuilder, stop: &AtomicBool, on_chunk: &Channel<String>) -> Result<u16, String> {
    let send = b.send();
    tokio::pin!(send);
    let mut waited = 0;
    let mut res = loop {
        if stop.load(Ordering::Relaxed) { return Ok(499); }
        match tokio::time::timeout(Duration::from_millis(250), &mut send).await {
            Ok(r) => break r.map_err(|e| if e.is_connect() { "servizio non raggiungibile".to_string() } else { e.to_string() })?,
            Err(_) => { waited += 1; if waited > 4 * 180 { return Err("tempo scaduto".into()); } }
        }
    };
    let status = res.status().as_u16();
    let (mut pending, mut total, mut idle) = (Vec::new(), 0usize, 0);
    loop {
        if stop.load(Ordering::Relaxed) { return Ok(499); }
        match tokio::time::timeout(Duration::from_millis(250), res.chunk()).await {
            Err(_) => { idle += 1; if idle > 4 * 120 { return Err("tempo scaduto".into()); } }
            Ok(Err(e)) => return Err(e.to_string()),
            Ok(Ok(None)) => break,
            Ok(Ok(Some(c))) => {
                idle = 0;
                total += c.len();
                if total > MAX_REPLY { return Err("risposta troppo grande".into()); }
                pending.extend_from_slice(&c);
                let s = take_text(&mut pending);
                if !s.is_empty() { on_chunk.send(s).map_err(|e| e.to_string())?; }
            }
        }
    }
    if !pending.is_empty() { on_chunk.send(String::from_utf8_lossy(&pending).into_owned()).map_err(|e| e.to_string())?; }
    Ok(status)
}

#[tauri::command]
pub fn ai_cancel(id: String) {
    if let Ok(m) = running().lock() { if let Some(s) = m.get(&id) { s.store(true, Ordering::Relaxed); } }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn only_https_or_local_network() {
        for ok in ["https://api.openai.com/v1/models", "http://localhost:11434/v1", "http://192.168.1.20:1234/v1", "http://ollama.lan:11434/v1", "http://[::1]:1234/v1"] { assert!(allowed(ok).is_ok(), "{ok}"); }
        for no in ["http://example.com/v1", "http://8.8.8.8/v1", "ftp://localhost/x", "file:///etc/passwd", "https://user:pw@api.openai.com/v1"] { assert!(allowed(no).is_err(), "{no}"); }
    }
    #[test]
    fn text_is_never_cut_inside_a_character() {
        let whole = "perché €".as_bytes().to_vec();
        let mut pending = whole[..6].to_vec();
        let mut out = take_text(&mut pending);
        assert_eq!(out, "perch");
        pending.extend_from_slice(&whole[6..]);
        out += &take_text(&mut pending);
        assert_eq!(out, "perché €");
    }
}
