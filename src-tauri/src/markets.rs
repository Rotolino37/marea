
use serde_json::{json, Value};
use std::sync::OnceLock;
use tauri_plugin_http::reqwest::{self, Client};
use tokio::sync::Mutex;

const UA: &str = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";

struct Session { client: Client, crumb: Option<String> }

fn session() -> &'static Mutex<Option<Session>> {
    static S: OnceLock<Mutex<Option<Session>>> = OnceLock::new();
    S.get_or_init(|| Mutex::new(None))
}

fn client() -> Result<Client, String> {
    Client::builder()
        .cookie_store(true)
        .user_agent(UA)
        .timeout(std::time::Duration::from_secs(15))
        .build()
        .map_err(|e| e.to_string())
}

async fn crumb(s: &mut Session) -> Result<String, String> {
    if let Some(c) = &s.crumb { return Ok(c.clone()); }
    let _ = s.client.get("https://fc.yahoo.com").send().await;
    let r = s.client.get("https://query2.finance.yahoo.com/v1/test/getcrumb").send().await.map_err(|e| e.to_string())?;
    let c = r.text().await.map_err(|e| e.to_string())?;
    if c.is_empty() || c.len() > 40 || c.contains('<') || c.contains('{') { return Err("crumb non disponibile".into()); }
    s.crumb = Some(c.clone());
    Ok(c)
}

#[tauri::command]
pub async fn yahoo_summary(symbols: Vec<String>) -> Result<Vec<Value>, String> {
    let mut guard = session().lock().await;
    if guard.is_none() { *guard = Some(Session { client: client()?, crumb: None }); }
    let s = guard.as_mut().unwrap();
    let mut out = vec![];
    for (i, sym) in symbols.iter().take(40).enumerate() {
        let c = match crumb(s).await { Ok(c) => c, Err(e) => { out.push(json!({ "symbol": sym, "error": e })); continue; } };
        let url = format!(
            "https://query2.finance.yahoo.com/v10/finance/quoteSummary/{}?modules=financialData,price,summaryProfile&crumb={}",
            urlencode(sym), urlencode(&c)
        );
        let res = s.client.get(&url).send().await;
        let v: Value = match res {
            Ok(r) if r.status().as_u16() == 401 || r.status().as_u16() == 403 => { s.crumb = None; json!({ "symbol": sym, "error": "sessione scaduta" }) }
            Ok(r) => match r.bytes().await.ok().and_then(|b| serde_json::from_slice::<Value>(&b).ok()) {
                Some(j) => {
                    let q = &j["quoteSummary"]["result"][0];
                    let f = &q["financialData"];
                    let p = &q["price"];
                    json!({
                        "symbol": sym,
                        "name": p["longName"].as_str().or(p["shortName"].as_str()),
                        "currency": p["currency"],
                        "marketCap": p["marketCap"]["raw"],
                        "key": f["recommendationKey"],
                        "mean": f["recommendationMean"]["raw"],
                        "analysts": f["numberOfAnalystOpinions"]["raw"],
                        "target": f["targetMeanPrice"]["raw"],
                        "sector": q["summaryProfile"]["sector"],
                        "industry": q["summaryProfile"]["industry"],
                    })
                }
                None => json!({ "symbol": sym, "error": "risposta non valida" }),
            },
            Err(e) => json!({ "symbol": sym, "error": e.to_string() }),
        };
        out.push(v);
        if i % 5 == 4 { tokio::time::sleep(std::time::Duration::from_millis(150)).await; }
    }
    Ok(out)
}

#[tauri::command]
pub async fn yahoo_detail(symbol: String) -> Result<Value, String> {
    if symbol.is_empty() || symbol.len() > 24 || !symbol.chars().all(|c| c.is_ascii_alphanumeric() || ".=^-".contains(c)) {
        return Err("simbolo non valido".into());
    }
    let mut guard = session().lock().await;
    if guard.is_none() { *guard = Some(Session { client: client()?, crumb: None }); }
    let s = guard.as_mut().unwrap();
    const FULL: &str = "price,summaryDetail,defaultKeyStatistics,financialData,assetProfile,recommendationTrend,calendarEvents,fundProfile,topHoldings,upgradeDowngradeHistory";
    const BASE: &str = "price,summaryDetail,defaultKeyStatistics";
    let mut last = String::from("dati non disponibili");
    for (attempt, modules) in [FULL, FULL, BASE].iter().enumerate() {
        let c = crumb(s).await?;
        let url = format!("https://query2.finance.yahoo.com/v10/finance/quoteSummary/{}?modules={}&crumb={}", urlencode(&symbol), modules, urlencode(&c));
        let r = s.client.get(&url).send().await.map_err(|e| e.to_string())?;
        let st = r.status().as_u16();
        if st == 401 || st == 403 { s.crumb = None; last = "sessione scaduta".into(); continue; }
        let j: Value = r.bytes().await.ok().and_then(|b| serde_json::from_slice(&b).ok()).unwrap_or(Value::Null);
        let res = &j["quoteSummary"]["result"][0];
        if res.is_object() { return Ok(res.clone()); }
        last = j["quoteSummary"]["error"]["description"].as_str().unwrap_or("dati non disponibili").to_string();
        if attempt == 0 { continue; }
    }
    Err(last)
}

#[tauri::command]
pub async fn yahoo_get(path: String) -> Result<Value, String> {
    const ALLOWED: [&str; 3] = ["/v7/finance/quote?", "/v1/finance/screener/predefined/saved?", "/v1/finance/trending/"];
    if !ALLOWED.iter().any(|p| path.starts_with(p)) || path.contains("..") || path.len() > 2000 {
        return Err("percorso non consentito".into());
    }
    let mut guard = session().lock().await;
    if guard.is_none() { *guard = Some(Session { client: client()?, crumb: None }); }
    let s = guard.as_mut().unwrap();
    for _ in 0..2 {
        let c = crumb(s).await?;
        let sep = if path.contains('?') { '&' } else { '?' };
        let url = format!("https://query2.finance.yahoo.com{}{}crumb={}", path, sep, urlencode(&c));
        let r = s.client.get(&url).send().await.map_err(|e| e.to_string())?;
        let st = r.status().as_u16();
        if st == 401 || st == 403 { s.crumb = None; continue; }
        if st != 200 { return Err(format!("HTTP {}", st)); }
        return r.bytes().await.ok().and_then(|b| serde_json::from_slice(&b).ok()).ok_or_else(|| "risposta non valida".to_string());
    }
    Err("sessione Yahoo non disponibile".into())
}

fn urlencode(s: &str) -> String {
    s.bytes().map(|b| match b {
        b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'.' | b'_' | b'~' => (b as char).to_string(),
        _ => format!("%{:02X}", b),
    }).collect()
}

fn feed_text(b: &[u8]) -> String {
    if let Ok(s) = std::str::from_utf8(b) { return s.to_string(); }
    let head = String::from_utf8_lossy(&b[..b.len().min(200)]).to_ascii_lowercase();
    if head.contains("8859-1") || head.contains("windows-1252") { return b.iter().map(|c| *c as char).collect(); }
    String::from_utf8_lossy(b).into_owned()
}

#[tauri::command]
pub async fn fetch_feeds(urls: Vec<String>) -> Result<Vec<Value>, String> {
    let c = Client::builder().user_agent(UA).timeout(std::time::Duration::from_secs(12)).build().map_err(|e| e.to_string())?;
    let mut tasks = vec![];
    for u in urls.into_iter().take(40) {
        let c = c.clone();
        tasks.push(tauri::async_runtime::spawn(async move {
            if !u.starts_with("https://") { return json!({ "url": u, "error": "solo https" }); }
            match c.get(&u).header("Accept", "application/rss+xml, application/atom+xml, application/xml, text/xml;q=0.9, */*;q=0.5").send().await {
                Ok(r) if r.status().is_success() => match r.bytes().await {
                    Ok(b) if b.len() <= 2_000_000 => json!({ "url": u, "body": feed_text(&b) }),
                    Ok(_) => json!({ "url": u, "error": "feed troppo grande" }),
                    Err(e) => json!({ "url": u, "error": e.to_string() }),
                },
                Ok(r) => json!({ "url": u, "error": format!("HTTP {}", r.status().as_u16()) }),
                Err(e) => json!({ "url": u, "error": e.to_string() }),
            }
        }));
    }
    let mut out = vec![];
    for t in tasks { out.push(t.await.unwrap_or_else(|e| json!({ "error": e.to_string() }))); }
    Ok(out)
}

#[allow(dead_code)]
fn _assert_reqwest(_: reqwest::Client) {}
