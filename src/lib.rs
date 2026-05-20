use std::fs;
use std::sync::Mutex;
use tauri::{Manager, State};
use rusqlite::{Connection, Result};
use windows_sys::Win32::System::Threading::{GetCurrentProcess, SetPriorityClass, HIGH_PRIORITY_CLASS};
use windows_sys::Win32::Media::{timeBeginPeriod};

struct DbState(Mutex<Connection>);

#[tauri::command]
fn get_best_score(state: State<DbState>) -> Option<f64> {
    let conn = state.0.lock().unwrap();
    let res: Result<f64> = conn.query_row(
        "SELECT score FROM records ORDER BY score ASC LIMIT 1",
        [],
        |row| row.get(0),
    );
    res.ok()
}

#[derive(serde::Serialize)]
struct SessionResult {
    new_rp: i32,
    rp_change: i32,
}

fn get_expected_ms(rp: i32) -> f64 {
    let config = [
        (1200, 500.0, 370.0), // Wood
        (2400, 370.0, 310.0), // Bronze
        (3600, 310.0, 270.0), // Silver
        (4800, 270.0, 240.0), // Gold
        (6000, 240.0, 215.0), // Platinum
        (7200, 215.0, 190.0), // Amethyst
        (8400, 190.0, 170.0), // Ruby
        (9600, 170.0, 130.0), // Master
    ];

    let mut base_rp = 0;
    for (max_rp, min_ms, max_ms) in config {
        if rp < max_rp {
            let progress = (rp - base_rp) as f64 / (max_rp - base_rp) as f64;
            return min_ms - (progress * (min_ms - max_ms));
        }
        base_rp = max_rp;
    }
    130.0
}

#[tauri::command]
fn save_record(state: State<DbState>, score: f64) -> SessionResult {
    let conn = state.0.lock().unwrap();
    
    // Get current RP (last row)
    let current_rp: i32 = conn.query_row(
        "SELECT rp FROM records ORDER BY id DESC LIMIT 1",
        [],
        |row| row.get(0),
    ).unwrap_or(0);

    let expected_ms = get_expected_ms(current_rp);
    let k_factor = 2.0;
    let rp_change = ((expected_ms - score) * k_factor).round() as i32;
    let new_rp = (current_rp + rp_change).max(0);

    let _ = conn.execute(
        "INSERT INTO records (score, rp) VALUES (?, ?)",
        [score, new_rp as f64], // SQLite might prefer f64 for numbers if not careful, but rp is INTEGER
    );

    SessionResult {
        new_rp,
        rp_change,
    }
}

#[tauri::command]
fn get_rp_history(state: State<DbState>) -> Vec<i32> {
    let conn = state.0.lock().unwrap();
    let mut stmt = match conn.prepare("SELECT rp FROM records ORDER BY timestamp ASC") {
        Ok(s) => s,
        Err(_) => return Vec::new(),
    };

    let rp_iter = stmt.query_map([], |row| row.get(0)).unwrap();
    let mut history = Vec::new();
    for rp in rp_iter {
        if let Ok(r) = rp {
            history.push(r);
        }
    }
    history
}

#[tauri::command]
fn get_global_stats(state: State<DbState>) -> serde_json::Value {
    let conn = state.0.lock().unwrap();
    let res: Result<(Option<f64>, i32, Option<i32>)> = conn.query_row(
        "SELECT AVG(score), COUNT(score), MAX(rp) FROM records",
        [],
        |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)),
    );

    let (avg, count, max_rp) = res.unwrap_or((None, 0, None));
    let current_rp: i32 = conn.query_row(
        "SELECT rp FROM records ORDER BY id DESC LIMIT 1",
        [],
        |row| row.get(0),
    ).unwrap_or(0);

    serde_json::json!({
        "avg": avg.unwrap_or(0.0),
        "count": count,
        "max_rp": max_rp.unwrap_or(0),
        "current_rp": current_rp
    })
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    unsafe {
        let _ = SetPriorityClass(GetCurrentProcess(), HIGH_PRIORITY_CLASS);
        let _ = timeBeginPeriod(1);
    }

    tauri::Builder::default()
        .setup(|app| {
            let dir = app.path().app_local_data_dir().unwrap();
            let _ = fs::create_dir_all(&dir);
            let db_path = dir.join("records.db");
            let conn = Connection::open(&db_path).expect("failed to open database");
            
            let _ = conn.execute(
                "CREATE TABLE IF NOT EXISTS records (
                    id INTEGER PRIMARY KEY,
                    score REAL NOT NULL,
                    timestamp DATETIME DEFAULT CURRENT_TIMESTAMP,
                    rp INTEGER DEFAULT 0
                )",
                [],
            );
            // Migration for existing databases
            let _ = conn.execute("ALTER TABLE records ADD COLUMN rp INTEGER DEFAULT 0", []);
            
            app.manage(DbState(Mutex::new(conn)));
            Ok(())
        })
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(tauri::generate_handler![get_best_score, save_record, get_global_stats, get_rp_history])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
