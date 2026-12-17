import { Chess } from 'chess.js';
import type { EngineLine } from '../types/chess';

export type EnginePresetId =
  | 'sf19-lite-single'
  | 'sf19-full-single'
  | 'sf19-asm'
  | 'sf19-lite-mt'
  | 'custom';

export interface EnginePreset {
  id: EnginePresetId;
  name: string;
  shortName: string;
  description: string;
  scriptFile?: string;
  sizeLabel?: string;
  requiresSharedArrayBuffer?: boolean;
  defaultHashMb?: number;
}

export const ENGINE_PRESETS: EnginePreset[] = [
  {
    id: 'sf19-lite-single',
    name: 'Stockfish 19 Lite (WASM)',
    shortName: 'SF 19 Lite',
    description: 'Fast load (~1.8 MB), single-threaded WASM. Ideal for GitHub Pages & mobile.',
    scriptFile: 'stockfish/stockfish-19-lite-single.js',
    sizeLabel: '1.8 MB',
    defaultHashMb: 32,
  },
  {
    id: 'sf19-full-single',
    name: 'Stockfish 19 Full NNUE (WASM)',
    shortName: 'SF 19 Full',
    description: 'Maximum strength full NNUE network (~99 MB download, single-threaded WASM).',
    scriptFile: 'stockfish/stockfish-19-single.js',
    sizeLabel: '99 MB',
    defaultHashMb: 64,
  },
  {
    id: 'sf19-asm',
    name: 'Stockfish 19 ASM.js (No WASM)',
    shortName: 'SF 19 ASM',
    description: 'Pure JavaScript fallback (~3.1 MB) for browsers with WASM disabled.',
    scriptFile: 'stockfish/stockfish-19-asm.js',
    sizeLabel: '3.1 MB',
    defaultHashMb: 32,
  },
  {
    id: 'sf19-lite-mt',
    name: 'Stockfish 19 Lite (Multi-Thread)',
    shortName: 'SF 19 Multi',
    description: 'Multi-threaded WASM (requires COOP/COEP headers / SharedArrayBuffer).',
    scriptFile: 'stockfish/stockfish-19-lite.js',
    sizeLabel: '1.7 MB',
    requiresSharedArrayBuffer: true,
    defaultHashMb: 64,
  },
  {
    id: 'custom',
    name: 'Custom UCI Engine (Worker URL)',
    shortName: 'Custom UCI',
    description: 'Load any external UCI-compatible Web Worker script URL.',
    defaultHashMb: 32,
  },
];

export function isSharedArrayBufferSupported(): boolean {
  return (
    typeof SharedArrayBuffer !== 'undefined' &&
    typeof self !== 'undefined' &&
    Boolean((self as unknown as { crossOriginIsolated?: boolean }).crossOriginIsolated)
  );
}

interface AnalyzeOptions {
  depth: number;
  multiPV?: number;
  onUpdate?: (lines: EngineLine[]) => void;
}

export interface EngineConfig {
  presetId: EnginePresetId;
  customUrl?: string;
  /** Optional base URL where `stockfish/*.js` assets are hosted (defaults to Vite BASE_URL or './'). */
  baseUrl?: string;
}

function getDefaultBaseUrl(): string {
  try {
    const meta = import.meta as unknown as { env?: { BASE_URL?: string } };
    return meta?.env?.BASE_URL || './';
  } catch {
    return './';
  }
}

/**
 * Wraps a UCI Web Worker (Stockfish WASM/ASM.js or any custom UCI worker).
 */
export class StockfishEngine {
  private worker: Worker | null = null;
  private readyPromise: Promise<void> | null = null;
  private currentMultiPV = 1;
  private config: EngineConfig;
  private reportedName = 'Stockfish 19';
  private activeSearch: {
    id: number;
    fen: string;
    turn: 'w' | 'b';
    lines: Map<number, EngineLine>;
    onUpdate?: (lines: EngineLine[]) => void;
    resolve: (lines: EngineLine[]) => void;
    reject: (err: Error) => void;
  } | null = null;
  private searchCounter = 0;
  private readyResolver: (() => void) | null = null;
  private uciOkResolver: (() => void) | null = null;

  constructor(config: EngineConfig = { presetId: 'sf19-lite-single' }) {
    this.config = config;
  }

  public getReportedName(): string {
    return this.reportedName;
  }

  public async init(): Promise<void> {
    if (this.readyPromise) return this.readyPromise;

    this.readyPromise = new Promise<void>((resolve, reject) => {
      try {
        const preset =
          ENGINE_PRESETS.find((p) => p.id === this.config.presetId) ??
          ENGINE_PRESETS[0];

        if (preset.requiresSharedArrayBuffer && !isSharedArrayBufferSupported()) {
          throw new Error(
            'Multi-threaded Stockfish requires Cross-Origin Isolation (COOP/COEP headers).'
          );
        }

        let workerUrl: string;
        if (this.config.presetId === 'custom') {
          if (!this.config.customUrl?.trim()) {
            throw new Error('Custom UCI engine URL is empty.');
          }
          workerUrl = this.config.customUrl.trim();
        } else {
          const baseUrl = this.config.baseUrl ?? getDefaultBaseUrl();
          const prefix = baseUrl.endsWith('/') ? baseUrl : baseUrl + '/';
          workerUrl = `${prefix}${preset.scriptFile}`;
        }

        this.worker = new Worker(workerUrl);

        this.worker.onmessage = (event: MessageEvent<string>) => {
          const line = typeof event.data === 'string' ? event.data.trim() : '';
          if (line) {
            this.handleMessage(line);
          }
        };

        this.worker.onerror = (err) => {
          const error = new Error(
            `Engine worker error: ${err.message || 'Failed to load engine script'}`
          );
          if (this.activeSearch) {
            this.activeSearch.reject(error);
            this.activeSearch = null;
          }
          reject(error);
        };

        this.uciOkResolver = () => {
          const hashMb = preset.defaultHashMb ?? 32;
          this.send(`setoption name Hash value ${hashMb}`);
          if (preset.requiresSharedArrayBuffer && typeof navigator !== 'undefined') {
            const threads = Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 2) - 1));
            this.send(`setoption name Threads value ${threads}`);
          }
          this.readyResolver = () => resolve();
          this.send('isready');
        };

        this.send('uci');
      } catch (err) {
        reject(err instanceof Error ? err : new Error(String(err)));
      }
    });

    return this.readyPromise;
  }

  private send(cmd: string): void {
    this.worker?.postMessage(cmd);
  }

  private handleMessage(line: string): void {
    if (line.startsWith('id name ')) {
      this.reportedName = line.slice('id name '.length).trim();
      return;
    }

    if (line === 'uciok') {
      this.uciOkResolver?.();
      this.uciOkResolver = null;
      return;
    }

    if (line === 'readyok') {
      this.readyResolver?.();
      this.readyResolver = null;
      return;
    }

    if (!this.activeSearch) return;

    if (line.startsWith('info ')) {
      const parsed = this.parseInfoLine(line, this.activeSearch.turn);
      if (parsed) {
        this.activeSearch.lines.set(parsed.multipv, parsed);
        const sorted = Array.from(this.activeSearch.lines.values()).sort(
          (a, b) => a.multipv - b.multipv
        );
        this.activeSearch.onUpdate?.(sorted);
      }
      return;
    }

    if (line.startsWith('bestmove ')) {
      const search = this.activeSearch;
      this.activeSearch = null;
      const sorted = Array.from(search.lines.values()).sort(
        (a, b) => a.multipv - b.multipv
      );
      search.resolve(sorted);
    }
  }

  private parseInfoLine(line: string, turn: 'w' | 'b'): EngineLine | null {
    if (!line.includes(' score ') || !line.includes(' pv ')) {
      return null;
    }

    const tokens = line.split(/\s+/);
    let depth = 0;
    let seldepth: number | undefined;
    let multipv = 1;
    let nodes: number | undefined;
    let nps: number | undefined;
    let scoreCp: number | undefined;
    let scoreMate: number | undefined;
    let pv: string[] = [];

    for (let i = 1; i < tokens.length; i++) {
      const tok = tokens[i];
      if (tok === 'depth' && tokens[i + 1]) {
        depth = parseInt(tokens[++i], 10);
      } else if (tok === 'seldepth' && tokens[i + 1]) {
        seldepth = parseInt(tokens[++i], 10);
      } else if (tok === 'multipv' && tokens[i + 1]) {
        multipv = parseInt(tokens[++i], 10);
      } else if (tok === 'nodes' && tokens[i + 1]) {
        nodes = parseInt(tokens[++i], 10);
      } else if (tok === 'nps' && tokens[i + 1]) {
        nps = parseInt(tokens[++i], 10);
      } else if (tok === 'score') {
        const kind = tokens[i + 1];
        const val = parseInt(tokens[i + 2], 10);
        const sign = turn === 'w' ? 1 : -1;
        if (kind === 'cp' && !Number.isNaN(val)) {
          scoreCp = val * sign;
          i += 2;
        } else if (kind === 'mate' && !Number.isNaN(val)) {
          scoreMate = val * sign;
          i += 2;
        }
      } else if (tok === 'pv') {
        pv = tokens.slice(i + 1);
        break;
      }
    }

    if (pv.length === 0 || (scoreCp === undefined && scoreMate === undefined)) {
      return null;
    }

    return {
      multipv,
      depth,
      seldepth,
      nodes,
      nps,
      scoreCp,
      scoreMate,
      pv,
    };
  }

  public async stop(): Promise<void> {
    if (!this.activeSearch) return;
    const prev = this.activeSearch;
    this.send('stop');
    await new Promise<void>((resolve) => {
      const origResolve = prev.resolve;
      prev.resolve = (lines) => {
        origResolve(lines);
        resolve();
      };
      setTimeout(() => {
        if (this.activeSearch === prev) {
          this.activeSearch = null;
          origResolve(
            Array.from(prev.lines.values()).sort((a, b) => a.multipv - b.multipv)
          );
        }
        resolve();
      }, 250);
    });
  }

  public async analyzePosition(
    fen: string,
    options: AnalyzeOptions
  ): Promise<EngineLine[]> {
    await this.init();
    await this.stop();

    const multiPV = options.multiPV ?? 1;
    if (multiPV !== this.currentMultiPV) {
      this.currentMultiPV = multiPV;
      this.send(`setoption name MultiPV value ${multiPV}`);
    }

    const turnPart = fen.split(' ')[1];
    const turn: 'w' | 'b' = turnPart === 'b' ? 'b' : 'w';
    const searchId = ++this.searchCounter;

    return new Promise<EngineLine[]>((resolve, reject) => {
      this.activeSearch = {
        id: searchId,
        fen,
        turn,
        lines: new Map(),
        onUpdate: options.onUpdate,
        resolve,
        reject,
      };
      this.send(`position fen ${fen}`);
      this.send(`go depth ${options.depth}`);
    });
  }

  public newGame(): void {
    this.send('ucinewgame');
  }

  public terminate(): void {
    this.worker?.terminate();
    this.worker = null;
    this.readyPromise = null;
    this.activeSearch = null;
  }
}

/**
 * Converts a UCI PV array into readable SAN moves starting from the given FEN.
 */
export function pvToSan(fen: string, pv: string[], maxMoves = 8): string[] {
  const chess = new Chess(fen);
  const sans: string[] = [];

  for (const uci of pv.slice(0, maxMoves)) {
    const from = uci.slice(0, 2);
    const to = uci.slice(2, 4);
    const promotion = uci.length > 4 ? uci[4] : undefined;
    try {
      const move = chess.move({ from, to, promotion });
      if (!move) break;
      sans.push(move.san);
    } catch {
      break;
    }
  }
  return sans;
}

/**
 * Formats an evaluation score (always from White's perspective) for display.
 */
export function formatEval(scoreCp?: number, scoreMate?: number): string {
  if (scoreMate !== undefined) {
    return scoreMate > 0 ? `+M${scoreMate}` : `-M${Math.abs(scoreMate)}`;
  }
  if (scoreCp !== undefined) {
    const pawns = scoreCp / 100;
    const sign = pawns > 0 ? '+' : '';
    return `${sign}${pawns.toFixed(2)}`;
  }
  return '0.00';
}
