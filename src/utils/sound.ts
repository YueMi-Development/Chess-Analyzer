export type SoundType =
  | 'move'
  | 'capture'
  | 'check'
  | 'mate'
  | 'castle'
  | 'blunder'
  | 'brilliant';

const baseUrl = import.meta.env.BASE_URL || './';
const soundBase = `${baseUrl.endsWith('/') ? baseUrl : baseUrl + '/'}sounds`;

const SOUND_CONFIG: Record<SoundType, { url: string; volume: number }> = {
  move: { url: `${soundBase}/move.mp3`, volume: 1.0 },
  capture: { url: `${soundBase}/capture.mp3`, volume: 1.0 },
  check: { url: `${soundBase}/check.mp3`, volume: 1.0 },
  mate: { url: `${soundBase}/mate.mp3`, volume: 0.75 },
  castle: { url: `${soundBase}/move.mp3`, volume: 1.0 },
  blunder: { url: `${soundBase}/blunder.mp3`, volume: 0.7 },
  brilliant: { url: `${soundBase}/brilliant.mp3`, volume: 0.7 },
};

const audioCache = new Map<string, HTMLAudioElement>();

function getAudio(url: string, volume: number): HTMLAudioElement | null {
  if (typeof Audio === 'undefined') return null;
  let audio = audioCache.get(url);
  if (!audio) {
    audio = new Audio(url);
    audio.preload = 'auto';
    audioCache.set(url, audio);
  }
  audio.volume = volume;
  return audio;
}

export function playMoveSound(type: SoundType = 'move'): void {
  try {
    const { url, volume } = SOUND_CONFIG[type];
    const audio = getAudio(url, volume);
    if (!audio) return;
    audio.currentTime = 0;
    void audio.play().catch(() => {
      // Ignore autoplay restrictions before first user interaction
    });
  } catch {
    // Ignore audio errors
  }
}
