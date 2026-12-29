/**
 * Natural SAN-to-Speech formatter and Web Speech API wrapper.
 * Converts algebraic notation (e.g., "10. Nxb5!!", "O-O-O", "e8=Q+") into clear
 * spoken English and guarantees immediate queue cancellation on ply changes.
 */
import type { MoveClassification } from "@/lib/analysis/types";
import { CLASSIFICATION_META } from "@/lib/analysis/types";

const PIECE_WORDS: Record<string, string> = {
  K: "King",
  Q: "Queen",
  R: "Rook",
  B: "Bishop",
  N: "Knight",
};

export function formatSanToSpeech(san: string): string {
  const clean = san
    .trim()
    .replace(/^\d+\.{1,3}\s*/, "")
    .replace(/[!?]+$/g, "");
  if (clean.startsWith("O-O-O")) {
    const suffix = clean.includes("#") ? ", checkmate" : clean.includes("+") ? ", check" : "";
    return `castles queenside${suffix}`;
  }
  if (clean.startsWith("O-O")) {
    const suffix = clean.includes("#") ? ", checkmate" : clean.includes("+") ? ", check" : "";
    return `castles kingside${suffix}`;
  }

  let rest = clean;
  const isMate = rest.endsWith("#");
  const isCheck = rest.endsWith("+");
  rest = rest.replace(/[+#]$/, "");

  let promotion = "";
  const promoMatch = rest.match(/=([QRBN])$/);
  if (promoMatch) {
    promotion = `, promotes to ${PIECE_WORDS[promoMatch[1]] || promoMatch[1]}`;
    rest = rest.slice(0, -2);
  }

  let piece = "";
  if (/^[KQRBN]/.test(rest)) {
    piece = `${PIECE_WORDS[rest[0]]} `;
    rest = rest.slice(1);
  }

  const isCapture = rest.includes("x");
  rest = rest.replace("x", isCapture ? " takes " : "");

  // If pawn capture like "e takes d5" -> "e takes d5"
  let spoken = `${piece}${rest}${promotion}`.replace(/\s+/g, " ").trim();
  if (isMate) spoken += ", checkmate!";
  else if (isCheck) spoken += ", check";
  return spoken;
}

export function formatCoachingSpeech(args: {
  san: string;
  classification?: MoveClassification;
  remark: string;
}): string {
  const moveSpoken = formatSanToSpeech(args.san);
  const classWord =
    args.classification &&
    (args.classification === "brilliant" ||
      args.classification === "great" ||
      args.classification === "tricky" ||
      args.classification === "blunder" ||
      args.classification === "miss" ||
      args.classification === "mistake")
      ? ` — ${CLASSIFICATION_META[args.classification].label}!`
      : ".";

  return `${moveSpoken}${classWord} ${args.remark}`.trim();
}

export function cancelSpeech(): void {
  if (typeof window !== "undefined" && "speechSynthesis" in window) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // ignore speech errors in unsupported browsers
    }
  }
}

export function speakCoaching(text: string): void {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
  try {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.rate = 1.03;
    utterance.pitch = 1.0;
    utterance.volume = 0.9;
    window.speechSynthesis.speak(utterance);
  } catch {
    // ignore speech errors
  }
}
