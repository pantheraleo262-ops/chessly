import { ChessleyWorkspace } from "@/components/ChessleyWorkspace";

export default function Home() {
  return (
    <>
      <ChessleyWorkspace />
      <section className="sr-only" aria-label="Chessley Overview">
        <h2>Local-First Stockfish 19 Chess Game Analyzer</h2>
        <p>
          Chessley is a free, open-source chess analysis web application built with Next.js,
          TypeScript, chess.js, and Stockfish 19. Analyze your chess games locally with zero
          subscriptions, accounts, or paywalls—automatically running native multi-threaded
          Stockfish 19 on Windows with thermal-safe defaults of 2 threads and 128 MB hash, or
          falling back seamlessly to self-hosted Stockfish 19 Lite WebAssembly directly inside your
          browser offline.
        </p>
        <h3>All 11 Classification V2 Badges and Consistent Phase Accuracy</h3>
        <p>
          Every ply is evaluated with MultiPV search and scored via Stockfish centipawns and mate
          distances converted into Win Probability and Expected Points. Moves are categorized across
          all 11 tiers—Brilliant, Great, Tricky, Best, Excellent, Good, Book, Inaccuracy, Mistake,
          Miss, and Blunder—with strict forced-mate blunder guards, accepted-sacrifice verification,
          and mathematically consistent Opening, Middlegame, and Endgame accuracy ratings plus
          estimated Game Rating Elo.
        </p>
        <h3>Expressive Coach Tutor, What-If Sandbox, and 7-Piece Tablebase</h3>
        <p>
          Step through games with smooth piece animations, procedural Web Audio wood or glass
          sound effects, celebratory Brilliant sparkles, and an above-the-board Coach Tutor featuring
          three switchable moods—Sunny, Cheeky, and Karpov—plus natural algebraic voice dictation.
          Test alternative moves freely in the non-destructive What-If sandbox with a pawn
          promotion picker, colored best-move arrows, and online 7-piece Syzygy endgame tablebase
          verdicts when seven or fewer pieces remain.
        </p>
        <h3>Blunder Lab, Game Imports, and Persistent Offline Library</h3>
        <p>
          Import recent games directly from Chess.com or Lichess by username or URL, paste raw PGN
          text, or upload PGN files offline. Completed reviews auto-save inside your browser&apos;s
          IndexedDB Game Library with cross-game ECO opening statistics, recurring motif habits,
          annotated PGN exports with NAG symbols, shareable PNG summary cards, JSON backups, and
          interactive Fix It retry drills inside the dedicated Blunder Lab.
        </p>
      </section>
    </>
  );
}
