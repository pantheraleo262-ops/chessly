import { Chess, type Square, type PieceSymbol } from "chess.js";

export interface ParsedMove {
  ply: number;
  moveNumber: number;
  color: "w" | "b";
  san: string;
  uci: string;
  from: Square;
  to: Square;
  promotion?: PieceSymbol;
  captured?: PieceSymbol;
  fenBefore: string;
  fenAfter: string;
  isCheck: boolean;
  isCheckmate: boolean;
  clock?: string;
}

export interface ParsedGame {
  pgn: string;
  headers: Record<string, string>;
  startingFen: string;
  fens: string[]; // index 0 = start, index i = after ply i
  moves: ParsedMove[];
  white: string;
  black: string;
  whiteElo: string;
  blackElo: string;
  result: string;
  date: string;
  event: string;
  timeControl: string;
  eco: string;
  opening: string;
}

function extractClocksFromPgn(pgn: string): (string | undefined)[] {
  const clocks: (string | undefined)[] = [];
  // Strip header lines
  const body = pgn.replace(/\[[^\]]*\]\s*/g, " ");
  // Match each move comment block if present after moves
  const regex = /\{\s*\[%clk\s+([0-9:.]+)\][^}]*\}/g;
  let match;
  while ((match = regex.exec(body)) !== null) {
    clocks.push(match[1]);
  }
  return clocks;
}

export function parsePgn(rawPgn: string): ParsedGame {
  const cleaned = rawPgn.trim();
  if (!cleaned) {
    throw new Error("PGN text is empty.");
  }

  const loader = new Chess();
  try {
    loader.loadPgn(cleaned, { strict: false });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Invalid PGN syntax";
    throw new Error(`Could not parse PGN: ${msg}`);
  }

  const headers = loader.getHeaders();
  const history = loader.history({ verbose: true });
  if (history.length === 0) {
    throw new Error("PGN contains no legal moves.");
  }

  const startFen = headers.FEN || new Chess().fen();
  const replay = new Chess(startFen);
  const fens: string[] = [replay.fen()];
  const moves: ParsedMove[] = [];
  const clocks = extractClocksFromPgn(cleaned);

  history.forEach((m, idx) => {
    const ply = idx + 1;
    const fenBefore = replay.fen();
    const executed = replay.move({
      from: m.from,
      to: m.to,
      promotion: m.promotion,
    });
    const fenAfter = replay.fen();
    fens.push(fenAfter);
    moves.push({
      ply,
      moveNumber: Math.floor(idx / 2) + 1,
      color: executed.color,
      san: executed.san,
      uci: `${executed.from}${executed.to}${executed.promotion ?? ""}`,
      from: executed.from,
      to: executed.to,
      promotion: executed.promotion,
      captured: executed.captured,
      fenBefore,
      fenAfter,
      isCheck: replay.isCheck(),
      isCheckmate: replay.isCheckmate(),
      clock: clocks[idx],
    });
  });

  return {
    pgn: cleaned,
    headers,
    startingFen: fens[0],
    fens,
    moves,
    white: headers.White || "White",
    black: headers.Black || "Black",
    whiteElo: headers.WhiteElo || "",
    blackElo: headers.BlackElo || "",
    result: headers.Result || "*",
    date: headers.Date || headers.UTCDate || "",
    event: headers.Event || "Chess Game",
    timeControl: headers.TimeControl || "",
    eco: headers.ECO || "",
    opening: headers.Opening || "",
  };
}

export function uciToSan(fen: string, uci: string): string | null {
  if (!uci || uci.length < 4) return null;
  try {
    const chess = new Chess(fen);
    const move = chess.move({
      from: uci.slice(0, 2) as Square,
      to: uci.slice(2, 4) as Square,
      promotion: uci.length > 4 ? (uci[4] as PieceSymbol) : undefined,
    });
    return move ? move.san : null;
  } catch {
    return null;
  }
}

export function pvUciToSan(fen: string, pvUci: string[], maxLen = 8): string[] {
  const result: string[] = [];
  try {
    const chess = new Chess(fen);
    for (let i = 0; i < Math.min(pvUci.length, maxLen); i++) {
      const uci = pvUci[i];
      if (!uci || uci.length < 4) break;
      const move = chess.move({
        from: uci.slice(0, 2) as Square,
        to: uci.slice(2, 4) as Square,
        promotion: uci.length > 4 ? (uci[4] as PieceSymbol) : undefined,
      });
      if (!move) break;
      result.push(move.san);
    }
  } catch {
    // stop cleanly
  }
  return result;
}

export function isValidFen(fen: string): boolean {
  try {
    new Chess(fen);
    return true;
  } catch {
    return false;
  }
}

export function computeCapturedMaterial(fen: string): {
  whiteMissing: PieceSymbol[];
  blackMissing: PieceSymbol[];
  advantage: number; // + for White, - for Black
} {
  const startCounts: Record<PieceSymbol, number> = { p: 8, n: 2, b: 2, r: 2, q: 1, k: 1 };
  const val: Record<PieceSymbol, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
  const curW: Record<PieceSymbol, number> = { p: 0, n: 0, b: 0, r: 0, q: 0, k: 0 };
  const curB: Record<PieceSymbol, number> = { p: 0, n: 0, b: 0, r: 0, q: 0, k: 0 };

  const chess = new Chess(fen);
  let scoreW = 0;
  let scoreB = 0;
  for (const row of chess.board()) {
    for (const sq of row) {
      if (!sq) continue;
      if (sq.color === "w") {
        curW[sq.type] += 1;
        scoreW += val[sq.type];
      } else {
        curB[sq.type] += 1;
        scoreB += val[sq.type];
      }
    }
  }

  const order: PieceSymbol[] = ["q", "r", "b", "n", "p"];
  const whiteMissing: PieceSymbol[] = [];
  const blackMissing: PieceSymbol[] = [];
  for (const p of order) {
    for (let i = 0; i < Math.max(0, startCounts[p] - curW[p]); i++) whiteMissing.push(p);
    for (let i = 0; i < Math.max(0, startCounts[p] - curB[p]); i++) blackMissing.push(p);
  }
  return { whiteMissing, blackMissing, advantage: scoreW - scoreB };
}
