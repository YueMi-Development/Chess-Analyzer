export type MoveClassification =
  | 'checkmate'
  | 'stalemate'
  | 'draw'
  | 'brilliant'
  | 'best'
  | 'excellent'
  | 'good'
  | 'tricky'
  | 'inaccuracy'
  | 'mistake'
  | 'blunder'
  | 'book'
  | 'forced';

export interface EngineLine {
  multipv: number;
  depth: number;
  seldepth?: number;
  nodes?: number;
  nps?: number;
  /** Centipawns from White's perspective */
  scoreCp?: number;
  /** Mate in N moves from White's perspective (positive = White mates, negative = Black mates) */
  scoreMate?: number;
  /** UCI moves in principal variation */
  pv: string[];
}

export interface AnalyzedMove {
  /** 0-based ply index in the game (1 = after White's first move) */
  ply: number;
  moveNumber: number;
  color: 'w' | 'b';
  san: string;
  uci: string;
  from: string;
  to: string;
  fenBefore: string;
  fenAfter: string;
  /** Evaluation BEFORE this move was played (White's perspective) */
  evalBefore?: { cp?: number; mate?: number };
  /** Evaluation AFTER this move was played (White's perspective) */
  evalAfter?: { cp?: number; mate?: number };
  /** Best UCI move suggested by Stockfish before this move was played */
  bestMoveUci?: string;
  bestMoveSan?: string;
  /** Win probability loss (0 to 100) or centipawn loss */
  cpLoss?: number;
  classification?: MoveClassification;
  /** Top engine lines for this position (after move) */
  lines?: EngineLine[];
}

export interface GameMetadata {
  white: string;
  black: string;
  whiteElo?: string;
  blackElo?: string;
  result: string;
  date?: string;
  event?: string;
  opening?: string;
  timeControl?: string;
  source?: 'chess.com' | 'lichess' | 'pgn' | 'fen';
  url?: string;
}

export interface ImportedGameSummary {
  id: string;
  white: string;
  black: string;
  whiteElo?: string;
  blackElo?: string;
  result: string;
  date?: string;
  timeControl?: string;
  opening?: string;
  pgn: string;
  url?: string;
  source: 'chess.com' | 'lichess';
}

export interface GameAccuracy {
  white: number;
  black: number;
  counts: {
    w: Record<MoveClassification, number>;
    b: Record<MoveClassification, number>;
  };
}
