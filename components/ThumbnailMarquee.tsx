import React, { useEffect, useRef, useState } from 'react';

interface ThumbnailMarqueeProps {
  images: string[];
  alt: string;
  isHovered: boolean;
  resolveUrl?: (img: string) => string | null;
}

const defaultResolveUrl = (filename: string) => {
  if (!filename) return null;
  if (filename.startsWith('http') || filename.startsWith('/')) return filename;
  return `/api/images/${filename}`;
};

/**
 * Thumbnail preview container with hover-activated seamless vertical marquee:
 * - On hover: glides smoothly upward through all stacked preview images (preserving full height of long specimen posters).
 * - On hover leave: smoothly rewinds downward back to the primary cover image (y = 0),
 *   so there is zero blink and every subsequent hover starts cleanly from the cover image.
 */
export const ThumbnailMarquee: React.FC<ThumbnailMarqueeProps> = ({
  images,
  alt,
  isHovered,
  resolveUrl = defaultResolveUrl
}) => {
  const validImages = Array.isArray(images) ? images.filter(Boolean) : [];
  const [hasHovered, setHasHovered] = useState(false);
  const [minCoverHeight, setMinCoverHeight] = useState<number>(0);
  const trackRef = useRef<HTMLDivElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const offsetRef = useRef(0);
  const isHoveredRef = useRef(isHovered);
  const rafRef = useRef<number | null>(null);
  const lastTimeRef = useRef<number | null>(null);

  isHoveredRef.current = isHovered;

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const syncHeight = () => {
      const h = Math.ceil(el.getBoundingClientRect().height);
      if (h > 0) setMinCoverHeight(h + 1);
    };
    syncHeight();
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(syncHeight);
      ro.observe(el);
      return () => ro.disconnect();
    }
  }, []);

  useEffect(() => {
    if (isHovered && !hasHovered) {
      setHasHovered(true);
    }
  }, [isHovered, hasHovered]);

  useEffect(() => {
    if (validImages.length === 0 || !hasHovered) return;

    const step = (now: number) => {
      const track = trackRef.current;
      const container = containerRef.current;
      if (!track || !container) {
        rafRef.current = null;
        return;
      }

      const dt = lastTimeRef.current !== null ? Math.min(0.05, (now - lastTimeRef.current) / 1000) : 0;
      lastTimeRef.current = now;

      const containerHeight = container.clientHeight || 220;
      const loopHeight = track.scrollHeight / 2;

      // Wait until images have layout height; if single short image fits completely, stay still
      if (loopHeight <= containerHeight + 2) {
        if (offsetRef.current !== 0) {
          offsetRef.current = 0;
          track.style.transform = 'translate3d(0, 0px, 0)';
        }
        if (isHoveredRef.current) {
          rafRef.current = requestAnimationFrame(step);
        } else {
          lastTimeRef.current = null;
          rafRef.current = null;
        }
        return;
      }

      const speedPxPerSec = containerHeight / 2.6; // Calm, readable vertical scroll (~2.6s per frame height)

      if (isHoveredRef.current) {
        // Glide upward continuously
        offsetRef.current = (offsetRef.current + speedPxPerSec * dt) % loopHeight;
        track.style.transform = `translate3d(0, ${-offsetRef.current}px, 0)`;
        rafRef.current = requestAnimationFrame(step);
      } else {
        // Smoothly rewind downward back to the primary cover image (y = 0)
        if (offsetRef.current > 0.5) {
          offsetRef.current *= Math.exp(-6.5 * dt);
          if (offsetRef.current <= 0.5) {
            offsetRef.current = 0;
            track.style.transform = 'translate3d(0, 0px, 0)';
            lastTimeRef.current = null;
            rafRef.current = null;
            return;
          }
          track.style.transform = `translate3d(0, ${-offsetRef.current}px, 0)`;
          rafRef.current = requestAnimationFrame(step);
        } else {
          offsetRef.current = 0;
          track.style.transform = 'translate3d(0, 0px, 0)';
          lastTimeRef.current = null;
          rafRef.current = null;
        }
      }
    };

    if (isHovered || offsetRef.current > 0) {
      if (rafRef.current === null) {
        lastTimeRef.current = null;
        rafRef.current = requestAnimationFrame(step);
      }
    }

    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [isHovered, hasHovered, validImages.length]);

  if (validImages.length === 0) return null;

  return (
    <div ref={containerRef} className="relative w-full h-full overflow-hidden">
      {!hasHovered ? (
        <img
          src={resolveUrl(validImages[0]) || ''}
          alt={alt}
          loading="lazy"
          decoding="async"
          className="w-full h-full object-cover object-top"
        />
      ) : (
        <div
          ref={trackRef}
          className="flex flex-col w-full will-change-transform"
          style={{ transform: 'translate3d(0, 0px, 0)' }}
        >
          {[0, 1].map((copyIdx) =>
            validImages.map((img, idx) => (
              <div
                key={`${copyIdx}-${idx}`}
                className={`w-full shrink-0 overflow-hidden ${
                  copyIdx > 0 || idx > 0 ? 'border-t border-vintage-ink/20' : ''
                }`}
                style={idx === 0 && minCoverHeight ? { minHeight: `${minCoverHeight}px` } : undefined}
              >
                <img
                  src={resolveUrl(img) || ''}
                  alt={`${alt} preview ${idx + 1}`}
                  loading={idx === 0 ? 'eager' : 'lazy'}
                  decoding="async"
                  className={
                    idx === 0
                      ? 'w-full h-auto block object-cover object-top'
                      : 'w-full h-auto block'
                  }
                  style={idx === 0 && minCoverHeight ? { minHeight: `${minCoverHeight}px` } : undefined}
                />
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
};
