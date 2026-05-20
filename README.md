# Reaction Test by Neil

Yo! This is a super optimized reaction test built with Tauri and Rust. I made this because web-based tests (like Human Benchmark) usually have a bit of "browser lag" that messes with your actual score. This app runs locally and bypasses all that junk.

## Why use this instead of a website?
*   **Zero VSync/FPS Cap:** Browsers usually lock you to 60Hz or 144Hz. This app is unlocked, meaning it registers your clicks way faster and more accurately.
*   **SQLite Storage:** Your best scores are saved in an actual database (`records.db`), so they won't disappear if you clear your browser cache.
*   **Pro Metrics:** I added a jitter counter and Hz monitor so you can see if your computer is actually stuttering or if you're just slow today.

## How to play
1.  Hit **Start**.
2.  Wait for the screen to turn **Green**.
3.  Click as fast as you can.
4.  Do it 5 times to get your average.

## Technical stuff (if you care)
*   **Frontend:** Vanilla JS/CSS (no heavy frameworks to slow things down).
*   **Backend:** Rust + Tauri.
*   **Database:** SQLite (via rusqlite).
*   **Optimization:** Uses Chromium flags to kill frame rate limits and GPU vsync.

## Running it
If you have Node and Rust installed:
```bash
npm install
npm run dev
```

Enjoy!
- Neil
