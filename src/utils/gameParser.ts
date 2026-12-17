import { Chess } from 'chess.js';
import type { AnalyzedMove, GameMetadata } from '../types/chess';

export interface ParsedGame {
  initialFen: string;
  moves: AnalyzedMove[];
  metadata: GameMetadata;
}

export const STARTING_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

export function parsePgnGame(
  rawPgn: string,
  source: GameMetadata['source'] = 'pgn'
): ParsedGame {
  const trimmed = rawPgn.trim();
  if (!trimmed) {
    throw new Error('PGN is empty.');
  }

  const chess = new Chess();
  chess.loadPgn(trimmed);

  const headers = chess.getHeaders();
  const initialFen = headers.FEN || STARTING_FEN;
  const history = chess.history({ verbose: true });

  const replay = new Chess(initialFen);
  const moves: AnalyzedMove[] = [];

  for (let i = 0; i < history.length; i++) {
    const h = history[i];
    const fenBefore = replay.fen();
    const moveObj = replay.move({
      from: h.from,
      to: h.to,
      promotion: h.promotion,
    });
    const fenAfter = replay.fen();
    const uci = `${moveObj.from}${moveObj.to}${moveObj.promotion ?? ''}`;

    // Compute move number accurately even when starting from a custom FEN
    const fenParts = fenBefore.split(' ');
    const moveNumber = parseInt(fenParts[5] || '1', 10) || Math.floor(i / 2) + 1;

    moves.push({
      ply: i + 1,
      moveNumber,
      color: moveObj.color,
      san: moveObj.san,
      uci,
      from: moveObj.from,
      to: moveObj.to,
      fenBefore,
      fenAfter,
    });
  }

  const metadata: GameMetadata = {
    white: headers.White || 'White',
    black: headers.Black || 'Black',
    whiteElo: headers.WhiteElo,
    blackElo: headers.BlackElo,
    result: headers.Result || '*',
    date: headers.UTCDate || headers.Date,
    event: headers.Event,
    opening: headers.Opening || headers.ECO,
    timeControl: headers.TimeControl,
    url: headers.Link || headers.Site,
    source,
  };

  return {
    initialFen,
    moves,
    metadata,
  };
}

export function parseFenPosition(rawFen: string): ParsedGame {
  const trimmed = rawFen.trim();
  if (!trimmed) {
    throw new Error('FEN is empty.');
  }

  const chess = new Chess(trimmed);
  return {
    initialFen: chess.fen(),
    moves: [],
    metadata: {
      white: 'White',
      black: 'Black',
      result: '*',
      event: 'Custom FEN Position',
      source: 'fen',
    },
  };
}
