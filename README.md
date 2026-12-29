<div align="center">

<img src="public/icons/icon.svg" alt="Chessley Logo" width="84" height="84" />

# Chessley

**A free, open-source, local-first Chess Game Analyzer powered by Stockfish 19.**

Full Game Review with all 11 Classification V2 badges, Win%-based accuracy, phase ratings, live What-If branching, coaching insights, Chess.com & Lichess importing, and a persistent offline Game Library — **with zero subscriptions, zero accounts, and zero paywalls.**

<p>
  <a href="https://chessly-psi.vercel.app"><img src="https://img.shields.io/badge/Live%20Demo-chessly--psi.vercel.app-0d9488?style=for-the-badge&logo=vercel&logoColor=white" alt="Live Demo" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-2563eb?style=for-the-badge" alt="MIT License" /></a>
  <img src="https://img.shields.io/badge/Engine-Stockfish%2019-0f172a?style=for-the-badge" alt="Stockfish 19" />
  <img src="https://img.shields.io/badge/Offline-PWA%20Ready-7c3aed?style=for-the-badge" alt="Offline PWA" />
</p>

<p>
  <img src="https://img.shields.io/badge/Next.js-16%20(App%20Router)-000000?style=flat-square&logo=nextdotjs" alt="Next.js 16" />
  <img src="https://img.shields.io/badge/TypeScript-5-3178c6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript" />
  <img src="https://img.shields.io/badge/Tailwind%20CSS-v4-06b6d4?style=flat-square&logo=tailwindcss&logoColor=white" alt="Tailwind CSS" />
  <img src="https://img.shields.io/badge/Storage-IndexedDB-16a34a?style=flat-square" alt="IndexedDB" />
  <img src="https://img.shields.io/badge/chess.js-validated-ea580c?style=flat-square" alt="chess.js" />
</p>

[Live Demo](https://chessly-psi.vercel.app) · [Screenshots](#screenshots) · [Features](#key-features) · [Use Cases](#who-is-chessley-for) · [Quick Start](#quick-start) · [Architecture](#architecture) · [Contributing](#free-open-source--contributing)

</div>

---

## Why Chessley?

Most chess platforms lock deep Game Reviews, move classifications, coaching notes, and unlimited analysis behind monthly subscriptions.

**Chessley is different:**
- **100% Free & Open Source (MIT License)** — use it, learn from it, fork it, self-host it, or improve it without restrictions.
- **No Paywalls, No Limits, No Accounts** — review as many games as you want, whenever you want.
- **Local-First & Private** — analysis runs either directly on your CPU via native **Stockfish 19** or inside your browser via **Stockfish 19 Lite WASM**. Your saved games, tags, and personal notes live in your browser's **IndexedDB**, never uploaded to a third-party database.
- **Works Offline** — install Chessley as a desktop/mobile PWA (or double-click `launch-chessley.bat` on Windows) and study games on flights, trains, or without Wi-Fi.

---

## Screenshots

<p align="center">
  <img src="docs/screenshots/game-review.png" alt="Chessley v2 Single-Viewport Game Review on 17. Rd8#" width="100%" />
  <br />
  <em>Full zero-scroll 1366×768 workspace on Morphy's Opera Game (1858) — Eval Bar (<code>#</code>), checkmated king highlight, captured material strips, persistent Coach Card, ECO opening detection, consistent Phase Ratings, and Move Classifications.</em>
</p>

<table>
  <tr>
    <td width="50%" align="center">
      <img src="docs/screenshots/live-wasm-tricky.png" alt="Live Vercel WASM mode with Tricky classification and Best Move arrow" />
      <br />
      <sub><strong>Live Cloud / Offline WASM Mode</strong><br />Automatic <code>SF 19 WASM</code> switching on Vercel with <code>!?</code> Tricky coaching note and unambiguous Best Move arrow.</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/screenshots/game-library.png" alt="Persistent Offline IndexedDB Game Library" />
      <br />
      <sub><strong>Offline IndexedDB Game Library</strong><br />Auto-saved games with instant search, filter pills, star/tag/notes, accuracy pills, PGN export, and JSON backup/restore.</sub>
    </td>
  </tr>
  <tr>
    <td colspan="2" align="center">
      <img src="docs/screenshots/import-modal.png" alt="3-Tab Import Game Modal with Sample Games" width="76%" />
      <br />
      <sub><strong>3-Tab Import Drawer</strong> — Sync recent games from Chess.com or Lichess, paste a direct game URL, upload/paste PGN, or launch 3 built-in offline sample games instantly.</sub>
    </td>
  </tr>
</table>

---

## Key Features

| Feature | What It Does |
|---|---|
| **All 11 Classification V2 Badges** | Classifies every ply as `Brilliant (!!)`, `Great (!)`, `Tricky (!?)`, `Best`, `Excellent`, `Good`, `Book`, `Inaccuracy (?!)`, `Mistake (?)`, `Miss (×)`, or `Blunder (??)` — with mate-aware blunder guards so forced-mate blunders are never sugarcoated. |
| **Win% Accuracy & Phase Ratings** | Converts Stockfish centipawns & mate scores to Win Probability via a logistic curve, then calculates mathematically consistent **Opening / Middlegame / Endgame** and overall accuracy plus estimated **Game Rating (Elo)**. |
| **Dual-Mode Stockfish 19 Engine** | Automatically runs native **Stockfish 19** locally on Windows (thermal-safe defaults: `2 Threads`, `128 MB Hash`) and seamlessly falls back to bundled **`Stockfish 19 Lite WASM` (1.87 MB)** in the browser on Vercel or offline. |
| **Progressive Streaming Review** | Eval Bar, Advantage Timeline graph, classification badges, and accuracies populate live as each ply finishes — start reviewing the opening before the full game completes. |
| **Live "What-If" Sandbox** | Drag or click any legal piece mid-review to branch non-destructively with a **Q/R/B/N pawn promotion picker**, live `MultiPV = 3` continuations, colored arrows, exact delta vs. the played move, and one-click **Return to Main Game**. |
| **Actionable Coaching & Report** | Persistent fixed-height Coach Card (zero layout jump) identifies double attacks, hanging pieces, king-safety collapses, forced mates, and opening principles — plus a **Top-3 Improvement Report** for Opening, Tactics, and Endgame. |
| **ECO Opening Book (3,865+ Lines)** | Bundled offline ECO A–E position lookup (plus curated classic main-line extensions) displaying exact ECO codes and variation names even across transpositions. |
| **Policy-Compliant Game Importing** | Server-side Next.js API routes fetch up to 20 recent games from **Chess.com** (serial PubAPI with proper `User-Agent`) and **Lichess** (NDJSON + `/black` URL auto-flip), plus raw PGN paste / `.pgn` upload. |
| **Persistent Offline Game Library** | Unified IndexedDB store (`chessley-db`) auto-saves completed analyses, preserves stars/notes/tags across reloads, supports instant search/filter/sort, undoable delete, single `.pgn` export, and full `.json` backup/restore. |
| **Installable Offline PWA** | Includes `manifest.json`, custom app icons, and a Service Worker (`sw.js`) pre-caching the app shell, all 12 Cburnett SVG pieces, ECO openings, and `stockfish.wasm` for 100% offline use. |

---

## Classification V2 Model

Every move is evaluated with Stockfish 19 (`MultiPV = 2`, escalating to `3` in critical positions) using Expected Points in `[0.00, 1.00]`:

| Badge | Classification | Rule / Expected Points Lost |
| :---: | :--- | :--- |
| `!!` | **Brilliant** | Sound piece sacrifice among the top engine choices (not already crushing or forced mate) |
| `!` | **Great** | Only strong move / game-changer with a large Win% gap between PV1 and PV2 |
| `!?` | **Tricky** | Good or Inaccuracy posing a practical threat or sacrifice (`Win% >= 25%`, no mate allowed) |
| `★` | **Best** | Engine's top choice |
| `👍` | **Excellent** | `0.00 – 0.02` Expected Points lost |
| `✓` | **Good** | `0.02 – 0.05` Expected Points lost |
| `B` | **Book** | Recognized ECO opening theory |
| `?!` | **Inaccuracy** | `0.05 – 0.10` Expected Points lost |
| `?` | **Mistake** | `0.10 – 0.20` Expected Points lost |
| `×` | **Miss** | Failed to punish an opponent's preceding Mistake/Blunder or missed a forced mate |
| `??` | **Blunder** | `> 0.20` Expected Points lost, playable→lost collapse, or allowing forced mate |

> **Consistency Guarantee:** Both Overall Accuracy and every Phase Accuracy use the exact same volatility-weighted mean over non-book moves, so $\min(\text{Phase}) \le \text{Overall} \le \max(\text{Phase})$ always holds.

---

## Who Is Chessley For?

- **Casual & Improving Players** — Paste any Chess.com or Lichess game and immediately see *why* a blunder lost, not just a raw engine number.
- **Club & Tournament Players** — Upload `.pgn` files, annotate key moments with personal tags and notes, and build a searchable offline study library with JSON backups.
- **Coaches & Students** — Step through games smoothly with keyboard shortcuts, toggle **Show Best Move** arrows for mistakes (without spoiling the opponent's reply), and test sidelines live in the What-If sandbox.
- **Travelers & Offline Study** — Install as a PWA or run `launch-chessley.bat` on Windows to analyze completely offline with zero internet required.
- **Developers** — A clean, modern reference implementation for Next.js 16 (App Router + Turbopack), SSE streaming of a local Node.js UCI child process, thermal/process lifecycle safety, self-hosted single-threaded `stockfish.wasm` Web Workers, IndexedDB persistence, and custom React SVG boards.

---

## Architecture

```mermaid
flowchart LR
    subgraph UI["Client UI (Next.js Light Liquid Glass + PWA)"]
        BOARD["Custom SVG ChessBoard + Arrows + Promo Picker"]
        REVIEW["Review / Moves / Engine (What-If) / Library Tabs"]
        IDB["IndexedDB (chessley-db) Offline Library"]
        WASM["Stockfish 19 Lite WASM Worker (1.87 MB)"]
        SW["Service Worker (sw.js)"]
    end

    subgraph API["Next.js Server Route Handlers"]
        ENG["/api/engine/{status,analyze-game,explore,stop}"]
        IMP["/api/import/{chesscom,lichess,url}"]
    end

    subgraph LOCAL["Local Windows Only"]
        MGR["StockfishManager Singleton (2T, 128MB, 90s idle kill)"]
        SF19["bin/stockfish/stockfish-windows-x86-64-universal.exe"]
    end

    BOARD <--> REVIEW
    REVIEW <--> IDB
    REVIEW -->|"Vercel / Offline"| WASM
    REVIEW -->|"Local Native (SSE)"| ENG
    ENG --> MGR
    MGR <-->|"UCI stdin/stdout"| SF19
    REVIEW --> IMP
    IMP -->|"Serial + User-Agent"| EXT["Chess.com PubAPI & Lichess API"]
    SW -.->|"Pre-caches shell, pieces, WASM"| UI
```

### Thermal & Process Safety (Local Native Mode)
- Defaults to **`2` CPU threads** (adjustable `1–4` slider) and **`128 MB` Hash** (always sent *after* `Threads`, per Stockfish docs) to keep laptops cool and responsive.
- Strict **Stockfish 19** FEN validation via `chess.js` before every `position fen` command.
- Immediate `stop` on SSE abort / tab close (`pagehide` `sendBeacon`), `SIGINT`/`SIGTERM` cleanup hooks, and a **90-second idle auto-kill timer** — zero runaway background processes.

---

## Quick Start

### Option 1 — Use Online Immediately (Zero Setup)
Open **[https://chessly-psi.vercel.app](https://chessly-psi.vercel.app)** in any modern browser. It automatically runs **Stockfish 19 Lite (WASM)** locally in your browser and can be installed as an offline app via Chrome/Edge's **Install App** button.

### Option 2 — One-Click Windows Local Native Launcher
Clone the repo, run setup once, and double-click **`launch-chessley.bat`** anytime for full multi-threaded native **Stockfish 19** speed (even offline):

```powershell
git clone https://github.com/pantheraleo262-ops/chessly.git
cd chessly
npm install
npm run setup:stockfish   # Downloads official SF 19 universal binary into ./bin/stockfish/ (gitignored)
.\launch-chessley.bat
```

### Option 3 — Developer Mode
```bash
git clone https://github.com/pantheraleo262-ops/chessly.git
cd chessly
npm install
npm run setup:stockfish   # Optional: omit to use bundled stockfish.wasm in-browser
npm run dev               # Starts on http://localhost:3000
```

### Useful Scripts
| Command | Purpose |
| :--- | :--- |
| `npm run dev` | Start Next.js development server |
| `npm run build` | Build optimized production bundle |
| `npm run start` | Start production server on port 3000 |
| `npm run lint` | Run ESLint checks |
| `npx tsx scripts/verify-analysis.ts` | Run unit tests, ECO checks, and real Stockfish 19 v2 calibration assertions |
| `npm run setup:stockfish` | Detect or download official Stockfish 19 native binary |
| `npm run setup:wasm` | Re-download `stockfish-19-lite-single.{js,wasm}` into `public/stockfish/` |
| `npm run setup:openings` | Re-compile the ECO A–E opening dataset into `src/data/openings.json` |
| `npm run setup:pieces` | Re-download Cburnett SVG pieces into `public/pieces/` |
| `npm run setup:icons` | Re-generate PNG & SVG PWA app icons into `public/icons/` |

---

## Keyboard Shortcuts

| Key | Action |
| :---: | :--- |
| `←` / `→` | Step backward / forward (works inside What-If branches too) |
| `↑` / `↓` | Jump to starting position / final move |
| `Space` | Toggle Auto-Play |
| `F` | Flip board orientation |

---

## Project Structure

```text
chessly/
├── public/
│   ├── icons/                # Generated PWA app icons (192, 512, maskable, SVG)
│   ├── pieces/               # 12 Cburnett SVG chess pieces
│   ├── stockfish/            # Bundled Stockfish 19 Lite WASM (~1.87 MB, offline-ready)
│   ├── manifest.json         # PWA manifest
│   └── sw.js                 # Offline-first Service Worker (chessley-v2)
├── scripts/
│   ├── setup-stockfish.mjs   # Local native Stockfish 19 detector/installer
│   ├── setup-wasm.mjs        # Self-hosted Stockfish WASM downloader
│   ├── setup-openings.mjs    # ECO A–E TSV -> JSON compiler
│   ├── setup-pieces.mjs      # Cburnett SVG downloader
│   ├── setup-icons.mjs       # Zero-dep PNG/SVG icon generator
│   └── verify-analysis.ts    # Automated calibration & engine tests
├── src/
│   ├── app/
│   │   ├── api/engine/       # SSE analyze-game, explore, status, setup, stop
│   │   ├── api/import/       # Policy-compliant Chess.com, Lichess, and URL routes
│   │   └── page.tsx          # App entry
│   ├── components/           # ChessBoard, EvalBar, AdvantageGraph, ReviewPanel, LibraryPanel, ImportModal, HeaderBar
│   ├── data/openings.json    # 3,865 compiled ECO positions
│   └── lib/
│       ├── analysis/         # classify, accuracy, winProbability, openings, phases, coaching, reviewBuilder
│       ├── chess/            # pgn parser & 3 preloaded sample games
│       ├── engine/           # stockfishManager (native UCI) & wasmClient (Web Worker)
│       └── storage/          # gameLibrary (unified IndexedDB chessley-db v2)
└── launch-chessley.bat       # One-click Windows local native launcher
```

---

## Free, Open Source & Contributing

Chessley is released under the **[MIT License](LICENSE)**. No paid tiers, no proprietary lock-in, no hidden telemetry.

Contributions are warmly welcome! Whether you want to:
- Improve tactical motif detection (pins, skewers, discovered attacks, zugzwang)
- Add new board themes, piece sets, or sound effects
- Add PGN annotation export (exporting coaching notes and NAG symbols back into `.pgn`)
- Help test on macOS/Linux local native launchers

Feel free to open an [issue](https://github.com/pantheraleo262-ops/chessly/issues) or submit a pull request. If you find Chessley useful, consider giving the repository a star!

### Acknowledgements
- **[Stockfish](https://stockfishchess.org/)** — The world's strongest open-source chess engine (GPLv3).
- **[stockfish.js](https://github.com/nmrugg/stockfish.js)** — WebAssembly port enabling offline in-browser analysis.
- **[Lichess](https://lichess.org/)** — Publicly documented [Win% & Accuracy formulas](https://lichess.org/page/accuracy), [ECO chess-openings](https://github.com/lichess-org/chess-openings) dataset, and Cburnett SVG pieces.
- **[chess.js](https://github.com/jhlywa/chess.js)** — Move generation, legality, FEN, and PGN validation.
- **[Chess.com](https://www.chess.com/news/view/published-data-api)** — Official Published-Data API and public Classification V2 documentation.

---

<div align="center">
  <sub>Built with love for chess players and open-source developers.</sub>
</div>
