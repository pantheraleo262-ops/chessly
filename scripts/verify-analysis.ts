import assert from "node:assert/strict";
import { cpToWinPercent, evalToWinPercent, formatEvalScore } from "../src/lib/analysis/winProbability";
import { computeMoveAccuracy, computeGameAccuracy } from "../src/lib/analysis/accuracy";
import { parsePgn } from "../src/lib/chess/pgn";
import { SAMPLE_GAMES } from "../src/lib/chess/sampleGames";
import { detectGameOpening } from "../src/lib/analysis/openings";
import { detectPhases } from "../src/lib/analysis/phases";
import { classifyMove } from "../src/lib/analysis/classify";
import { buildProgressiveReview } from "../src/lib/analysis/reviewBuilder";
import { getStockfishManager, getThermalDefaults } from "../src/lib/engine/stockfishManager";
import { formatSanToSpeech, formatCoachingSpeech } from "../src/lib/audio/chessSpeech";
import { getMoodCoachingCopy, extractKeyMoments, buildGameStory } from "../src/lib/analysis/coaching";
import { extractBlunderItemsFromGames, countUnmasteredBlunders } from "../src/lib/analysis/blunderExtractor";
import { ANALYSIS_VERSION, emptySavedCounts, type SavedGameRecord } from "../src/lib/storage/gameLibrary";
import { buildAnnotatedPgn } from "../src/lib/chess/annotatedPgn";
import { computeLibraryInsights } from "../src/lib/analysis/libraryStats";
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
  assert.ok(Math.abs(cpToWinPercent(0) - 50) < 0.01);
  assert.ok(Math.abs(cpToWinPercent(100) - 59.1) < 0.3);
  assert.ok(evalToWinPercent(null, 1) > 99);
  assert.ok(evalToWinPercent(null, -1) < 1);
  assert.equal(formatEvalScore(180, null), "+1.8");
  assert.equal(formatEvalScore(null, -3), "-M3");

  console.log("2. Move & game accuracy checks (incl. forced mate penalty)...");
  assert.equal(computeMoveAccuracy(50, 50), 100);
  const mateAcc = computeMoveAccuracy(20, 0.5, { allowsForcedMate: true, mateDistance: 3 });
  assert.ok(mateAcc <= 5, `Allowing mate in 3 must score <=5% accuracy, got ${mateAcc}`);
  assert.equal(computeGameAccuracy([50, 52, 55, 50, 48], []), 100);

  console.log("3. Sample PGNs + deeper ECO opening + phase detection checks...");
  for (const sg of SAMPLE_GAMES) {
    const parsed = parsePgn(sg.pgn);
    const { opening, lastBookPly } = detectGameOpening(parsed.fens);
    assert.ok(opening, `${sg.id} should match ECO opening book`);
    const phases = detectPhases(parsed.fens, lastBookPly);
    console.log(`   - ${sg.id}: ${parsed.moves.length} plies, ECO ${opening.eco} (${opening.name}), book=${lastBookPly}, phases=${new Set(phases.slice(1)).size}`);
    if (sg.id === "opera-game") {
      assert.ok(lastBookPly >= 10, `Philidor Opera Game should stay Book through ply 10 (5... dxe5), got ${lastBookPly}`);
    }
    if (sg.id === "endgame-turning-point") {
      assert.ok(phases.includes("endgame"));
    }
  }

  console.log("4. Forced-mate blunder guard & Tricky (!?) restriction checks...");
  const startFen = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
  const afterE4 = "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1";

  // Forced mate allowed by Black when none existed before -> MUST be Blunder with 0% accuracy
  const mateBlunder = classifyMove({
    fenBefore: afterE4,
    fenAfter: startFen,
    moveUci: "e7e5",
    color: "b",
    isBook: false,
    evalBefore: makeEval(afterE4, 1, 200, null, "d7d5"),
    evalAfter: makeEval(startFen, 2, null, 3, "b3b8"),
    prevClassification: null,
    prevMoveCapturedSquare: null,
  });
  assert.equal(mateBlunder.classification, "blunder", "Forced mate blunder must be Blunder (??), never Tricky/Good/Excellent");
  assert.ok(mateBlunder.accuracy <= 5, `Forced mate in 3 blunder must have <=5% accuracy, got ${mateBlunder.accuracy}`);

  // Tricky forbidden when winPctBefore < 25% (e.g., eval = +500 => Black winPct = 13.7%)
  const notTricky = classifyMove({
    fenBefore: afterE4,
    fenAfter: startFen,
    moveUci: "e7e5",
    color: "b",
    isBook: false,
    evalBefore: makeEval(afterE4, 1, 500, null, "d7d5"),
    evalAfter: makeEval(startFen, 2, 600, null, "b3b8"),
    prevClassification: null,
    prevMoveCapturedSquare: null,
  });
  assert.notEqual(notTricky.classification, "tricky", "Tricky must never trigger when winPctBefore < 25%");

  // Engine #1 move safeguard: even with shallow evalAfter horizon noise, top move is NEVER a miss/blunder
  const topMoveHorizonNoise = classifyMove({
    fenBefore: afterE4,
    fenAfter: startFen,
    moveUci: "d2d4",
    color: "w",
    isBook: false,
    evalBefore: makeEval(afterE4, 28, null, 3, "d2d4"),
    evalAfter: makeEval(startFen, 29, 550, null, "d7d5"),
    prevClassification: "blunder",
    prevMoveCapturedSquare: null,
  });
  assert.equal(topMoveHorizonNoise.classification, "best", "Engine #1 move must stay Best even if shallow evalAfter drops below mate");
  assert.equal(topMoveHorizonNoise.accuracy, 100);

  console.log("5. Real Stockfish 19 2-Pass Calibration Test on Opera Game (Pass 1 D12 + Pass 2 D15)...");
  const thermal = getThermalDefaults();
  assert.equal(thermal.defaultThreads, 2);
  assert.equal(thermal.defaultHashMb, 128);

  const opera = parsePgn(SAMPLE_GAMES[0].pgn);
  const mgr = getStockfishManager();
  const evalMap = new Map<number, PositionEvaluation>();
  for (let i = 0; i <= opera.moves.length; i++) {
    const ev = await mgr.evaluatePosition({ fen: opera.fens[i], ply: i, depth: 12, multiPV: 2, threads: 2, hashMb: 128 });
    evalMap.set(i, ev);
  }
  // Pass 2 deepening on critical turning points (like 9... b5 / 10. Nxb5 / 14... Qe6 / 15. Bxd7+)
  for (const ply of [18, 19, 27, 28, 29]) {
    const ev2 = await mgr.evaluatePosition({ fen: opera.fens[ply], ply, depth: 15, multiPV: 3, threads: 2, hashMb: 128 });
    evalMap.set(ply, ev2);
  }
  mgr.killProcess();

  const { analyzedMoves, summary } = buildProgressiveReview(opera, evalMap);
  assert.ok(summary, "Summary must be produced");

  const m9b = analyzedMoves.get(18)!; // 9... b5
  const m10w = analyzedMoves.get(19)!; // 10. Nxb5
  const m14b = analyzedMoves.get(28)!; // 14... Qe6
  const m15w = analyzedMoves.get(29)!; // 15. Bxd7+
  const m15b = analyzedMoves.get(30)!; // 15... Nxd7
  const m16w = analyzedMoves.get(31)!; // 16. Qb8+
  const m17w = analyzedMoves.get(33)!; // 17. Rd8#

  console.log(`   - 9... b5:    ${m9b.classification} (${m9b.accuracy}%) — "${m9b.coaching?.headline}"`);
  console.log(`   - 10. Nxb5:   ${m10w.classification} (${m10w.accuracy}%) — "${m10w.coaching?.headline}"`);
  console.log(`   - 14... Qe6:  ${m14b.classification} (${m14b.accuracy}%) — "${m14b.coaching?.headline}"`);
  console.log(`   - 15. Bxd7+:  ${m15w.classification} (${m15w.accuracy}%) — "${m15w.coaching?.headline}"`);
  console.log(`   - 15... Nxd7: ${m15b.classification} (${m15b.accuracy}%) — "${m15b.coaching?.headline}"`);
  console.log(`   - 16. Qb8+:   ${m16w.classification} (${m16w.accuracy}%) — "${m16w.coaching?.headline}"`);
  console.log(`   - 17. Rd8#:   ${m17w.classification} (${m17w.accuracy}%) — "${m17w.coaching?.headline}"`);
  console.log(`   - Overall: W ${summary.whiteAccuracy}% | B ${summary.blackAccuracy}%`);
  for (const p of summary.phases.filter((x) => x.present)) {
    console.log(`   - Phase ${p.label}: W ${p.whiteAccuracy}% | B ${p.blackAccuracy}%`);
  }

  assert.equal(m9b.classification, "blunder", `Expected 9... b5 to be blunder, got ${m9b.classification}`);
  assert.equal(m10w.classification, "brilliant", `Expected 10. Nxb5 to be brilliant, got ${m10w.classification}`);
  assert.equal(m14b.classification, "blunder", `Expected 14... Qe6 to be blunder, got ${m14b.classification}`);
  assert.equal(m15b.classification, "blunder", `Expected 15... Nxd7 (allows M2) to be blunder, got ${m15b.classification}`);
  assert.equal(m16w.classification, "best", `Expected 16. Qb8+ to be best, got ${m16w.classification}`);
  assert.ok(m17w.coaching?.headline.includes("Checkmate"), "17. Rd8# coaching headline must announce Checkmate");

  // Mathematical Phase vs Overall consistency check!
  const presentPhases = summary.phases.filter((p) => p.present);
  const wPhases = presentPhases.map((p) => p.whiteAccuracy).filter((x): x is number => x !== null);
  const bPhases = presentPhases.map((p) => p.blackAccuracy).filter((x): x is number => x !== null);
  assert.ok(
    summary.whiteAccuracy >= Math.min(...wPhases) - 0.1 && summary.whiteAccuracy <= Math.max(...wPhases) + 0.1,
    `White overall ${summary.whiteAccuracy}% outside phase range [${Math.min(...wPhases)}, ${Math.max(...wPhases)}]`,
  );
  assert.ok(
    summary.blackAccuracy >= Math.min(...bPhases) - 0.1 && summary.blackAccuracy <= Math.max(...bPhases) + 0.1,
    `Black overall ${summary.blackAccuracy}% outside phase range [${Math.min(...bPhases)}, ${Math.max(...bPhases)}]`,
  );
  assert.ok(summary.blackAccuracy < 78, `Expected realistic Black accuracy (<78%) on miniature loss, got ${summary.blackAccuracy}%`);

  console.log("6. Voice speech formatting, mood coaching, Key Moments & Blunder Lab extractor checks...");
  const speech1 = formatSanToSpeech("10. Nxb5!!");
  assert.ok(speech1.toLowerCase().includes("knight takes b5"), `Unexpected speech for 10. Nxb5!!: ${speech1}`);
  const speechCastle = formatSanToSpeech("O-O-O");
  assert.ok(speechCastle.toLowerCase().includes("castles queenside"), `Unexpected speech for O-O-O: ${speechCastle}`);
  const fullSpeech = formatCoachingSpeech({
    san: "14... Qe6",
    classification: "blunder",
    remark: "Allows forced mate in 3",
  });
  assert.ok(fullSpeech.includes("Blunder") && fullSpeech.includes("mate in 3"), `Unexpected full coaching speech: ${fullSpeech}`);

  const sunnyCopy = getMoodCoachingCopy(m10w, "cheerful");
  const sassyCopy = getMoodCoachingCopy(m10w, "sassy");
  const karpovCopy = getMoodCoachingCopy(m10w, "critical");
  assert.ok(sunnyCopy.headline && sassyCopy.headline && karpovCopy.headline, "All three coach moods must return headlines");
  assert.notEqual(sunnyCopy.headline, sassyCopy.headline, "Coach Sunny and Coach Cheeky headlines should differ");

  const keyMoments = extractKeyMoments(analyzedMoves);
  assert.ok(keyMoments.some((k) => k.ply === 19 && k.classification === "brilliant"), "Key moments must include 10. Nxb5 Brilliant");
  assert.ok(keyMoments.some((k) => k.ply === 28 && k.classification === "blunder"), "Key moments must include 14... Qe6 Blunder");
  const story = buildGameStory(opera, analyzedMoves, summary);
  assert.ok(story && story.length > 20, "Game story headline must be populated");

  assert.equal(ANALYSIS_VERSION, 4, `Expected ANALYSIS_VERSION === 4, got ${ANALYSIS_VERSION}`);
  const counts = emptySavedCounts();
  counts.brilliant = summary.counts.w.brilliant + summary.counts.b.brilliant;
  counts.great = summary.counts.w.great + summary.counts.b.great;
  counts.tricky = summary.counts.w.tricky + summary.counts.b.tricky;
  counts.miss = summary.counts.w.miss + summary.counts.b.miss;
  counts.blunder = summary.counts.w.blunder + summary.counts.b.blunder;

  const mockRecord: SavedGameRecord = {
    id: "opera-test",
    pgn: SAMPLE_GAMES[0].pgn,
    headers: {
      white: opera.headers.White,
      black: opera.headers.Black,
      whiteElo: opera.headers.WhiteElo,
      blackElo: opera.headers.BlackElo,
      result: opera.headers.Result,
      date: opera.headers.Date,
      event: opera.headers.Event,
      timeControl: "",
      eco: summary.opening?.eco ?? opera.headers.ECO,
      opening: summary.opening?.name ?? opera.headers.Opening,
      source: "pgn",
    },
    analysis: {
      analysisVersion: ANALYSIS_VERSION,
      depth: 12,
      engineVersion: "Stockfish 19",
      positions: Array.from(evalMap.values()),
      whiteAccuracy: summary.whiteAccuracy,
      blackAccuracy: summary.blackAccuracy,
      whiteGameRating: summary.whiteGameRating,
      blackGameRating: summary.blackGameRating,
      phases: summary.phases,
      opening: summary.opening,
      takeaways: summary.takeaways,
    },
    counts,
    starred: false,
    notes: "",
    tags: [],
    blunderMastery: {
      18: { fixedAt: new Date().toISOString(), attempts: 1 },
    },
    savedAt: new Date().toISOString(),
    lastOpenedAt: new Date().toISOString(),
  };

  const extracted = extractBlunderItemsFromGames([mockRecord]);
  assert.ok(extracted.length >= 3, `Expected >= 3 blunder items from Opera Game, got ${extracted.length}`);
  const fixedItem = extracted.find((i) => i.ply === 18);
  assert.ok(fixedItem?.fixed, "Blunder item for ply 18 (9... b5) should reflect mastery fixed=true");
  const expectedUnmastered = extracted.filter(
    (i) => (i.classification === "blunder" || i.classification === "miss") && !i.fixed,
  ).length;
  const unmasteredCount = countUnmasteredBlunders([mockRecord]);
  assert.equal(unmasteredCount, expectedUnmastered, "Unmastered blunder count should match unfixed blunders/misses");

  console.log("7. Annotated PGN export & cross-game library insights checks...");
  const annotated = buildAnnotatedPgn(opera, analyzedMoves, summary);
  assert.ok(annotated.includes("$3"), "Annotated PGN must include $3 NAG for 10. Nxb5!!");
  assert.ok(annotated.includes("$4"), "Annotated PGN must include $4 NAG for 9... b5??");
  assert.ok(annotated.includes("[%eval "), "Annotated PGN must include [%eval ...] comments");
  const reparsed = parsePgn(annotated);
  assert.equal(reparsed.moves.length, opera.moves.length, "Annotated PGN must remain cleanly re-parseable");

  const insights = computeLibraryInsights([mockRecord]);
  assert.equal(insights.analyzedGames, 1);
  assert.ok(insights.topOpenings.some((o) => o.eco === "C41"), "Insights must aggregate ECO opening C41");
  assert.ok(insights.topMotifs.length >= 1, "Insights must extract top recurring motifs");

  console.log("✅ ALL V4 ACCURACY, CALIBRATION, MOOD, SPEECH, EXPORT & INSIGHTS ASSERTIONS PASSED!");
  process.exit(0);
}

main().catch((err) => {
  console.error("Verification failed:", err);
  getStockfishManager().killProcess();
  process.exit(1);
});
