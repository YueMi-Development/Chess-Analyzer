import { Chess } from 'chess.js';
import openingsData from '../data/openings.json' with { type: 'json' };

export interface OpeningLine {
  eco: string;
  name: string;
  moves: string[];
}

const OPENING_LINES: OpeningLine[] = openingsData;

function normalizeFenKey(fen: string): string {
  // Board, turn, castling rights, en-passant square
  return fen.split(' ').slice(0, 4).join(' ');
}

const BOOK_MAP = new Map<string, { eco: string; name: string }>();

for (const line of OPENING_LINES) {
  const chess = new Chess();
  for (const san of line.moves) {
    try {
      const m = chess.move(san);
      if (!m) break;
      const key = normalizeFenKey(chess.fen());
      if (!BOOK_MAP.has(key)) {
        BOOK_MAP.set(key, { eco: line.eco, name: line.name });
      }
    } catch {
      break;
    }
  }
}

export function getBookOpening(fen: string): { eco: string; name: string } | null {
  return BOOK_MAP.get(normalizeFenKey(fen)) ?? null;
}

export function isBookPosition(fen: string): boolean {
  return BOOK_MAP.has(normalizeFenKey(fen));
}
