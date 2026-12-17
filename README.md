# Chess Analyzer

A 100% client-side chess game analyzer powered by **Stockfish 19 WASM**, designed to run directly on **GitHub Pages** with zero backend required.

## Features

- **Client-Side Stockfish Engine**: Runs in a Web Worker with selectable engine builds:
  - **Stockfish 19 Lite (WASM, ~1.8 MB)** — fast default for GitHub Pages and mobile
  - **Stockfish 19 Full NNUE (WASM, ~99 MB)** — full neural network for maximum strength
  - **Stockfish 19 ASM.js (~3.1 MB)** — pure JavaScript fallback when WASM is unavailable
  - **Stockfish 19 Lite (Multi-Thread)** — enabled when Cross-Origin Isolation (`SharedArrayBuffer`) is present
  - **Custom UCI Engine** — load any external UCI-compatible Web Worker URL
- **Game & Position Imports**:
  - **Chess.com**: Browse recent games by username (with optional game URL matching)
  - **Lichess**: Load directly from a game URL/ID or browse recent games by username
  - **PGN & FEN**: Paste PGN/FEN or upload `.pgn` files
- **Full Game Review & Accuracy**:
  - Evaluates every position in a game, computes White & Black accuracy percentages, and renders a clickable evaluation graph
  - Built-in ECO opening book for opening detection and Book move classification
- **Interactive Board & Audio**:
  - Drag-and-drop and click-to-move, promotion picker, best-move arrows (shown after full search depth completes), and keyboard navigation (`←`, `→`, `Home`, `End`, `f` to flip)
  - CC0 sound effects for moves, captures, checks, checkmates, blunders, and brilliant moves

## Move Classifications

| Icon | Classification | Criteria |
| :---: | :--- | :--- |
| <img src="public/move-classification/checkmate.svg" width="24" height="24" alt="Checkmate" /> | **Checkmate** | Move that delivers immediate checkmate (`#`). |
| <img src="public/move-classification/draw.svg" width="24" height="24" alt="Stalemate / Draw" /> | **Stalemate / Draw** | Move that results in stalemate or draw (insufficient material, threefold repetition, or 50-move rule). |
| <img src="public/move-classification/brilliant.svg" width="24" height="24" alt="Brilliant" /> | **Brilliant** | Best or great move (`winLoss ≤ 2%`) that makes a true legal material sacrifice (direct or en prise) while maintaining a good position (`win% ≥ 50%`) and not already crushing (`win% < 88%`). |
| <img src="public/move-classification/best.svg" width="24" height="24" alt="Best" /> | **Best** | Matches Stockfish's top recommended move (`uci === bestMoveUci`). |
| <img src="public/move-classification/excellent.svg" width="24" height="24" alt="Excellent" /> | **Excellent** | Very strong move within `≤ 2%` win-probability loss of the best move. |
| <img src="public/move-classification/good.svg" width="24" height="24" alt="Good" /> | **Good** | Solid move with `2% < winLoss ≤ 5%`. |
| <img src="public/move-classification/book.svg" width="24" height="24" alt="Book" /> | **Book** | Standard opening theory move found in the built-in ECO opening book. |
| <img src="public/move-classification/tricky.svg" width="24" height="24" alt="Tricky" /> | **Tricky** | Move between Good and Inaccuracy (`2% < winLoss ≤ 10%`) that sacrifices material or creates a concrete material threat (attacking an undefended or higher-value non-pawn piece; normal checks do not count). |
| <img src="public/move-classification/inaccuracy.svg" width="24" height="24" alt="Inaccuracy" /> | **Inaccuracy** | Minor slip with `5% < winLoss ≤ 10%` (without creating a tricky threat/sacrifice). |
| <img src="public/move-classification/mistake.svg" width="24" height="24" alt="Mistake" /> | **Mistake** | Significant error (`10% < winLoss ≤ 28%`), missing a forced checkmate while remaining ahead (`win% ≥ 50%`), or missing a free capture (`≥ 2` pawns). |
| <img src="public/move-classification/blunder.svg" width="24" height="24" alt="Blunder" /> | **Blunder** | Severe error (`winLoss > 28%`) or missing a forced checkmate and losing the advantage (`win% < 50%`). |
| <img src="public/move-classification/forced.svg" width="24" height="24" alt="Forced" /> | **Forced** | Only legal move available in the position. |

## Credits & Licenses

- **Code**: [MIT License](LICENSE)
- **Engine**: [Stockfish](https://stockfishchess.org/) (GPLv3 via `stockfish` npm package)
- **Sound Effects**: "Walnut" sound set from [flawchess](https://github.com/flawchess/flawchess/tree/main/frontend/public/sound) (CC0 1.0 Public Domain)
