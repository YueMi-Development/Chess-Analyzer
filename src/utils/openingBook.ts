import { Chess } from 'chess.js';

/**
 * Standard ECO opening lines used to build a fast, client-side opening book.
 * Any position reached along these lines is recognized as a Book move.
 */
const OPENING_LINES: Array<{ eco: string; name: string; moves: string[] }> = [
  // Open Games (1. e4 e5)
  { eco: 'C50', name: 'Italian Game', moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5', 'c3', 'Nf6', 'd3', 'd6'] },
  { eco: 'C55', name: 'Two Knights Defense', moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Nf6', 'Ng5', 'd5', 'exd5', 'Na5'] },
  { eco: 'C51', name: 'Evans Gambit', moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5', 'b4', 'Bxb4', 'c3', 'Ba5'] },
  { eco: 'C65', name: 'Ruy Lopez: Berlin Defense', moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'Nf6', 'O-O', 'Nxe4'] },
  { eco: 'C78', name: 'Ruy Lopez: Morphy Defense', moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6', 'Ba4', 'Nf6', 'O-O', 'Be7', 'Re1', 'b5', 'Bb3', 'd6'] },
  { eco: 'C45', name: 'Scotch Game', moves: ['e4', 'e5', 'Nf3', 'Nc6', 'd4', 'exd4', 'Nxd4', 'Nf6', 'Nxc6', 'bxc6'] },
  { eco: 'C42', name: "Petrov's Defense", moves: ['e4', 'e5', 'Nf3', 'Nf6', 'Nxe5', 'd6', 'Nf3', 'Nxe4', 'd4', 'd5'] },
  { eco: 'C41', name: 'Philidor Defense', moves: ['e4', 'e5', 'Nf3', 'd6', 'd4', 'Nf6', 'Nc3', 'Nbd7'] },
  { eco: 'C46', name: 'Three Knights / Four Knights', moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Nc3', 'Nf6', 'Bb5', 'Bb4'] },
  { eco: 'C30', name: "King's Gambit", moves: ['e4', 'e5', 'f4', 'exf4', 'Nf3', 'g5', 'Bc4', 'g4'] },
  { eco: 'C25', name: 'Vienna Game', moves: ['e4', 'e5', 'Nc3', 'Nf6', 'Bc4', 'Nc6', 'd3'] },
  { eco: 'C23', name: "Bishop's Opening", moves: ['e4', 'e5', 'Bc4', 'Nf6', 'd3', 'c6'] },

  // Sicilian Defense (1. e4 c5)
  { eco: 'B90', name: 'Sicilian Najdorf', moves: ['e4', 'c5', 'Nf3', 'd6', 'd4', 'cxd4', 'Nxd4', 'Nf6', 'Nc3', 'a6', 'Be3', 'e5'] },
  { eco: 'B70', name: 'Sicilian Dragon', moves: ['e4', 'c5', 'Nf3', 'd6', 'd4', 'cxd4', 'Nxd4', 'Nf6', 'Nc3', 'g6', 'Be3', 'Bg7'] },
  { eco: 'B33', name: 'Sicilian Sveshnikov', moves: ['e4', 'c5', 'Nf3', 'Nc6', 'd4', 'cxd4', 'Nxd4', 'Nf6', 'Nc3', 'e5'] },
  { eco: 'B44', name: 'Sicilian Taimanov', moves: ['e4', 'c5', 'Nf3', 'e6', 'd4', 'cxd4', 'Nxd4', 'Nc6', 'Nc3', 'Qc7'] },
  { eco: 'B22', name: 'Sicilian Alapin', moves: ['e4', 'c5', 'c3', 'Nf6', 'e5', 'Nd5', 'd4', 'cxd4'] },
  { eco: 'B23', name: 'Closed Sicilian', moves: ['e4', 'c5', 'Nc3', 'Nc6', 'g3', 'g6', 'Bg2', 'Bg7'] },

  // French, Caro-Kann, Scandinavian, Pirc, Alekhine
  { eco: 'C11', name: 'French Defense: Classical', moves: ['e4', 'e6', 'd4', 'd5', 'Nc3', 'Nf6', 'Bg5', 'Be7'] },
  { eco: 'C02', name: 'French Defense: Advance', moves: ['e4', 'e6', 'd4', 'd5', 'e5', 'c5', 'c3', 'Nc6'] },
  { eco: 'C01', name: 'French Defense: Exchange', moves: ['e4', 'e6', 'd4', 'd5', 'exd5', 'exd5'] },
  { eco: 'C03', name: 'French Defense: Tarrasch', moves: ['e4', 'e6', 'd4', 'd5', 'Nd2', 'Nf6'] },
  { eco: 'B12', name: 'Caro-Kann: Advance', moves: ['e4', 'c6', 'd4', 'd5', 'e5', 'Bf5', 'Nf3', 'e6'] },
  { eco: 'B18', name: 'Caro-Kann: Classical', moves: ['e4', 'c6', 'd4', 'd5', 'Nc3', 'dxe4', 'Nxe4', 'Bf5'] },
  { eco: 'B13', name: 'Caro-Kann: Exchange', moves: ['e4', 'c6', 'd4', 'd5', 'exd5', 'cxd5', 'Bd3', 'Nc6'] },
  { eco: 'B01', name: 'Scandinavian Defense', moves: ['e4', 'd5', 'exd5', 'Qxd5', 'Nc3', 'Qa5', 'd4', 'Nf6'] },
  { eco: 'B07', name: 'Pirc Defense', moves: ['e4', 'd6', 'd4', 'Nf6', 'Nc3', 'g6', 'Nf3', 'Bg7'] },
  { eco: 'B06', name: 'Modern Defense', moves: ['e4', 'g6', 'd4', 'Bg7', 'Nc3', 'd6'] },
  { eco: 'B03', name: "Alekhine's Defense", moves: ['e4', 'Nf6', 'e5', 'Nd5', 'd4', 'd6'] },

  // Queen's Pawn Games (1. d4)
  { eco: 'D37', name: "Queen's Gambit Declined", moves: ['d4', 'd5', 'c4', 'e6', 'Nc3', 'Nf6', 'Nf3', 'Be7', 'Bf4', 'O-O'] },
  { eco: 'D10', name: 'Slav Defense', moves: ['d4', 'd5', 'c4', 'c6', 'Nf3', 'Nf6', 'Nc3', 'dxc4'] },
  { eco: 'D20', name: "Queen's Gambit Accepted", moves: ['d4', 'd5', 'c4', 'dxc4', 'e3', 'Nf6', 'Bxc4', 'e6'] },
  { eco: 'D02', name: 'London System', moves: ['d4', 'd5', 'Nf3', 'Nf6', 'Bf4', 'e6', 'e3', 'c5', 'c3', 'Nc6'] },
  { eco: 'D00', name: 'London System', moves: ['d4', 'd5', 'Bf4', 'Nf6', 'e3', 'c5', 'c3', 'Nc6'] },
  { eco: 'E20', name: 'Nimzo-Indian Defense', moves: ['d4', 'Nf6', 'c4', 'e6', 'Nc3', 'Bb4', 'e3', 'O-O'] },
  { eco: 'E12', name: "Queen's Indian Defense", moves: ['d4', 'Nf6', 'c4', 'e6', 'Nf3', 'b6', 'g3', 'Bb7'] },
  { eco: 'E60', name: "King's Indian Defense", moves: ['d4', 'Nf6', 'c4', 'g6', 'Nc3', 'Bg7', 'e4', 'd6', 'Nf3', 'O-O'] },
  { eco: 'D85', name: 'Grünfeld Defense', moves: ['d4', 'Nf6', 'c4', 'g6', 'Nc3', 'd5', 'cxd5', 'Nxd5', 'e4', 'Nxc3'] },
  { eco: 'A57', name: 'Benko Gambit', moves: ['d4', 'Nf6', 'c4', 'c5', 'd5', 'b5'] },
  { eco: 'A60', name: 'Modern Benoni', moves: ['d4', 'Nf6', 'c4', 'c5', 'd5', 'e6', 'Nc3', 'exd5'] },
  { eco: 'A80', name: 'Dutch Defense', moves: ['d4', 'f5', 'c4', 'Nf6', 'g3', 'e6', 'Bg2', 'Be7'] },
  { eco: 'E00', name: 'Catalan Opening', moves: ['d4', 'Nf6', 'c4', 'e6', 'g3', 'd5', 'Bg2', 'Be7'] },

  // Flank Openings (1. c4, 1. Nf3, 1. b3, 1. g3, 1. f4)
  { eco: 'A20', name: 'English Opening', moves: ['c4', 'e5', 'Nc3', 'Nf6', 'Nf3', 'Nc6'] },
  { eco: 'A30', name: 'English: Symmetrical', moves: ['c4', 'c5', 'Nc3', 'Nc6', 'g3', 'g6', 'Bg2', 'Bg7'] },
  { eco: 'A06', name: 'Réti Opening', moves: ['Nf3', 'd5', 'c4', 'e6', 'g3', 'Nf6', 'Bg2'] },
  { eco: 'A01', name: 'Nimzo-Larsen Attack', moves: ['b3', 'e5', 'Bb2', 'Nc6', 'e3'] },
  { eco: 'A02', name: "Bird's Opening", moves: ['f4', 'd5', 'Nf3', 'Nf6', 'e3'] },
  { eco: 'A00', name: "King's Fianchetto", moves: ['g3', 'd5', 'Bg2', 'e5'] },
];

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
