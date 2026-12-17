import { copyFileSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const rootDir = join(__dirname, '..');
const srcDir = join(rootDir, 'node_modules', 'stockfish', 'bin');
const destDir = join(rootDir, 'public', 'stockfish');

const FILES = [
  'stockfish-19-lite-single.js',
  'stockfish-19-lite-single.wasm',
  'stockfish-19-single.js',
  'stockfish-19-single.wasm',
  'stockfish-19-asm.js',
  'stockfish-19-lite.js',
  'stockfish-19-lite.wasm',
];

if (!existsSync(srcDir)) {
  console.warn('[copy-stockfish] node_modules/stockfish/bin not found; skipping.');
  process.exit(0);
}

mkdirSync(destDir, { recursive: true });

for (const file of FILES) {
  const src = join(srcDir, file);
  const dest = join(destDir, file);
  if (existsSync(src)) {
    copyFileSync(src, dest);
  }
}

console.log(`[copy-stockfish] Copied ${FILES.length} Stockfish files to public/stockfish/`);
