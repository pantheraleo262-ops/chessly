export interface SampleGame {
  id: string;
  title: string;
  subtitle: string;
  tag: string;
  pgn: string;
}

export const SAMPLE_GAMES: SampleGame[] = [
  {
    id: "opera-game",
    title: "The Opera Game (1858)",
    subtitle: "Morphy vs. Duke & Count — sacrifice & back-rank mate",
    tag: "Tactical Sacrifice",
    pgn: `[Event "Paris Opera"]
[Site "Paris FRA"]
[Date "1858.11.02"]
[Round "?"]
[White "Paul Morphy"]
[Black "Duke Karl / Count Isouard"]
[WhiteElo "2600"]
[BlackElo "1800"]
[Result "1-0"]
[ECO "C41"]
[Opening "Philidor Defense"]

1. e4 e5 2. Nf3 d6 3. d4 Bg4 4. dxe5 Bxf3 5. Qxf3 dxe5 6. Bc4 Nf6 7. Qb3 Qe7 8. Nc3 c6 9. Bg5 b5 10. Nxb5 cxb5 11. Bxb5+ Nbd7 12. O-O-O Rd8 13. Rxd7 Rxd7 14. Rd1 Qe6 15. Bxd7+ Nxd7 16. Qb8+ Nxb8 17. Rd8# 1-0`,
  },
  {
    id: "tactical-blunder",
    title: "Italian Attack & Knight Sacrifice",
    subtitle: "Sharp tactical clash with a blunder and decisive punishment",
    tag: "Sacrifice & Blunder",
    pgn: `[Event "Friendly Tactical Showcase"]
[Site "Local Arena"]
[Date "2026.10.14"]
[White "Elena Vance"]
[Black "Marcus Chen"]
[WhiteElo "1720"]
[BlackElo "1690"]
[Result "1-0"]
[TimeControl "600+0"]
[ECO "C57"]
[Opening "Two Knights Defense"]

1. e4 e5 2. Nf3 Nc6 3. Bc4 Nf6 4. Ng5 d5 5. exd5 Nxd5 6. Nxf7 Kxf7 7. Qf3+ Ke6 8. Nc3 Nce7 9. d4 c6 10. O-O Kd7 11. dxe5 Ke8 12. Rd1 Be6 13. Bg5 Qc8 14. Ne4 Nf5 15. Bxd5 cxd5 16. Rxd5 Bxd5 17. Nd6+ Nxd6 18. Qxd5 Qc6 19. Qe6+ Be7 20. Qxe7# 1-0`,
  },
  {
    id: "endgame-turning-point",
    title: "Queen Trade & Minor-Piece Endgame",
    subtitle: "Full 3-phase game from Queen's Gambit through endgame",
    tag: "Full 3 Phases",
    pgn: `[Event "Club Championship"]
[Site "Local Club"]
[Date "2026.09.22"]
[White "A. Petrov"]
[Black "L. Martin"]
[WhiteElo "1850"]
[BlackElo "1820"]
[Result "1/2-1/2"]
[TimeControl "900+10"]
[ECO "D35"]
[Opening "Queen's Gambit Declined"]

1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. cxd5 exd5 5. Bg5 Be7 6. e3 c6 7. Bd3 Nbd7 8. Qc2 O-O 9. Nf3 Re8 10. O-O Nf8 11. Rab1 Ne4 12. Bxe7 Qxe7 13. Bxe4 dxe4 14. Nd2 f5 15. b4 Be6 16. b5 Rac8 17. bxc6 Rxc6 18. Qb2 b6 19. Rfc1 Rec8 20. Ne2 Rxc1+ 21. Rxc1 Rxc1+ 22. Nxc1 Qc7 23. Ne2 Nd7 24. Qc3 Qxc3 25. Nxc3 Nf6 26. f3 exf3 27. gxf3 Nd5 28. Nxd5 Bxd5 29. a3 Kf7 30. e4 fxe4 31. fxe4 Bc6 32. Kf2 Ke7 33. Ke3 Kd6 34. Nc4+ Ke7 35. d5 Bd7 36. e5 Bb5 37. Kd4 g5 38. Nd6 Bd7 39. Ne4 h6 40. e6 Bxe6 41. dxe6 Kxe6 1/2-1/2`,
  },
];
