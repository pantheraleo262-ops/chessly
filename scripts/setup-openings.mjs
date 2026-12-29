#!/usr/bin/env node
/**
 * Downloads the public-domain Lichess chess-openings ECO A-E dataset
 * and compiles a compact position-keyed lookup map in src/data/openings.json.
 */
import fs from "node:fs";
import path from "node:path";
import { Chess } from "chess.js";

const OUT_DIR = path.join(process.cwd(), "src", "data");
const OUT_FILE = path.join(OUT_DIR, "openings.json");
const BASE_URL = "https://raw.githubusercontent.com/lichess-org/chess-openings/master";
const VOLUMES = ["a", "b", "c", "d", "e"];

function normalizeFen(fen) {
  return fen.split(" ").slice(0, 4).join(" ");
}

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const byFen = {};
  let total = 0;

  for (const vol of VOLUMES) {
    const url = `${BASE_URL}/${vol}.tsv`;
    const res = await fetch(url, {
      headers: { "User-Agent": "ChessleyAnalyzer/1.0 (openings-setup)" },
    });
    if (!res.ok) {
      throw new Error(`Failed to fetch ${url}: HTTP ${res.status}`);
    }
    const text = await res.text();
    const lines = text.split(/\r?\n/).slice(1); // skip header
    for (const line of lines) {
      if (!line.trim()) continue;
      const parts = line.split("\t");
      if (parts.length < 3) continue;
      const [eco, name, pgn] = parts;
      const chess = new Chess();
      const tokens = pgn
        .replace(/\d+\.\s*/g, "")
        .trim()
        .split(/\s+/)
        .filter(Boolean);
      let ok = true;
      for (const san of tokens) {
        try {
          chess.move(san);
        } catch {
          ok = false;
          break;
        }
      }
      if (!ok) continue;
      const key = normalizeFen(chess.fen());
      // Keep the first (or shorter/canonical) name if duplicate transposition
      if (!byFen[key]) {
        byFen[key] = [eco.trim(), name.trim()];
        total += 1;
      }
    }
    console.log(`[openings] Processed ${vol}.tsv (cumulative unique positions: ${total})`);
  }

  fs.writeFileSync(OUT_FILE, JSON.stringify(byFen));
  const kb = Math.round(fs.statSync(OUT_FILE).size / 1024);
  console.log(`[openings] Wrote ${total} openings to ${OUT_FILE} (${kb} KB)`);
}

main().catch((err) => {
  console.error(`[openings] Failed: ${err.message}`);
  process.exit(1);
});
