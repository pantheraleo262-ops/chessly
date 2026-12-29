"use client";

import React, { useMemo, useRef, useState, useCallback, useEffect } from "react";
import { Chess, type Square, type PieceSymbol } from "chess.js";
import type { MoveClassification } from "@/lib/analysis/types";
import { ClassificationBadge } from "@/components/ClassificationBadge";
import { BoardCelebrationOverlay } from "@/components/BoardCelebrationOverlay";

export interface BoardArrow {
  from: string;
  to: string;
  color: string;
  opacity?: number;
}

interface ChessBoardProps {
  fen: string;
  flipped?: boolean;
  interactive?: boolean;
  lastMove?: { from: string; to: string } | null;
  badge?: { square: string; classification: MoveClassification } | null;
  arrows?: BoardArrow[];
  highlightSquares?: string[];
  animationsEnabled?: boolean;
  celebrationTriggerKey?: string;
  gameResult?: string;
  onMove?: (from: Square, to: Square, promotion?: PieceSymbol) => boolean;
}

const FILES = ["a", "b", "c", "d", "e", "f", "g", "h"];
const RANKS = ["8", "7", "6", "5", "4", "3", "2", "1"];
const PROMOTION_PIECES: PieceSymbol[] = ["q", "r", "b", "n"];

function pieceCode(color: "w" | "b", type: PieceSymbol): string {
  return `${color}${type.toUpperCase()}`;
}

function squareToCoords(sq: string, flipped: boolean): { col: number; row: number } {
  const fIdx = FILES.indexOf(sq[0]);
  const rNum = Number(sq[1]);
  if (flipped) {
    return { col: 7 - fIdx, row: rNum - 1 };
  }
  return { col: fIdx, row: 8 - rNum };
}

interface MovingPieceSprite {
  id: string;
  piece: string;
  fromSq: string;
  toSq: string;
  dxSquares: number;
  dySquares: number;
}

export function ChessBoard({
  fen,
  flipped = false,
  interactive = true,
  lastMove = null,
  badge = null,
  arrows = [],
  highlightSquares = [],
  animationsEnabled = true,
  celebrationTriggerKey = "",
  gameResult = "1-0",
  onMove,
}: ChessBoardProps) {
  const boardRef = useRef<HTMLDivElement>(null);
  const [selectedSq, setSelectedSq] = useState<Square | null>(null);
  const [dragState, setDragState] = useState<{
    from: Square;
    piece: string;
    x: number;
    y: number;
  } | null>(null);
  const [hoverSq, setHoverSq] = useState<Square | null>(null);
  const [pendingPromo, setPendingPromo] = useState<{
    from: Square;
    to: Square;
    color: "w" | "b";
  } | null>(null);

  // Piece animation tracking (supports normal moves, backward steps, and simultaneous castling!)
  const prevFenRef = useRef<string>(fen);
  const [activeAnimations, setActiveAnimations] = useState<{
    moving: MovingPieceSprite[];
    captured: { sq: string; piece: string } | null;
    inFlight: boolean;
  } | null>(null);
  const [shakeBoard, setShakeBoard] = useState(false);

  const chess = useMemo(() => {
    try {
      return new Chess(fen);
    } catch {
      return new Chess();
    }
  }, [fen]);

  // Compute piece movement & capture fade whenever FEN changes
  useEffect(() => {
    const prevFen = prevFenRef.current;
    prevFenRef.current = fen;
    if (prevFen === fen || !animationsEnabled) {
      return;
    }
    if (
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
    ) {
      return;
    }

    try {
      const prevChess = new Chess(prevFen);
      const nextChess = new Chess(fen);
      const movedFrom: Array<{ sq: string; piece: string }> = [];
      const movedTo: Array<{ sq: string; piece: string }> = [];

      for (const r of RANKS) {
        for (const f of FILES) {
          const sq = `${f}${r}` as Square;
          const p1 = prevChess.get(sq);
          const p2 = nextChess.get(sq);
          const c1 = p1 ? pieceCode(p1.color, p1.type) : null;
          const c2 = p2 ? pieceCode(p2.color, p2.type) : null;
          if (c1 !== c2) {
            if (c1) movedFrom.push({ sq, piece: c1 });
            if (c2) movedTo.push({ sq, piece: c2 });
          }
        }
      }

      // Match single move (1-2 moved pieces, e.g., normal move or castling King + Rook!)
      if (movedFrom.length <= 2 && movedTo.length >= 1 && movedTo.length <= 2) {
        const sprites: MovingPieceSprite[] = [];
        const usedFrom = new Set<number>();
        let captured: { sq: string; piece: string } | null = null;

        for (const dest of movedTo) {
          const matchIdx = movedFrom.findIndex(
            (src, idx) => !usedFrom.has(idx) && src.piece === dest.piece,
          );
          if (matchIdx !== -1) {
            usedFrom.add(matchIdx);
            const src = movedFrom[matchIdx];
            const a = squareToCoords(src.sq, flipped);
            const b = squareToCoords(dest.sq, flipped);
            sprites.push({
              id: `${src.sq}-${dest.sq}-${dest.piece}`,
              piece: dest.piece,
              fromSq: src.sq,
              toSq: dest.sq,
              dxSquares: a.col - b.col,
              dySquares: a.row - b.row,
            });
          }
        }

        // Check if a piece was captured on destination square
        const leftoverSrc = movedFrom.find((_, idx) => !usedFrom.has(idx));
        if (leftoverSrc && movedTo.some((d) => d.sq === leftoverSrc.sq)) {
          captured = leftoverSrc;
        }

        if (sprites.length > 0) {
          const timer1 = requestAnimationFrame(() => {
            setActiveAnimations({ moving: sprites, captured, inFlight: false });
            requestAnimationFrame(() => {
              setActiveAnimations((cur) => (cur ? { ...cur, inFlight: true } : null));
            });
          });
          const timer2 = setTimeout(() => setActiveAnimations(null), 165);
          return () => {
            cancelAnimationFrame(timer1);
            clearTimeout(timer2);
            setActiveAnimations(null);
          };
        }
      }
    } catch {
      // ignore non-adjacent jumps
    }
    return undefined;
  }, [fen, flipped, animationsEnabled]);

  // Tight horizontal micro-shake on Blunder (??) / Miss (×)
  useEffect(() => {
    if (!animationsEnabled || !celebrationTriggerKey) return;
    if (badge?.classification === "blunder" || badge?.classification === "miss") {
      const raf = requestAnimationFrame(() => setShakeBoard(true));
      const t = setTimeout(() => setShakeBoard(false), 240);
      return () => {
        cancelAnimationFrame(raf);
        clearTimeout(t);
      };
    }
    return undefined;
  }, [celebrationTriggerKey, badge?.classification, animationsEnabled]);

  const legalTargets = useMemo(() => {
    const map = new Map<Square, { isCapture: boolean; isPromotion: boolean }>();
    if (!selectedSq || !interactive) return map;
    const moves = chess.moves({ square: selectedSq, verbose: true });
    for (const m of moves) {
      map.set(m.to, {
        isCapture: Boolean(m.captured),
        isPromotion: Boolean(m.promotion),
      });
    }
    return map;
  }, [chess, selectedSq, interactive]);

  const isCheckmateState = useMemo(() => chess.isCheckmate(), [chess]);

  const checkedKingSq = useMemo(() => {
    if (!chess.isCheck()) return null;
    const turn = chess.turn();
    const list = chess.findPiece({ type: "k", color: turn });
    return list[0] ?? null;
  }, [chess]);

  const displayFiles = useMemo(() => (flipped ? [...FILES].reverse() : FILES), [flipped]);
  const displayRanks = useMemo(() => (flipped ? [...RANKS].reverse() : RANKS), [flipped]);

  const pointToSquare = useCallback(
    (clientX: number, clientY: number): Square | null => {
      const rect = boardRef.current?.getBoundingClientRect();
      if (!rect) return null;
      const relX = (clientX - rect.left) / rect.width;
      const relY = (clientY - rect.top) / rect.height;
      if (relX < 0 || relX >= 1 || relY < 0 || relY >= 1) return null;
      const col = Math.floor(relX * 8);
      const row = Math.floor(relY * 8);
      const file = displayFiles[col];
      const rank = displayRanks[row];
      if (!file || !rank) return null;
      return `${file}${rank}` as Square;
    },
    [displayFiles, displayRanks],
  );

  const attemptMove = useCallback(
    (from: Square, to: Square) => {
      if (!onMove || !interactive) return false;
      const candidates = chess.moves({ square: from, verbose: true }).filter((m) => m.to === to);
      if (candidates.length === 0) return false;
      if (candidates.some((m) => m.promotion)) {
        const piece = chess.get(from);
        setPendingPromo({ from, to, color: piece?.color ?? chess.turn() });
        setSelectedSq(null);
        return true;
      }
      const ok = onMove(from, to);
      setSelectedSq(null);
      return ok;
    },
    [chess, interactive, onMove],
  );

  const handleSquarePointerDown = (e: React.PointerEvent, sq: Square) => {
    if (!interactive || e.button !== 0 || pendingPromo) return;
    const piece = chess.get(sq);

    if (selectedSq && selectedSq !== sq && legalTargets.has(sq)) {
      attemptMove(selectedSq, sq);
      return;
    }

    if (piece && piece.color === chess.turn()) {
      setSelectedSq(sq);
      const rect = boardRef.current?.getBoundingClientRect();
      if (rect) {
        setDragState({
          from: sq,
          piece: pieceCode(piece.color, piece.type),
          x: e.clientX - rect.left,
          y: e.clientY - rect.top,
        });
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      }
    } else {
      setSelectedSq(null);
    }
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!dragState) return;
    const rect = boardRef.current?.getBoundingClientRect();
    if (!rect) return;
    setDragState((prev) =>
      prev ? { ...prev, x: e.clientX - rect.left, y: e.clientY - rect.top } : null,
    );
    setHoverSq(pointToSquare(e.clientX, e.clientY));
  };

  const handlePointerUp = (e: React.PointerEvent) => {
    if (!dragState) return;
    const target = pointToSquare(e.clientX, e.clientY);
    const from = dragState.from;
    setDragState(null);
    setHoverSq(null);
    if (target && target !== from) {
      attemptMove(from, target);
    }
  };

  const promoPosition = useMemo(() => {
    if (!pendingPromo) return null;
    const { col, row } = squareToCoords(pendingPromo.to, flipped);
    const placeBelow = row === 0;
    return { col, row, placeBelow };
  }, [pendingPromo, flipped]);

  return (
    <div
      ref={boardRef}
      className={`relative aspect-square w-full select-none touch-none rounded-xl overflow-hidden border border-slate-300/80 shadow-md bg-slate-200 ${
        shakeBoard ? "animate-board-shake" : ""
      }`}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={() => {
        setDragState(null);
        setHoverSq(null);
      }}
    >
      {/* 8x8 Grid */}
      <div className="grid grid-cols-8 grid-rows-8 w-full h-full">
        {displayRanks.map((rank, rIdx) =>
          displayFiles.map((file, cIdx) => {
            const sq = `${file}${rank}` as Square;
            const fIdx = FILES.indexOf(file);
            const rNum = Number(rank);
            const isLight = (fIdx + rNum) % 2 === 1;
            const piece = chess.get(sq);
            const isLastMove = lastMove && (lastMove.from === sq || lastMove.to === sq);
            const isSelected = selectedSq === sq;
            const isHighlighted = highlightSquares.includes(sq);
            const isHoverTarget = dragState && hoverSq === sq && legalTargets.has(sq);
            const legal = legalTargets.get(sq);
            const isKingInCheck = checkedKingSq === sq;
            const isDraggingSource = dragState?.from === sq;
            const hasBadge = badge?.square === sq;

            const animSprite = activeAnimations?.moving.find((m) => m.toSq === sq);
            const capturedHere =
              activeAnimations?.captured?.sq === sq ? activeAnimations.captured : null;

            return (
              <div
                key={sq}
                data-square={sq}
                onPointerDown={(e) => handleSquarePointerDown(e, sq)}
                className="relative flex items-center justify-center cursor-pointer"
                style={{
                  backgroundColor: isLight ? "var(--board-light)" : "var(--board-dark)",
                }}
              >
                {/* Last move tint */}
                {isLastMove && (
                  <div
                    className="absolute inset-0 pointer-events-none"
                    style={{
                      backgroundColor: isLight
                        ? "rgba(250, 204, 21, 0.34)"
                        : "rgba(234, 179, 8, 0.38)",
                    }}
                  />
                )}

                {/* Hint / selected square tint */}
                {(isSelected || isHighlighted) && (
                  <div
                    className={`absolute inset-0 pointer-events-none ${
                      isHighlighted ? "bg-teal-400/35 ring-2 ring-inset ring-teal-500" : "bg-blue-500/30"
                    }`}
                  />
                )}

                {/* Drag hover ring */}
                {isHoverTarget && (
                  <div className="absolute inset-0 ring-3 ring-inset ring-white/80 pointer-events-none" />
                )}

                {/* Check / Checkmate halo */}
                {isKingInCheck && (
                  <div
                    className={`absolute inset-0 pointer-events-none ${isCheckmateState ? "ring-3 ring-inset ring-red-600/85" : ""}`}
                    style={{
                      background: isCheckmateState
                        ? "radial-gradient(circle, rgba(185,28,28,0.92) 0%, rgba(220,38,38,0.45) 62%, transparent 86%)"
                        : "radial-gradient(circle, rgba(220,38,38,0.75) 0%, rgba(220,38,38,0.22) 58%, transparent 78%)",
                    }}
                  />
                )}

                {/* Algebraic coordinates */}
                {cIdx === 0 && (
                  <span
                    className={`absolute top-0.5 left-1 text-[9px] font-semibold leading-none pointer-events-none ${
                      isLight ? "text-slate-500" : "text-white/85"
                    }`}
                  >
                    {rank}
                  </span>
                )}
                {rIdx === 7 && (
                  <span
                    className={`absolute bottom-0.5 right-1 text-[9px] font-semibold leading-none pointer-events-none ${
                      isLight ? "text-slate-500" : "text-white/85"
                    }`}
                  >
                    {file}
                  </span>
                )}

                {/* Capture shrink-fade pop */}
                {capturedHere && (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img
                    src={`/pieces/${capturedHere.piece}.svg`}
                    alt=""
                    draggable={false}
                    className="animate-capture-pop absolute w-[86%] h-[86%] object-contain pointer-events-none"
                  />
                )}

                {/* Piece SVG with snappy GPU translate3d transition */}
                {piece && (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img
                    src={`/pieces/${pieceCode(piece.color, piece.type)}.svg`}
                    alt={`${piece.color === "w" ? "White" : "Black"} ${piece.type}`}
                    draggable={false}
                    className={`w-[86%] h-[86%] object-contain pointer-events-none ${
                      isDraggingSource ? "opacity-25" : "opacity-100"
                    }`}
                    style={
                      animSprite
                        ? {
                            transform: activeAnimations?.inFlight
                              ? "translate3d(0, 0, 0)"
                              : `translate3d(${animSprite.dxSquares * 116}%, ${animSprite.dySquares * 116}%, 0)`,
                            transition: activeAnimations?.inFlight
                              ? "transform 150ms cubic-bezier(0.22, 1, 0.36, 1)"
                              : "none",
                          }
                        : undefined
                    }
                  />
                )}

                {/* Legal move hint */}
                {legal && (
                  <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                    {legal.isCapture ? (
                      <div className="w-[82%] h-[82%] rounded-full border-[4px] border-slate-900/20" />
                    ) : (
                      <div className="w-[28%] h-[28%] rounded-full bg-slate-900/20" />
                    )}
                  </div>
                )}

                {/* Corner classification badge */}
                {hasBadge && badge && (
                  <div
                    key={`${sq}-${badge.classification}`}
                    className="animate-badge-pop absolute -top-0.5 -right-0.5 z-20 pointer-events-none scale-95 sm:scale-100"
                  >
                    <ClassificationBadge classification={badge.classification} size="sm" />
                  </div>
                )}
              </div>
            );
          }),
        )}
      </div>

      {/* SVG Arrow Overlay */}
      {arrows.length > 0 && (
        <svg
          className="absolute inset-0 w-full h-full pointer-events-none z-10"
          viewBox="0 0 800 800"
          preserveAspectRatio="none"
        >
          {arrows.map((arrow, idx) => {
            if (!arrow.from || !arrow.to || arrow.from === arrow.to) return null;
            const a = squareToCoords(arrow.from, flipped);
            const b = squareToCoords(arrow.to, flipped);
            const x1 = a.col * 100 + 50;
            const y1 = a.row * 100 + 50;
            const x2 = b.col * 100 + 50;
            const y2 = b.row * 100 + 50;
            const dx = x2 - x1;
            const dy = y2 - y1;
            const len = Math.hypot(dx, dy);
            if (len < 1) return null;
            const ux = dx / len;
            const uy = dy / len;
            const headLen = 28;
            const headWidth = 22;
            const lineEndX = x2 - ux * (headLen * 0.72);
            const lineEndY = y2 - uy * (headLen * 0.72);
            const lineStartX = x1 + ux * 18;
            const lineStartY = y1 + uy * 18;
            const perpX = -uy;
            const perpY = ux;
            const tipX = x2 - ux * 4;
            const tipY = y2 - uy * 4;
            const baseL = `${tipX - ux * headLen + perpX * headWidth},${tipY - uy * headLen + perpY * headWidth}`;
            const baseR = `${tipX - ux * headLen - perpX * headWidth},${tipY - uy * headLen - perpY * headWidth}`;
            const opacity = arrow.opacity ?? 0.82;

            return (
              <g key={`${arrow.from}-${arrow.to}-${idx}`} opacity={opacity}>
                <line
                  x1={lineStartX}
                  y1={lineStartY}
                  x2={lineEndX}
                  y2={lineEndY}
                  stroke={arrow.color}
                  strokeWidth="15"
                  strokeLinecap="round"
                />
                <polygon points={`${tipX},${tipY} ${baseL} ${baseR}`} fill={arrow.color} />
              </g>
            );
          })}
        </svg>
      )}

      {/* Celebrations, sparkles & square FX */}
      <BoardCelebrationOverlay
        triggerKey={celebrationTriggerKey}
        classification={badge?.classification ?? null}
        destinationSquare={badge?.square ?? lastMove?.to ?? null}
        flipped={flipped}
        isCheckmate={isCheckmateState}
        result={gameResult}
        enabled={animationsEnabled}
      />

      {/* Dragged piece ghost */}
      {dragState && (
        /* eslint-disable-next-line @next/next/no-img-element */
        <img
          src={`/pieces/${dragState.piece}.svg`}
          alt=""
          draggable={false}
          className="absolute z-30 pointer-events-none -translate-x-1/2 -translate-y-1/2 drop-shadow-lg"
          style={{
            left: dragState.x,
            top: dragState.y,
            width: "12.5%",
            height: "12.5%",
          }}
        />
      )}

      {/* Clean Q/R/B/N Pawn Promotion Picker */}
      {pendingPromo && promoPosition && (
        <div
          className="absolute inset-0 z-40 bg-slate-900/20 backdrop-blur-[1px]"
          onClick={() => setPendingPromo(null)}
        >
          <div
            className="animate-origin-pop absolute flex flex-col bg-white/95 rounded-xl border border-slate-300 shadow-2xl overflow-hidden"
            style={{
              left: `${promoPosition.col * 12.5}%`,
              width: "12.5%",
              ...(promoPosition.placeBelow ? { top: "0%" } : { bottom: "0%" }),
            }}
            onClick={(e) => e.stopPropagation()}
          >
            {(promoPosition.placeBelow ? PROMOTION_PIECES : [...PROMOTION_PIECES].reverse()).map(
              (p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => {
                    const { from, to } = pendingPromo;
                    setPendingPromo(null);
                    onMove?.(from, to, p);
                  }}
                  className="aspect-square flex items-center justify-center hover:bg-blue-50 active:bg-blue-100 transition-colors p-1"
                  title={`Promote to ${p.toUpperCase()}`}
                  aria-label={`Promote to ${p === "q" ? "Queen" : p === "r" ? "Rook" : p === "b" ? "Bishop" : "Knight"}`}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={`/pieces/${pieceCode(pendingPromo.color, p)}.svg`}
                    alt={p}
                    className="w-full h-full object-contain"
                  />
                </button>
              ),
            )}
          </div>
        </div>
      )}
    </div>
  );
}
