import React, { useMemo, useState } from 'react';
import { Chess, type Square } from 'chess.js';
import { ChessPiece, type PieceCode } from './ChessPieces';
import type { MoveClassification } from '../types/chess';
import { CLASSIFICATION_META } from '../utils/evaluation';

interface BoardArrow {
  from: string;
  to: string;
  color: string;
  opacity?: number;
}

interface ChessBoardProps {
  fen: string;
  orientation?: 'white' | 'black';
  lastMove?: { from: string; to: string } | null;
  arrows?: BoardArrow[];
  classification?: MoveClassification;
  onMove?: (from: string, to: string, promotion?: string) => boolean;
}

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
const RANKS = ['8', '7', '6', '5', '4', '3', '2', '1'];

function squareToCoords(sq: string, orientation: 'white' | 'black'): { x: number; y: number } {
  const fileIdx = FILES.indexOf(sq[0]);
  const rankIdx = RANKS.indexOf(sq[1]);
  const col = orientation === 'white' ? fileIdx : 7 - fileIdx;
  const row = orientation === 'white' ? rankIdx : 7 - rankIdx;
  return { x: col * 100 + 50, y: row * 100 + 50 };
}

export const ChessBoard: React.FC<ChessBoardProps> = ({
  fen,
  orientation = 'white',
  lastMove,
  arrows = [],
  classification,
  onMove,
}) => {
  const [selectedSquare, setSelectedSquare] = useState<Square | null>(null);
  const [pendingPromotion, setPendingPromotion] = useState<{
    from: Square;
    to: Square;
    color: 'w' | 'b';
  } | null>(null);

  const chess = useMemo(() => {
    try {
      return new Chess(fen);
    } catch {
      return new Chess();
    }
  }, [fen]);

  const board = chess.board();
  const inCheck = chess.inCheck();
  const isCheckmate = chess.isCheckmate();
  const isStalemate = chess.isStalemate();
  const turn = chess.turn();

  // When checkmated or stalemated:
  // - trappedKingBlockedSquares: the 8 nearby empty squares attacked by the opponent (get bg + outline)
  // - participatingPieceSquares: all opponent pieces attacking those squares or checking the king (get outline)
  const { trappedKingBlockedSquares, participatingPieceSquares } = useMemo(() => {
    const blocked = new Set<string>();
    const attackers = new Set<string>();
    if (!isCheckmate && !isStalemate) {
      return {
        trappedKingBlockedSquares: blocked,
        participatingPieceSquares: attackers,
      };
    }

    let kingFile = -1;
    let kingRank = -1;
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const p = board[r]?.[c];
        if (p && p.type === 'k' && p.color === turn) {
          kingRank = 8 - r;
          kingFile = c;
          break;
        }
      }
      if (kingFile !== -1) break;
    }

    if (kingFile === -1) {
      return {
        trappedKingBlockedSquares: blocked,
        participatingPieceSquares: attackers,
      };
    }

    const attacker = turn === 'w' ? 'b' : 'w';

    const markAttackers = (tf: number, tr: number) => {
      // Sliding rays (Q, R, B)
      for (let df = -1; df <= 1; df++) {
        for (let dr = -1; dr <= 1; dr++) {
          if (df === 0 && dr === 0) continue;
          const isDiag = df !== 0 && dr !== 0;
          let cf = tf + df;
          let cr = tr + dr;
          while (cf >= 0 && cf <= 7 && cr >= 1 && cr <= 8) {
            const sq = `${FILES[cf]}${cr}` as Square;
            const p = chess.get(sq);
            if (!p) {
              cf += df;
              cr += dr;
              continue;
            }
            if (
              p.color === attacker &&
              (p.type === 'q' ||
                (isDiag && p.type === 'b') ||
                (!isDiag && p.type === 'r'))
            ) {
              attackers.add(sq);
            }
            break;
          }
        }
      }

      // Knight jumps
      const knightOffsets = [
        [-2, -1], [-2, 1], [-1, -2], [-1, 2],
        [1, -2], [1, 2], [2, -1], [2, 1],
      ];
      for (const [df, dr] of knightOffsets) {
        const nf = tf + df;
        const nr = tr + dr;
        if (nf < 0 || nf > 7 || nr < 1 || nr > 8) continue;
        const sq = `${FILES[nf]}${nr}` as Square;
        const p = chess.get(sq);
        if (p && p.color === attacker && p.type === 'n') {
          attackers.add(sq);
        }
      }

      // Pawn attacks
      const pawnRank = attacker === 'w' ? tr - 1 : tr + 1;
      if (pawnRank >= 1 && pawnRank <= 8) {
        for (const df of [-1, 1]) {
          const nf = tf + df;
          if (nf < 0 || nf > 7) continue;
          const sq = `${FILES[nf]}${pawnRank}` as Square;
          const p = chess.get(sq);
          if (p && p.color === attacker && p.type === 'p') {
            attackers.add(sq);
          }
        }
      }

      // Enemy king
      for (let df = -1; df <= 1; df++) {
        for (let dr = -1; dr <= 1; dr++) {
          if (df === 0 && dr === 0) continue;
          const nf = tf + df;
          const nr = tr + dr;
          if (nf < 0 || nf > 7 || nr < 1 || nr > 8) continue;
          const sq = `${FILES[nf]}${nr}` as Square;
          const p = chess.get(sq);
          if (p && p.color === attacker && p.type === 'k') {
            attackers.add(sq);
          }
        }
      }
    };

    // Check 8 nearby empty squares around the trapped king
    for (let df = -1; df <= 1; df++) {
      for (let dr = -1; dr <= 1; dr++) {
        if (df === 0 && dr === 0) continue;
        const nf = kingFile + df;
        const nr = kingRank + dr;
        if (nf < 0 || nf > 7 || nr < 1 || nr > 8) continue;
        const adjSq = `${FILES[nf]}${nr}` as Square;
        if (!chess.get(adjSq) && chess.isAttacked(adjSq, attacker)) {
          blocked.add(adjSq);
          markAttackers(nf, nr);
        }
      }
    }

    // Also mark piece(s) directly checking the checkmated king
    if (isCheckmate) {
      markAttackers(kingFile, kingRank);
    }

    return {
      trappedKingBlockedSquares: blocked,
      participatingPieceSquares: attackers,
    };
  }, [chess, board, isCheckmate, isStalemate, turn]);

  const legalTargets = useMemo(() => {
    if (!selectedSquare) return new Map<string, boolean>();
    const moves = chess.moves({ square: selectedSquare, verbose: true });
    const map = new Map<string, boolean>();
    for (const m of moves) {
      map.set(m.to, Boolean(m.captured));
    }
    return map;
  }, [chess, selectedSquare]);

  const displayRanks = orientation === 'white' ? RANKS : [...RANKS].reverse();
  const displayFiles = orientation === 'white' ? FILES : [...FILES].reverse();

  const tryMove = (from: Square, to: Square) => {
    if (!onMove) return false;
    const moves = chess.moves({ square: from, verbose: true });
    const matching = moves.filter((m) => m.to === to);
    if (matching.length === 0) return false;

    const needsPromo = matching.some((m) => m.promotion);
    if (needsPromo) {
      setPendingPromotion({ from, to, color: turn });
      return true;
    }

    const ok = onMove(from, to);
    if (ok) {
      setSelectedSquare(null);
    }
    return ok;
  };

  const handleSquareClick = (sq: Square) => {
    if (pendingPromotion) return;

    if (selectedSquare && selectedSquare !== sq && legalTargets.has(sq)) {
      tryMove(selectedSquare, sq);
      return;
    }

    const piece = chess.get(sq);
    if (piece && piece.color === turn) {
      setSelectedSquare((prev) => (prev === sq ? null : sq));
    } else {
      setSelectedSquare(null);
    }
  };

  const handleDragStart = (e: React.DragEvent, sq: Square) => {
    const piece = chess.get(sq);
    if (!piece || piece.color !== turn) {
      e.preventDefault();
      return;
    }
    setSelectedSquare(sq);
    e.dataTransfer.setData('text/plain', sq);
    e.dataTransfer.effectAllowed = 'move';
  };

  const handleDrop = (e: React.DragEvent, targetSq: Square) => {
    e.preventDefault();
    const fromSq = e.dataTransfer.getData('text/plain') as Square;
    if (fromSq && fromSq !== targetSq) {
      tryMove(fromSq, targetSq);
    }
  };

  const handlePromotionChoice = (promo: 'q' | 'r' | 'b' | 'n') => {
    if (!pendingPromotion || !onMove) return;
    onMove(pendingPromotion.from, pendingPromotion.to, promo);
    setPendingPromotion(null);
    setSelectedSquare(null);
  };

  return (
    <div className="relative aspect-square w-full select-none rounded-lg border border-zinc-700/80 shadow-2xl">
      <div className="grid h-full w-full grid-cols-8 grid-rows-8">
        {displayRanks.map((rank, rIdx) =>
          displayFiles.map((file, fIdx) => {
            const sq = `${file}${rank}` as Square;
            const boardRow = 8 - parseInt(rank, 10);
            const boardCol = FILES.indexOf(file);
            const piece = board[boardRow]?.[boardCol];
            const isLight = (boardRow + boardCol) % 2 === 0;
            const isLastMove = lastMove?.from === sq || lastMove?.to === sq;
            const isSelected = selectedSquare === sq;
            const isTarget = legalTargets.has(sq);
            const isCaptureTarget = legalTargets.get(sq) === true;
            const isKingOnSquare = piece?.type === 'k';
            const isCheckKing =
              inCheck && isKingOnSquare && piece.color === turn;
            const isTrappedKing =
              (isCheckmate || isStalemate) &&
              isKingOnSquare &&
              piece.color === turn;
            const isCheckmatedKing =
              isCheckmate && isKingOnSquare && piece.color === turn;

            let bgClass = isLight ? 'bg-[#ebecd0]' : 'bg-[#739552]';
            if (trappedKingBlockedSquares.has(sq) || isTrappedKing) {
              bgClass = 'bg-zinc-400';
            } else if (isSelected) {
              bgClass = isLight ? 'bg-[#f5f682]' : 'bg-[#b9ca43]';
            } else if (isLastMove) {
              bgClass = isLight ? 'bg-[#f5f682]/90' : 'bg-[#baca44]';
            }

            const pieceCode = piece
              ? (`${piece.color}${piece.type.toUpperCase()}` as PieceCode)
              : null;

            const showRankCoord = fIdx === 0;
            const showFileCoord = rIdx === 7;

            let squareBadge =
              classification &&
              classification !== 'checkmate' &&
              classification !== 'stalemate' &&
              lastMove?.to === sq
                ? CLASSIFICATION_META[classification]
                : null;
            if (isCheckmate && isCheckmatedKing) {
              squareBadge = CLASSIFICATION_META.checkmate;
            } else if (isStalemate && isKingOnSquare) {
              squareBadge = CLASSIFICATION_META.stalemate;
            }

            const shouldAnimateBadge =
              !isCheckmate &&
              !isStalemate &&
              (classification === 'blunder' || classification === 'brilliant');

            return (
              <div
                key={sq}
                onClick={() => handleSquareClick(sq)}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => handleDrop(e, sq)}
                className={`relative flex items-center justify-center ${bgClass} ${
                  squareBadge
                    ? squareBadge.squareRing
                    : isTrappedKing ||
                        trappedKingBlockedSquares.has(sq) ||
                        participatingPieceSquares.has(sq)
                      ? 'ring-3 ring-inset ring-zinc-400'
                      : ''
                } cursor-pointer transition-colors duration-75`}
              >
                {squareBadge && shouldAnimateBadge && (
                  <div
                    key={`bg-${sq}-${classification}-${lastMove?.from ?? ''}`}
                    className={`pointer-events-none absolute inset-0 animate-class-square-bg ${
                      classification === 'brilliant'
                        ? 'bg-cyan-400'
                        : 'bg-rose-500'
                    }`}
                  />
                )}

                {isCheckKing && !isTrappedKing && (
                  <div
                    className="pointer-events-none absolute inset-0"
                    style={{
                      background:
                        'radial-gradient(circle, rgba(239,68,68,0.85) 0%, rgba(239,68,68,0.35) 55%, transparent 75%)',
                    }}
                  />
                )}

                {showRankCoord && (
                  <span
                    className={`pointer-events-none absolute top-0.5 left-1 text-[10px] font-bold leading-none ${
                      isLight ? 'text-[#739552]' : 'text-[#ebecd0]'
                    }`}
                  >
                    {rank}
                  </span>
                )}

                {showFileCoord && (
                  <span
                    className={`pointer-events-none absolute right-1 bottom-0.5 text-[10px] font-bold leading-none ${
                      isLight ? 'text-[#739552]' : 'text-[#ebecd0]'
                    }`}
                  >
                    {file}
                  </span>
                )}

                {pieceCode && (
                  <div
                    draggable={piece?.color === turn}
                    onDragStart={(e) => handleDragStart(e, sq)}
                    className={`relative z-10 h-[86%] w-[86%] cursor-grab active:cursor-grabbing ${
                      isCheckmatedKing ? 'animate-king-fall' : ''
                    }`}
                  >
                    <ChessPiece piece={pieceCode} />
                  </div>
                )}

                {isTarget && !isCaptureTarget && (
                  <div className="pointer-events-none absolute z-20 h-[28%] w-[28%] rounded-full bg-black/25" />
                )}

                {isTarget && isCaptureTarget && (
                  <div className="pointer-events-none absolute inset-[6%] z-20 rounded-full border-[5px] border-black/25" />
                )}

                {squareBadge && (
                  <img
                    key={`${sq}-${squareBadge.label}-${lastMove?.from ?? ''}`}
                    src={squareBadge.icon}
                    alt={squareBadge.label}
                    title={squareBadge.label}
                    className={`pointer-events-none absolute top-0 right-0 z-30 h-6 w-6 sm:h-7 sm:w-7 translate-x-1/2 -translate-y-1/2 drop-shadow-[0_2px_4px_rgba(0,0,0,0.45)] ${
                      shouldAnimateBadge ? 'animate-class-badge-pop' : ''
                    }`}
                  />
                )}
              </div>
            );
          })
        )}
      </div>

      {/* SVG Arrow Overlay */}
      {arrows.length > 0 && (
        <svg
          viewBox="0 0 800 800"
          className="pointer-events-none absolute inset-0 z-20 h-full w-full"
        >
          <defs>
            {arrows.map((arrow, idx) => (
              <marker
                key={`marker-${idx}`}
                id={`arrowhead-${idx}`}
                markerWidth="4"
                markerHeight="4"
                refX="2.5"
                refY="2"
                orient="auto"
              >
                <polygon points="0 0, 4 2, 0 4" fill={arrow.color} />
              </marker>
            ))}
          </defs>
          {arrows.map((arrow, idx) => {
            const from = squareToCoords(arrow.from, orientation);
            const to = squareToCoords(arrow.to, orientation);
            const dx = to.x - from.x;
            const dy = to.y - from.y;
            const len = Math.hypot(dx, dy) || 1;
            const shorten = 22;
            const endX = to.x - (dx / len) * shorten;
            const endY = to.y - (dy / len) * shorten;
            const startX = from.x + (dx / len) * 14;
            const startY = from.y + (dy / len) * 14;

            return (
              <line
                key={`arrow-${idx}`}
                x1={startX}
                y1={startY}
                x2={endX}
                y2={endY}
                stroke={arrow.color}
                strokeWidth="14"
                strokeLinecap="round"
                opacity={arrow.opacity ?? 0.8}
                markerEnd={`url(#arrowhead-${idx})`}
              />
            );
          })}
        </svg>
      )}

      {/* Promotion Modal */}
      {pendingPromotion && (
        <div className="absolute inset-0 z-40 flex items-center justify-center bg-black/60 backdrop-blur-xs">
          <div className="flex gap-2 rounded-xl border border-zinc-700 bg-zinc-900 p-3 shadow-2xl">
            {(['q', 'r', 'b', 'n'] as const).map((promo) => {
              const code = `${pendingPromotion.color}${promo.toUpperCase()}` as PieceCode;
              return (
                <button
                  key={promo}
                  type="button"
                  onClick={() => handlePromotionChoice(promo)}
                  className="h-14 w-14 rounded-lg bg-zinc-800 p-1.5 transition hover:bg-emerald-600/30"
                >
                  <ChessPiece piece={code} />
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => setPendingPromotion(null)}
              className="ml-1 rounded-lg px-2 text-xs text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200"
            >
              Cancel
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
