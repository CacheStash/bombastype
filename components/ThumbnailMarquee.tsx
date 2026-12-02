import React, { useEffect, useState } from 'react';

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
 * Thumbnail preview container with hover-activated seamless horizontal marquee.
 * Shows the cover image statically when idle; on card hover, smoothly loops through
 * all preview images (tall images cropped to match the 3:2 thumbnail frame).
 */
export const ThumbnailMarquee: React.FC<ThumbnailMarqueeProps> = ({
  images,
  alt,
  isHovered,
  resolveUrl = defaultResolveUrl
}) => {
  const validImages = Array.isArray(images) ? images.filter(Boolean) : [];
  const [hasHovered, setHasHovered] = useState(false);

  useEffect(() => {
    if (isHovered && !hasHovered) {
      setHasHovered(true);
    }
  }, [isHovered, hasHovered]);

  if (validImages.length === 0) return null;

  const canMarquee = validImages.length > 1;
  const durationSec = Math.max(8, validImages.length * 3.2);

  return (
    <div className="relative w-full h-full overflow-hidden">
      {/* Static cover image (shown when idle or when only 1 image exists) */}
      <img
        src={resolveUrl(validImages[0]) || ''}
        alt={alt}
        loading="lazy"
        decoding="async"
        className={`w-full h-full object-cover object-top transition-opacity duration-300 ${
          canMarquee && isHovered ? 'opacity-0' : 'opacity-100'
        }`}
      />

      {/* Hover-activated seamless marquee strip (lazy-mounted on first hover to save bandwidth) */}
      {canMarquee && hasHovered && (
        <div
          className={`absolute inset-0 overflow-hidden transition-opacity duration-300 ${
            isHovered ? 'opacity-100' : 'opacity-0 pointer-events-none'
          }`}
        >
          <div
            className="flex h-full w-max will-change-transform"
            style={{
              animation: `specimen-marquee ${durationSec}s linear infinite`,
              animationPlayState: isHovered ? 'running' : 'paused'
            }}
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
                    loading="eager"
                    decoding="async"
                    className="w-full h-full object-cover object-top"
                  />
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
};
