import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Chess } from 'chess.js';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
  faBackwardFast,
  faBackwardStep,
  faCheck,
  faChessKnight,
  faCopy,
  faFolderOpen,
  faForwardFast,
  faForwardStep,
  faLocationArrow,
  faMicrochip,
  faPlay,
  faRetweet,
  faRotateLeft,
  faSpinner,
  faStop,
  faVolumeHigh,
  faVolumeXmark,
  faWandMagicSparkles,
} from '@fortawesome/free-solid-svg-icons';
import { ChessBoard } from './components/ChessBoard';
import { EvalBar } from './components/EvalBar';
import { EvalGraph } from './components/EvalGraph';
import { ImportModal } from './components/ImportModal';
import { SelectDropdown } from './components/SelectDropdown';
import {
  ENGINE_PRESETS,
  StockfishEngine,
  formatEval,
  isSharedArrayBufferSupported,
  pvToSan,
  type EnginePresetId,
} from './engine/stockfishEngine';
import type {
  AnalyzedMove,
  EngineLine,
  GameMetadata,
} from './types/chess';
import {
  CLASSIFICATION_META,
  classifyMove,
  computeGameAccuracy,
} from './utils/evaluation';
import { STARTING_FEN, parseFenPosition, parsePgnGame } from './utils/gameParser';
import { getBookOpening, isBookPosition } from './utils/openingBook';
import { playMoveSound } from './utils/sound';

export function App() {
  const engineRef = useRef<StockfishEngine | null>(null);
  const reviewAbortRef = useRef(false);
  const pendingAutoReviewRef = useRef(false);
  const fenEvalCacheRef = useRef<
    Map<string, { cp?: number; mate?: number; bestUci?: string; lines: EngineLine[] }>
  >(new Map());

  // Game state
  const [initialFen, setInitialFen] = useState<string>(STARTING_FEN);
  const [moves, setMoves] = useState<AnalyzedMove[]>([]);
  const [currentPly, setCurrentPly] = useState<number>(0);
  const [metadata, setMetadata] = useState<GameMetadata>({
    white: 'White',
    black: 'Black',
    result: '*',
    event: 'Analysis Board',
  });

  // Exploratory branch state when user plays custom moves off an imported game
  const [branchMoves, setBranchMoves] = useState<AnalyzedMove[]>([]);
  const [branchPly, setBranchPly] = useState<number>(0);

  // UI & Engine settings
  const [orientation, setOrientation] = useState<'white' | 'black'>('white');
  const [engineEnabled, setEngineEnabled] = useState<boolean>(true);
  const [enginePreset, setEnginePreset] = useState<EnginePresetId>('sf19-lite-single');
  const [customEngineUrl, setCustomEngineUrl] = useState<string>('');
  const [appliedCustomUrl, setAppliedCustomUrl] = useState<string>('');
  const [engineName, setEngineName] = useState<string>('Stockfish 19 Lite');
  const [engineStatus, setEngineStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [engineError, setEngineError] = useState<string | null>(null);
  const [engineDepth, setEngineDepth] = useState<number>(16);
  const [multiPV, setMultiPV] = useState<number>(3);
  const [liveLines, setLiveLines] = useState<EngineLine[]>([]);
  const [isSearching, setIsSearching] = useState<boolean>(false);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(true);
  const [showArrows, setShowArrows] = useState<boolean>(true);
  const [importOpen, setImportOpen] = useState<boolean>(false);
  const [copiedFen, setCopiedFen] = useState<boolean>(false);

  // Batch Game Review state
  const [reviewing, setReviewing] = useState<boolean>(false);
  const [reviewProgress, setReviewProgress] = useState<{
    current: number;
    total: number;
  } | null>(null);
  const [reviewDepth, setReviewDepth] = useState<number>(12);

  const sabSupported = useMemo(() => isSharedArrayBufferSupported(), []);

  // Initialize / re-initialize engine when preset or custom URL changes
  useEffect(() => {
    if (enginePreset === 'custom' && !appliedCustomUrl) {
      setEngineStatus('error');
      setEngineError('Enter a UCI Web Worker URL and click Load.');
      return;
    }

    let disposed = false;
    setEngineStatus('loading');
    setEngineError(null);
    setLiveLines([]);

    const engine = new StockfishEngine({
      presetId: enginePreset,
      customUrl: appliedCustomUrl,
    });
    engineRef.current = engine;

    engine
      .init()
      .then(() => {
        if (!disposed) {
          setEngineStatus('ready');
          setEngineName(engine.getReportedName());
        }
      })
      .catch((err) => {
        if (!disposed) {
          setEngineStatus('error');
          setEngineError(err instanceof Error ? err.message : 'Failed to load engine.');
        }
      });

    return () => {
      disposed = true;
      engine.terminate();
      if (engineRef.current === engine) {
        engineRef.current = null;
      }
    };
  }, [enginePreset, appliedCustomUrl]);

  const inBranch = branchMoves.length > 0;
  const currentMove = currentPly > 0 ? moves[currentPly - 1] : undefined;
  const activeMove = inBranch
    ? branchPly > 0
      ? branchMoves[branchPly - 1]
      : undefined
    : currentMove;

  const activeFen = useMemo(() => {
    if (inBranch && branchPly > 0) {
      return branchMoves[branchPly - 1]?.fenAfter ?? initialFen;
    }
    if (currentPly === 0) return initialFen;
    return moves[currentPly - 1]?.fenAfter ?? initialFen;
  }, [inBranch, branchMoves, branchPly, currentPly, initialFen, moves]);

  const activeLastMove = useMemo(() => {
    if (!activeMove) return null;
    return { from: activeMove.from, to: activeMove.to };
  }, [activeMove]);

  const activeOpening = useMemo(() => {
    if (metadata.opening) return metadata.opening;
    const book = getBookOpening(activeFen);
    return book ? `${book.eco}: ${book.name}` : undefined;
  }, [metadata.opening, activeFen]);

  // Run live Stockfish analysis whenever activeFen changes (and not in batch review)
  useEffect(() => {
    if (!engineEnabled || reviewing || !engineRef.current || engineStatus !== 'ready') {
      return;
    }

    let cancelled = false;
    setIsSearching(true);
    setLiveLines([]);

    const run = async () => {
      try {
        const finalLines = await engineRef.current!.analyzePosition(activeFen, {
          depth: engineDepth,
          multiPV,
          onUpdate: (lines) => {
            if (!cancelled) {
              setLiveLines(lines);
              const top = lines[0];
              if (top && top.depth >= 8) {
                fenEvalCacheRef.current.set(activeFen, {
                  cp: top.scoreCp,
                  mate: top.scoreMate,
                  bestUci: top.pv[0],
                  lines,
                });
              }
            }
          },
        });
        if (!cancelled) {
          setLiveLines(finalLines);
          setIsSearching(false);

          const top = finalLines[0];
          if (top) {
            const evalData = {
              cp: top.scoreCp,
              mate: top.scoreMate,
              bestUci: top.pv[0],
              lines: finalLines,
            };
            fenEvalCacheRef.current.set(activeFen, evalData);

            // Auto-classify the current move (main line OR custom branch) if we have evalBefore
            const evalAfter = { cp: top.scoreCp, mate: top.scoreMate };
            const classifyTarget = (prev: AnalyzedMove[], targetIdx: number) => {
              const target = prev[targetIdx];
              if (!target || target.classification) {
                return prev;
              }
              const cachedBefore = fenEvalCacheRef.current.get(target.fenBefore);
              const evalBefore =
                target.evalBefore ??
                (cachedBefore
                  ? { cp: cachedBefore.cp, mate: cachedBefore.mate }
                  : undefined);
              const bestMoveUci = target.bestMoveUci ?? cachedBefore?.bestUci;
              if (!evalBefore) {
                return prev;
              }

              const bestMoveSan = bestMoveUci
                ? pvToSan(target.fenBefore, [bestMoveUci], 1)[0]
                : undefined;
              const { classification, cpLoss } = classifyMove(
                target.color,
                target.uci,
                bestMoveUci,
                evalBefore,
                evalAfter,
                target.fenAfter,
                target.fenBefore
              );
              if (soundEnabled) {
                if (classification === 'blunder') {
                  playMoveSound('blunder');
                } else if (classification === 'brilliant') {
                  playMoveSound('brilliant');
                }
              }
              const next = [...prev];
              next[targetIdx] = {
                ...target,
                evalBefore,
                evalAfter,
                bestMoveUci,
                bestMoveSan,
                cpLoss,
                classification,
                lines: finalLines,
              };
              return next;
            };

            if (inBranch && branchPly > 0) {
              setBranchMoves((prev) => classifyTarget(prev, branchPly - 1));
            } else if (!inBranch && currentPly > 0) {
              setMoves((prev) => classifyTarget(prev, currentPly - 1));
            }
          }
        }
      } catch {
        if (!cancelled) {
          setIsSearching(false);
        }
      }
    };

    void run();

    return () => {
      cancelled = true;
    };
  }, [activeFen, engineEnabled, engineDepth, multiPV, reviewing, engineStatus]);

  const playSoundForMove = useCallback(
    (m?: AnalyzedMove) => {
      if (!soundEnabled || !m) return;
      if (m.san.includes('#')) {
        playMoveSound('mate');
      } else if (m.classification === 'blunder') {
        playMoveSound('blunder');
      } else if (m.classification === 'brilliant') {
        playMoveSound('brilliant');
      } else if (m.san.includes('+')) {
        playMoveSound('check');
      } else if (m.san.includes('x')) {
        playMoveSound('capture');
      } else if (m.san.startsWith('O-O')) {
        playMoveSound('castle');
      } else {
        playMoveSound('move');
      }
    },
    [soundEnabled]
  );

  const goToPly = useCallback(
    (ply: number) => {
      const clamped = Math.max(0, Math.min(moves.length, ply));
      setBranchMoves([]);
      setBranchPly(0);
      setCurrentPly(clamped);
      if (clamped > 0) {
        playSoundForMove(moves[clamped - 1]);
      }
    },
    [moves, playSoundForMove]
  );

  const stepBack = useCallback(() => {
    if (inBranch) {
      if (branchPly > 1) {
        const nextPly = branchPly - 1;
        setBranchPly(nextPly);
        playSoundForMove(branchMoves[nextPly - 1]);
      } else {
        setBranchMoves([]);
        setBranchPly(0);
        if (currentPly > 0) playSoundForMove(moves[currentPly - 1]);
      }
      return;
    }
    goToPly(currentPly - 1);
  }, [inBranch, branchPly, branchMoves, currentPly, moves, goToPly, playSoundForMove]);

  const stepForward = useCallback(() => {
    if (inBranch) {
      if (branchPly < branchMoves.length) {
        const nextPly = branchPly + 1;
        setBranchPly(nextPly);
        playSoundForMove(branchMoves[nextPly - 1]);
      }
      return;
    }
    goToPly(currentPly + 1);
  }, [inBranch, branchPly, branchMoves, currentPly, goToPly, playSoundForMove]);

  // Keyboard navigation
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (importOpen) return;
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        stepBack();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        stepForward();
      } else if (e.key === 'Home') {
        e.preventDefault();
        goToPly(0);
      } else if (e.key === 'End') {
        e.preventDefault();
        if (inBranch) {
          setBranchPly(branchMoves.length);
        } else {
          goToPly(moves.length);
        }
      } else if (e.key.toLowerCase() === 'f') {
        setOrientation((o) => (o === 'white' ? 'black' : 'white'));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    inBranch,
    branchMoves.length,
    moves.length,
    stepBack,
    stepForward,
    goToPly,
    importOpen,
  ]);

  const handleBoardMove = (from: string, to: string, promotion?: string): boolean => {
    try {
      const chess = new Chess(activeFen);
      const move = chess.move({ from, to, promotion });
      if (!move) return false;

      if (soundEnabled) {
        if (chess.isCheckmate()) playMoveSound('mate');
        else if (chess.inCheck()) playMoveSound('check');
        else if (move.captured) playMoveSound('capture');
        else if (move.san.startsWith('O-O')) playMoveSound('castle');
        else playMoveSound('move');
      }

      const uci = `${move.from}${move.to}${move.promotion ?? ''}`;

      // If user played the exact next main-line move while not in a branch, advance ply
      if (!inBranch && currentPly < moves.length) {
        const nextMain = moves[currentPly];
        if (nextMain && nextMain.uci === uci) {
          setCurrentPly(currentPly + 1);
          return true;
        }
      }

      const nextFen = chess.fen();
      const cachedBefore = fenEvalCacheRef.current.get(activeFen);
      const topLine = liveLines[0];
      const evalBefore = topLine
        ? { cp: topLine.scoreCp, mate: topLine.scoreMate }
        : cachedBefore
          ? { cp: cachedBefore.cp, mate: cachedBefore.mate }
          : undefined;
      const bestMoveUci = topLine?.pv[0] ?? cachedBefore?.bestUci;
      const fenParts = activeFen.split(' ');
      const moveNumber =
        parseInt(fenParts[5] || '1', 10) ||
        Math.floor((currentPly + branchPly) / 2) + 1;
      const isBook = isBookPosition(nextFen);
      const endClassification: AnalyzedMove['classification'] = chess.isCheckmate()
        ? 'checkmate'
        : chess.isStalemate()
          ? 'stalemate'
          : chess.isDraw()
            ? 'draw'
            : isBook
              ? 'book'
              : undefined;

      // If on a manual board (not an imported game) or at the end of the move list, record into moves
      const isManualBoard = !metadata.source || metadata.source === 'fen';
      if (!inBranch && (currentPly === moves.length || isManualBoard)) {
        const newMove: AnalyzedMove = {
          ply: currentPly + 1,
          moveNumber,
          color: move.color,
          san: move.san,
          uci,
          from: move.from,
          to: move.to,
          fenBefore: activeFen,
          fenAfter: nextFen,
          evalBefore,
          bestMoveUci,
          classification: endClassification,
        };

        setMoves((prev) => [...prev.slice(0, currentPly), newMove]);
        setCurrentPly(currentPly + 1);
        return true;
      }

      // Otherwise record into the exploratory branch (supports multiple moves + live analysis)
      const branchMove: AnalyzedMove = {
        ply: branchPly + 1,
        moveNumber,
        color: move.color,
        san: move.san,
        uci,
        from: move.from,
        to: move.to,
        fenBefore: activeFen,
        fenAfter: nextFen,
        evalBefore,
        bestMoveUci,
        classification: endClassification,
      };
      setBranchMoves((prev) => [...prev.slice(0, branchPly), branchMove]);
      setBranchPly(branchPly + 1);
      return true;
    } catch {
      return false;
    }
  };

  const handleImportPgn = (
    pgn: string,
    source: 'chess.com' | 'lichess' | 'pgn'
  ) => {
    reviewAbortRef.current = true;
    setReviewing(false);
    setReviewProgress(null);

    const parsed = parsePgnGame(pgn, source);
    setInitialFen(parsed.initialFen);
    setMoves(parsed.moves);
    setMetadata(parsed.metadata);
    setBranchMoves([]);
    setBranchPly(0);
    setCurrentPly(0);
    engineRef.current?.newGame();

    if (parsed.moves.length > 0) {
      if (engineStatus === 'ready') {
        void runGameReviewFor(parsed.initialFen, parsed.moves, true);
      } else {
        pendingAutoReviewRef.current = true;
      }
    }
  };

  const handleImportFen = (fen: string) => {
    reviewAbortRef.current = true;
    setReviewing(false);
    setReviewProgress(null);

    const parsed = parseFenPosition(fen);
    setInitialFen(parsed.initialFen);
    setMoves([]);
    setMetadata(parsed.metadata);
    setBranchMoves([]);
    setBranchPly(0);
    setCurrentPly(0);
    engineRef.current?.newGame();
  };

  const handleResetBoard = () => {
    reviewAbortRef.current = true;
    setReviewing(false);
    setReviewProgress(null);
    setInitialFen(STARTING_FEN);
    setMoves([]);
    setMetadata({
      white: 'White',
      black: 'Black',
      result: '*',
      event: 'Analysis Board',
    });
    setBranchMoves([]);
    setBranchPly(0);
    setCurrentPly(0);
    engineRef.current?.newGame();
  };

  const runGameReviewFor = useCallback(
    async (
      targetInitialFen: string,
      targetMoves: AnalyzedMove[],
      force = false
    ) => {
      if (targetMoves.length === 0 || !engineRef.current) return;
      if (reviewing && !force) return;

      reviewAbortRef.current = false;
      setReviewing(true);
      setBranchMoves([]);
      setBranchPly(0);
      await engineRef.current.stop();

      const totalPositions = targetMoves.length + 1;
      setReviewProgress({ current: 0, total: totalPositions });

      const evals: Array<{
        cp?: number;
        mate?: number;
        bestUci?: string;
        lines: EngineLine[];
      }> = [];

      try {
        // Evaluate starting position (ply 0) + every fenAfter (ply 1..N)
        const fensToAnalyze = [
          targetInitialFen,
          ...targetMoves.map((m) => m.fenAfter),
        ];

        for (let i = 0; i < fensToAnalyze.length; i++) {
          if (reviewAbortRef.current) break;

          const lines = await engineRef.current.analyzePosition(fensToAnalyze[i], {
            depth: reviewDepth,
            multiPV: 1,
          });

          const top = lines[0];
          evals.push({
            cp: top?.scoreCp,
            mate: top?.scoreMate,
            bestUci: top?.pv[0],
            lines,
          });

          setReviewProgress({ current: i + 1, total: totalPositions });
        }

        if (!reviewAbortRef.current && evals.length === fensToAnalyze.length) {
          const updated = targetMoves.map((m, idx) => {
            const before = evals[idx];
            const after = evals[idx + 1];
            const evalBefore = { cp: before.cp, mate: before.mate };
            const evalAfter = { cp: after.cp, mate: after.mate };

            let bestMoveSan: string | undefined;
            if (before.bestUci) {
              bestMoveSan = pvToSan(m.fenBefore, [before.bestUci], 1)[0];
            }

            const { classification, cpLoss } = classifyMove(
              m.color,
              m.uci,
              before.bestUci,
              evalBefore,
              evalAfter,
              m.fenAfter,
              m.fenBefore
            );

            return {
              ...m,
              evalBefore,
              evalAfter,
              bestMoveUci: before.bestUci,
              bestMoveSan,
              cpLoss,
              classification,
              lines: after.lines,
            };
          });

          setMoves(updated);
        }
      } finally {
        setReviewing(false);
        setReviewProgress(null);
      }
    },
    [reviewing, reviewDepth]
  );

  const runGameReview = () => {
    void runGameReviewFor(initialFen, moves);
  };

  useEffect(() => {
    if (
      pendingAutoReviewRef.current &&
      engineStatus === 'ready' &&
      moves.length > 0 &&
      !reviewing
    ) {
      pendingAutoReviewRef.current = false;
      void runGameReviewFor(initialFen, moves, true);
    }
  }, [engineStatus, initialFen, moves, reviewing, runGameReviewFor]);

  const stopGameReview = () => {
    reviewAbortRef.current = true;
    void engineRef.current?.stop();
    setReviewing(false);
    setReviewProgress(null);
  };

  const accuracy = useMemo(() => computeGameAccuracy(moves), [moves]);
  const hasReviewed = useMemo(
    () => moves.some((m) => m.classification !== undefined),
    [moves]
  );

  const checkmateWinner = useMemo((): 'w' | 'b' | undefined => {
    try {
      const c = new Chess(activeFen);
      if (c.isCheckmate()) {
        return c.turn() === 'w' ? 'b' : 'w';
      }
    } catch {
      // Ignore invalid FEN
    }
    return undefined;
  }, [activeFen]);

  // Determine which eval to show in EvalBar
  const displayedEval = useMemo(() => {
    // Keep eval bar stable at 50% (0.0) on move 0 from the standard starting position
    if (currentPly === 0 && !inBranch && initialFen === STARTING_FEN) {
      return { cp: 0, mate: undefined };
    }
    if (
      activeMove?.classification === 'stalemate' ||
      activeMove?.classification === 'draw'
    ) {
      return { cp: 0, mate: undefined };
    }
    try {
      const c = new Chess(activeFen);
      if (c.isStalemate() || c.isDraw()) {
        return { cp: 0, mate: undefined };
      }
    } catch {
      // Ignore invalid FEN
    }
    if (liveLines.length > 0 && engineEnabled) {
      return {
        cp: liveLines[0].scoreCp,
        mate: liveLines[0].scoreMate,
      };
    }
    if (activeMove?.evalAfter) {
      return activeMove.evalAfter;
    }
    return { cp: 0, mate: undefined };
  }, [
    currentPly,
    inBranch,
    initialFen,
    activeFen,
    liveLines,
    engineEnabled,
    activeMove,
  ]);

  // Arrows on board from live Stockfish lines (only shown once full target depth completes)
  const boardArrows = useMemo(() => {
    if (!showArrows || !engineEnabled || isSearching || liveLines.length === 0) {
      return [];
    }
    const arrows: Array<{
      from: string;
      to: string;
      color: string;
      opacity?: number;
    }> = [];

    liveLines.slice(0, 2).forEach((line, idx) => {
      const uci = line.pv[0];
      if (!uci || uci.length < 4) return;
      arrows.push({
        from: uci.slice(0, 2),
        to: uci.slice(2, 4),
        color: idx === 0 ? '#10b981' : '#38bdf8',
        opacity: idx === 0 ? 0.85 : 0.45,
      });
    });

    return arrows;
  }, [showArrows, engineEnabled, isSearching, liveLines]);

  const copyFen = async () => {
    try {
      await navigator.clipboard.writeText(activeFen);
      setCopiedFen(true);
      setTimeout(() => setCopiedFen(false), 1500);
    } catch {
      // Ignore clipboard errors
    }
  };

  // Group moves into pairs for two-column move table
  const movePairs = useMemo(() => {
    const pairs: Array<{
      moveNumber: number;
      white?: AnalyzedMove;
      black?: AnalyzedMove;
    }> = [];

    for (let i = 0; i < moves.length; i++) {
      const m = moves[i];
      if (m.color === 'w') {
        pairs.push({ moveNumber: m.moveNumber, white: m });
      } else {
        const last = pairs[pairs.length - 1];
        if (last && !last.black) {
          last.black = m;
        } else {
          pairs.push({ moveNumber: m.moveNumber, black: m });
        }
      }
    }
    return pairs;
  }, [moves]);

  const topPlayer =
    orientation === 'white'
      ? { name: metadata.black, elo: metadata.blackElo, acc: accuracy.black, color: 'b' as const }
      : { name: metadata.white, elo: metadata.whiteElo, acc: accuracy.white, color: 'w' as const };

  const bottomPlayer =
    orientation === 'white'
      ? { name: metadata.white, elo: metadata.whiteElo, acc: accuracy.white, color: 'w' as const }
      : { name: metadata.black, elo: metadata.blackElo, acc: accuracy.black, color: 'b' as const };

  return (
    <div className="flex min-h-screen flex-col bg-[#121316] text-zinc-100">
      {/* Header */}
      <header className="border-b border-zinc-800/80 bg-[#16171c] px-4 py-2.5">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-600/20 border border-emerald-500/40 text-emerald-400">
              <FontAwesomeIcon icon={faChessKnight} className="h-4 w-4" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-sm font-bold tracking-tight text-zinc-100">
                  Chess Analyzer
                </h1>
                <span className="hidden sm:inline-block rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-medium text-emerald-400">
                  {engineName} • Client-Side
                </span>
              </div>
              {activeOpening && (
                <p className="text-[11px] text-zinc-400 truncate max-w-xs sm:max-w-md">
                  {activeOpening}
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setImportOpen(true)}
              className="flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white shadow transition hover:bg-emerald-500"
            >
              <FontAwesomeIcon icon={faFolderOpen} className="h-3.5 w-3.5" />
              Import Game
            </button>

            <button
              type="button"
              onClick={handleResetBoard}
              title="Reset to starting position"
              className="flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-800/80 px-2.5 py-1.5 text-xs font-medium text-zinc-200 transition hover:bg-zinc-700"
            >
              <FontAwesomeIcon icon={faRotateLeft} className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Reset</span>
            </button>

            <button
              type="button"
              onClick={() => setSoundEnabled((s) => !s)}
              title={soundEnabled ? 'Mute sounds' : 'Enable sounds'}
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-700 bg-zinc-800/80 text-zinc-300 transition hover:bg-zinc-700"
            >
              {soundEnabled ? (
                <FontAwesomeIcon icon={faVolumeHigh} className="h-3.5 w-3.5" />
              ) : (
                <FontAwesomeIcon icon={faVolumeXmark} className="h-3.5 w-3.5 text-zinc-500" />
              )}
            </button>
          </div>
        </div>
      </header>

      {/* Main Workspace */}
      <main className="mx-auto grid w-full max-w-7xl flex-1 grid-cols-1 gap-5 p-4 lg:grid-cols-[minmax(0,560px)_1fr]">
        {/* Left: Board + EvalBar + Player Bars + Controls */}
        <div className="flex flex-col gap-2">
          {/* Top Player */}
          <div className="flex items-center justify-between rounded-lg border border-zinc-800/80 bg-[#18191e] px-3 py-1.5">
            <div className="flex items-center gap-2 min-w-0">
              <span
                className={`h-3 w-3 shrink-0 rounded-xs border border-zinc-500 ${
                  topPlayer.color === 'w' ? 'bg-white' : 'bg-zinc-900'
                }`}
              />
              <span className="truncate text-xs font-semibold text-zinc-100">
                {topPlayer.name}
              </span>
              {topPlayer.elo && (
                <span className="text-xs text-zinc-400">({topPlayer.elo})</span>
              )}
            </div>
            {hasReviewed && (
              <span className="rounded bg-zinc-800 px-2 py-0.5 text-xs font-bold text-emerald-400">
                {topPlayer.acc.toFixed(1)}%
              </span>
            )}
          </div>

          {/* Board + EvalBar */}
          <div className="flex items-stretch gap-2.5">
            <div className="flex">
              <EvalBar
                scoreCp={displayedEval.cp}
                scoreMate={displayedEval.mate}
                checkmateWinner={checkmateWinner}
                orientation={orientation}
              />
            </div>
            <div className="flex-1 min-w-0">
              <ChessBoard
                fen={activeFen}
                orientation={orientation}
                lastMove={activeLastMove}
                arrows={boardArrows}
                classification={activeMove?.classification}
                onMove={handleBoardMove}
              />
            </div>
          </div>

          {/* Bottom Player */}
          <div className="flex items-center justify-between rounded-lg border border-zinc-800/80 bg-[#18191e] px-3 py-1.5">
            <div className="flex items-center gap-2 min-w-0">
              <span
                className={`h-3 w-3 shrink-0 rounded-xs border border-zinc-500 ${
                  bottomPlayer.color === 'w' ? 'bg-white' : 'bg-zinc-900'
                }`}
              />
              <span className="truncate text-xs font-semibold text-zinc-100">
                {bottomPlayer.name}
              </span>
              {bottomPlayer.elo && (
                <span className="text-xs text-zinc-400">({bottomPlayer.elo})</span>
              )}
            </div>
            {hasReviewed && (
              <span className="rounded bg-zinc-800 px-2 py-0.5 text-xs font-bold text-emerald-400">
                {bottomPlayer.acc.toFixed(1)}%
              </span>
            )}
          </div>

          {/* Exploratory variation branch */}
          {inBranch && (
            <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
              <div className="flex items-center justify-between gap-2">
                <span className="font-medium text-amber-300">
                  Exploring variation
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setBranchMoves([]);
                    setBranchPly(0);
                  }}
                  className="font-semibold text-amber-300 underline hover:text-amber-100"
                >
                  Return to game
                </button>
              </div>
              <div className="mt-1.5 flex flex-wrap items-center gap-1 font-mono">
                {branchMoves.map((bm, i) => (
                  <button
                    key={bm.ply}
                    type="button"
                    onClick={() => {
                      setBranchPly(bm.ply);
                      playSoundForMove(bm);
                    }}
                    className={`flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] transition ${
                      branchPly === bm.ply
                        ? 'bg-amber-500/30 font-bold text-white'
                        : 'bg-zinc-900/60 text-zinc-300 hover:bg-zinc-800'
                    }`}
                  >
                    <span>
                      {(i === 0 || bm.color === 'w') &&
                        `${bm.moveNumber}${bm.color === 'w' ? '.' : '...'} `}
                      {bm.san}
                    </span>
                    {bm.classification && (
                      <img
                        src={CLASSIFICATION_META[bm.classification].icon}
                        alt={CLASSIFICATION_META[bm.classification].label}
                        className="h-3 w-3"
                      />
                    )}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Navigation Controls */}
          <div className="flex items-center justify-between rounded-lg border border-zinc-800 bg-[#18191e] p-1.5">
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => goToPly(0)}
                disabled={currentPly === 0 && !inBranch}
                title="First move (Home)"
                className="rounded-md p-2 text-zinc-300 transition hover:bg-zinc-800 disabled:opacity-35"
              >
                <FontAwesomeIcon icon={faBackwardFast} className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={stepBack}
                disabled={currentPly === 0 && !inBranch}
                title="Previous move (Left Arrow)"
                className="rounded-md p-2 text-zinc-300 transition hover:bg-zinc-800 disabled:opacity-35"
              >
                <FontAwesomeIcon icon={faBackwardStep} className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={stepForward}
                disabled={
                  inBranch
                    ? branchPly >= branchMoves.length
                    : currentPly >= moves.length
                }
                title="Next move (Right Arrow)"
                className="rounded-md p-2 text-zinc-300 transition hover:bg-zinc-800 disabled:opacity-35"
              >
                <FontAwesomeIcon icon={faForwardStep} className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() =>
                  inBranch ? setBranchPly(branchMoves.length) : goToPly(moves.length)
                }
                disabled={
                  inBranch
                    ? branchPly >= branchMoves.length
                    : currentPly >= moves.length
                }
                title="Last move (End)"
                className="rounded-md p-2 text-zinc-300 transition hover:bg-zinc-800 disabled:opacity-35"
              >
                <FontAwesomeIcon icon={faForwardFast} className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setShowArrows((a) => !a)}
                className={`flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition ${
                  showArrows
                    ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                    : 'text-zinc-400 hover:bg-zinc-800'
                }`}
              >
                <FontAwesomeIcon icon={faLocationArrow} className="h-3 w-3" />
                Arrows
              </button>
              <button
                type="button"
                onClick={() =>
                  setOrientation((o) => (o === 'white' ? 'black' : 'white'))
                }
                title="Flip board (F)"
                className="flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium text-zinc-300 transition hover:bg-zinc-800"
              >
                <FontAwesomeIcon icon={faRetweet} className="h-3.5 w-3.5" />
                Flip
              </button>
            </div>
          </div>
        </div>

        {/* Right: Engine, Game Review, Eval Graph, Move List */}
        <div className="flex flex-col gap-3">
          {/* Stockfish Engine Panel */}
          <section className="rounded-xl border border-zinc-800 bg-[#18191e] p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800 pb-2.5">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setEngineEnabled((e) => !e)}
                  className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                    engineEnabled
                      ? 'bg-emerald-600 text-white'
                      : 'bg-zinc-800 text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  <FontAwesomeIcon icon={faMicrochip} className="h-3.5 w-3.5" />
                  {engineEnabled ? 'Engine ON' : 'Engine OFF'}
                </button>
                {engineEnabled && (
                  <span className="text-[11px] text-zinc-400">
                    {isSearching ? (
                      <span className="flex items-center gap-1.5 text-emerald-400">
                        <FontAwesomeIcon icon={faSpinner} spin className="h-3 w-3" />
                        Depth {liveLines[0]?.depth ?? 0}/{engineDepth}
                      </span>
                    ) : (
                      `Depth ${liveLines[0]?.depth ?? engineDepth}`
                    )}
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                <SelectDropdown
                  value={enginePreset}
                  onChange={setEnginePreset}
                  disabled={reviewing}
                  title="Select chess engine"
                  minMenuWidth="w-64"
                  options={ENGINE_PRESETS.map((preset) => ({
                    value: preset.id,
                    label: preset.shortName,
                    badge: preset.sizeLabel,
                    description: preset.description,
                    disabled: Boolean(
                      preset.requiresSharedArrayBuffer && !sabSupported
                    ),
                  }))}
                />

                <SelectDropdown
                  value={engineDepth}
                  onChange={setEngineDepth}
                  prefix="Depth"
                  minMenuWidth="w-28"
                  title="Engine search depth"
                  options={[
                    { value: 12, label: '12', description: 'Fast' },
                    { value: 16, label: '16', description: 'Standard' },
                    { value: 18, label: '18', description: 'Strong' },
                    { value: 20, label: '20', description: 'Deep' },
                  ]}
                />

                <SelectDropdown
                  value={multiPV}
                  onChange={setMultiPV}
                  prefix="Lines"
                  minMenuWidth="w-24"
                  title="Number of principal variations"
                  options={[
                    { value: 1, label: '1' },
                    { value: 2, label: '2' },
                    { value: 3, label: '3' },
                  ]}
                />
              </div>
            </div>

            {enginePreset === 'custom' && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  setAppliedCustomUrl(customEngineUrl.trim());
                }}
                className="mt-2.5 flex gap-2"
              >
                <input
                  type="url"
                  value={customEngineUrl}
                  onChange={(e) => setCustomEngineUrl(e.target.value)}
                  placeholder="https://.../uci-engine-worker.js"
                  className="flex-1 rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1 font-mono text-xs text-zinc-100 placeholder-zinc-500 focus:border-emerald-500 focus:outline-none"
                />
                <button
                  type="submit"
                  className="rounded bg-emerald-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-emerald-500"
                >
                  Load
                </button>
              </form>
            )}

            {/* Engine Lines */}
            <div className="mt-2.5 space-y-1.5">
              {engineStatus === 'loading' ? (
                <p className="flex items-center gap-1.5 py-2 text-xs text-zinc-400">
                  <FontAwesomeIcon icon={faSpinner} spin className="h-3.5 w-3.5 text-emerald-400" />
                  Loading engine ({ENGINE_PRESETS.find((p) => p.id === enginePreset)?.name})...
                </p>
              ) : engineStatus === 'error' ? (
                <p className="py-2 text-xs text-rose-400">
                  {engineError || 'Engine failed to initialize.'}
                </p>
              ) : !engineEnabled ? (
                <p className="py-2 text-xs text-zinc-500">
                  Turn on the engine to see live engine variations.
                </p>
              ) : liveLines.length === 0 ? (
                <p className="py-2 text-xs text-zinc-500">Calculating...</p>
              ) : (
                liveLines.map((line) => {
                  const sanMoves = pvToSan(activeFen, line.pv, 7);
                  const evalStr = formatEval(line.scoreCp, line.scoreMate);
                  const isPos =
                    line.scoreMate !== undefined
                      ? line.scoreMate > 0
                      : (line.scoreCp ?? 0) >= 0;

                  return (
                    <div
                      key={line.multipv}
                      className="flex items-baseline gap-2 rounded-lg bg-zinc-900/70 px-2.5 py-1.5 text-xs"
                    >
                      <span
                        className={`w-14 shrink-0 rounded px-1.5 py-0.5 text-center font-mono text-[11px] font-bold ${
                          isPos
                            ? 'bg-zinc-100 text-zinc-900'
                            : 'bg-zinc-800 text-zinc-100 border border-zinc-700'
                        }`}
                      >
                        {evalStr}
                      </span>
                      <span className="truncate font-mono text-zinc-300">
                        {sanMoves.join(' ')}
                      </span>
                    </div>
                  );
                })
              )}
            </div>
          </section>

          {/* Full Game Review Panel */}
          {moves.length > 0 && (
            <section className="rounded-xl border border-zinc-800 bg-[#18191e] p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <FontAwesomeIcon icon={faWandMagicSparkles} className="h-3.5 w-3.5 text-amber-400" />
                  <h2 className="text-xs font-bold uppercase tracking-wider text-zinc-300">
                    Game Review
                  </h2>
                </div>

                <div className="flex items-center gap-2">
                  {!reviewing && (
                    <SelectDropdown
                      value={reviewDepth}
                      onChange={setReviewDepth}
                      minMenuWidth="w-40"
                      title="Review depth per move"
                      options={[
                        { value: 10, label: 'Fast', badge: 'D10' },
                        { value: 12, label: 'Balanced', badge: 'D12' },
                        { value: 15, label: 'Deep', badge: 'D15' },
                      ]}
                    />
                  )}

                  {reviewing ? (
                    <button
                      type="button"
                      onClick={stopGameReview}
                      className="flex items-center gap-1.5 rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-rose-500"
                    >
                      <FontAwesomeIcon icon={faStop} className="h-3 w-3" />
                      Stop
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={runGameReview}
                      className="flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-emerald-500"
                    >
                      <FontAwesomeIcon icon={faPlay} className="h-3 w-3" />
                      {hasReviewed ? 'Re-Analyze' : 'Analyze Game'}
                    </button>
                  )}
                </div>
              </div>

              {reviewProgress && (
                <div className="mt-2.5">
                  <div className="mb-1 flex justify-between text-[11px] text-zinc-400">
                    <span>Evaluating positions...</span>
                    <span>
                      {reviewProgress.current} / {reviewProgress.total}
                    </span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-zinc-800">
                    <div
                      className="h-full bg-emerald-500 transition-all duration-150"
                      style={{
                        width: `${(reviewProgress.current / reviewProgress.total) * 100}%`,
                      }}
                    />
                  </div>
                </div>
              )}

              {hasReviewed && !reviewing && (
                <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
                  <div className="rounded-lg border border-zinc-800 bg-zinc-900/70 p-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-zinc-400">White Accuracy</span>
                      <span className="text-sm font-bold text-zinc-100">
                        {accuracy.white.toFixed(1)}%
                      </span>
                    </div>
                    <div className="mt-1.5 flex flex-wrap gap-2 text-[10px] text-zinc-300">
                      <span className="flex items-center gap-1" title="Brilliant">
                        <img src={CLASSIFICATION_META.brilliant.icon} alt="Brilliant" className="h-3.5 w-3.5" />
                        {accuracy.counts.w.brilliant}
                      </span>
                      <span className="flex items-center gap-1" title="Best">
                        <img src={CLASSIFICATION_META.best.icon} alt="Best" className="h-3.5 w-3.5" />
                        {accuracy.counts.w.best}
                      </span>
                      <span className="flex items-center gap-1" title="Tricky">
                        <img src={CLASSIFICATION_META.tricky.icon} alt="Tricky" className="h-3.5 w-3.5" />
                        {accuracy.counts.w.tricky}
                      </span>
                      <span className="flex items-center gap-1" title="Inaccuracy">
                        <img src={CLASSIFICATION_META.inaccuracy.icon} alt="Inaccuracy" className="h-3.5 w-3.5" />
                        {accuracy.counts.w.inaccuracy}
                      </span>
                      <span className="flex items-center gap-1" title="Mistake">
                        <img src={CLASSIFICATION_META.mistake.icon} alt="Mistake" className="h-3.5 w-3.5" />
                        {accuracy.counts.w.mistake}
                      </span>
                      <span className="flex items-center gap-1" title="Blunder">
                        <img src={CLASSIFICATION_META.blunder.icon} alt="Blunder" className="h-3.5 w-3.5" />
                        {accuracy.counts.w.blunder}
                      </span>
                    </div>
                  </div>
                  <div className="rounded-lg border border-zinc-800 bg-zinc-900/70 p-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-zinc-400">Black Accuracy</span>
                      <span className="text-sm font-bold text-zinc-100">
                        {accuracy.black.toFixed(1)}%
                      </span>
                    </div>
                    <div className="mt-1.5 flex flex-wrap gap-2 text-[10px] text-zinc-300">
                      <span className="flex items-center gap-1" title="Brilliant">
                        <img src={CLASSIFICATION_META.brilliant.icon} alt="Brilliant" className="h-3.5 w-3.5" />
                        {accuracy.counts.b.brilliant}
                      </span>
                      <span className="flex items-center gap-1" title="Best">
                        <img src={CLASSIFICATION_META.best.icon} alt="Best" className="h-3.5 w-3.5" />
                        {accuracy.counts.b.best}
                      </span>
                      <span className="flex items-center gap-1" title="Tricky">
                        <img src={CLASSIFICATION_META.tricky.icon} alt="Tricky" className="h-3.5 w-3.5" />
                        {accuracy.counts.b.tricky}
                      </span>
                      <span className="flex items-center gap-1" title="Inaccuracy">
                        <img src={CLASSIFICATION_META.inaccuracy.icon} alt="Inaccuracy" className="h-3.5 w-3.5" />
                        {accuracy.counts.b.inaccuracy}
                      </span>
                      <span className="flex items-center gap-1" title="Mistake">
                        <img src={CLASSIFICATION_META.mistake.icon} alt="Mistake" className="h-3.5 w-3.5" />
                        {accuracy.counts.b.mistake}
                      </span>
                      <span className="flex items-center gap-1" title="Blunder">
                        <img src={CLASSIFICATION_META.blunder.icon} alt="Blunder" className="h-3.5 w-3.5" />
                        {accuracy.counts.b.blunder}
                      </span>
                    </div>
                  </div>
                </div>
              )}

              {/* Current move feedback */}
              {activeMove?.classification && (
                <div className="mt-2.5 flex items-center justify-between rounded-lg border border-zinc-800 bg-zinc-900/60 px-3 py-2 text-xs">
                  <div className="flex items-center gap-2">
                    <img
                      src={CLASSIFICATION_META[activeMove.classification].icon}
                      alt={CLASSIFICATION_META[activeMove.classification].label}
                      className="h-4 w-4"
                    />
                    <span
                      className={`font-bold ${CLASSIFICATION_META[activeMove.classification].color}`}
                    >
                      {activeMove.san} is{' '}
                      {CLASSIFICATION_META[activeMove.classification].label}
                    </span>
                  </div>
                  {activeMove.bestMoveSan &&
                    activeMove.classification !== 'best' && (
                      <span className="text-zinc-400">
                        Best:{' '}
                        <strong className="text-emerald-400">
                          {activeMove.bestMoveSan}
                        </strong>
                      </span>
                    )}
                </div>
              )}
            </section>
          )}

          {/* Eval Graph */}
          <EvalGraph
            moves={moves}
            currentPly={currentPly}
            onSelectPly={goToPly}
          />

          {/* Move List */}
          <section className="flex flex-1 flex-col overflow-hidden rounded-xl border border-zinc-800 bg-[#18191e]">
            <div className="flex items-center justify-between border-b border-zinc-800 px-3.5 py-2">
              <span className="text-xs font-bold uppercase tracking-wider text-zinc-400">
                Moves {moves.length > 0 ? `(${moves.length} ply)` : ''}
              </span>
              {metadata.result !== '*' && (
                <span className="rounded bg-zinc-800 px-2 py-0.5 text-xs font-semibold text-zinc-200">
                  {metadata.result}
                </span>
              )}
            </div>

            <div className="max-h-72 flex-1 overflow-y-auto p-2">
              {moves.length === 0 ? (
                <div className="py-8 text-center text-xs text-zinc-500">
                  Play moves on the board or click{' '}
                  <button
                    type="button"
                    onClick={() => setImportOpen(true)}
                    className="text-emerald-400 underline hover:text-emerald-300"
                  >
                    Import Game
                  </button>{' '}
                  to load from Chess.com, Lichess, PGN, or FEN.
                </div>
              ) : (
                <div className="space-y-0.5 font-mono text-xs">
                  {movePairs.map((pair) => (
                    <div
                      key={pair.moveNumber}
                      className="grid grid-cols-[36px_1fr_1fr] items-center gap-1"
                    >
                      <span className="px-1.5 text-right text-zinc-500">
                        {pair.moveNumber}.
                      </span>
                      {[pair.white, pair.black].map((m, idx) =>
                        m ? (
                          <button
                            key={m.ply}
                            type="button"
                            onClick={() => goToPly(m.ply)}
                            className={`flex items-center justify-between rounded px-2 py-1 text-left transition ${
                              !inBranch && currentPly === m.ply
                                ? 'bg-emerald-600/30 text-emerald-200 font-bold'
                                : 'text-zinc-200 hover:bg-zinc-800'
                            }`}
                          >
                            <span>{m.san}</span>
                            {m.classification && (
                              <img
                                src={CLASSIFICATION_META[m.classification].icon}
                                alt={CLASSIFICATION_META[m.classification].label}
                                title={CLASSIFICATION_META[m.classification].label}
                                className="ml-1 h-3.5 w-3.5 shrink-0"
                              />
                            )}
                          </button>
                        ) : (
                          <div key={`empty-${idx}`} />
                        )
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* FEN Footer */}
            <div className="flex items-center justify-between gap-2 border-t border-zinc-800 bg-zinc-900/50 px-3 py-2">
              <code className="truncate font-mono text-[11px] text-zinc-400">
                {activeFen}
              </code>
              <button
                type="button"
                onClick={copyFen}
                className="flex shrink-0 items-center gap-1 rounded border border-zinc-700 bg-zinc-800 px-2 py-1 text-[11px] text-zinc-200 transition hover:bg-zinc-700"
              >
                {copiedFen ? (
                  <>
                    <FontAwesomeIcon icon={faCheck} className="h-3 w-3 text-emerald-400" />
                    Copied
                  </>
                ) : (
                  <>
                    <FontAwesomeIcon icon={faCopy} className="h-3 w-3" />
                    FEN
                  </>
                )}
              </button>
            </div>
          </section>
        </div>
      </main>

      <ImportModal
        isOpen={importOpen}
        onClose={() => setImportOpen(false)}
        onImportPgn={handleImportPgn}
        onImportFen={handleImportFen}
      />
    </div>
  );
}

export default App;
