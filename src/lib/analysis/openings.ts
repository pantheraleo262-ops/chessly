import openingsRaw from "@/data/openings.json";

export interface OpeningInfo {
  eco: string;
  name: string;
}

const OPENINGS_MAP = openingsRaw as unknown as Record<string, [string, string]>;

export function normalizeFenKey(fen: string): string {
  return fen.split(" ").slice(0, 4).join(" ");
}

export function lookupOpening(fen: string): OpeningInfo | null {
  const entry = OPENINGS_MAP[normalizeFenKey(fen)];
  if (!entry) return null;
  return { eco: entry[0], name: entry[1] };
}

/** Walk a list of FENs (ply 0..N) and return the deepest known opening match */
export function detectGameOpening(fens: string[]): { opening: OpeningInfo | null; lastBookPly: number } {
  let opening: OpeningInfo | null = null;
  let lastBookPly = 0;

  // Opening lookups are bounded to the first 36 plies (18 moves)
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
