import { ChessleyWorkspace } from "@/components/ChessleyWorkspace";

export default function Home() {
  return (
    <>
      <ChessleyWorkspace />
      <section className="sr-only" aria-label="Chessley Overview">
        <h2>Local-First Stockfish 19 Chess Game Analyzer</h2>
        <p>
          Chessley is a free, open-source chess analysis web application built with Next.js,
          chess.js, and Stockfish 19. Analyze games locally with zero subscriptions, accounts, or
          paywalls—using native Stockfish 19 on Windows or single-threaded Stockfish 19 Lite
          WebAssembly directly inside your browser offline.
        </p>
        <h3>All 11 Classification V2 Badges and Accuracy</h3>
        <p>
          Every move is scored via Stockfish centipawns and mate distances converted into Win
          Probability and Expected Points. Moves are classified across Brilliant, Great, Tricky,
          Best, Excellent, Good, Book, Inaccuracy, Mistake, Miss, and Blunder with strict
          forced-mate blunder guards and phase-consistent Opening, Middlegame, and Endgame ratings.
        </p>
        <h3>Coach Tutor, Blunder Lab, and Offline Library</h3>
        <p>
          Explore What-If variations with MultiPV lines, listen to natural algebraic voice
          dictation with switchable Coach Tutor moods, fix your recurring mistakes interactively in
          the Blunder Lab, import recent games from Chess.com or Lichess, and keep your annotated
          games permanently stored in IndexedDB.
        </p>
      </section>
    </>
  );
}
