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
 * Checks whether the moved piece attacks a higher-value or undefended non-pawn piece.
 */
function createsMaterialThreat(fenBefore: string, uci: string): boolean {
  try {
    const chess = new Chess(fenBefore);
    const from = uci.slice(0, 2) as Square;
    const to = uci.slice(2, 4) as Square;
    const promotion = uci.length > 4 ? uci[4] : undefined;
    const move = chess.move({ from, to, promotion });
    if (!move) return false;

    const attackerVal = PIECE_VALUES[move.piece] ?? 0;
    const parts = chess.fen().split(' ');
    parts[1] = move.color;
    const sameSideChess = new Chess(parts.join(' '));
    const threats = sameSideChess
      .moves({ square: to, verbose: true })
      .filter((m) => m.captured && m.captured !== 'p');

    for (const threat of threats) {
      const targetVal = PIECE_VALUES[threat.captured!] ?? 0;
      if (targetVal > attackerVal) {
        return true;
      }
      const afterThreat = new Chess(sameSideChess.fen());
      afterThreat.move(threat);
      const isDefended = afterThreat
        .moves({ verbose: true })
        .some((m) => m.to === threat.to);
      if (!isDefended) {
        return true;
      }
    }

    return false;
  } catch {
    return false;
  }
}

/**
 * Checks whether a played move is an active material sacrifice:
 * - Either the moved piece itself is sacrificed on `to` for a net material loss, OR
 * - Another non-pawn piece is left en prise while the played move creates a check or material threat.
 */
function isActiveSacrifice(fenBefore: string, uci: string): boolean {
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

    const oppCaptures = chess
      .moves({ verbose: true })
      .filter((m) => m.captured && m.captured !== 'p');

    let movedPieceSacrificed = false;
    let otherPieceSacrificed = false;

    for (const oppCap of oppCaptures) {
      const targetVal = PIECE_VALUES[oppCap.captured!] ?? 0;
      const oppAttackerVal =
        oppCap.piece === 'k' ? 100 : (PIECE_VALUES[oppCap.piece] ?? 0);

      const afterOppCap = new Chess(chess.fen());
      afterOppCap.move(oppCap);

      const canRecapture = afterOppCap
        .moves({ verbose: true })
        .some((m) => m.to === oppCap.to);

      const isNetLoss = !canRecapture
        ? capturedVal - targetVal < 0
        : oppCap.piece !== 'k' && capturedVal - targetVal + oppAttackerVal < 0;

      if (isNetLoss) {
        if (oppCap.to === to) {
          movedPieceSacrificed = true;
        } else {
          otherPieceSacrificed = true;
        }
      }
    }

    if (movedPieceSacrificed) return true;
    if (otherPieceSacrificed) {
      return move.san.includes('+') || createsMaterialThreat(fenBefore, uci);
    }

    return false;
  } catch {
    return false;
  }
}

/**
 * Checks whether a UCI move captures a non-pawn piece for free (no legal recapture
 * or net material gain >= 2 pawns).
 */
function isFreeCapture(fenBefore: string, uci: string): boolean {
  try {
    const chess = new Chess(fenBefore);
    const from = uci.slice(0, 2) as Square;
    const to = uci.slice(2, 4) as Square;
    const promotion = uci.length > 4 ? uci[4] : undefined;
    const target = chess.get(to);
    if (!target || target.type === 'p') return false;

    const capturedVal = PIECE_VALUES[target.type] ?? 0;
    const movingPiece = chess.get(from);
    const movingVal = movingPiece ? (PIECE_VALUES[movingPiece.type] ?? 0) : 0;

    const move = chess.move({ from, to, promotion });
    if (!move) return false;

    const oppRecaptures = chess
      .moves({ verbose: true })
      .filter((m) => m.to === to);

    if (oppRecaptures.length === 0) {
      return capturedVal >= 2;
    }

    return capturedVal - movingVal >= 2;
  } catch {
    return false;
  }
}

/**
 * Checks whether a played move (best or near-best) is Brilliant:
 * an active material sacrifice in a competitive/winning position
 * (30 <= sideWinBefore < 85 and sideWinAfter >= 55).
 */
function isTacticalBrilliant(
  fenBefore: string,
  uci: string,
  sideWinBefore: number,
  sideWinAfter: number
): boolean {
  if (sideWinBefore < 30 || sideWinBefore >= 85 || sideWinAfter < 55) {
    return false;
  }
  return isActiveSacrifice(fenBefore, uci);
}

/**
 * Checks whether a move between Good and Inaccuracy is Tricky (!?):
 * an active sacrifice or concrete material threat when not already lost (sideWinAfter >= 30).
 */
function isTrickyMove(
  fenBefore: string,
  uci: string,
  sideWinAfter: number
): boolean {
  if (sideWinAfter < 30) return false;
  return isActiveSacrifice(fenBefore, uci) || createsMaterialThreat(fenBefore, uci);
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
  if (fenAfter) {
    try {
      const afterChess = new Chess(fenAfter);
      if (afterChess.isCheckmate()) {
        return { classification: 'checkmate', winLoss: 0, cpLoss: 0 };
      }
      if (afterChess.isStalemate()) {
        return { classification: 'stalemate', winLoss: 0, cpLoss: 0 };
      }
      if (afterChess.isDraw()) {
        return { classification: 'draw', winLoss: 0, cpLoss: 0 };
      }
    } catch {
      // Ignore invalid FEN
    }
    if (isBookPosition(fenAfter)) {
      return { classification: 'book', winLoss: 0, cpLoss: 0 };
    }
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

  // Brilliant: between Best and Great/Excellent (best move or winLoss <= 2) with a true sacrifice
  if (
    fenBefore &&
    ((bestMoveUci && uci === bestMoveUci) || winLoss <= 2) &&
    isTacticalBrilliant(fenBefore, uci, sideWinBefore, sideWinAfter)
  ) {
    return { classification: 'brilliant', winLoss, cpLoss: bestMoveUci && uci === bestMoveUci ? 0 : cpLoss };
  }

  if (bestMoveUci && uci === bestMoveUci) {
    return { classification: 'best', winLoss, cpLoss: 0 };
  }

  const missedMate =
    evalBefore?.mate !== undefined &&
    ((color === 'w' && evalBefore.mate > 0) ||
      (color === 'b' && evalBefore.mate < 0)) &&
    (evalAfter?.mate === undefined ||
      (color === 'w' ? evalAfter.mate <= 0 : evalAfter.mate >= 0));

  const allowedMate =
    evalAfter?.mate !== undefined &&
    (color === 'w' ? evalAfter.mate < 0 : evalAfter.mate > 0);

  const missedFreeCapture =
    Boolean(fenBefore && bestMoveUci && uci !== bestMoveUci) &&
    winLoss > 2 &&
    isFreeCapture(fenBefore!, bestMoveUci!);

  let classification: MoveClassification;
  if (missedMate) {
    classification = sideWinAfter < 50 ? 'blunder' : 'mistake';
  } else if (allowedMate) {
    classification =
      sideWinBefore < 10 ? 'inaccuracy' : winLoss <= 28 ? 'mistake' : 'blunder';
  } else if (missedFreeCapture && winLoss <= 28) {
    classification = 'mistake';
  } else if (winLoss <= 2) {
    classification = 'excellent';
  } else if (winLoss <= 10 && fenBefore && isTrickyMove(fenBefore, uci, sideWinAfter)) {
    classification = 'tricky';
  } else if (winLoss <= 5) {
    classification = 'good';
  } else if (winLoss <= 10) {
    classification = 'inaccuracy';
  } else if (winLoss <= 28) {
    classification = 'mistake';
  } else {
    classification = 'blunder';
  }

  return { classification, winLoss, cpLoss };
}

export function computeGameAccuracy(moves: AnalyzedMove[]): GameAccuracy {
  const emptyCounts = (): Record<MoveClassification, number> => ({
    checkmate: 0,
    stalemate: 0,
    draw: 0,
    brilliant: 0,
    best: 0,
    excellent: 0,
    good: 0,
    tricky: 0,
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

function getDefaultBaseUrl(): string {
  try {
    const meta = import.meta as unknown as { env?: { BASE_URL?: string } };
    return meta?.env?.BASE_URL || './';
  } catch {
    return './';
  }
}

const baseUrl = getDefaultBaseUrl();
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
  checkmate: {
    label: 'Checkmate',
    symbol: '#',
    color: 'text-zinc-300',
    bg: 'bg-zinc-500/20 border-zinc-500/40',
    squareRing: 'ring-3 ring-inset ring-zinc-400',
    icon: `${iconBase}/checkmate.svg`,
  },
  stalemate: {
    label: 'Stalemate',
    symbol: '½',
    color: 'text-zinc-300',
    bg: 'bg-zinc-500/20 border-zinc-500/40',
    squareRing: 'ring-3 ring-inset ring-zinc-400',
    icon: `${iconBase}/draw.svg`,
  },
  draw: {
    label: 'Draw',
    symbol: '½',
    color: 'text-zinc-300',
    bg: 'bg-zinc-500/20 border-zinc-500/40',
    squareRing: 'ring-3 ring-inset ring-zinc-400',
    icon: `${iconBase}/draw.svg`,
  },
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
  tricky: {
    label: 'Tricky',
    symbol: '!?',
    color: 'text-purple-400',
    bg: 'bg-purple-500/20 border-purple-500/40',
    squareRing: 'ring-3 ring-inset ring-purple-400',
    icon: `${iconBase}/tricky.svg`,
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
