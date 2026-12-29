#!/usr/bin/env node
/**
 * Downloads the compact single-threaded Stockfish 19 Lite WASM engine (~1.87 MB)
 * into public/stockfish/ so offline PWA and Vercel cloud deployments work with
 * zero internet dependency and zero COOP/COEP headers.
 */
import fs from "node:fs";
import path from "node:path";

const OUT_DIR = path.join(process.cwd(), "public", "stockfish");
const BASE = "https://github.com/nmrugg/stockfish.js/releases/download/v19.0.2";
const FILES = ["stockfish-19-lite-single.js", "stockfish-19-lite-single.wasm"];

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  for (const name of FILES) {
    const dest = path.join(OUT_DIR, name);
    const url = `${BASE}/${name}`;
    console.log(`[wasm] Downloading ${name}...`);
    const res = await fetch(url, {
      headers: { "User-Agent": "ChessleyAnalyzer/1.0 (wasm-setup)" },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status} downloading ${url}`);
    const buf = Buffer.from(await res.arrayBuffer());
    fs.writeFileSync(dest, buf);
    console.log(`[wasm] Saved ${name} (${(buf.length / 1024).toFixed(1)} KB)`);
  }
  console.log(`[wasm] Offline Stockfish 19 WASM ready in ${OUT_DIR}`);
}

main().catch((err) => {
  console.error(`[wasm] Failed: ${err.message}`);
  process.exit(1);
});
