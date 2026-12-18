import { PrinterMark } from './PrintImpression';
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowUpRight, ChevronLeft, ChevronRight, Copy, LayoutGrid, Rows3 } from 'lucide-react';
import { getFontSlug } from '../utils/fontCache';
import {
  appendMetricProjectionParam,
  loadProtectedFontFace,
  projectDisplayText,
} from '../utils/secureFontLoader';

interface VintageProofSheetProps {
  fonts: any[];
  loading?: boolean;
  onTryFree: (font: any) => void;
  title?: string;
  showModeToggle?: boolean;
  defaultMode?: 'cards' | 'list';
  pageSize?: number;
  affiliateCode?: string | null;
  copiedFontId?: string | null;
  onCopyAffiliate?: (e: React.MouseEvent, fontId: string) => void;
}

let sharedMeasureCtx: CanvasRenderingContext2D | null = null;
const getMeasureCtx = () => {
  if (sharedMeasureCtx || typeof document === 'undefined') return sharedMeasureCtx;
  sharedMeasureCtx = document.createElement('canvas').getContext('2d');
  return sharedMeasureCtx;
};

const AutoFitSpecimen: React.FC<{
  text: string;
  fontFamily: string;
  baseSizePx?: number;
}> = ({ text, fontFamily, baseSizePx = 82 }) => {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const [fit, setFit] = useState({
    fontSize: baseSizePx,
    padLeft: 0,
    padBottom: 6,
    padTop: 0,
  });

  useLayoutEffect(() => {
    const el = hostRef.current;
    if (!el) return;

    const recompute = () => {
      const ctx = getMeasureCtx();
      const rect = el.getBoundingClientRect();
      if (!ctx || rect.width <= 0 || rect.height <= 0) return;

      const base = rect.width >= 250 ? baseSizePx : Math.round(baseSizePx * 0.88);
      ctx.font = `${base}px ${fontFamily}`;
      const m = ctx.measureText(text);

      const leftOverhang = Math.max(0, m.actualBoundingBoxLeft ?? 0);
      const rightExtent = Math.max(m.width, m.actualBoundingBoxRight ?? m.width);
      const inkW = Math.max(1, leftOverhang + rightExtent);

      const ascent = m.actualBoundingBoxAscent ?? base * 0.78;
      const descent = Math.max(0, m.actualBoundingBoxDescent ?? base * 0.22);
      const inkH = Math.max(1, ascent + descent);

      const availW = Math.max(80, rect.width - 10);
      const availH = Math.max(72, rect.height - 14);

      const scale = Math.min(1, availW / inkW, availH / inkH);
      const fittedSize = Math.max(36, Math.floor(base * scale));

      const padLeft = Math.ceil(leftOverhang * scale) + 2;
      const padBottom = Math.ceil(Math.max(4, descent * scale - fittedSize * 0.12 + 4));
      const padTop = Math.ceil(Math.max(0, ascent * scale - fittedSize * 0.85 + 2));

      setFit((prev) =>
        prev.fontSize === fittedSize &&
        prev.padLeft === padLeft &&
        prev.padBottom === padBottom &&
        prev.padTop === padTop
          ? prev
          : { fontSize: fittedSize, padLeft, padBottom, padTop }
      );
    };

    recompute();
    const ro = new ResizeObserver(recompute);
    ro.observe(el);
    return () => ro.disconnect();
  }, [text, fontFamily, baseSizePx]);

  return (
    <div ref={hostRef} className="w-full h-full flex items-end min-w-0">
      <div
        style={{
          fontFamily,
          fontSize: `${fit.fontSize}px`,
          lineHeight: 1.05,
          paddingLeft: `${fit.padLeft}px`,
          paddingBottom: `${fit.padBottom}px`,
          paddingTop: `${fit.padTop}px`,
        }}
        className="tracking-[-0.02em] whitespace-nowrap transition-all duration-300 group-hover:opacity-0 group-hover:translate-y-3"
      >
        {text}
      </div>
    </div>
  );
};

const DEFAULT_PANGRAMS = [
  'Sphinx of black quartz.',
  'Pack my box with five jugs.',
  'The quick brown fox jumps.',
  'How quickly daft zebras jump.',
  'Bright vixens jump at dawn.',
  'Waltz, nymph, quick jigs vex.',
];

export const getPrimaryFontFile = (font: any): string | null => {
  if (Array.isArray(font?.font_files) && font.font_files.length > 0) {
    const rawIdx = Number(font?.metadata?.primary_font_index);
    const safeIdx =
      Number.isInteger(rawIdx) && rawIdx >= 0 && rawIdx < font.font_files.length ? rawIdx : 0;
    if (font.font_files[safeIdx]) return font.font_files[safeIdx];
    if (font.font_files[0]) return font.font_files[0];
  }
  if (font?.file_url) return font.file_url;
  return null;
};

export const getFontBadge = (font: any): string | null => {
  const explicit = font?.metadata?.badge;
  if (explicit && String(explicit).trim() && String(explicit).toUpperCase() !== 'NONE') {
    return String(explicit).trim().toUpperCase();
  }
  return null;
};

const resolvePreviewUrl = (filename?: string): string | null => {
  if (!filename) return null;
  if (filename.startsWith('http')) return filename;
  return `/api/images/${filename}`;
};

const getConciseSample = (font: any, index: number): string => {
  const raw =
    font?.random_text && String(font.random_text).trim().length > 8
      ? String(font.random_text).trim()
      : DEFAULT_PANGRAMS[index % DEFAULT_PANGRAMS.length];
  if (raw.length <= 34) return raw;
  const cut = raw.slice(0, 34);
  const lastSpace = cut.lastIndexOf(' ');
  return (lastSpace > 16 ? cut.slice(0, lastSpace) : cut).replace(/[.,;:!?]+$/, '') + '.';
};

export const VintageProofSheet: React.FC<VintageProofSheetProps> = ({
  fonts,
  loading = false,
  onTryFree,
  title = 'BombasType Archive',
  showModeToggle = true,
  defaultMode = 'cards',
  pageSize,
  affiliateCode,
  copiedFontId,
  onCopyAffiliate,
}) => {
  const navigate = useNavigate();
  const containerRef = useRef<HTMLDivElement>(null);
  const [mode, setMode] = useState<'cards' | 'list'>(defaultMode);
  const [readyMap, setReadyMap] = useState<Record<string, boolean>>({});
  const [currentPage, setCurrentPage] = useState(1);

  const effectivePageSize = pageSize && pageSize > 0 ? pageSize : fonts.length || 1;
  const totalPages = pageSize && pageSize > 0 ? Math.max(1, Math.ceil(fonts.length / pageSize)) : 1;

  useEffect(() => {
    setCurrentPage((prev) => Math.min(prev, totalPages));
  }, [totalPages]);

  const visibleFonts = useMemo(() => {
    if (!pageSize || pageSize <= 0) return fonts;
    const start = (currentPage - 1) * pageSize;
    return fonts.slice(start, start + pageSize);
  }, [fonts, pageSize, currentPage]);

  const handlePageChange = (nextPage: number) => {
    const clamped = Math.max(1, Math.min(totalPages, nextPage));
    if (clamped === currentPage) return;
    setCurrentPage(clamped);
    if (containerRef.current) {
      const rect = containerRef.current.getBoundingClientRect();
      if (rect.top < 80) {
        containerRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }
  };

  useEffect(() => {
    let cancelled = false;
    visibleFonts.forEach((font) => {
      const id = String(font.id);
      if (readyMap[id]) return;
      const file = getPrimaryFontFile(font);
      if (!file) return;

      const version = new Date(font.updated_at || font.created_at || Date.now()).getTime();
      const baseUrl =
        file.startsWith('http') || file.startsWith('/')
          ? file
          : `/api/fonts/${file}?v=s4_${version}`;
      const url = appendMetricProjectionParam(baseUrl, file);

      loadProtectedFontFace(`bt-proof-${id}`, url)
        .then(() => {
          if (!cancelled) {
            setReadyMap((prev) => (prev[id] ? prev : { ...prev, [id]: true }));
          }
        })
        .catch(() => {});
    });
    return () => {
      cancelled = true;
    };
  }, [visibleFonts]);

  const listPreviewText = useMemo(() => 'AaBbCcDdEeFfGgHhIiJjKkLlMmNnOoPpQqRrSsTtUuVvWwXxYyZz', []);
  const rangeStart = fonts.length === 0 ? 0 : (currentPage - 1) * effectivePageSize + 1;
  const rangeEnd = Math.min(fonts.length, currentPage * effectivePageSize);

  return (
    <div ref={containerRef} className="border border-vintage-ink/20 bg-vintage-paper scroll-mt-24">
      {/* Toolbar Header */}
      {showModeToggle && (
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 sm:px-6 py-3.5 border-b border-vintage-ink/15 bg-vintage-background">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setMode('cards')}
              className={`inline-flex items-center gap-1.5 h-8 px-3 border text-[11px] font-sans font-semibold uppercase tracking-wider transition-colors cursor-pointer ${
                mode === 'cards'
                  ? 'bg-vintage-ink text-vintage-paper border-vintage-ink'
                  : 'bg-white text-vintage-ink/70 border-vintage-ink/20 hover:border-vintage-ink hover:text-vintage-ink'
              }`}
            >
              <LayoutGrid size={13} /> Card View
            </button>
            <button
              type="button"
              onClick={() => setMode('list')}
              className={`inline-flex items-center gap-1.5 h-8 px-3 border text-[11px] font-sans font-semibold uppercase tracking-wider transition-colors cursor-pointer ${
                mode === 'list'
                  ? 'bg-vintage-ink text-vintage-paper border-vintage-ink'
                  : 'bg-white text-vintage-ink/70 border-vintage-ink/20 hover:border-vintage-ink hover:text-vintage-ink'
              }`}
            >
              <Rows3 size={13} /> List View
            </button>
          </div>
          <span className="font-mono text-[11px] text-vintage-ink/60">
            {title} · {fonts.length} {fonts.length === 1 ? 'Font' : 'Fonts'}
          </span>
        </div>
      )}

      {loading ? (
        <div className="overflow-hidden">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 w-[calc(100%+1px)] -mr-px -mb-px bg-vintage-background">
            {Array.from({ length: pageSize && pageSize > 0 ? pageSize : 4 }, (_, i) => (
              <div key={i} className="min-h-[320px] bg-vintage-paper p-5 animate-pulse border-r border-b border-vintage-ink" />
            ))}
          </div>
        </div>
      ) : mode === 'cards' ? (
        <div className="overflow-hidden">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 w-[calc(100%+1px)] -mr-px -mb-px bg-vintage-background">
            {visibleFonts.map((font, index) => {
            const id = String(font.id);
            const slug = getFontSlug(font);
            const file = getPrimaryFontFile(font);
            const loaded = Boolean(readyMap[id]);
            const stylesCount = Array.isArray(font.font_files) ? font.font_files.length : 1;
            const badge = getFontBadge(font);
            const coverUrl = resolvePreviewUrl(font.preview_images?.[0]);
            const sampleRaw = getConciseSample(font, index);
            const displayAa = loaded && file ? projectDisplayText('Aa', file) : 'Aa';
            const displaySample = loaded && file ? projectDisplayText(sampleRaw, file) : sampleRaw;
            const fontStyle = loaded ? `'bt-proof-${id}', Georgia, serif` : 'Georgia, serif';

            return (
              <div
                key={id}
                onClick={() => navigate(`/font/${slug}`)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    navigate(`/font/${slug}`);
                  }
                }}
                className="group relative min-h-[320px] sm:min-h-[340px] p-5 flex flex-col justify-between bg-vintage-background text-vintage-ink hover:bg-vintage-ink hover:text-vintage-paper border-r border-b border-vintage-ink transition-colors duration-300 cursor-pointer overflow-hidden select-none"
              >
                {/* Hover Cover Background with Warm Vintage Espresso Scrim */}
                {coverUrl && (
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 opacity-0 group-hover:opacity-100 transition-opacity duration-500"
                  >
                    <img
                      src={coverUrl}
                      alt=""
                      loading="lazy"
                      className="w-full h-full object-cover scale-105 blur-[3px]"
                    />
                    <div
                      className="absolute inset-0"
                      style={{
                        background:
                          'linear-gradient(to bottom, rgba(44,36,26,0.78) 0%, rgba(44,36,26,0.62) 50%, rgba(44,36,26,0.90) 100%)',
                      }}
                    />
                  </div>
                )}

                <div aria-hidden="true" className="absolute inset-0 pointer-events-none bt-plate">
                  <PrinterMark />
                </div>
                {/* Top Metadata + Admin Badge */}
                <div className="relative z-20 flex items-start justify-between gap-2 shrink-0">
                  <div className="min-w-0">
                    <div className="text-base font-display font-bold tracking-tight leading-snug truncate">
                      {font.name}
                    </div>
                    <div className="font-mono text-[11px] text-vintage-ink/70 group-hover:text-vintage-paper/80 mt-0.5 transition-colors">
                      {stylesCount} {stylesCount === 1 ? 'Style' : 'Styles'} · From ${font.price || 25}
                    </div>
                    <div className="font-sans text-[11px] text-vintage-ink/55 group-hover:text-vintage-paper/65 mt-0.5 transition-colors truncate">
                      {Array.isArray(font.tags) && font.tags.length > 0
                        ? font.tags.slice(0, 2).join(' · ')
                        : 'BombasType Foundry'}
                    </div>
                  </div>

                  {badge && (
                    <span className="shrink-0 font-mono text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 bg-vintage-accent text-vintage-paper border border-vintage-accent">
                      {badge}
                    </span>
                  )}
                </div>

                {/* Middle / Bottom Stage: Resting Giant Aa <-> Hover Sample + Actions */}
                <div className="relative z-10 flex-1 flex items-end mt-4 min-h-0">
                  {loaded ? (
                    <AutoFitSpecimen text={displayAa} fontFamily={fontStyle} baseSizePx={82} />
                  ) : (
                    <div
                      aria-hidden="true"
                      className="w-full space-y-2 pb-1 transition-opacity duration-300 group-hover:opacity-0"
                    >
                      <div className="h-10 w-24 bg-vintage-ink/10 animate-pulse" />
                      <div className="font-mono text-[10px] uppercase tracking-widest text-vintage-ink/45">
                        Loading specimen
                      </div>
                    </div>
                  )}

                  {/* Hover Sample + Buttons */}
                  <div className="absolute inset-0 flex flex-col justify-between opacity-0 translate-y-2 group-hover:opacity-100 group-hover:translate-y-0 transition-all duration-300">
                    <p
                      style={{ fontFamily: fontStyle }}
                      className="w-full text-[1.25rem] xl:text-[1.35rem] leading-[1.4] text-vintage-paper pt-2 break-words"
                    >
                      {displaySample}
                    </p>

                    <div className="flex items-center gap-2 pt-3 shrink-0 relative z-20">
                      <Link
                        to={`/font/${slug}`}
                        onClick={(e) => e.stopPropagation()}
                        className="flex-1 inline-flex items-center justify-center gap-1 h-8 px-2.5 bg-vintage-paper text-vintage-ink hover:bg-vintage-accent hover:text-vintage-paper font-sans text-[11px] font-bold uppercase tracking-wider transition-colors"
                      >
                        Explore <ArrowUpRight size={13} />
                      </Link>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onTryFree(font);
                        }}
                        className="inline-flex items-center justify-center h-8 px-3 border border-vintage-paper/45 bg-vintage-ink/60 backdrop-blur-xs text-vintage-paper hover:bg-vintage-accent hover:border-vintage-accent font-sans text-[10px] font-bold uppercase tracking-wider transition-colors cursor-pointer"
                      >
                        Try
                      </button>
                      {affiliateCode && onCopyAffiliate && (
                        <button
                          type="button"
                          onClick={(e) => onCopyAffiliate(e, font.id)}
                          title={copiedFontId === font.id ? 'Copied!' : 'Copy Affiliate Link'}
                          className="inline-flex items-center justify-center h-8 w-8 border border-vintage-paper/45 bg-vintage-ink/60 text-vintage-paper hover:bg-vintage-accent hover:border-vintage-accent transition-colors cursor-pointer"
                        >
                          <Copy size={12} />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
          </div>
        </div>
      ) : (
        /* LIST VIEW */
        <div className="divide-y divide-vintage-ink/15">
          {visibleFonts.map((font) => {
            const id = String(font.id);
            const slug = getFontSlug(font);
            const file = getPrimaryFontFile(font);
            const loaded = Boolean(readyMap[id]);
            const stylesCount = Array.isArray(font.font_files) ? font.font_files.length : 1;
            const badge = getFontBadge(font);
            const coverUrl = resolvePreviewUrl(font.preview_images?.[0]);
            const displayStrip = loaded && file ? projectDisplayText(listPreviewText, file) : listPreviewText;
            const fontStyle = loaded ? `'bt-proof-${id}', Georgia, serif` : 'Georgia, serif';

            return (
              <div
                key={id}
                onClick={() => navigate(`/font/${slug}`)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    navigate(`/font/${slug}`);
                  }
                }}
                className="group relative px-5 sm:px-7 py-5 bg-vintage-background text-vintage-ink hover:bg-vintage-ink hover:text-vintage-paper transition-colors duration-300 cursor-pointer overflow-hidden"
              >
                {coverUrl && (
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 opacity-0 group-hover:opacity-100 transition-opacity duration-500"
                  >
                    <img
                      src={coverUrl}
                      alt=""
                      loading="lazy"
                      className="w-full h-full object-cover blur-[2px] opacity-35"
                    />
                    <div className="absolute inset-0 bg-vintage-ink/65" />
                  </div>
                )}

                <div className="relative z-10 flex flex-wrap items-center justify-between gap-3 mb-2">
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="font-display text-lg font-bold tracking-tight truncate">{font.name}</span>
                    {badge && (
                      <span className="font-mono text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 bg-vintage-accent text-vintage-paper">
                        {badge}
                      </span>
                    )}
                    <span className="font-mono text-[11px] text-vintage-ink/65 group-hover:text-vintage-paper/75">
                      {stylesCount} {stylesCount === 1 ? 'Style' : 'Styles'} · From ${font.price || 25}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onTryFree(font);
                      }}
                      className="h-7 px-3 border border-vintage-ink/25 group-hover:border-vintage-paper/40 font-sans text-[10px] font-bold uppercase tracking-wider hover:bg-vintage-accent hover:text-vintage-paper hover:border-vintage-accent transition-colors cursor-pointer"
                    >
                      Try Free
                    </button>
                    <Link
                      to={`/font/${slug}`}
                      onClick={(e) => e.stopPropagation()}
                      className="h-7 px-3 bg-vintage-ink text-vintage-paper group-hover:bg-vintage-paper group-hover:text-vintage-ink inline-flex items-center gap-1 font-sans text-[10px] font-bold uppercase tracking-wider transition-colors"
                    >
                      Explore <ArrowUpRight size={12} />
                    </Link>
                  </div>
                </div>

                <div
                  style={{ fontFamily: fontStyle }}
                  className="relative z-10 text-3xl sm:text-4xl leading-[1.35] truncate py-1"
                >
                  {displayStrip}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Pagination Bar (when pageSize is set and multiple pages exist) */}
      {!loading && totalPages > 1 && (
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 sm:px-6 py-3.5 border-t border-vintage-ink/15 bg-vintage-background">
          <span className="font-mono text-[11px] text-vintage-ink/65">
            Showing {rangeStart}–{rangeEnd} of {fonts.length} Fonts
          </span>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => handlePageChange(currentPage - 1)}
              disabled={currentPage === 1}
              aria-label="Previous Page"
              className="inline-flex items-center justify-center h-8 px-2.5 border border-vintage-ink/20 bg-white text-vintage-ink hover:border-vintage-ink hover:bg-vintage-ink hover:text-vintage-paper disabled:opacity-35 disabled:pointer-events-none transition-colors font-sans text-[11px] font-semibold uppercase tracking-wider cursor-pointer"
            >
              <ChevronLeft size={14} />
              <span className="hidden sm:inline ml-0.5">Prev</span>
            </button>

            {Array.from({ length: totalPages }, (_, idx) => idx + 1).map((pageNum) => (
              <button
                key={pageNum}
                type="button"
                onClick={() => handlePageChange(pageNum)}
                aria-current={pageNum === currentPage ? 'page' : undefined}
                className={`inline-flex items-center justify-center h-8 min-w-8 px-2 border font-mono text-[11px] font-bold transition-colors cursor-pointer ${
                  pageNum === currentPage
                    ? 'bg-vintage-ink text-vintage-paper border-vintage-ink'
                    : 'bg-white text-vintage-ink/75 border-vintage-ink/20 hover:border-vintage-ink hover:text-vintage-ink'
                }`}
              >
                {pageNum}
              </button>
            ))}

            <button
              type="button"
              onClick={() => handlePageChange(currentPage + 1)}
              disabled={currentPage === totalPages}
              aria-label="Next Page"
              className="inline-flex items-center justify-center h-8 px-2.5 border border-vintage-ink/20 bg-white text-vintage-ink hover:border-vintage-ink hover:bg-vintage-ink hover:text-vintage-paper disabled:opacity-35 disabled:pointer-events-none transition-colors font-sans text-[11px] font-semibold uppercase tracking-wider cursor-pointer"
            >
              <span className="hidden sm:inline mr-0.5">Next</span>
              <ChevronRight size={14} />
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default VintageProofSheet;
