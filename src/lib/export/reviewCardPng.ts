/**
 * Client-side 1200x630 HTML5 Canvas PNG summary card renderer for sharing
 * Chessley game reviews cleanly on social, Discord, or Reddit.
 */
import type { ParsedGame } from "@/lib/chess/pgn";
import {
  CLASSIFICATION_META,
  type GameReviewSummary,
  type MoveClassification,
} from "@/lib/analysis/types";

const HIGHLIGHT_CLASSES: MoveClassification[] = [
  "brilliant",
  "great",
  "tricky",
  "best",
  "inaccuracy",
  "mistake",
  "miss",
  "blunder",
];

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function wrapLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number,
): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let current = "";
  for (const w of words) {
    const test = current ? `${current} ${w}` : w;
    if (ctx.measureText(test).width > maxWidth && current) {
      lines.push(current);
      current = w;
      if (lines.length === maxLines - 1) break;
    } else {
      current = test;
    }
  }
  if (current) lines.push(current);
  if (lines.length > maxLines) lines.length = maxLines;
  return lines;
}

export async function renderReviewCardPng(
  game: ParsedGame,
  summary: GameReviewSummary,
  gameStory: string | null,
): Promise<Blob> {
  const width = 1200;
  const height = 630;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D context unavailable.");

  // Background gradient matching Chessley light Liquid Glass aesthetic
  const bg = ctx.createLinearGradient(0, 0, width, height);
  bg.addColorStop(0, "#f3f5fa");
  bg.addColorStop(0.45, "#e8f1ff");
  bg.addColorStop(0.78, "#e6faf6");
  bg.addColorStop(1, "#fef9e7");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  // Outer glass card
  ctx.save();
  ctx.shadowColor = "rgba(15, 23, 42, 0.12)";
  ctx.shadowBlur = 36;
  ctx.shadowOffsetY = 14;
  roundRect(ctx, 44, 40, width - 88, height - 80, 30);
  ctx.fillStyle = "rgba(255, 255, 255, 0.92)";
  ctx.fill();
  ctx.restore();

  roundRect(ctx, 44, 40, width - 88, height - 80, 30);
  ctx.strokeStyle = "rgba(203, 213, 225, 0.9)";
  ctx.lineWidth = 2;
  ctx.stroke();

  // Header row: Brand + Opening Pill + Result
  roundRect(ctx, 84, 76, 46, 46, 14);
  ctx.fillStyle = "#0f172a";
  ctx.fill();
  ctx.fillStyle = "#ffffff";
  ctx.font = "700 26px Inter, system-ui, sans-serif";
  ctx.fillText("♞", 94, 108);

  ctx.fillStyle = "#0f172a";
  ctx.font = "800 26px Inter, system-ui, sans-serif";
  ctx.fillText("Chessley", 144, 102);
  ctx.fillStyle = "#64748b";
  ctx.font = "600 14px Inter, system-ui, sans-serif";
  ctx.fillText("Stockfish 19 · Classification V2 Review", 144, 122);

  if (summary.opening) {
    const openingLabel = `${summary.opening.eco} · ${summary.opening.name}`;
    ctx.font = "600 15px Inter, system-ui, sans-serif";
    const textW = Math.min(460, ctx.measureText(openingLabel).width + 32);
    roundRect(ctx, width - 84 - textW, 80, textW, 38, 19);
    ctx.fillStyle = "#fef3c7";
    ctx.fill();
    ctx.strokeStyle = "#fde68a";
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = "#92400e";
    ctx.fillText(
      openingLabel.slice(0, 48),
      width - 84 - textW + 16,
      104,
      textW - 32,
    );
  }

  // Player Accuracy Cards (White vs Black)
  const cardY = 160;
  const cardW = 496;
  const cardH = 168;

  // White Card
  roundRect(ctx, 84, cardY, cardW, cardH, 22);
  ctx.fillStyle = "#ffffff";
  ctx.fill();
  ctx.strokeStyle = "#cbd5e1";
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = "#475569";
  ctx.font = "700 18px Inter, system-ui, sans-serif";
  ctx.fillText(
    `□ ${game.white}${game.whiteElo ? ` (${game.whiteElo})` : ""}`,
    112,
    cardY + 38,
    cardW - 56,
  );
  ctx.fillStyle = "#0f172a";
  ctx.font = "800 58px JetBrains Mono, monospace";
  ctx.fillText(`${summary.whiteAccuracy.toFixed(1)}%`, 112, cardY + 106);

  roundRect(ctx, 112, cardY + 122, 146, 30, 15);
  ctx.fillStyle = "#f1f5f9";
  ctx.fill();
  ctx.fillStyle = "#334155";
  ctx.font = "700 14px Inter, system-ui, sans-serif";
  ctx.fillText(`Est. Elo ${summary.whiteGameRating}`, 128, cardY + 142);

  // Result Pill Center
  roundRect(ctx, width / 2 - 34, cardY + 62, 68, 42, 14);
  ctx.fillStyle = "#e2e8f0";
  ctx.fill();
  ctx.fillStyle = "#0f172a";
  ctx.font = "800 18px JetBrains Mono, monospace";
  const resText = game.result || "*";
  const resW = ctx.measureText(resText).width;
  ctx.fillText(resText, width / 2 - resW / 2, cardY + 89);

  // Black Card
  const blackX = width - 84 - cardW;
  roundRect(ctx, blackX, cardY, cardW, cardH, 22);
  ctx.fillStyle = "#0f172a";
  ctx.fill();

  ctx.fillStyle = "#cbd5e1";
  ctx.font = "700 18px Inter, system-ui, sans-serif";
  ctx.fillText(
    `■ ${game.black}${game.blackElo ? ` (${game.blackElo})` : ""}`,
    blackX + 28,
    cardY + 38,
    cardW - 56,
  );
  ctx.fillStyle = "#ffffff";
  ctx.font = "800 58px JetBrains Mono, monospace";
  ctx.fillText(`${summary.blackAccuracy.toFixed(1)}%`, blackX + 28, cardY + 106);

  roundRect(ctx, blackX + 28, cardY + 122, 146, 30, 15);
  ctx.fillStyle = "rgba(255,255,255,0.12)";
  ctx.fill();
  ctx.fillStyle = "#e2e8f0";
  ctx.font = "700 14px Inter, system-ui, sans-serif";
  ctx.fillText(`Est. Elo ${summary.blackGameRating}`, blackX + 44, cardY + 142);

  // Game Story Box
  const storyY = 352;
  roundRect(ctx, 84, storyY, width - 168, 92, 18);
  ctx.fillStyle = "#f8fafc";
  ctx.fill();
  ctx.strokeStyle = "#e2e8f0";
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.fillStyle = "#0f766e";
  ctx.font = "800 13px Inter, system-ui, sans-serif";
  ctx.fillText("GAME STORY", 108, storyY + 28);

  const storyText = gameStory
    ? `“${gameStory}”`
    : `${game.white} (${summary.whiteAccuracy.toFixed(1)}%) vs ${game.black} (${summary.blackAccuracy.toFixed(1)}%) — ${game.moves.length} plies analyzed.`;
  ctx.fillStyle = "#1e293b";
  ctx.font = "600 18px Inter, system-ui, sans-serif";
  const storyLines = wrapLines(ctx, storyText, width - 216, 2);
  storyLines.forEach((line, i) => {
    ctx.fillText(line, 108, storyY + 54 + i * 24);
  });

  // Compact Classification Breakdown Strip
  const rowY = 472;
  const chipW = (width - 168 - (HIGHLIGHT_CLASSES.length - 1) * 10) / HIGHLIGHT_CLASSES.length;
  HIGHLIGHT_CLASSES.forEach((cls, idx) => {
    const meta = CLASSIFICATION_META[cls];
    const cx = 84 + idx * (chipW + 10);
    roundRect(ctx, cx, rowY, chipW, 66, 14);
    ctx.fillStyle = "#ffffff";
    ctx.fill();
    ctx.strokeStyle = "#e2e8f0";
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Symbol dot
    ctx.beginPath();
    ctx.arc(cx + 22, rowY + 23, 11, 0, Math.PI * 2);
    ctx.fillStyle = meta.badgeBg;
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.font = "800 12px Inter, system-ui, sans-serif";
    const symW = ctx.measureText(meta.symbol).width;
    ctx.fillText(meta.symbol, cx + 22 - symW / 2, rowY + 27);

    ctx.fillStyle = "#475569";
    ctx.font = "700 12px Inter, system-ui, sans-serif";
    ctx.fillText(meta.label, cx + 38, rowY + 27, chipW - 44);

    const wCount = summary.counts.w[cls] || 0;
    const bCount = summary.counts.b[cls] || 0;
    ctx.fillStyle = "#0f172a";
    ctx.font = "700 16px JetBrains Mono, monospace";
    ctx.fillText(`${wCount} / ${bCount}`, cx + 14, rowY + 52);
  });

  // Footer
  ctx.fillStyle = "#64748b";
  ctx.font = "600 13px Inter, system-ui, sans-serif";
  ctx.fillText("chessly-psi.vercel.app · 100% Free & Local-First", 84, height - 56);

  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error("Failed to encode PNG summary card."));
    }, "image/png");
  });
}
