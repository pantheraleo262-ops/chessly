import assert from "node:assert/strict";
import { cpToWinPercent, evalToWinPercent, formatEvalScore } from "../src/lib/analysis/winProbability";
import { computeMoveAccuracy, computeGameAccuracy } from "../src/lib/analysis/accuracy";
import { parsePgn } from "../src/lib/chess/pgn";
import { SAMPLE_GAMES } from "../src/lib/chess/sampleGames";
import { detectGameOpening } from "../src/lib/analysis/openings";
import { detectPhases } from "../src/lib/analysis/phases";
import { classifyMove } from "../src/lib/analysis/classify";
import { getStockfishManager, getThermalDefaults } from "../src/lib/engine/stockfishManager";
import type { PositionEvaluation } from "../src/lib/engine/types";

function makeEval(fen: string, ply: number, scoreCp: number | null, mate: number | null, bestMoveUci: string | null, pv2Cp?: number): PositionEvaluation {
  const winPctWhite = evalToWinPercent(scoreCp, mate);
  const lines = bestMoveUci
    ? [
        {
          multipv: 1,
          depth: 16,
          scoreCp,
          mate,
          pvUci: [bestMoveUci],
          pvSan: [],
          nodes: 1000,
          nps: 1000,
          timeMs: 10,
        },
        ...(pv2Cp !== undefined
          ? [
              {
                multipv: 2,
                depth: 16,
                scoreCp: pv2Cp,
                mate: null,
                pvUci: ["a2a3"],
                pvSan: [],
                nodes: 1000,
                nps: 1000,
                timeMs: 10,
              },
            ]
          : []),
      ]
    : [];
  return { fen, ply, depth: 16, multiPV: lines.length || 1, lines, bestMoveUci, scoreCp, mate, winPctWhite };
}

async function main() {
  console.log("1. Win% logistic curve checks...");
  assert.ok(Math.abs(cpToWinPercent(0) - 50) < 0.01, "0cp should be 50%");
  assert.ok(Math.abs(cpToWinPercent(100) - 59.1) < 0.3, "+100cp should be ~59.1%");
  assert.ok(Math.abs(cpToWinPercent(-100) - 40.9) < 0.3, "-100cp should be ~40.9%");
  assert.ok(evalToWinPercent(null, 1) > 99, "M1 should be >99%");
  assert.ok(evalToWinPercent(null, -1) < 1, "-M1 should be <1%");
  assert.equal(formatEvalScore(180, null), "+1.8");
  assert.equal(formatEvalScore(null, -3), "-M3");

  console.log("2. Move & game accuracy checks...");
  assert.equal(computeMoveAccuracy(50, 50), 100);
  const accDrop10 = computeMoveAccuracy(60, 50);
  assert.ok(accDrop10 > 60 && accDrop10 < 68, `Expected ~63.6%, got ${accDrop10}`);
  const agg = computeGameAccuracy([50, 52, 55, 50, 48], []);
  assert.equal(agg, 100);

  console.log("3. Sample PGNs + ECO opening + phase detection checks...");
  for (const sg of SAMPLE_GAMES) {
    const parsed = parsePgn(sg.pgn);
    assert.ok(parsed.moves.length >= 15, `${sg.id} should parse >= 15 plies`);
    assert.ok(parsed.white && parsed.black, `${sg.id} should preserve player headers`);
    const { opening, lastBookPly } = detectGameOpening(parsed.fens);
    assert.ok(opening, `${sg.id} should match ECO opening book`);
    const phases = detectPhases(parsed.fens, lastBookPly);
    console.log(`   - ${sg.id}: ${parsed.moves.length} plies, ECO ${opening.eco} (${opening.name}), book=${lastBookPly}, phases=${new Set(phases.slice(1)).size}`);
    if (sg.id === "endgame-turning-point") {
      assert.ok(phases.includes("endgame"), "Endgame turning point game should detect endgame phase");
    }
  }

  console.log("4. Classification V2 checks (Book, Best, Excellent, Good, Inaccuracy, Mistake, Blunder, Great, Miss, Brilliant, Tricky)...");
  const startFen = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
  const afterE4 = "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1";

  const bookRes = classifyMove({
    fenBefore: startFen, fenAfter: afterE4, moveUci: "e2e4", color: "w", isBook: true,
    evalBefore: makeEval(startFen, 0, 20, null, "e2e4"), evalAfter: makeEval(afterE4, 1, 20, null, "e7e5"),
    prevClassification: null, prevMoveCapturedSquare: null,
  });
  assert.equal(bookRes.classification, "book");

  const bestRes = classifyMove({
    fenBefore: startFen, fenAfter: afterE4, moveUci: "e2e4", color: "w", isBook: false,
    evalBefore: makeEval(startFen, 0, 30, null, "e2e4", 20), evalAfter: makeEval(afterE4, 1, 30, null, "e7e5"),
    prevClassification: null, prevMoveCapturedSquare: null,
  });
  assert.equal(bestRes.classification, "best");

  const greatRes = classifyMove({
    fenBefore: startFen, fenAfter: afterE4, moveUci: "e2e4", color: "w", isBook: false,
    evalBefore: makeEval(startFen, 0, 200, null, "e2e4", -50), evalAfter: makeEval(afterE4, 1, 200, null, "e7e5"),
    prevClassification: null, prevMoveCapturedSquare: null,
  });
  assert.equal(greatRes.classification, "great");

  const blunderRes = classifyMove({
    fenBefore: startFen, fenAfter: afterE4, moveUci: "h2h3", color: "w", isBook: false,
    evalBefore: makeEval(startFen, 0, 100, null, "e2e4"), evalAfter: makeEval(afterE4, 1, -300, null, "e7e5"),
    prevClassification: null, prevMoveCapturedSquare: null,
  });
  assert.equal(blunderRes.classification, "blunder");

  const missRes = classifyMove({
    fenBefore: startFen, fenAfter: afterE4, moveUci: "h2h3", color: "w", isBook: false,
    evalBefore: makeEval(startFen, 0, 350, null, "e2e4"), evalAfter: makeEval(afterE4, 1, 10, null, "e7e5"),
    prevClassification: "blunder", prevMoveCapturedSquare: null,
  });
  assert.equal(missRes.classification, "miss");

  console.log("5. Thermal defaults & Stockfish 19 native verification...");
  const thermal = getThermalDefaults();
  console.log(`   - CPU: ${thermal.cpuModel} (${thermal.logicalCores} logical), defaultThreads=${thermal.defaultThreads}, hash=${thermal.defaultHashMb}MB`);
  assert.equal(thermal.defaultThreads, 2, "Default threads should be 2 per user preference");
  assert.equal(thermal.defaultHashMb, 128, "Default hash should be 128 MB");

  const mgr = getStockfishManager();
  const status = mgr.getStatus();
  assert.ok(status.available, "Local Stockfish 19 binary must be detected");
  console.log(`   - Detected: ${status.version} at ${status.exePath}`);

  // Evaluate startpos AND Black-to-move position to confirm UCI perspective flip!
  const evStart = await mgr.evaluatePosition({
    fen: startFen,
    ply: 0,
    depth: 12,
    multiPV: 2,
    threads: 2,
    hashMb: 128,
  });
  assert.ok(evStart.lines.length === 2, "Should return 2 PV lines");
  assert.ok(evStart.scoreCp !== null && evStart.scoreCp > -20 && evStart.scoreCp < 120, `Unexpected startpos eval: ${evStart.scoreCp}`);
  console.log(`   - Startpos D12: ${formatEvalScore(evStart.scoreCp, evStart.mate)}, best=${evStart.bestMoveUci}`);

  // Black winning huge (White missing Queen)
  const blackWinningFen = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNB1KBNR b KQkq - 0 1";
  const evBlack = await mgr.evaluatePosition({
    fen: blackWinningFen,
    ply: 1,
    depth: 10,
    multiPV: 1,
    threads: 2,
    hashMb: 128,
  });
  assert.ok(evBlack.scoreCp !== null && evBlack.scoreCp < -500, `Black up a queen should be negative cp from White's view! Got ${evBlack.scoreCp}`);
  console.log(`   - Black-up-queen D10 (White perspective): ${formatEvalScore(evBlack.scoreCp, evBlack.mate)}`);

  // Clean shutdown
  mgr.killProcess();
  console.log("✅ ALL CHECKS PASSED!");
}

main().catch((err) => {
  console.error("Verification failed:", err);
  getStockfishManager().killProcess();
  process.exit(1);
});
