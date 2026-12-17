import React, { useState } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
  faArrowUpRightFromSquare,
  faMagnifyingGlass,
  faSpinner,
  faUpload,
  faWandMagicSparkles,
  faXmark,
} from '@fortawesome/free-solid-svg-icons';
import type { ImportedGameSummary } from '../types/chess';
import {
  extractChessComGameId,
  fetchChessComUserGames,
  fetchLichessGameByUrl,
  fetchLichessUserGames,
} from '../utils/importers';

type ImportTab = 'chesscom' | 'lichess' | 'pgn' | 'fen';

interface ImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  onImportPgn: (pgn: string, source: 'chess.com' | 'lichess' | 'pgn') => void;
  onImportFen: (fen: string) => void;
}

const SAMPLE_PGN = `[Event "Paris Opera House"]
[Site "Paris FRA"]
[Date "1858.11.02"]
[White "Paul Morphy"]
[Black "Duke Karl / Count Isouard"]
[Result "1-0"]

1. e4 e5 2. Nf3 d6 3. d4 Bg4 4. dxe5 Bxf3 5. Qxf3 dxe5 6. Bc4 Nf6 7. Qb3 Qe7
8. Nc3 c6 9. Bg5 b5 10. Nxb5 cxb5 11. Bxb5+ Nbd7 12. O-O-O Rd8 13. Rxd7 Rxd7
14. Rd1 Qe6 15. Bxd7+ Nxd7 16. Qb8+ Nxb8 17. Rd8# 1-0`;

export const ImportModal: React.FC<ImportModalProps> = ({
  isOpen,
  onClose,
  onImportPgn,
  onImportFen,
}) => {
  const [tab, setTab] = useState<ImportTab>('chesscom');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Chess.com state
  const [chessComUser, setChessComUser] = useState('');
  const [chessComUrlFilter, setChessComUrlFilter] = useState('');
  const [chessComGames, setChessComGames] = useState<ImportedGameSummary[]>([]);

  // Lichess state
  const [lichessUrl, setLichessUrl] = useState('');
  const [lichessUser, setLichessUser] = useState('');
  const [lichessGames, setLichessGames] = useState<ImportedGameSummary[]>([]);

  // PGN & FEN state
  const [pgnText, setPgnText] = useState('');
  const [fenText, setFenText] = useState('');

  if (!isOpen) return null;

  const handleChessComSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const games = await fetchChessComUserGames(chessComUser, 30);
      const filterId = chessComUrlFilter ? extractChessComGameId(chessComUrlFilter) : null;
      if (filterId) {
        const match = games.find((g) => g.url?.includes(filterId));
        if (match) {
          onImportPgn(match.pgn, 'chess.com');
          onClose();
          return;
        }
        setError(`Game #${filterId} was not found in ${chessComUser}'s recent archives.`);
      }
      setChessComGames(games);
      if (games.length === 0) {
        setError('No games found for this user.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to fetch Chess.com games.');
    } finally {
      setLoading(false);
    }
  };

  const handleLichessUrlImport = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const pgn = await fetchLichessGameByUrl(lichessUrl);
      onImportPgn(pgn, 'lichess');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to fetch Lichess game.');
    } finally {
      setLoading(false);
    }
  };

  const handleLichessUserSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const games = await fetchLichessUserGames(lichessUser, 20);
      setLichessGames(games);
      if (games.length === 0) {
        setError('No games found for this user.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to fetch Lichess games.');
    } finally {
      setLoading(false);
    }
  };

  const handlePgnSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      onImportPgn(pgnText, 'pgn');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid PGN.');
    }
  };

  const handleFenSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      onImportFen(fenText);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid FEN.');
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setPgnText(reader.result);
      }
    };
    reader.readAsText(file);
  };

  const renderGameList = (games: ImportedGameSummary[]) => (
    <div className="mt-3 max-h-64 space-y-1.5 overflow-y-auto pr-1">
      {games.map((g) => (
        <button
          key={g.id}
          type="button"
          onClick={() => {
            onImportPgn(g.pgn, g.source);
            onClose();
          }}
          className="flex w-full items-center justify-between rounded-lg border border-zinc-800 bg-zinc-900/70 px-3 py-2 text-left transition hover:border-emerald-500/50 hover:bg-zinc-800/80"
        >
          <div className="min-w-0 flex-1 pr-3">
            <div className="flex items-center gap-1.5 truncate text-xs font-medium text-zinc-100">
              <span className="inline-block h-2.5 w-2.5 rounded-xs border border-zinc-500 bg-white" />
              <span className="truncate">{g.white}</span>
              {g.whiteElo && <span className="text-zinc-400">({g.whiteElo})</span>}
              <span className="text-zinc-500">vs</span>
              <span className="inline-block h-2.5 w-2.5 rounded-xs border border-zinc-500 bg-zinc-900" />
              <span className="truncate">{g.black}</span>
              {g.blackElo && <span className="text-zinc-400">({g.blackElo})</span>}
            </div>
            <div className="mt-0.5 flex items-center gap-2 text-[11px] text-zinc-400">
              {g.opening && <span className="truncate max-w-[220px]">{g.opening}</span>}
              {g.timeControl && <span>• {g.timeControl}</span>}
              {g.date && <span>• {g.date}</span>}
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <span className="rounded bg-zinc-800 px-2 py-0.5 text-xs font-semibold text-zinc-200">
              {g.result}
            </span>
          </div>
        </button>
      ))}
    </div>
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs">
      <div className="w-full max-w-xl rounded-2xl border border-zinc-800 bg-[#18191e] shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-zinc-800 px-5 py-3.5">
          <h2 className="text-base font-semibold text-zinc-100">Import Game or Position</h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-zinc-400 transition hover:bg-zinc-800 hover:text-zinc-100"
          >
            <FontAwesomeIcon icon={faXmark} className="h-4 w-4" />
          </button>
        </div>

        {/* Tabs */}
        <div className="grid grid-cols-4 gap-1 border-b border-zinc-800 bg-zinc-900/50 p-1.5">
          {(
            [
              { id: 'chesscom', label: 'Chess.com' },
              { id: 'lichess', label: 'Lichess' },
              { id: 'pgn', label: 'PGN' },
              { id: 'fen', label: 'FEN' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                setTab(t.id);
                setError(null);
              }}
              className={`rounded-lg py-1.5 text-xs font-semibold transition ${
                tab === t.id
                  ? 'bg-emerald-600 text-white shadow'
                  : 'text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Content */}
        <div className="p-5">
          {error && (
            <div className="mb-3 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
              {error}
            </div>
          )}

          {tab === 'chesscom' && (
            <div>
              <form onSubmit={handleChessComSearch} className="space-y-2.5">
                <div>
                  <label className="mb-1 block text-xs font-medium text-zinc-400">
                    Chess.com Username
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={chessComUser}
                      onChange={(e) => setChessComUser(e.target.value)}
                      placeholder="e.g. Hikaru, MagnusCarlsen"
                      className="flex-1 rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm text-zinc-100 placeholder-zinc-500 focus:border-emerald-500 focus:outline-none"
                    />
                    <button
                      type="submit"
                      disabled={loading || !chessComUser.trim()}
                      className="flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-emerald-500 disabled:opacity-50"
                    >
                      {loading ? (
                        <FontAwesomeIcon icon={faSpinner} spin className="h-3.5 w-3.5" />
                      ) : (
                        <FontAwesomeIcon icon={faMagnifyingGlass} className="h-3.5 w-3.5" />
                      )}
                      Fetch
                    </button>
                  </div>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-zinc-500">
                    Optional: Chess.com Game URL (to auto-open that game from user&apos;s archive)
                  </label>
                  <input
                    type="text"
                    value={chessComUrlFilter}
                    onChange={(e) => setChessComUrlFilter(e.target.value)}
                    placeholder="https://www.chess.com/game/live/..."
                    className="w-full rounded-lg border border-zinc-800 bg-zinc-900/70 px-3 py-1.5 text-xs text-zinc-200 placeholder-zinc-600 focus:border-emerald-500 focus:outline-none"
                  />
                </div>
              </form>
              {chessComGames.length > 0 && renderGameList(chessComGames)}
            </div>
          )}

          {tab === 'lichess' && (
            <div className="space-y-4">
              <form onSubmit={handleLichessUrlImport}>
                <label className="mb-1 block text-xs font-medium text-zinc-400">
                  Lichess Game URL or ID
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={lichessUrl}
                    onChange={(e) => setLichessUrl(e.target.value)}
                    placeholder="https://lichess.org/abcdefgh"
                    className="flex-1 rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm text-zinc-100 placeholder-zinc-500 focus:border-emerald-500 focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={loading || !lichessUrl.trim()}
                    className="flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-emerald-500 disabled:opacity-50"
                  >
                    {loading ? (
                      <FontAwesomeIcon icon={faSpinner} spin className="h-3.5 w-3.5" />
                    ) : (
                      <FontAwesomeIcon icon={faArrowUpRightFromSquare} className="h-3.5 w-3.5" />
                    )}
                    Load
                  </button>
                </div>
              </form>

              <div className="border-t border-zinc-800 pt-3">
                <form onSubmit={handleLichessUserSearch}>
                  <label className="mb-1 block text-xs font-medium text-zinc-400">
                    Or Browse by Lichess Username
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={lichessUser}
                      onChange={(e) => setLichessUser(e.target.value)}
                      placeholder="e.g. DrNykterstein"
                      className="flex-1 rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm text-zinc-100 placeholder-zinc-500 focus:border-emerald-500 focus:outline-none"
                    />
                    <button
                      type="submit"
                      disabled={loading || !lichessUser.trim()}
                      className="flex items-center gap-1.5 rounded-lg bg-zinc-700 px-4 py-2 text-xs font-semibold text-zinc-100 transition hover:bg-zinc-600 disabled:opacity-50"
                    >
                      {loading ? (
                        <FontAwesomeIcon icon={faSpinner} spin className="h-3.5 w-3.5" />
                      ) : (
                        <FontAwesomeIcon icon={faMagnifyingGlass} className="h-3.5 w-3.5" />
                      )}
                      Search
                    </button>
                  </div>
                </form>
                {lichessGames.length > 0 && renderGameList(lichessGames)}
              </div>
            </div>
          )}

          {tab === 'pgn' && (
            <form onSubmit={handlePgnSubmit} className="space-y-3">
              <div className="flex items-center justify-between">
                <label className="text-xs font-medium text-zinc-400">Paste PGN</label>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setPgnText(SAMPLE_PGN)}
                    className="flex items-center gap-1 rounded border border-zinc-700 px-2 py-1 text-[11px] text-zinc-300 hover:bg-zinc-800"
                  >
                    <FontAwesomeIcon icon={faWandMagicSparkles} className="h-3 w-3 text-amber-400" />
                    Load Opera Game
                  </button>
                  <label className="flex cursor-pointer items-center gap-1 rounded border border-zinc-700 px-2 py-1 text-[11px] text-zinc-300 hover:bg-zinc-800">
                    <FontAwesomeIcon icon={faUpload} className="h-3 w-3" />
                    Upload .pgn
                    <input
                      type="file"
                      accept=".pgn,.txt"
                      onChange={handleFileUpload}
                      className="hidden"
                    />
                  </label>
                </div>
              </div>
              <textarea
                rows={7}
                value={pgnText}
                onChange={(e) => setPgnText(e.target.value)}
                placeholder='[Event "..."]&#10;1. e4 e5 2. Nf3 Nc6 ...'
                className="w-full rounded-lg border border-zinc-700 bg-zinc-900 p-3 font-mono text-xs text-zinc-100 placeholder-zinc-600 focus:border-emerald-500 focus:outline-none"
              />
              <button
                type="submit"
                disabled={!pgnText.trim()}
                className="w-full rounded-lg bg-emerald-600 py-2 text-xs font-semibold text-white transition hover:bg-emerald-500 disabled:opacity-50"
              >
                Analyze PGN
              </button>
            </form>
          )}

          {tab === 'fen' && (
            <form onSubmit={handleFenSubmit} className="space-y-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-zinc-400">
                  FEN String
                </label>
                <input
                  type="text"
                  value={fenText}
                  onChange={(e) => setFenText(e.target.value)}
                  placeholder="rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1"
                  className="w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 font-mono text-xs text-zinc-100 placeholder-zinc-600 focus:border-emerald-500 focus:outline-none"
                />
              </div>
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    setFenText(
                      'r1bqk2r/pppp1ppp/2n2n2/2b1p3/2B1P3/2NP1N2/PPP2PPP/R1BQK2R w KQkq - 4 5'
                    )
                  }
                  className="rounded border border-zinc-700 px-2 py-1 text-[11px] text-zinc-300 hover:bg-zinc-800"
                >
                  Italian Game
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setFenText('4k3/8/8/8/8/8/4P3/4K3 w - - 0 1')
                  }
                  className="rounded border border-zinc-700 px-2 py-1 text-[11px] text-zinc-300 hover:bg-zinc-800"
                >
                  K+P vs K Endgame
                </button>
              </div>
              <button
                type="submit"
                disabled={!fenText.trim()}
                className="w-full rounded-lg bg-emerald-600 py-2 text-xs font-semibold text-white transition hover:bg-emerald-500 disabled:opacity-50"
              >
                Load Position
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
