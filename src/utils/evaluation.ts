import { Chess, type Square } from 'chess.js';
import type {
  AnalyzedMove,
  GameAccuracy,
  MoveClassification,
} from '../types/chess';
import { isBookPosition } from './openingBook';

const PIECE_VALUES: Record<string, number> = {
  p: 1,
  n: 3,
  b: 3,
  r: 5,
  q: 9,
  k: 0,
};

/**
 * Checks whether a played best move is a true material sacrifice:
 * - Position wasn't already completely crushing (sideWinBefore < 88)
 * - Either the moved piece OR another non-pawn piece left en prise can be legally
 *   captured by the opponent for a net material loss (even after best recapture),
 *   while maintaining a good position (sideWinAfter >= 50).
 */
function isTacticalBrilliant(
  fenBefore: string,
  uci: string,
  _color: 'w' | 'b',
  sideWinBefore: number,
  sideWinAfter: number
): boolean {
  if (sideWinBefore >= 88 || sideWinAfter < 50) return false;
  try {
    const chess = new Chess(fenBefore);
    const from = uci.slice(0, 2) as Square;
    const to = uci.slice(2, 4) as Square;
    const promotion = uci.length > 4 ? uci[4] : undefined;
    const movingPiece = chess.get(from);
    if (!movingPiece || movingPiece.type === 'k') {
      return false;
    }

    const targetBefore = chess.get(to);
    const capturedVal = targetBefore ? (PIECE_VALUES[targetBefore.type] ?? 0) : 0;

    const move = chess.move({ from, to, promotion });
    if (!move) return false;

    // Check all legal opponent captures of any non-pawn piece on the board
    const oppCaptures = chess
      .moves({ verbose: true })
      .filter((m) => m.captured && m.captured !== 'p');

    for (const oppCap of oppCaptures) {
      const targetVal = PIECE_VALUES[oppCap.captured!] ?? 0;
      const oppAttackerVal =
        oppCap.piece === 'k' ? 100 : (PIECE_VALUES[oppCap.piece] ?? 0);

      const afterOppCap = new Chess(chess.fen());
      afterOppCap.move(oppCap);

      const canRecapture = afterOppCap
        .moves({ verbose: true })
        .some((m) => m.to === oppCap.to);

      if (!canRecapture) {
        if (capturedVal - targetVal < 0) {
          return true;
        }
      } else if (oppCap.piece !== 'k') {
        if (capturedVal - targetVal + oppAttackerVal < 0) {
          return true;
        }
      }
    }

    return false;
  } catch {
    return false;
  }
}

/**
 * Converts a centipawn score (White's perspective) to White's win probability [0, 100].
 * Uses the Lichess logistic curve.
 */
export function cpToWinPercent(cp: number): number {
  const clamped = Math.max(-2000, Math.min(2000, cp));
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * clamped)) - 1);
}

export function evalToWinPercent(evalObj?: { cp?: number; mate?: number }): number {
  if (!evalObj) return 50;
  if (evalObj.mate !== undefined) {
    return evalObj.mate > 0 ? 100 : 0;
  }
  if (evalObj.cp !== undefined) {
    return cpToWinPercent(evalObj.cp);
  }
  return 50;
}

/**
 * Normalized evaluation bar height percentage for White [3%, 97%].
 */
export function evalToBarPercent(cp?: number, mate?: number): number {
  if (mate !== undefined) {
    return mate > 0 ? 98 : 2;
  }
  if (cp === undefined) return 50;
  const wp = cpToWinPercent(cp);
  return Math.max(3, Math.min(97, wp));
}

export function classifyMove(
  color: 'w' | 'b',
  uci: string,
  bestMoveUci: string | undefined,
  evalBefore: { cp?: number; mate?: number } | undefined,
  evalAfter: { cp?: number; mate?: number } | undefined,
  fenAfter?: string,
  fenBefore?: string
): { classification: MoveClassification; winLoss: number; cpLoss: number } {
  if (fenAfter && isBookPosition(fenAfter)) {
    return { classification: 'book', winLoss: 0, cpLoss: 0 };
  }

  const whiteWinBefore = evalToWinPercent(evalBefore);
  const whiteWinAfter = evalToWinPercent(evalAfter);

  const sideWinBefore = color === 'w' ? whiteWinBefore : 100 - whiteWinBefore;
  const sideWinAfter = color === 'w' ? whiteWinAfter : 100 - whiteWinAfter;
  const winLoss = Math.max(0, sideWinBefore - sideWinAfter);

  // Approximate cpLoss for display
  const cpBefore =
    evalBefore?.mate !== undefined
      ? (evalBefore.mate > 0 ? 1500 : -1500)
      : (evalBefore?.cp ?? 0);
  const cpAfter =
    evalAfter?.mate !== undefined
      ? (evalAfter.mate > 0 ? 1500 : -1500)
      : (evalAfter?.cp ?? 0);

  const cpLoss = Math.max(
    0,
    color === 'w' ? cpBefore - cpAfter : cpAfter - cpBefore
  );

  if (bestMoveUci && uci === bestMoveUci) {
    if (
      fenBefore &&
      isTacticalBrilliant(fenBefore, uci, color, sideWinBefore, sideWinAfter)
    ) {
      return { classification: 'brilliant', winLoss, cpLoss: 0 };
    }
    return { classification: 'best', winLoss, cpLoss: 0 };
  }

  let classification: MoveClassification;
  if (winLoss <= 2) {
    classification = 'excellent';
  } else if (winLoss <= 5) {
    classification = 'good';
  } else if (winLoss <= 10) {
    classification = 'inaccuracy';
  } else if (winLoss <= 20) {
    classification = 'mistake';
  } else {
    classification = 'blunder';
  }

  return { classification, winLoss, cpLoss };
}

export function computeGameAccuracy(moves: AnalyzedMove[]): GameAccuracy {
  const emptyCounts = (): Record<MoveClassification, number> => ({
    brilliant: 0,
    best: 0,
    excellent: 0,
    good: 0,
    inaccuracy: 0,
    mistake: 0,
    blunder: 0,
    book: 0,
    forced: 0,
  });

  const counts = { w: emptyCounts(), b: emptyCounts() };
  const accList = { w: [] as number[], b: [] as number[] };

  for (const m of moves) {
    if (m.classification) {
      counts[m.color][m.classification]++;
    }
    if (m.evalBefore && m.evalAfter) {
      const whiteBefore = evalToWinPercent(m.evalBefore);
      const whiteAfter = evalToWinPercent(m.evalAfter);
      const sideBefore = m.color === 'w' ? whiteBefore : 100 - whiteBefore;
      const sideAfter = m.color === 'w' ? whiteAfter : 100 - whiteAfter;
      const winLoss = Math.max(0, sideBefore - sideAfter);
      const rawAcc = 103.1668 * Math.exp(-0.04354 * winLoss) - 3.1669;
      accList[m.color].push(Math.max(0, Math.min(100, rawAcc)));
    }
  }

  const avg = (arr: number[]) =>
    arr.length === 0 ? 0 : Math.round((arr.reduce((a, b) => a + b, 0) / arr.length) * 10) / 10;

  return {
    white: avg(accList.w),
    black: avg(accList.b),
    counts,
  };
}

const baseUrl = import.meta.env.BASE_URL || './';
const iconBase = `${baseUrl.endsWith('/') ? baseUrl : baseUrl + '/'}move-classification`;

export const CLASSIFICATION_META: Record<
  MoveClassification,
  {
    label: string;
    symbol: string;
    color: string;
    bg: string;
    squareRing: string;
    icon: string;
  }
> = {
  brilliant: {
    label: 'Brilliant',
    symbol: '!!',
    color: 'text-cyan-400',
    bg: 'bg-cyan-500/20 border-cyan-500/40',
    squareRing: 'ring-3 ring-inset ring-cyan-400',
    icon: `${iconBase}/brilliant.svg`,
  },
  best: {
    label: 'Best',
    symbol: '★',
    color: 'text-emerald-400',
    bg: 'bg-emerald-500/20 border-emerald-500/40',
    squareRing: 'ring-3 ring-inset ring-emerald-400',
    icon: `${iconBase}/best.svg`,
  },
  excellent: {
    label: 'Excellent',
    symbol: '!',
    color: 'text-teal-400',
    bg: 'bg-teal-500/20 border-teal-500/40',
    squareRing: 'ring-3 ring-inset ring-teal-400',
    icon: `${iconBase}/excellent.svg`,
  },
  good: {
    label: 'Good',
    symbol: '✓',
    color: 'text-sky-400',
    bg: 'bg-sky-500/20 border-sky-500/40',
    squareRing: 'ring-3 ring-inset ring-green-400',
    icon: `${iconBase}/good.svg`,
  },
  book: {
    label: 'Book',
    symbol: '📖',
    color: 'text-amber-300',
    bg: 'bg-amber-500/20 border-amber-500/40',
    squareRing: 'ring-3 ring-inset ring-amber-500',
    icon: `${iconBase}/book.svg`,
  },
  forced: {
    label: 'Forced',
    symbol: '→',
    color: 'text-zinc-300',
    bg: 'bg-zinc-500/20 border-zinc-500/40',
    squareRing: 'ring-3 ring-inset ring-slate-400',
    icon: `${iconBase}/forced.svg`,
  },
  inaccuracy: {
    label: 'Inaccuracy',
    symbol: '?!',
    color: 'text-amber-400',
    bg: 'bg-amber-500/20 border-amber-500/40',
    squareRing: 'ring-3 ring-inset ring-amber-400',
    icon: `${iconBase}/inaccuracy.svg`,
  },
  mistake: {
    label: 'Mistake',
    symbol: '?',
    color: 'text-orange-400',
    bg: 'bg-orange-500/20 border-orange-500/40',
    squareRing: 'ring-3 ring-inset ring-orange-500',
    icon: `${iconBase}/mistake.svg`,
  },
  blunder: {
    label: 'Blunder',
    symbol: '??',
    color: 'text-rose-400',
    bg: 'bg-rose-500/20 border-rose-500/40',
    squareRing: 'ring-3 ring-inset ring-rose-500',
    icon: `${iconBase}/blunder.svg`,
  },
};
