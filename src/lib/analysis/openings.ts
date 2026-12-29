import { Chess } from "chess.js";
import openingsRaw from "@/data/openings.json";

export interface OpeningInfo {
  eco: string;
  name: string;
}

const OPENINGS_MAP = openingsRaw as unknown as Record<string, [string, string]>;

export function normalizeFenKey(fen: string): string {
  return fen.split(" ").slice(0, 4).join(" ");
}

/**
 * Curated main-line extensions for classic openings where the base TSV stops
 * early (e.g., Philidor Morphy/Exchange line up to 10 plies).
 */
const EXTRA_LINES: Array<{ eco: string; name: string; moves: string[] }> = [
  {
    eco: "C41",
    name: "Philidor Defense: Morphy / Exchange Line",
    moves: ["e4", "e5", "Nf3", "d6", "d4", "Bg4", "dxe5", "Bxf3", "Qxf3", "dxe5"],
  },
  {
    eco: "C41",
    name: "Philidor Defense: Hanham Variation",
    moves: ["e4", "e5", "Nf3", "d6", "d4", "Nd7", "Bc4", "c6", "O-O", "Be7"],
  },
  {
    eco: "C41",
    name: "Philidor Defense: Exchange Variation",
    moves: ["e4", "e5", "Nf3", "d6", "d4", "exd4", "Nxd4", "Nf6", "Nc3", "Be7"],
  },
  {
    eco: "C57",
    name: "Italian Game: Two Knights, Fried Liver Attack",
    moves: ["e4", "e5", "Nf3", "Nc6", "Bc4", "Nf6", "Ng5", "d5", "exd5", "Nxd5", "Nxf7", "Kxf7"],
  },
  {
    eco: "C50",
    name: "Italian Game: Giuoco Piano",
    moves: ["e4", "e5", "Nf3", "Nc6", "Bc4", "Bc5", "c3", "Nf6", "d3", "d6"],
  },
  {
    eco: "D36",
    name: "Queen's Gambit Declined: Exchange Variation",
    moves: ["d4", "d5", "c4", "e6", "Nc3", "Nf6", "cxd5", "exd5", "Bg5", "Be7", "e3", "c6"],
  },
];

const EXTRA_MAP: Record<string, [string, string]> = (() => {
  const map: Record<string, [string, string]> = {};
  for (const line of EXTRA_LINES) {
    const chess = new Chess();
    for (const san of line.moves) {
      try {
        chess.move(san);
        const key = normalizeFenKey(chess.fen());
        if (!OPENINGS_MAP[key] && !map[key]) {
          map[key] = [line.eco, line.name];
        }
      } catch {
        break;
      }
    }
  }
  return map;
})();

export function lookupOpening(fen: string): OpeningInfo | null {
  const key = normalizeFenKey(fen);
  const entry = OPENINGS_MAP[key] ?? EXTRA_MAP[key];
  if (!entry) return null;
  return { eco: entry[0], name: entry[1] };
}

/** Walk a list of FENs (ply 0..N) and return the deepest known opening match */
export function detectGameOpening(fens: string[]): { opening: OpeningInfo | null; lastBookPly: number } {
  let opening: OpeningInfo | null = null;
  let lastBookPly = 0;

  // Allow book tracking across the first 36 plies (18 moves)
  const limit = Math.min(fens.length - 1, 36);
  for (let ply = 1; ply <= limit; ply++) {
    const found = lookupOpening(fens[ply]);
    if (found) {
      opening = found;
      lastBookPly = ply;
    }
  }
  return { opening, lastBookPly };
}
