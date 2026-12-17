import React from 'react';
import { evalToBarPercent } from '../utils/evaluation';

interface EvalBarProps {
  scoreCp?: number;
  scoreMate?: number;
  orientation?: 'white' | 'black';
}

export const EvalBar: React.FC<EvalBarProps> = ({
  scoreCp,
  scoreMate,
  orientation = 'white',
}) => {
  const whitePercent = evalToBarPercent(scoreCp, scoreMate);
  const isWhiteAdvantage =
    scoreMate !== undefined ? scoreMate > 0 : (scoreCp ?? 0) >= 0;

  let label = '0.0';
  if (scoreMate !== undefined) {
    label = `M${Math.abs(scoreMate)}`;
  } else if (scoreCp !== undefined) {
    label = (Math.abs(scoreCp) / 100).toFixed(1);
  }

  // When orientation is white, White is at the bottom (whitePercent fills from bottom).
  // When orientation is black, White is at the top (whitePercent fills from top).
  const whiteAtBottom = orientation === 'white';

  return (
    <div
      className="relative flex h-full w-7 shrink-0 flex-col overflow-hidden rounded-md border border-zinc-700/80 bg-[#262522] shadow-inner select-none"
      title={`Evaluation: ${scoreMate !== undefined ? (scoreMate > 0 ? '+' : '-') + 'M' + Math.abs(scoreMate) : ((scoreCp ?? 0) / 100).toFixed(2)}`}
    >
      <div
        className="absolute inset-x-0 bg-[#f0f0f0] transition-all duration-300 ease-out"
        style={{
          height: `${whitePercent}%`,
          bottom: whiteAtBottom ? 0 : 'auto',
          top: whiteAtBottom ? 'auto' : 0,
        }}
      />

      {/* Score label */}
      <span
        className={`relative z-10 w-full text-center text-[10px] font-bold tracking-tight ${
          isWhiteAdvantage
            ? whiteAtBottom
              ? 'mt-auto mb-1 text-zinc-900'
              : 'mt-1 text-zinc-900'
            : whiteAtBottom
              ? 'mt-1 text-zinc-100'
              : 'mt-auto mb-1 text-zinc-100'
        }`}
      >
        {label}
      </span>
    </div>
  );
};
