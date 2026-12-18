import React from 'react';
import './print-impression.css';

export function PrinterMark() {
  return (
    <svg
      aria-hidden="true"
      className="bt-mark"
      viewBox="0 0 100 100"
      fill="none"
      stroke="currentColor"
      strokeWidth="0.85"
    >
      {[24, 29, 34, 39, 44].map((r) => (
        <rect
          key={r}
          x={50 - r * 0.75}
          y={50 - r * 0.75}
          width={r * 1.5}
          height={r * 1.5}
          rx={r * 0.08}
          transform={`rotate(${r + 12} 50 50)`}
          vectorEffect="non-scaling-stroke"
        />
      ))}
      <circle cx="50" cy="50" r="11" vectorEffect="non-scaling-stroke" />
      <path d="M50 42l4 8-4 8-4-8Z" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}
