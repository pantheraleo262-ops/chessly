export interface GameSummary {
  id: string;
  platform: "lichess" | "chesscom";
  url: string;
  white: { name: string; rating: number | null; result: "win" | "loss" | "draw" };
  black: { name: string; rating: number | null; result: "win" | "loss" | "draw" };
  userPerspective?: "w" | "b";
  userResult?: "win" | "loss" | "draw";
  timeClass: string;
  timeControl: string;
  date: string;
  opening?: string;
  pgn: string;
}

export interface UrlImportResponse {
  ok: boolean;
  platform?: "lichess" | "chesscom";
  pgn?: string;
  flipBoard?: boolean;
  gameId?: string;
  url?: string;
  fallbackRequired?: boolean;
  reason?: string;
  suggestedTab?: "username" | "pgn";
  error?: string;
}
