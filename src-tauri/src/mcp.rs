//! Connettore MCP locale, in sola lettura.
//!
//! `marea --mcp` parla JSON-RPC su stdin/stdout (trasporto stdio di MCP) e risponde leggendo
//! `mcp-snapshot.json`, che l'app scrive nella sua cartella dati solo se l'utente ha attivato
//! il connettore nelle impostazioni. Nessuna rete, nessuna scrittura, nessun accesso al database.

use serde_json::{json, Value};
use std::io::{BufRead, Write};
use std::path::PathBuf;

pub const SNAPSHOT: &str = "mcp-snapshot.json";
const IDENTIFIER: &str = "io.github.rotolino37.marea";
const PROTOCOL: &str = "2025-06-18";

/// Stessa cartella usata dall'app (app_config_dir di Tauri), calcolata senza avviare Tauri.
pub fn config_dir() -> Option<PathBuf> {
    let base = if cfg!(target_os = "windows") {
        std::env::var_os("APPDATA").map(PathBuf::from)
    } else if cfg!(target_os = "macos") {
        std::env::var_os("HOME").map(|h| PathBuf::from(h).join("Library").join("Application Support"))
    } else {
        std::env::var_os("XDG_CONFIG_HOME")
            .filter(|v| !v.is_empty())
            .map(PathBuf::from)
            .or_else(|| std::env::var_os("HOME").map(|h| PathBuf::from(h).join(".config")))
    }?;
    Some(base.join(IDENTIFIER))
}

fn load_snapshot() -> Result<Value, String> {
    let path = config_dir().ok_or("cartella dati non trovata")?.join(SNAPSHOT);
    let text = std::fs::read_to_string(&path).map_err(|_| {
        "Nessun dato disponibile. Apri Marea e attiva il connettore in Impostazioni > Connettore AI.".to_string()
    })?;
    serde_json::from_str(&text).map_err(|e| format!("dati non leggibili: {e}"))
}

fn tools() -> Value {
    json!([
      { "name": "get_portfolio_summary",
        "description": "Riepilogo del portafoglio Marea: valore, liquidità, investito netto, guadagno, tasse stimate, valore netto, variazione del giorno. Importi in EUR.",
        "inputSchema": { "type": "object", "properties": {} },
        "annotations": { "readOnlyHint": true } },
      { "name": "list_positions",
        "description": "Posizioni aperte con quantità, prezzo medio di carico, prezzo attuale, valore, guadagno e peso.",
        "inputSchema": { "type": "object", "properties": {} },
        "annotations": { "readOnlyHint": true } },
      { "name": "get_position",
        "description": "Dettaglio di una posizione con le sue operazioni. Cerca per simbolo, ISIN o parte del nome.",
        "inputSchema": { "type": "object", "properties": { "query": { "type": "string", "description": "Simbolo (es. SWDA.MI), ISIN o nome" } }, "required": ["query"] },
        "annotations": { "readOnlyHint": true } },
      { "name": "list_transactions",
        "description": "Movimenti del conto (acquisti, vendite, versamenti, dividendi, commissioni, tasse) con filtri facoltativi.",
        "inputSchema": { "type": "object", "properties": {
            "query": { "type": "string", "description": "Testo da cercare in nome, simbolo o descrizione" },
            "kind": { "type": "string", "description": "buy, sell, deposit, withdrawal, dividend, interest, fee, tax, other" },
            "from": { "type": "string", "description": "Data iniziale AAAA-MM-GG" },
            "to": { "type": "string", "description": "Data finale AAAA-MM-GG" },
            "limit": { "type": "integer", "description": "Massimo di righe, predefinito 100" } } },
        "annotations": { "readOnlyHint": true } },
      { "name": "get_performance",
        "description": "Andamento mese per mese (valore, investito, guadagno) e rendimenti per periodo e per anno.",
        "inputSchema": { "type": "object", "properties": {} },
        "annotations": { "readOnlyHint": true } },
      { "name": "simulate_pac",
        "description": "Simula un piano di accumulo partendo dal portafoglio attuale. Restituisce capitale, versato, netto tasse e valore in euro di oggi anno per anno.",
        "inputSchema": { "type": "object", "properties": {
            "monthly": { "type": "number", "description": "Versamento mensile in EUR" },
            "years": { "type": "integer", "description": "Durata in anni" },
            "rate": { "type": "number", "description": "Rendimento annuo atteso in %, predefinito 7" },
            "start": { "type": "number", "description": "Capitale iniziale; predefinito il valore attuale del portafoglio" },
            "inflation": { "type": "number", "description": "Inflazione annua in %, predefinito 2" } },
          "required": ["monthly", "years"] },
        "annotations": { "readOnlyHint": true } }
    ])
}

fn lower(v: &Value, k: &str) -> String { v.get(k).and_then(Value::as_str).unwrap_or("").to_lowercase() }

fn call(name: &str, args: &Value) -> Result<Value, String> {
    let snap = load_snapshot()?;
    let meta = json!({ "generated_at": snap["generated_at"], "currency": snap["currency"] });
    match name {
        "get_portfolio_summary" => Ok(json!({ "meta": meta, "summary": snap["summary"] })),
        "list_positions" => Ok(json!({ "meta": meta, "positions": snap["positions"] })),
        "get_position" => {
            let q = args.get("query").and_then(Value::as_str).unwrap_or("").trim().to_lowercase();
            if q.is_empty() { return Err("indica un simbolo, un ISIN o un nome".into()); }
            let empty = vec![];
            let all = snap["positions"].as_array().unwrap_or(&empty);
            let hit = all.iter().find(|p| lower(p, "symbol") == q || lower(p, "isin") == q)
                .or_else(|| all.iter().find(|p| lower(p, "name").contains(&q) || lower(p, "symbol").contains(&q)));
            let Some(p) = hit else { return Err(format!("nessuna posizione corrisponde a \"{q}\"")); };
            let sym = lower(p, "symbol");
            let pname = lower(p, "name");
            let trades: Vec<&Value> = snap["transactions"].as_array().unwrap_or(&empty).iter()
                .filter(|t| (!sym.is_empty() && lower(t, "symbol") == sym) || lower(t, "name") == pname)
                .collect();
            Ok(json!({ "meta": meta, "position": p, "transactions": trades }))
        }
        "list_transactions" => {
            let q = args.get("query").and_then(Value::as_str).unwrap_or("").to_lowercase();
            let kind = args.get("kind").and_then(Value::as_str).unwrap_or("");
            let from = args.get("from").and_then(Value::as_str).unwrap_or("");
            let to = args.get("to").and_then(Value::as_str).unwrap_or("9999");
            let limit = args.get("limit").and_then(Value::as_u64).unwrap_or(100).min(2000) as usize;
            let empty = vec![];
            let rows: Vec<&Value> = snap["transactions"].as_array().unwrap_or(&empty).iter()
                .filter(|t| {
                    let d = t.get("date").and_then(Value::as_str).unwrap_or("");
                    (kind.is_empty() || t.get("kind").and_then(Value::as_str) == Some(kind))
                        && d >= from && d <= to
                        && (q.is_empty() || lower(t, "name").contains(&q) || lower(t, "symbol").contains(&q) || lower(t, "text").contains(&q))
                })
                .collect();
            let total = rows.len();
            let start = total.saturating_sub(limit);
            Ok(json!({ "meta": meta, "total": total, "returned": total - start, "transactions": rows[start..] }))
        }
        "get_performance" => Ok(json!({ "meta": meta, "performance": snap["performance"] })),
        "simulate_pac" => {
            let monthly = args.get("monthly").and_then(Value::as_f64).ok_or("monthly mancante")?;
            let years = args.get("years").and_then(Value::as_u64).ok_or("years mancante")?.clamp(1, 80);
            let rate = args.get("rate").and_then(Value::as_f64).unwrap_or(7.0);
            let infl = args.get("inflation").and_then(Value::as_f64).unwrap_or(2.0);
            let tax = snap["summary"]["tax_rate"].as_f64().unwrap_or(26.0);
            let mut cap = args.get("start").and_then(Value::as_f64).or_else(|| snap["summary"]["value"].as_f64()).unwrap_or(0.0);
            let mut cost = cap;
            let r = (1.0 + rate / 100.0).powf(1.0 / 12.0) - 1.0;
            let mut rows = vec![];
            for y in 1..=years {
                for _ in 0..12 { cap = cap * (1.0 + r) + monthly; cost += monthly; }
                let gain = cap - cost;
                let net = cap - gain.max(0.0) * tax / 100.0;
                let real = net / (1.0 + infl / 100.0).powi(y as i32);
                rows.push(json!({ "year": y, "capital": cap.round(), "contributed": cost.round(), "net_after_tax": net.round(), "real_today_eur": real.round() }));
            }
            Ok(json!({ "assumptions": { "monthly": monthly, "years": years, "rate_pct": rate, "inflation_pct": infl, "tax_pct": tax,
                "note": "Rendimento costante, senza commissioni: è una stima, non una previsione." }, "years": rows }))
        }
        _ => Err(format!("strumento sconosciuto: {name}")),
    }
}

fn handle(msg: &Value) -> Option<Value> {
    let id = msg.get("id").cloned();
    let method = msg.get("method").and_then(Value::as_str).unwrap_or("");
    let id = id?; // le notifiche non hanno risposta
    let result = match method {
        "initialize" => {
            let want = msg["params"]["protocolVersion"].as_str().unwrap_or(PROTOCOL);
            Ok(json!({
                "protocolVersion": want,
                "capabilities": { "tools": { "listChanged": false } },
                "serverInfo": { "name": "marea", "title": "Marea", "version": env!("CARGO_PKG_VERSION") },
                "instructions": "Dati del portafoglio Marea dell'utente, in sola lettura e solo in locale. Importi in EUR salvo diversa indicazione. Le simulazioni sono stime, non consulenza finanziaria."
            }))
        }
        "ping" => Ok(json!({})),
        "tools/list" => Ok(json!({ "tools": tools() })),
        "tools/call" => {
            let name = msg["params"]["name"].as_str().unwrap_or("");
            let args = msg["params"].get("arguments").cloned().unwrap_or(json!({}));
            Ok(match call(name, &args) {
                Ok(v) => json!({ "content": [{ "type": "text", "text": serde_json::to_string_pretty(&v).unwrap_or_default() }], "structuredContent": v }),
                Err(e) => json!({ "content": [{ "type": "text", "text": e }], "isError": true }),
            })
        }
        "resources/list" => Ok(json!({ "resources": [] })),
        "prompts/list" => Ok(json!({ "prompts": [] })),
        _ => Err(json!({ "code": -32601, "message": format!("metodo non supportato: {method}") })),
    };
    Some(match result {
        Ok(r) => json!({ "jsonrpc": "2.0", "id": id, "result": r }),
        Err(e) => json!({ "jsonrpc": "2.0", "id": id, "error": e }),
    })
}

/// Ciclo principale: una richiesta JSON per riga, una risposta per riga.
pub fn serve() {
    let stdin = std::io::stdin();
    let mut out = std::io::stdout().lock();
    for line in stdin.lock().lines() {
        let Ok(line) = line else { break };
        if line.trim().is_empty() { continue; }
        let reply = match serde_json::from_str::<Value>(&line) {
            Ok(Value::Array(batch)) => {
                let v: Vec<Value> = batch.iter().filter_map(handle).collect();
                if v.is_empty() { None } else { Some(Value::Array(v)) }
            }
            Ok(msg) => handle(&msg),
            Err(e) => Some(json!({ "jsonrpc": "2.0", "id": null, "error": { "code": -32700, "message": e.to_string() } })),
        };
        if let Some(r) = reply {
            let _ = writeln!(out, "{}", r);
            let _ = out.flush();
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn initialize_and_list() {
        let r = handle(&json!({ "jsonrpc": "2.0", "id": 1, "method": "initialize", "params": { "protocolVersion": "2025-03-26" } })).unwrap();
        assert_eq!(r["result"]["protocolVersion"], "2025-03-26");
        let r = handle(&json!({ "jsonrpc": "2.0", "id": 2, "method": "tools/list" })).unwrap();
        assert_eq!(r["result"]["tools"].as_array().unwrap().len(), 6);
        assert!(handle(&json!({ "jsonrpc": "2.0", "method": "notifications/initialized" })).is_none());
        let r = handle(&json!({ "jsonrpc": "2.0", "id": 3, "method": "nope" })).unwrap();
        assert_eq!(r["error"]["code"], -32601);
    }
}
