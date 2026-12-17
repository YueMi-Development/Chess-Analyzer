import type { ImportedGameSummary } from '../types/chess';

const LICHESS_GAME_RE = /lichess\.org\/([a-zA-Z0-9]{8})(?:[a-zA-Z0-9]{4})?(?:\/(?:white|black))?/i;
const CHESSCOM_GAME_RE = /chess\.com\/(?:analysis\/)?game\/(?:live|daily)\/(\d+)/i;

export function extractLichessGameId(input: string): string | null {
  const trimmed = input.trim();
  const match = trimmed.match(LICHESS_GAME_RE);
  if (match) return match[1];
  if (/^[a-zA-Z0-9]{8}$/.test(trimmed)) return trimmed;
  return null;
}

export function extractChessComGameId(input: string): string | null {
  const match = input.trim().match(CHESSCOM_GAME_RE);
  return match ? match[1] : null;
}

export async function fetchLichessGameByUrl(urlOrId: string): Promise<string> {
  const gameId = extractLichessGameId(urlOrId);
  if (!gameId) {
    throw new Error('Invalid Lichess game URL or 8-character game ID.');
  }

  const res = await fetch(
    `https://lichess.org/game/export/${gameId}?clocks=false&evals=false&opening=true`,
    {
      headers: {
        Accept: 'application/x-chess-pgn',
      },
    }
  );

  if (!res.ok) {
    if (res.status === 404) {
      throw new Error(`Lichess game "${gameId}" not found.`);
    }
    throw new Error(`Lichess API error (${res.status}).`);
  }

  return res.text();
}

interface LichessNdjsonGame {
  id: string;
  rated?: boolean;
  speed?: string;
  perf?: string;
  createdAt?: number;
  status?: string;
  winner?: 'white' | 'black';
  pgn?: string;
  opening?: { name?: string; eco?: string };
  clock?: { initial?: number; increment?: number };
  players?: {
    white?: { user?: { name?: string }; rating?: number };
    black?: { user?: { name?: string }; rating?: number };
  };
}

export async function fetchLichessUserGames(
  username: string,
  max = 20
): Promise<ImportedGameSummary[]> {
  const cleanUser = username.trim();
  if (!cleanUser) throw new Error('Enter a Lichess username.');

  const res = await fetch(
    `https://lichess.org/api/games/user/${encodeURIComponent(cleanUser)}?max=${max}&pgnInJson=true&opening=true&clocks=false`,
    {
      headers: {
        Accept: 'application/x-ndjson',
      },
    }
  );

  if (!res.ok) {
    if (res.status === 404) {
      throw new Error(`Lichess user "${cleanUser}" not found.`);
    }
    throw new Error(`Lichess API error (${res.status}).`);
  }

  const text = await res.text();
  const lines = text
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  const games: ImportedGameSummary[] = [];

  for (const line of lines) {
    try {
      const g = JSON.parse(line) as LichessNdjsonGame;
      if (!g.pgn) continue;

      const white = g.players?.white?.user?.name || 'Anonymous';
      const black = g.players?.black?.user?.name || 'Anonymous';
      const result =
        g.winner === 'white' ? '1-0' : g.winner === 'black' ? '0-1' : '1/2-1/2';
      const date = g.createdAt
        ? new Date(g.createdAt).toISOString().slice(0, 10)
        : undefined;
      const timeControl = g.clock
        ? `${Math.floor((g.clock.initial ?? 0) / 60)}+${g.clock.increment ?? 0}`
        : g.speed;

      games.push({
        id: g.id,
        white,
        black,
        whiteElo: g.players?.white?.rating?.toString(),
        blackElo: g.players?.black?.rating?.toString(),
        result,
        date,
        timeControl,
        opening: g.opening?.name,
        pgn: g.pgn,
        url: `https://lichess.org/${g.id}`,
        source: 'lichess',
      });
    } catch {
      // Skip malformed NDJSON line
    }
  }

  return games;
}

interface ChessComArchiveGame {
  url: string;
  pgn?: string;
  time_control?: string;
  time_class?: string;
  end_time?: number;
  white: { username: string; rating: number; result: string };
  black: { username: string; rating: number; result: string };
}

function mapChessComResult(whiteRes: string, blackRes: string): string {
  if (whiteRes === 'win') return '1-0';
  if (blackRes === 'win') return '0-1';
  return '1/2-1/2';
}

function extractPgnHeader(pgn: string, key: string): string | undefined {
  const re = new RegExp(`\\[${key}\\s+"([^"]*)"\\]`);
  const match = pgn.match(re);
  return match ? match[1] : undefined;
}

export async function fetchChessComUserGames(
  username: string,
  maxGames = 25
): Promise<ImportedGameSummary[]> {
  const cleanUser = username.trim().toLowerCase();
  if (!cleanUser) throw new Error('Enter a Chess.com username.');

  const archivesRes = await fetch(
    `https://api.chess.com/pub/player/${encodeURIComponent(cleanUser)}/games/archives`
  );

  if (!archivesRes.ok) {
    if (archivesRes.status === 404) {
      throw new Error(`Chess.com user "${username.trim()}" not found.`);
    }
    throw new Error(`Chess.com API error (${archivesRes.status}).`);
  }

  const archivesData = (await archivesRes.json()) as { archives?: string[] };
  const archives = archivesData.archives ?? [];
  if (archives.length === 0) {
    return [];
  }

  const collected: ImportedGameSummary[] = [];

  // Iterate from newest archive backwards until we have enough games
  for (let i = archives.length - 1; i >= 0 && collected.length < maxGames; i--) {
    const monthRes = await fetch(archives[i]);
    if (!monthRes.ok) continue;

    const monthData = (await monthRes.json()) as { games?: ChessComArchiveGame[] };
    const monthGames = (monthData.games ?? []).slice().reverse();

    for (const g of monthGames) {
      if (!g.pgn) continue;
      const ecoUrl = extractPgnHeader(g.pgn, 'ECOUrl');
      const openingFromEco = ecoUrl
        ? ecoUrl.split('/').pop()?.replace(/-/g, ' ')
        : extractPgnHeader(g.pgn, 'ECO');

      const date = g.end_time
        ? new Date(g.end_time * 1000).toISOString().slice(0, 10)
        : undefined;

      collected.push({
        id: g.url,
        white: g.white.username,
        black: g.black.username,
        whiteElo: g.white.rating?.toString(),
        blackElo: g.black.rating?.toString(),
        result: mapChessComResult(g.white.result, g.black.result),
        date,
        timeControl: g.time_class || g.time_control,
        opening: openingFromEco,
        pgn: g.pgn,
        url: g.url,
        source: 'chess.com',
      });

      if (collected.length >= maxGames) break;
    }
  }

  return collected;
}
