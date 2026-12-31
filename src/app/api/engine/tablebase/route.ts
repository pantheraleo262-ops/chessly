/**
 * Lichess 7-Piece Syzygy Endgame Tablebase API proxy.
 * Validates FEN via chess.js, restricts to <= 7 pieces on board,
 * caches responses in memory, and degrades cleanly on network failures.
 */
import { Chess } from "chess.js";

export interface TablebaseMove {
  uci: string;
  san: string;
  category: string;
  dtz: number | null;
  dtm: number | null;
  zeroing: boolean;
}

export interface TablebaseResponse {
  supported: boolean;
  pieceCount: number;
  category?: string;
  dtz?: number | null;
  dtm?: number | null;
  topMoves?: TablebaseMove[];
  error?: string;
}

const CACHE = new Map<string, TablebaseResponse>();
const MAX_CACHE = 250;

function countPiecesInFen(fen: string): number {
  const boardPart = fen.split(" ")[0] || "";
  let count = 0;
  for (const ch of boardPart) {
    if ((ch >= "a" && ch <= "z") || (ch >= "A" && ch <= "Z")) {
      count += 1;
    }
  }
  return count;
}

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const rawFen = searchParams.get("fen")?.trim() || "";
  if (!rawFen) {
    return Response.json({ supported: false, pieceCount: 0, error: "fen query param required" }, { status: 400 });
  }

  let chess: Chess;
  try {
    chess = new Chess(rawFen);
  } catch {
    return Response.json({ supported: false, pieceCount: 0, error: "Invalid FEN" }, { status: 400 });
  }

  const fen = chess.fen();
  const pieceCount = countPiecesInFen(fen);
  if (pieceCount > 7) {
    return Response.json({ supported: false, pieceCount });
  }

  const cached = CACHE.get(fen);
  if (cached) {
    return Response.json(cached);
  }

  try {
    const upstream = await fetch(
      `https://tablebase.lichess.ovh/standard?fen=${encodeURIComponent(fen)}`,
      {
        headers: {
          Accept: "application/json",
          "User-Agent": "Chessley/1.0 (+https://chessly-psi.vercel.app)",
        },
        signal: AbortSignal.timeout(5000),
      },
    );

    if (!upstream.ok) {
      return Response.json({
        supported: false,
        pieceCount,
        error: `Tablebase upstream HTTP ${upstream.status}`,
      });
    }

    const data = (await upstream.json()) as {
      category?: string;
      dtz?: number | null;
      dtm?: number | null;
      moves?: Array<{
        uci?: string;
        san?: string;
        category?: string;
        dtz?: number | null;
        dtm?: number | null;
        zeroing?: boolean;
      }>;
    };

    const payload: TablebaseResponse = {
      supported: true,
      pieceCount,
      category: data.category || "unknown",
      dtz: data.dtz ?? null,
      dtm: data.dtm ?? null,
      topMoves: (data.moves || []).slice(0, 4).map((m) => ({
        uci: m.uci || "",
        san: m.san || m.uci || "",
        category: m.category || "unknown",
        dtz: m.dtz ?? null,
        dtm: m.dtm ?? null,
        zeroing: Boolean(m.zeroing),
      })),
    };

    if (CACHE.size >= MAX_CACHE) {
      const oldest = CACHE.keys().next().value;
      if (oldest) CACHE.delete(oldest);
    }
    CACHE.set(fen, payload);

    return Response.json(payload);
  } catch (err) {
    return Response.json({
      supported: false,
      pieceCount,
      error: err instanceof Error ? err.message : "Tablebase lookup failed",
    });
  }
}
