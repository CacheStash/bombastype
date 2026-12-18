import React from 'react';
import './print-impression.css';

// Small repeatable tiles. Avoid running turbulence filters on each frame.
function texture(paper: boolean) {
  let seed = 818;
  const next = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  let path = '';
  for (let i = 0; i < 680; i++) {
    const x = Math.floor(next() * 160),
      y = Math.floor(next() * 160);
    path +=
      'M' + x + ' ' + y + 'l' + (paper ? (1 + next() * 5).toFixed(1) : '1') + ' ' + (paper ? '.5' : '1');
  }
  const svg =
    '<svg xmlns="http://www.w3.org/2000/svg" width="160" height="160">' +
    (paper ? '' : '<rect width="160" height="160" fill="white"/>') +
    '<path stroke="' +
    (paper ? '#614829' : 'black') +
    '" stroke-opacity="' +
    (paper ? '.16' : '.82') +
    '" d="' +
    path +
    '"/></svg>';
  return 'url("data:image/svg+xml,' + encodeURIComponent(svg) + '")';
}
const paperTile = texture(true),
  inkTile = texture(false);
export function Impression({ children }: { children: React.ReactNode }) {
  return (
    <div
      className="bt-impression"
      style={{ '--bt-paper': paperTile, '--bt-ink': inkTile } as React.CSSProperties}
      onPointerMove={(e) => {
        if (e.pointerType !== 'mouse' || matchMedia('(prefers-reduced-motion:reduce)').matches) return;
        const r = e.currentTarget.getBoundingClientRect();
        e.currentTarget.style.setProperty('--press-x', e.clientX - r.left + 'px');
        e.currentTarget.style.setProperty('--press-y', e.clientY - r.top + 'px');
      }}
      onPointerLeave={(e) => e.currentTarget.style.setProperty('--press-x', '-300px')}
    >
      {children}
    </div>
  );
}

export function printSeed(id: string) {
  let seed = 29;
  for (const c of String(id)) seed = (Math.imul(seed, 31) + c.charCodeAt(0)) >>> 0;
  return seed;
}
export function PrinterMark({ id }: { id: string }) {
  const seed = printSeed(id);
  const lobes = 5 + (seed % 8);
  const variant = seed % 3;
  const rings =
    variant === 2
      ? Array.from({ length: 7 }, (_, j) => {
          const points = [];
          for (let i = 0; i <= 180; i++) {
            const t = (i * Math.PI) / 90;
            const r = 20 + j * 3.6 + 5 * Math.cos(t * lobes + j * 0.14);
            points.push((50 + r * Math.cos(t)).toFixed(1) + ',' + (50 + r * Math.sin(t)).toFixed(1));
          }
          return 'M' + points.join('L') + 'Z';
        })
      : null;
  return (
    <svg
      aria-hidden="true"
      className="bt-mark"
      viewBox="0 0 100 100"
      fill="none"
      stroke="currentColor"
      strokeWidth=".65"
    >
      {variant === 0 ? (
        <>
          {[24, 29, 34, 39, 44].map((r) => (
            <rect
              key={r}
              x={50 - r * 0.75}
              y={50 - r * 0.75}
              width={r * 1.5}
              height={r * 1.5}
              rx={r * 0.08}
              transform={'rotate(' + (r + (seed % 18)) + ' 50 50)'}
            />
          ))}
        </>
      ) : variant === 1 ? (
        <>
          {Array.from({ length: lobes * 2 }, (_, i) => (
            <ellipse
              key={i}
              cx="50"
              cy="24"
              rx="5"
              ry="19"
              transform={'rotate(' + (i * 180) / lobes + ' 50 50)'}
            />
          ))}
        </>
      ) : (
        <path d={rings!.join('')} />
      )}
      <circle cx="50" cy="50" r="11" />
      <path d="M50 42l4 8-4 8-4-8Z" />
    </svg>
  );
}
