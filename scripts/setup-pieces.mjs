#!/usr/bin/env node
/**
 * Downloads crisp Cburnett SVG chess pieces into public/pieces/.
 */
import fs from "node:fs";
import path from "node:path";

const OUT_DIR = path.join(process.cwd(), "public", "pieces");
const BASE_URL = "https://raw.githubusercontent.com/lichess-org/lila/master/public/piece/cburnett";
const PIECES = ["wP", "wN", "wB", "wR", "wQ", "wK", "bP", "bN", "bB", "bR", "bQ", "bK"];

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  await Promise.all(
    PIECES.map(async (code) => {
      const url = `${BASE_URL}/${code}.svg`;
      const res = await fetch(url, {
        headers: { "User-Agent": "ChessleyAnalyzer/1.0 (pieces-setup)" },
      });
      if (!res.ok) throw new Error(`Failed ${code}.svg: HTTP ${res.status}`);
      const svg = await res.text();
      if (!svg.includes("<svg")) throw new Error(`Invalid SVG for ${code}`);
      fs.writeFileSync(path.join(OUT_DIR, `${code}.svg`), svg, "utf8");
    }),
  );
  console.log(`[pieces] Downloaded ${PIECES.length} Cburnett SVG pieces to ${OUT_DIR}`);
}

main().catch((err) => {
  console.error(`[pieces] Failed: ${err.message}`);
  process.exit(1);
});
