/**
 * Generates standards-compliant Annotated PGN output with NAG symbols,
 * [%eval ...] tags, ECO/Accuracy headers, and Chessley coaching remarks.
 */
import type { ParsedGame } from "@/lib/chess/pgn";
import type {
  AnalyzedMove,
  GameReviewSummary,
  MoveClassification,
} from "@/lib/analysis/types";
import { CLASSIFICATION_META } from "@/lib/analysis/types";

const NAG_MAP: Partial<Record<MoveClassification, string>> = {
  brilliant: "$3", // !!
  great: "$1", // !
  tricky: "$5", // !?
  inaccuracy: "$6", // ?!
  mistake: "$2", // ?
  blunder: "$4", // ??
};

function sanitizeComment(text: string): string {
  // PGN brace comments cannot contain raw '{' or '}'
  return text.replace(/[{}]/g, (ch) => (ch === "{" ? "(" : ")")).replace(/\s+/g, " ").trim();
}

function formatPgnEval(scoreCp: number | null, mate: number | null): string | null {
  if (mate !== null && mate !== 0) {
    return `#${mate}`;
  }
  if (scoreCp !== null) {
    const pawns = (scoreCp / 100).toFixed(2);
    return scoreCp > 0 ? `+${pawns}` : pawns;
  }
  return null;
}

export function buildAnnotatedPgn(
  game: ParsedGame,
  analyzedMoves: Map<number, AnalyzedMove>,
  summary: GameReviewSummary | null,
): string {
  const headers: Record<string, string> = {
    Event: game.event || "Chess Game",
    Site: game.headers.Site || "Chessley",
    Date: game.date || "????.??.??",
    Round: game.headers.Round || "?",
    White: game.white,
    Black: game.black,
    Result: game.result || "*",
    ...game.headers,
    Annotator: "Chessley (Stockfish 19)",
  };

  if (summary?.opening) {
    headers.ECO = summary.opening.eco;
    headers.Opening = summary.opening.name;
  }
  if (summary) {
    headers.WhiteAccuracy = `${summary.whiteAccuracy.toFixed(1)}%`;
    headers.BlackAccuracy = `${summary.blackAccuracy.toFixed(1)}%`;
    headers.WhiteEstElo = String(summary.whiteGameRating);
    headers.BlackEstElo = String(summary.blackGameRating);
  }

  const orderedHeaderKeys = [
    "Event",
    "Site",
    "Date",
    "Round",
    "White",
    "Black",
    "Result",
    "WhiteElo",
    "BlackElo",
    "ECO",
    "Opening",
    "Annotator",
    "WhiteAccuracy",
    "BlackAccuracy",
    "WhiteEstElo",
    "BlackEstElo",
  ];
  const seen = new Set<string>();
  const headerLines: string[] = [];

  for (const key of orderedHeaderKeys) {
    const val = headers[key];
    if (val) {
      headerLines.push(`[${key} "${val.replace(/"/g, '\\"')}"]`);
      seen.add(key);
    }
  }
  for (const [key, val] of Object.entries(headers)) {
    if (!seen.has(key) && val) {
      headerLines.push(`[${key} "${val.replace(/"/g, '\\"')}"]`);
    }
  }

  const tokens: string[] = [];
  for (let i = 0; i < game.moves.length; i++) {
    const move = game.moves[i];
    const analyzed = analyzedMoves.get(move.ply);

    if (move.color === "w") {
      tokens.push(`${move.moveNumber}.`);
    } else if (i === 0) {
      tokens.push(`${move.moveNumber}...`);
    }

    tokens.push(move.san);

    if (analyzed) {
      const nag = NAG_MAP[analyzed.classification];
      if (nag) tokens.push(nag);

      const parts: string[] = [];
      const evalTag = formatPgnEval(analyzed.scoreCpAfter, analyzed.mateAfter);
      if (evalTag) parts.push(`[%eval ${evalTag}]`);
      if (move.clock) parts.push(`[%clk ${move.clock}]`);

      const isNotable =
        analyzed.classification === "brilliant" ||
        analyzed.classification === "great" ||
        analyzed.classification === "tricky" ||
        analyzed.classification === "inaccuracy" ||
        analyzed.classification === "mistake" ||
        analyzed.classification === "miss" ||
        analyzed.classification === "blunder";

      if (isNotable && analyzed.coaching) {
        const label = CLASSIFICATION_META[analyzed.classification].label;
        const bestSuffix =
          analyzed.bestMoveSan &&
          (analyzed.classification === "inaccuracy" ||
            analyzed.classification === "mistake" ||
            analyzed.classification === "miss" ||
            analyzed.classification === "blunder")
            ? ` (Best: ${analyzed.bestMoveSan})`
            : "";
        parts.push(
          sanitizeComment(`${label}: ${analyzed.coaching.explanation}${bestSuffix}`),
        );
      }

      if (parts.length > 0) {
        tokens.push(`{ ${parts.join(" ")} }`);
      }
    } else if (move.clock) {
      tokens.push(`{ [%clk ${move.clock}] }`);
    }
  }

  tokens.push(game.result || "*");
  return `${headerLines.join("\n")}\n\n${tokens.join(" ")}\n`;
}
