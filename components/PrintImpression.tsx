import React from 'react';
import './print-impression.css';

const DIAMOND_RADII = [24, 29, 34, 39, 44];

export function PrinterMark() {
  return (
    <svg
      aria-hidden="true"
      className="bt-mark-svg"
      viewBox="0 0 320 340"
      preserveAspectRatio="xMaxYMid slice"
      fill="none"
      stroke="currentColor"
      strokeWidth="0.65"
    >
      <g className="bt-mark-cluster">
        {DIAMOND_RADII.map((r, idx) => (
          <g key={r} className={`bt-mark-layer bt-mark-layer-${idx}`}>
            <rect
              x={-r * 0.75}
              y={-r * 0.75}
              width={r * 1.5}
              height={r * 1.5}
              rx={r * 0.08}
              transform={`rotate(${r + 12})`}
              vectorEffect="non-scaling-stroke"
            />
          </g>
        ))}
        <g className="bt-mark-layer bt-mark-core">
          <circle cx="0" cy="0" r="11" vectorEffect="non-scaling-stroke" />
          <path d="M0 -8l4 8-4 8-4-8Z" vectorEffect="non-scaling-stroke" />
        </g>
      </g>
    </svg>
  );
}
