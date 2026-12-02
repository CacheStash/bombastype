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
 * Thumbnail preview container with hover-activated seamless marquee:
 * - On hover: glides smoothly to the left through all preview images in an infinite loop.
 * - On hover leave: smoothly rewinds back to the right to the primary cover image (x = 0),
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
  const trackRef = useRef<HTMLDivElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const offsetRef = useRef(0);
  const isHoveredRef = useRef(isHovered);
  const rafRef = useRef<number | null>(null);
  const lastTimeRef = useRef<number | null>(null);

  const canMarquee = validImages.length > 1;
  isHoveredRef.current = isHovered;

  useEffect(() => {
    if (isHovered && !hasHovered) {
      setHasHovered(true);
    }
  }, [isHovered, hasHovered]);

  useEffect(() => {
    if (!canMarquee || !hasHovered) return;

    const step = (now: number) => {
      const track = trackRef.current;
      const container = containerRef.current;
      if (!track || !container) {
        rafRef.current = null;
        return;
      }

      const dt = lastTimeRef.current !== null ? Math.min(0.05, (now - lastTimeRef.current) / 1000) : 0;
      lastTimeRef.current = now;

      const loopWidth = track.scrollWidth / 2;
      if (loopWidth <= 0) {
        rafRef.current = requestAnimationFrame(step);
        return;
      }

      const slideWidth = container.clientWidth || 320;
      const speedPxPerSec = slideWidth / 3.2; // ~3.2s per slide

      if (isHoveredRef.current) {
        // Glide left continuously
        offsetRef.current = (offsetRef.current + speedPxPerSec * dt) % loopWidth;
        track.style.transform = `translate3d(${-offsetRef.current}px, 0, 0)`;
        rafRef.current = requestAnimationFrame(step);
      } else {
        // Smoothly glide right back to the primary cover image (offset = 0)
        if (offsetRef.current > 0.5) {
          offsetRef.current *= Math.exp(-6.5 * dt);
          if (offsetRef.current <= 0.5) {
            offsetRef.current = 0;
            track.style.transform = 'translate3d(0px, 0, 0)';
            lastTimeRef.current = null;
            rafRef.current = null;
            return;
          }
          track.style.transform = `translate3d(${-offsetRef.current}px, 0, 0)`;
          rafRef.current = requestAnimationFrame(step);
        } else {
          offsetRef.current = 0;
          track.style.transform = 'translate3d(0px, 0, 0)';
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
  }, [isHovered, canMarquee, hasHovered, validImages.length]);

  if (validImages.length === 0) return null;

  return (
    <div ref={containerRef} className="relative w-full h-full overflow-hidden">
      {!canMarquee || !hasHovered ? (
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
          className="flex h-full w-max will-change-transform"
          style={{ transform: 'translate3d(0px, 0, 0)' }}
        >
          {[0, 1].map((copyIdx) =>
            validImages.map((img, idx) => (
              <div
                key={`${copyIdx}-${idx}`}
                className="h-full aspect-3/2 shrink-0 overflow-hidden border-r border-vintage-ink/20"
              >
                <img
                  src={resolveUrl(img) || ''}
                  alt={`${alt} preview ${idx + 1}`}
                  loading={idx === 0 ? 'eager' : 'lazy'}
                  decoding="async"
                  className="w-full h-full object-cover object-top"
                />
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
};
