/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from "framer-motion";
import { useNavigate } from 'react-router-dom';
import { ArrowUpRight, Download, ChevronLeft, ChevronRight, Shuffle, DollarSign, Copy } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useCart } from '../context/CartContext';
import TypeTester from '../components/TypeTester';
import { loadProtectedFontFace, appendMetricProjectionParam, projectDisplayText } from '../utils/secureFontLoader';
import { SpecimenMarquee } from '../components/SpecimenMarquee';
import { ThumbnailMarquee } from '../components/ThumbnailMarquee';
import { setCachedFonts, getFontSlug } from '../utils/fontCache';
import HomePromoSection from '../components/HomePromoSection';

// --- SUB-COMPONENTS: STYLING ELEMENTS ---
const SlantedSpacer = () => (
  <div 
    className="grow w-full text-vintage-ink min-h-10 shrink-0" 
    style={{
      backgroundImage: `repeating-linear-gradient(120deg, currentColor, currentColor 1px, transparent 1px, transparent 7px)`,
      backgroundSize: '100% 100%'
    }}
  />
);

// --- COMPONENT: RECENT FONT CARD (Text View Style) ---
const FontCard = ({ 
  fontName, 
  price, 
  onClick, 
  onTryFree,
  primaryIndex = 0,
  primaryFile,
  isFontReady = false,
  affiliateCode,
  isCopied,
  onCopyAffiliate
}: { 
  fontName: string, 
  price: number, 
  onClick: () => void, 
  onTryFree: () => void,
  primaryIndex?: number,
  primaryFile?: string,
  isFontReady?: boolean,
  affiliateCode?: string | null,
  isCopied?: boolean,
  onCopyAffiliate?: () => void
}) => (
  <motion.div 
    whileHover={{ scale: 1.02 }}
    onClick={onClick}
    className="vintage-card flex flex-col items-center text-center h-full p-6 pt-10 cursor-pointer group/card"
  >
    {/* 1. Header: Nama Font */}
    <div className="h-6 flex items-center justify-center shrink-0 mb-4">
      <p className="text-[15px] capitalize tracking-widest text-vintage-accent font-bold">{fontName}</p>
    </div>
    
    <hr className="w-full border-vintage-ink mb-4 shrink-0" />
    
    {/* 2. Character Previews */}
    <div className="w-full px-2 overflow-hidden bg-vintage-ink/1 shrink-0">
      <SpecimenMarquee
        text={projectDisplayText('ABCDEFGHIJKLMNOPQRSTUVWXYZ', primaryFile)}
        isFontReady={isFontReady}
        className={`text-4xl md:text-6xl leading-[1.6] tracking-tight py-6 transition-opacity duration-200 ${isFontReady ? 'opacity-100' : 'opacity-0'}`}
        style={{ fontFamily: `"${fontName}-preview-${primaryIndex}"`, fontVariantLigatures: "none" }}
      />
    </div>
    
    <hr className="w-full border-vintage-ink/20 shrink-0 my-0" />
    
    <div className="w-full px-2 overflow-hidden bg-vintage-ink/1 flex items-center justify-center shrink-0 py-2 md:py-4">
      <SpecimenMarquee
        text={projectDisplayText('0123456789', primaryFile)}
        isFontReady={isFontReady}
        className={`text-4xl md:text-6xl leading-none tracking-tight text-vintage-ink transition-opacity duration-200 ${isFontReady ? 'opacity-100' : 'opacity-0'}`}
        style={{ fontFamily: `"${fontName}-preview-${primaryIndex}"`, transform: 'translateY(0.05em)' }}
      />
    </div>

    <hr className="w-full border-vintage-ink/20 shrink-0 my-0" />

    <div className="w-full px-2 overflow-hidden bg-vintage-ink/2 flex items-center justify-center shrink-0">
      <SpecimenMarquee
        text={projectDisplayText('abcdefghijklmnopqrstuvwxyz', primaryFile)}
        isFontReady={isFontReady}
        className={`text-3xl md:text-5xl leading-[1.6] tracking-tight py-4 text-vintage-ink transition-opacity duration-200 ${isFontReady ? 'opacity-100' : 'opacity-0'}`}
        style={{ fontFamily: `"${fontName}-preview-${primaryIndex}"`, fontVariantLigatures: "none" }}
      />
    </div>

    <hr className="w-full border-vintage-ink/20 shrink-0 my-0" />
    <SlantedSpacer />
    <hr className="w-full border-vintage-ink/20 shrink-0 my-0" />

    {/* 3. Footer: Harga & Buttons */}
    <div className="mt-8 w-full shrink-0 flex flex-col gap-3">
      <div className="text-base md:text-lg font-bold text-vintage-ink tracking-tight flex items-center justify-center mb-2">
        <span className="opacity-60 mr-1.5 font-bold">Starting at</span>
        <div className="inline-flex items-center text-vintage-ink font-bold">
          <DollarSign size={16} strokeWidth={2.5} className="text-vintage-accent shrink-0 -mr-0.5" />
          <span>{price}</span>
        </div>
      </div>
      
      <button 
        type="button"
        onClick={(e) => { e.stopPropagation(); onClick(); }}
        className="vintage-btn btn-reverse py-3 text-[12px] w-full flex items-center justify-center gap-2 group/btn cursor-pointer"
      >
        <ArrowUpRight size={15} className="transition-transform duration-300 group-hover/btn:translate-x-0.5 group-hover/btn:-translate-y-0.5" /> 
        EXPLORE
      </button>

      <button 
        type="button"
        onClick={(e) => { e.stopPropagation(); onTryFree(); }}
        className="vintage-btn py-3 text-[12px] w-full flex items-center justify-center gap-2 group/btn cursor-pointer"
      >
        <Download size={14} className="transition-transform duration-300 group-hover/btn:translate-y-0.5 opacity-70 group-hover/btn:opacity-100" /> 
        TRY FREE
      </button>

      {affiliateCode && (
        <button 
          onClick={(e) => { e.stopPropagation(); onCopyAffiliate?.(); }}
          className="vintage-btn py-3 text-[12px] w-full flex items-center justify-center gap-2 font-bold tracking-wider"
        >
          <Copy size={15} className="opacity-60" />
          <span>{isCopied ? 'COPIED!' : 'COPY LINK'}</span>
        </button>
      )}
    </div>
  </motion.div>
);

// --- MAIN HOME COMPONENT ---
export default function Home() {
  const navigate = useNavigate();
  const { openTryFree } = useCart();
  const [featuredFonts, setFeaturedFonts] = useState<any[]>([]);
  const [recentFonts, setRecentFonts] = useState<any[]>([]);
  const [allFonts, setAllFonts] = useState<any[]>([]);
  const [currentTesterFontIndex, setCurrentTesterFontIndex] = useState<number>(0);
  const [loading, setLoading] = useState(true);
  const [affiliateCode, setAffiliateCode] = useState<string | null>(null);
  const [copiedFontId, setCopiedFontId] = useState<string | null>(null);

  const HEADER_IMAGES = [
    '/header.webp',
    '/header2.webp',
    '/header3.webp',
    '/header4.webp',
    '/header5.webp',
    '/header6.webp'
  ];
  const [currentHeaderIdx, setCurrentHeaderIdx] = useState(0);

  useEffect(() => {
    const interval = setInterval(() => {
      setCurrentHeaderIdx(prev => {
        let next;
        do {
          next = Math.floor(Math.random() * HEADER_IMAGES.length);
        } while (next === prev && HEADER_IMAGES.length > 1);
        return next;
      });
    }, 4500);
    return () => clearInterval(interval);
  }, []);
  const slideDirection = Math.random() > 0.5 ? 20 : -20;

  useEffect(() => {
    // 1. Coba baca cache cepat dari sessionStorage jika tersedia agar instan tanpa loading screen
    try {
      const cached = sessionStorage.getItem('bombastype_collection_cache');
      if (cached) {
        const parsed = JSON.parse(cached);
        if (parsed.all && parsed.all.length > 0) {
          const all = parsed.all;
          const featured = all.filter((f: any) => f.metadata?.is_featured).slice(0, 3);
          const recent = all.filter((f: any) => f.metadata?.is_handpicked).slice(0, 4);
          setFeaturedFonts(featured.length > 0 ? featured : all.slice(0, 3));
          setRecentFonts(recent.length > 0 ? recent : all.slice(0, 4));
          const sortedByName = [...all].sort((a: any, b: any) => (a.name || '').localeCompare(b.name || ''));
          setAllFonts(sortedByName);
          const briswoodIdx = sortedByName.findIndex((f: any) => f.name.toLowerCase().includes('briswood'));
          setCurrentTesterFontIndex(briswoodIdx !== -1 ? briswoodIdx : 0);
          setLoading(false);
        }
      }
    } catch (_) {}

    fetchData();
  }, []);

  const [loadedPreviewFonts, setLoadedPreviewFonts] = useState<Record<string, boolean>>({});
  const [hoveredFeaturedId, setHoveredFeaturedId] = useState<string | null>(null);

  // Protected Font Face Registration untuk Recent Fonts (Subset Alphanumeric & Isolated Font Family)
  useEffect(() => {
    if (recentFonts.length === 0) return;
    recentFonts.forEach(f => {
      const pIdx = f.metadata?.primary_font_index || 0;
      const file = Array.isArray(f.font_files) ? f.font_files[pIdx] : f.file_url;
      if (!file) return;
      const version = new Date(f.updated_at || f.created_at || Date.now()).getTime();
      const baseUrl = file.startsWith('http') || file.startsWith('/') ? file : `/api/fonts-preview/${file}?subset=alphanumeric&v=s4_${version}`;
      const url = appendMetricProjectionParam(baseUrl, file);
      const familyKey = `${f.name}-preview-${pIdx}`;
      loadProtectedFontFace(familyKey, url)
        .then(() => setLoadedPreviewFonts(prev => (prev[familyKey] ? prev : { ...prev, [familyKey]: true })))
        .catch(() => setLoadedPreviewFonts(prev => (prev[familyKey] ? prev : { ...prev, [familyKey]: true })));
    });
  }, [recentFonts]);

  const fetchData = async () => {
    try {
      if (!sessionStorage.getItem('bombastype_collection_cache')) {
        setLoading(true);
      }
      const { data: all, error } = await supabase
        .from('fonts')
        .select('*')
        .order('display_order', { ascending: true });
      
      if (all && all.length > 0) {
        setCachedFonts(all);
        try {
          sessionStorage.setItem('bombastype_collection_cache', JSON.stringify({ all }));
        } catch (_) {}

        const featured = all.filter(f => f.metadata?.is_featured).slice(0, 3);
        const recent = all.filter(f => f.metadata?.is_handpicked).slice(0, 4);
        
        setFeaturedFonts(featured.length > 0 ? featured : all.slice(0, 3));
        setRecentFonts(recent.length > 0 ? recent : all.slice(0, 4));
        
        const sortedByName = [...all].sort((a, b) => (a.name || '').localeCompare(b.name || ''));
        setAllFonts(sortedByName);
        
        // AUTO SET DEFAULT TESTER KE "BRISWOOD"
        const briswoodIdx = sortedByName.findIndex(f => f.name.toLowerCase().includes('briswood'));
        if (briswoodIdx !== -1) {
          setCurrentTesterFontIndex(briswoodIdx);
        } else {
          setCurrentTesterFontIndex(0);
        }
      }

      // Check affiliate session
      const { data: { session } } = await supabase.auth.getSession();
      if (session?.user) {
        const { data: affData } = await supabase
          .from('affiliates')
          .select('affiliate_code')
          .eq('user_id', session.user.id)
          .maybeSingle();
        if (affData?.affiliate_code) {
          setAffiliateCode(affData.affiliate_code);
        }
      }
    } catch (err) {
      console.error("Data retrieval failed:", err);
    } finally {
      setLoading(false);
    }
  };

  const handleCopyAffiliate = (e: React.MouseEvent, fontId: string) => {
    e.stopPropagation();
    if (!affiliateCode) return;
    navigator.clipboard.writeText(`${window.location.origin}/c/${affiliateCode}/${fontId}`);
    setCopiedFontId(fontId);
    setTimeout(() => setCopiedFontId(null), 2000);
  };

  const activeTesterFont = allFonts[currentTesterFontIndex] || null;

  // Preset Briswood Layered Mode dengan pemisahan akurat Extrude & Extrude Two
  const isBriswood = activeTesterFont?.name?.toLowerCase().includes('briswood');
  const briswoodPreset = React.useMemo(() => {
    if (!isBriswood || !Array.isArray(activeTesterFont?.font_files)) return {};

    const findIndexByPattern = (pattern: RegExp, fallback: number) => {
      const idx = activeTesterFont.font_files.findIndex((f: string) => pattern.test(f.toLowerCase()));
      return idx !== -1 ? idx : fallback;
    };

    const engravedIdx = findIndexByPattern(/engrave/i, 0);
    const regularIdx = findIndexByPattern(/regular|base/i, 1);
    const contourIdx = findIndexByPattern(/contour|outline/i, 2);
    const extrudeIdx = findIndexByPattern(/extrude(?!.*two|.*2)/i, 3);
    const extrudeTwoIdx = findIndexByPattern(/extrude.*(two|2)/i, 4);

    return {
      isLayered: true,
      initialRandomAlternates: true,
      initialLayers: [
        { fontIndex: engravedIdx, color: '#396B1D', visible: true },
        { fontIndex: regularIdx, color: '#0B3411', visible: true },
        { fontIndex: contourIdx, color: '#FDF6E4', visible: true },
        { fontIndex: extrudeIdx, color: '#83B46A', visible: true },
        { fontIndex: extrudeTwoIdx, color: '#D1EAB2', visible: true }
      ]
    };
  }, [isBriswood, activeTesterFont]);

  
  const handleNextFont = () => {
    if (allFonts.length <= 1) return;
    setCurrentTesterFontIndex((prev) => (prev + 1) % allFonts.length);
  };

  const handlePrevFont = () => {
    if (allFonts.length <= 1) return;
    setCurrentTesterFontIndex((prev) => (prev - 1 + allFonts.length) % allFonts.length);
  };

  const handleRandomFont = () => {
    if (allFonts.length <= 1) return;
    let nextIdx = Math.floor(Math.random() * allFonts.length);
    if (nextIdx === currentTesterFontIndex) {
      nextIdx = (nextIdx + 1) % allFonts.length;
    }
    setCurrentTesterFontIndex(nextIdx);
  };

  return (
     <div className="pb-12 text-vintage-ink selection:bg-vintage-ink selection:text-vintage-paper bg-transparent overflow-x-hidden">
      {/* Hero Section (1/3 Text Left, 2/3 Animated Images Right) */}
      <section className="mb-14 md:mb-20 w-full max-w-[1720px] mx-auto relative z-10 px-4 sm:px-6 md:px-8 pt-6 sm:pt-8 lg:pt-10">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-8 xl:gap-12 items-center">
          
          {/* 1/3 Left Column: Text (Headline, Small Desc, Action Button) */}
          <div className="lg:col-span-4 xl:col-span-4 flex flex-col justify-center items-start text-left">
            {/* Headline */}
            <h1 className="font-serif text-4xl sm:text-5xl lg:text-4xl xl:text-5xl 2xl:text-6xl text-vintage-ink tracking-tight leading-[1.08] font-bold mb-5 sm:mb-6">
              Retro Refinement: Authentic Vintage & Victorian Typefaces
            </h1>

            {/* Small Desc */}
            <p className="text-base sm:text-lg text-vintage-ink/80 font-serif italic leading-relaxed mb-8 sm:mb-10 max-w-xl">
              Original display typefaces inspired by classic eras, meticulously crafted for timeless branding, packaging, badges, labels, & authentic letterpress design.
            </p>

            {/* Action Button */}
            <div className="flex flex-wrap items-center gap-3.5 w-full sm:w-auto relative z-30">
              <button 
                onClick={() => navigate('/fonts')} 
                className="vintage-btn btn-reverse px-10 py-4 text-xs sm:text-sm tracking-[0.25em] font-bold"
              >
                EXPLORE OUR FONTS
              </button>
            </div>
          </div>

          {/* 2/3 Right Column: Animated Header Images (Max Bounds: 2434w x 1844h, Zero Cropping) */}
          <div className="lg:col-span-8 xl:col-span-8 w-full flex items-center justify-center">
            <div className="w-full relative aspect-[2434/1844] max-h-[460px] sm:max-h-[520px] lg:max-h-[540px] xl:max-h-[600px] 2xl:max-h-[660px] flex items-center justify-center pointer-events-none select-none">
              <AnimatePresence mode="popLayout">
                <motion.img
                  key={currentHeaderIdx}
                  src={HEADER_IMAGES[currentHeaderIdx]}
                  alt="Authentic Vintage Typefaces"
                  initial={{ opacity: 0, x: slideDirection }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -slideDirection }}
                  transition={{ duration: 1.2, ease: [0.25, 0.1, 0.25, 1] }}
                  className="w-full h-full object-contain"
                />
              </AnimatePresence>
            </div>
          </div>

        </div>
      </section>

      {/* 2. Featured Fonts Section (Popular Fonts) */}
      <section className="mb-16 md:mb-24 relative z-10 px-4 md:px-8 lg:px-12 w-full mx-auto">
        <div className="divider">
          <h2 className="text-3xl md:text-5xl font-script capitalize">Popular Fonts</h2>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-8 mt-10">
          {loading ? (
             [1,2,3].map(i => <div key={i} className="h-80 bg-vintage-ink/5 animate-pulse border border-vintage-ink/10" />)
          ) : (
            featuredFonts.map((font) => (
              <motion.div 
                key={font.id}
                whileHover={{ scale: 1.02 }}
                className="vintage-card flex flex-col p-0 overflow-hidden h-full cursor-pointer group/card"
                onClick={() => navigate(`/font/${getFontSlug(font)}`)}
                onMouseEnter={() => setHoveredFeaturedId(font.id)}
                onMouseLeave={() => setHoveredFeaturedId((prev) => (prev === font.id ? null : prev))}
              >
                <div className="aspect-3/2 w-full bg-vintage-ink/5 border-b border-vintage-ink relative overflow-hidden">
                  <ThumbnailMarquee
                    images={Array.isArray(font.preview_images) ? font.preview_images : []}
                    alt={font.name}
                    isHovered={hoveredFeaturedId === font.id}
                  />
                  <div className="absolute top-3 right-3 bg-vintage-paper/95 px-2.5 py-1 text-[12px] font-bold tracking-widest border border-vintage-ink flex items-center z-10">
                    <DollarSign size={11} strokeWidth={2.2} className="text-vintage-accent shrink-0 mr-0.5" />
                    <span>{font.price}</span>
                  </div>
                </div>
                <div className="p-6 text-center grow flex flex-col justify-between gap-4">
                  <div>
                    <h3 className="text-2xl font-display leading-tight capitalize truncate">{font.name}</h3>
                    <hr className="w-full border-vintage-ink/20 my-4" />
                    <p className="text-[10px] font-bold text-vintage-ink/70 uppercase tracking-widest">
                      {Array.isArray(font.font_files) ? font.font_files.length : 1} Styles Available
                    </p>
                  </div>
                  <div className="flex flex-col gap-2">
                    <div className="grid grid-cols-2 gap-2">
                      <button 
                        type="button"
                        onClick={(e) => { e.stopPropagation(); navigate(`/font/${getFontSlug(font)}`); }}
                        className="vintage-btn btn-reverse py-2 text-[10px] flex items-center justify-center gap-1 group/btn cursor-pointer"
                      >
                        <ArrowUpRight size={13} className="transition-transform duration-300 group-hover/btn:translate-x-0.5 group-hover/btn:-translate-y-0.5" /> 
                        EXPLORE
                      </button>
                      <button 
                        type="button"
                        onClick={(e) => { e.stopPropagation(); openTryFree(font); }}
                        className="vintage-btn py-2 text-[10px] flex items-center justify-center gap-1 group/btn cursor-pointer"
                      >
                        <Download size={12} className="transition-transform duration-300 group-hover/btn:translate-y-0.5 opacity-70 group-hover/btn:opacity-100" /> 
                        TRY FREE
                      </button>
                    </div>
                    {affiliateCode && (
                      <button 
                        type="button"
                        onClick={(e) => handleCopyAffiliate(e, font.id)}
                        className="vintage-btn py-2 text-[10px] w-full flex items-center justify-center gap-1.5 uppercase font-bold tracking-wider"
                      >
                        <Copy size={13} className="opacity-60" />
                        <span>{copiedFontId === font.id ? 'COPIED!' : 'COPY AFFILIATE LINK'}</span>
                      </button>
                    )}
                  </div>
                </div>
              </motion.div>
            ))
          )}
        </div>
      </section>

      {/* 3. Type Yourself Section (Pindah ke Bawah Popular Fonts) */}
      {activeTesterFont && (
        <section className="mb-20 md:mb-32 relative z-10 px-4 md:px-8 lg:px-12 w-full mx-auto">
          <div className="divider mb-8">
            <h2 className="text-3xl md:text-5xl font-script capitalize">Type Yourself</h2>
          </div>

          {/* Header Info Font Terpilih & Controller Navigasi Sejajar */}
          <div className="flex flex-col sm:flex-row items-center justify-between gap-4 mb-4 px-2">
            <div className="flex items-center gap-3">
              <span className="text-[10px] font-mono uppercase tracking-[0.25em] text-vintage-accent font-bold">
                Active Font Specimen:
              </span>
              <div className="flex items-center gap-3 flex-wrap">
                <h3 className="text-2xl md:text-3xl font-display capitalize tracking-tight">
                  {activeTesterFont.name}
                </h3>
                {activeTesterFont.metadata?.is_layered && (
                  <span className="bg-vintage-ink text-vintage-paper px-2 py-0.5 text-[8px] font-bold tracking-widest uppercase border border-vintage-ink">
                    ✦ CHROMATIC LAYER READY
                  </span>
                )}
                {(activeTesterFont.metadata?.is_variable || (Array.isArray(activeTesterFont.axes) && activeTesterFont.axes.length > 0)) && (
                  <span className="bg-vintage-paper text-vintage-ink px-2 py-0.5 text-[8px] font-bold tracking-widest uppercase border border-vintage-ink">
                    ◈ VARIABLE
                  </span>
                )}
              </div>
            </div>

            {/* Tombol Controller: [ < ] [ RANDOM TYPEFACE ] [ > ] */}
            <div className="flex items-center gap-1.5">
              {allFonts.length > 1 && (
                <button 
                  type="button"
                  onClick={handlePrevFont}
                  className="vintage-btn p-1.5 text-vintage-ink hover:bg-vintage-ink hover:text-vintage-paper flex items-center justify-center transition-colors"
                  title="Previous Font"
                  aria-label="Previous Font"
                >
                  <ChevronLeft size={14} />
                </button>
              )}

              <button 
                type="button"
                onClick={handleRandomFont}
                className="vintage-btn py-1.5 px-3 text-[10px] flex items-center gap-2 group/btn"
                title="Pick Random Typeface"
              >
                <Shuffle size={12} className="transition-transform group-hover/btn:rotate-180" />
                <span className="font-bold tracking-widest uppercase">RANDOM TYPEFACE</span>
              </button>

              {allFonts.length > 1 && (
                <button 
                  type="button"
                  onClick={handleNextFont}
                  className="vintage-btn p-1.5 text-vintage-ink hover:bg-vintage-ink hover:text-vintage-paper flex items-center justify-center transition-colors"
                  title="Next Font"
                  aria-label="Next Font"
                >
                  <ChevronRight size={14} />
                </button>
              )}
            </div>
          </div>

          {/* Container TypeTester dengan Preset Default Briswood Layered */}
          <div className="relative border border-vintage-ink/20 bg-vintage-paper shadow-sm">
            <TypeTester 
              key={activeTesterFont.id}
              config={{
                ...activeTesterFont,
                family: `"${activeTesterFont.name}"`,
                styleCount: Array.isArray(activeTesterFont.font_files) ? activeTesterFont.font_files.length : 1,
                randomText: activeTesterFont.random_text,
                ...briswoodPreset
              }} 
            />

            {/* Action Footer: Price + Add to Cart + View Detail */}
            <div className="p-4 sm:p-6 md:p-8 bg-vintage-ink/3 border-t border-vintage-ink/20 flex flex-col sm:flex-row items-center justify-between gap-4 sm:gap-6">
              <div className="flex items-center gap-1.5">
                <span className="text-[10px] uppercase font-bold tracking-widest opacity-60">Starting at</span>
                <div className="flex items-center text-vintage-ink font-display text-3xl md:text-4xl">
                  <DollarSign size={24} strokeWidth={2.5} className="text-vintage-accent shrink-0 -mr-0.5" />
                  <span>{activeTesterFont.price || 25}</span>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 w-full sm:w-auto">
                <button 
                  type="button"
                  onClick={() => navigate(`/font/${getFontSlug(activeTesterFont)}`)}
                  className="vintage-btn btn-reverse py-3 px-6 text-xs whitespace-nowrap w-full sm:w-auto flex items-center justify-center gap-2 group/btn cursor-pointer"
                >
                  <ArrowUpRight size={15} className="transition-transform duration-300 group-hover/btn:translate-x-0.5 group-hover/btn:-translate-y-0.5 shrink-0" />
                  <span>EXPLORE</span>
                </button>
                <button 
                  type="button"
                  onClick={() => openTryFree(activeTesterFont)}
                  className="vintage-btn py-3 px-6 text-xs whitespace-nowrap w-full sm:w-auto flex items-center justify-center gap-2 group/btn cursor-pointer"
                >
                  <Download size={14} className="transition-transform duration-300 group-hover/btn:translate-y-0.5 opacity-70 group-hover/btn:opacity-100 shrink-0" />
                  <span>TRY FREE</span>
                </button>
                {affiliateCode && (
                  <button 
                    onClick={(e) => handleCopyAffiliate(e, activeTesterFont.id)}
                    className="vintage-btn py-3 px-6 text-xs whitespace-nowrap w-full sm:w-auto flex items-center justify-center gap-2 font-bold tracking-wider"
                  >
                    <Copy size={15} className="opacity-60" />
                    <span>{copiedFontId === activeTesterFont.id ? 'COPIED!' : 'COPY LINK'}</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        </section>
      )}

      {/* 4. Storewide Promotion Banner (Above Handpicked Fonts) */}
      <HomePromoSection />

      {/* 5. Handpicked Fonts Section (Paling Bawah) */}
      <section className="mb-16 md:mb-24 relative z-10 px-4 md:px-8 lg:px-12 w-full mx-auto">
        <div className="divider">
          <h2 className="text-3xl md:text-5xl font-script capitalize">Handpicked Fonts</h2>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-8 mt-10 items-stretch">
          {!loading && recentFonts.map((font) => (
            <FontCard 
              key={font.id}
              fontName={font.name} 
              price={font.price} 
              primaryIndex={font.metadata?.primary_font_index || 0}
              primaryFile={Array.isArray(font.font_files) ? font.font_files[font.metadata?.primary_font_index || 0] : font.file_url}
              isFontReady={!!loadedPreviewFonts[`${font.name}-preview-${font.metadata?.primary_font_index || 0}`]}
              onTryFree={() => openTryFree(font)}
              onClick={() => navigate(`/font/${getFontSlug(font)}`)}
              affiliateCode={affiliateCode}
              isCopied={copiedFontId === font.id}
              onCopyAffiliate={() => {
                if (!affiliateCode) return;
                navigator.clipboard.writeText(`${window.location.origin}/c/${affiliateCode}/${font.id}`);
                setCopiedFontId(font.id);
                setTimeout(() => setCopiedFontId(null), 2000);
              }}
            />
          ))}
        </div>
      </section>
    </div>
  );
}