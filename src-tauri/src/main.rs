// Niente console aggiuntiva su Windows in release.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    // `marea --mcp`: server MCP locale su stdio, senza finestra
    if std::env::args().any(|a| a == "--mcp") {
        marea_lib::mcp::serve();
        return;
    }
    marea_lib::run()
}
