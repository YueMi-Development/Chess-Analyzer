import React from 'react';
import type { AnalyzedMove } from '../types/chess';
import { cpToWinPercent } from '../utils/evaluation';

interface EvalGraphProps {
  moves: AnalyzedMove[];
  currentPly: number;
  onSelectPly: (ply: number) => void;
}

export const EvalGraph: React.FC<EvalGraphProps> = ({
  moves,
  currentPly,
  onSelectPly,
}) => {
  if (moves.length === 0) {
    return (
      <div className="flex h-20 items-center justify-center rounded-lg border border-zinc-800 bg-zinc-900/60 text-xs text-zinc-500">
        Load a game and run Full Game Review to see the evaluation graph
      </div>
    );
  }

  const width = 400;
  const height = 84;

  // Build points: ply 0 (50%) + each move's evalAfter
  const points = moves.map((m, idx) => {
    let winPct = 50;
    if (m.evalAfter?.mate !== undefined) {
      winPct = m.evalAfter.mate > 0 ? 98 : 2;
    } else if (m.evalAfter?.cp !== undefined) {
      winPct = cpToWinPercent(m.evalAfter.cp);
    }
    const x = moves.length === 1 ? width / 2 : (idx / (moves.length - 1)) * width;
    const y = height - (winPct / 100) * height;
    return { x, y, ply: m.ply, winPct, classification: m.classification };
  });

  const hasAnyEval = moves.some((m) => m.evalAfter !== undefined);

  const linePath = points
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
    .join(' ');

  const areaPath =
    points.length > 0
      ? `${linePath} L ${points[points.length - 1].x.toFixed(1)} ${height} L ${points[0].x.toFixed(1)} ${height} Z`
      : '';

  const activePoint = points.find((p) => p.ply === currentPly);

  return (
    <div className="relative overflow-hidden rounded-lg border border-zinc-800 bg-[#1a1b20] p-1.5">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="h-20 w-full cursor-pointer"
        preserveAspectRatio="none"
        onClick={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
          const targetIdx = Math.round(ratio * (moves.length - 1));
          const target = moves[targetIdx];
          if (target) onSelectPly(target.ply);
        }}
      >
        {/* 50% equality midline */}
        <line
          x1="0"
          y1={height / 2}
          x2={width}
          y2={height / 2}
          stroke="#3f3f46"
          strokeDasharray="3 3"
          strokeWidth="1"
        />

        {hasAnyEval && (
          <>
            <path d={areaPath} fill="rgba(244, 244, 245, 0.16)" />
            <path
              d={linePath}
              fill="none"
              stroke="#e4e4e7"
              strokeWidth="1.8"
              strokeLinejoin="round"
            />
          </>
        )}

        {/* Blunder / Mistake markers */}
        {points.map((p) => {
          if (p.classification === 'blunder') {
            return (
              <circle
                key={`b-${p.ply}`}
                cx={p.x}
                cy={p.y}
                r="3"
                fill="#fb7185"
              />
            );
          }
          if (p.classification === 'mistake') {
            return (
              <circle
                key={`m-${p.ply}`}
                cx={p.x}
                cy={p.y}
                r="2.5"
                fill="#fb923c"
              />
            );
          }
          return null;
        })}

        {/* Current ply indicator */}
        {activePoint && (
          <>
            <line
              x1={activePoint.x}
              y1="0"
              x2={activePoint.x}
              y2={height}
              stroke="#10b981"
              strokeWidth="1.5"
            />
            <circle
              cx={activePoint.x}
              cy={activePoint.y}
              r="3.5"
              fill="#10b981"
              stroke="#121316"
              strokeWidth="1.5"
            />
          </>
        )}
      </svg>
    </div>
  );
};
