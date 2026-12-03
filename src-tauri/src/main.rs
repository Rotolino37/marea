#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    if std::env::args().any(|a| a == "--mcp") {
        marea_lib::mcp::serve();
        return;
    }
    marea_lib::run()
}
