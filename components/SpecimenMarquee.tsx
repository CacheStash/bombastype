import React, { useEffect, useRef, useState } from 'react';

interface SpecimenMarqueeProps {
  text: string;
  className?: string;
  style?: React.CSSProperties;
  isFontReady?: boolean;
  speedPxPerSec?: number;
}

/**
 * Displays a single-line font specimen strip.
 * Only activates a seamless horizontal marquee loop when the rendered glyph string
 * overflows its container width; pauses smoothly while hovering that specific strip.
 */
export const SpecimenMarquee: React.FC<SpecimenMarqueeProps> = ({
  text,
  className = '',
  style,
  isFontReady = false,
  speedPxPerSec = 38
}) => {
  const wrapRef = useRef<HTMLDivElement>(null);
  const measureRef = useRef<HTMLSpanElement>(null);
  const [overflowState, setOverflowState] = useState<{ overflows: boolean; duration: number }>({
    overflows: false,
    duration: 16
  });

  useEffect(() => {
    const measure = () => {
      const wrap = wrapRef.current;
      const sample = measureRef.current;
      if (!wrap || !sample) return;
      const containerW = wrap.clientWidth;
      const contentW = sample.scrollWidth;
      if (containerW > 0 && contentW > containerW + 2) {
        // Account for the 2.5rem (40px) spacer between looped copies
        const loopDistance = contentW + 40;
        const duration = Math.max(8, Math.round((loopDistance / speedPxPerSec) * 10) / 10);
        setOverflowState((prev) =>
          prev.overflows && Math.abs(prev.duration - duration) < 0.2
            ? prev
            : { overflows: true, duration }
        );
      } else {
        setOverflowState((prev) => (prev.overflows ? { overflows: false, duration: 16 } : prev));
      }
    };

    // Measure immediately and once more on next frame after FontFace paint
    measure();
    const raf = requestAnimationFrame(measure);

    const wrap = wrapRef.current;
    let ro: ResizeObserver | null = null;
    if (wrap && typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(measure);
      ro.observe(wrap);
    }

    return () => {
      cancelAnimationFrame(raf);
      if (ro) ro.disconnect();
    };
  }, [text, isFontReady, speedPxPerSec]);

  return (
    <div
      ref={wrapRef}
      className={`specimen-marquee-wrap relative w-full overflow-hidden whitespace-nowrap ${
        overflowState.overflows ? 'text-left' : 'text-center'
      }`}
    >
      {/* Hidden single-copy probe for accurate width measurement */}
      <span
        ref={measureRef}
        aria-hidden="true"
        className={`pointer-events-none invisible absolute left-0 top-0 whitespace-nowrap ${className}`}
        style={style}
      >
        {text}
      </span>

      {overflowState.overflows ? (
        <div
          className="specimen-marquee-track"
          style={{ ['--marquee-duration' as any]: `${overflowState.duration}s` }}
        >
          <span className={`inline-block whitespace-nowrap pr-10 ${className}`} style={style}>
            {text}
          </span>
          <span
            aria-hidden="true"
            className={`inline-block whitespace-nowrap pr-10 ${className}`}
            style={style}
          >
            {text}
          </span>
        </div>
      ) : (
        <span className={`inline-block whitespace-nowrap ${className}`} style={style}>
          {text}
        </span>
      )}
    </div>
  );
};
