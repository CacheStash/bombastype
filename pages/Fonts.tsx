/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from 'react';
import { supabase } from '../lib/supabase';
import { 
  ChevronsLeft, 
  ChevronsRight, 
  ChevronLeft, 
  ChevronRight, 
  ArrowUpRight,
  Download,
  LayoutGrid,
  Type,
  Copy,
  DollarSign
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { useNavigate } from 'react-router-dom';
import { useCart } from '../context/CartContext';
import { loadProtectedFontFace, appendMetricProjectionParam, projectDisplayText } from '../utils/secureFontLoader';
import { SpecimenMarquee } from '../components/SpecimenMarquee';
import { ThumbnailMarquee } from '../components/ThumbnailMarquee';
import VintageProofSheet from '../components/VintageProofSheet';
import { setCachedFonts, setCachedPromos, getFontSlug } from '../utils/fontCache';

// --- HELPERS & CONSTANTS ---
const resolvePreviewUrl = (filename: string, version?: number | string) => {
  if (!filename) return null;
  if (filename.startsWith('http') || filename.startsWith('https')) return filename;
  const v = version ? `?v=${version}` : '';
  return `/api/images/${filename}${v}`;
};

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

// --- COMPONENT: THUMBNAIL CARD (3x4 Style) ---
const ThumbnailCard = ({ font, promo, onTryFree, onView, affiliateCode, copiedFontId, onCopyAffiliate }: any) => {
  const [isHovered, setIsHovered] = useState(false);
  const basePrice = font.price || 25;
  const displayPrice = promo ? (basePrice * (1 - (promo.discount_percent / 100))).toFixed(0) : basePrice;

  return (
    <motion.div 
      layout
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="vintage-card flex flex-col p-0 overflow-hidden h-full cursor-pointer group"
      onClick={onView}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
    >
      <div className="aspect-3/2 w-full bg-transparent border-b border-vintage-ink/15 relative overflow-hidden">
        <ThumbnailMarquee
          images={Array.isArray(font.preview_images) ? font.preview_images : []}
          alt={font.name}
          isHovered={isHovered}
          resolveUrl={(filename) => resolvePreviewUrl(filename, font?.metadata?.preview_version)}
        />
        <div className="absolute top-3 right-3 bg-vintage-paper/95 px-2.5 py-1 text-xs font-semibold tabular-nums border border-vintage-ink/20 flex items-center z-10">
          <DollarSign size={11} strokeWidth={1.75} className="text-vintage-accent shrink-0 mr-0.5" />
          <span>{displayPrice}</span>
        </div>
        {promo && (
          <div className="absolute top-3 left-3 bg-vintage-accent text-vintage-paper px-2 py-1 text-[10px] font-semibold uppercase tracking-normal tabular-nums z-10">
            {promo.discount_percent}% off
          </div>
        )}
      </div>
      <div className="p-6 text-center grow flex flex-col justify-between gap-4">
        <div>
          <h3 className="text-2xl font-display leading-tight capitalize truncate">{font.name}</h3>
          
          {/* Divider & Darker Style Info */}
          <hr className="w-full border-vintage-ink/20 my-4" />
          <p className="text-[10px] font-bold text-vintage-ink/70 uppercase tracking-widest">
            {Array.isArray(font.font_files) ? font.font_files.length : 1} Styles Available
          </p>
        </div>
        <div className="flex flex-col gap-2">
          <div className="grid grid-cols-2 gap-2">
            <button 
              type="button"
              onClick={(e) => { e.stopPropagation(); onView(); }}
              className="vintage-btn btn-reverse py-2 text-[10px] flex items-center justify-center gap-1 group/btn cursor-pointer"
            >
              <ArrowUpRight size={13} className="transition-transform duration-300 group-hover/btn:translate-x-0.5 group-hover/btn:-translate-y-0.5" /> EXPLORE
            </button>
            <button 
              type="button"
              onClick={(e) => { e.stopPropagation(); onTryFree(); }}
              className="vintage-btn py-2 text-[10px] flex items-center justify-center gap-1 group/btn cursor-pointer"
            >
              <Download size={12} className="transition-transform duration-300 group-hover/btn:translate-y-0.5 opacity-70 group-hover/btn:opacity-100" /> TRY FREE
            </button>
          </div>
          {affiliateCode && (
            <button 
              type="button"
              onClick={(e) => onCopyAffiliate(e, font.id)}
              className="vintage-btn py-2 text-[10px] w-full flex items-center justify-center gap-1.5 uppercase font-bold tracking-wider"
            >
              <Copy size={13} className="opacity-60" />
              <span>{copiedFontId === font.id ? 'COPIED!' : 'COPY AFFILIATE LINK'}</span>
            </button>
          )}
        </div>
      </div>
    </motion.div>
  );
};

// --- COMPONENT: CHARACTER CARD (4x3 Style / Text View) ---
const CharacterCard = ({ font, promo, onTryFree, onView, affiliateCode, copiedFontId, onCopyAffiliate, isFontReady }: any) => {
  const primaryIdx = font.metadata?.primary_font_index || 0;
  const files = Array.isArray(font.font_files) ? font.font_files : [font.file_url];
  const primaryFile = files[primaryIdx] || files[0];
  const basePrice = font.price || 25;
  const displayPrice = promo ? (basePrice * (1 - (promo.discount_percent / 100))).toFixed(0) : basePrice;
  const readyClass = isFontReady ? 'opacity-100' : 'opacity-0';

  return (
    <motion.div 
      layout
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      onClick={onView}
      className="vintage-card flex flex-col items-center text-center h-full p-6 pt-10 cursor-pointer group bg-transparent"
    >
      {/* 1. Header: Nama Font */}
      <div className="h-6 flex items-center justify-center shrink-0 mb-4">
        <p className="text-[15px] capitalize tracking-widest text-vintage-accent font-bold">{font.name}</p>
      </div>
      
      <hr className="w-full border-vintage-ink mb-4 shrink-0" />
      
      {/* 2. Tengah Atas: Preview Huruf A-Z */}
      <div className="w-full px-2 overflow-hidden bg-vintage-ink/1 shrink-0">
        <SpecimenMarquee
          text={projectDisplayText('ABCDEFGHIJKLMNOPQRSTUVWXYZ', primaryFile)}
          isFontReady={isFontReady}
          className={`text-4xl md:text-6xl leading-[1.6] tracking-tight py-6 transition-opacity duration-200 ${readyClass}`}
          style={{ 
            fontFamily: `"${font.name}-preview-${primaryIdx}"`,
            fontVariantLigatures: "none" 
          }}
        />
      </div>
      
      <hr className="w-full border-vintage-ink/20 shrink-0 my-0" />
      
      {/* 3. Tengah Bawah: Angka 0-9 (Fix Terpotong dengan transform) */}
      <div className="w-full px-2 overflow-hidden bg-vintage-ink/1 flex items-center justify-center shrink-0 py-2 md:py-4">
        <SpecimenMarquee
          text={projectDisplayText('0123456789', primaryFile)}
          isFontReady={isFontReady}
          className={`text-4xl md:text-6xl leading-none tracking-tight text-vintage-ink transition-opacity duration-200 ${readyClass}`}
          style={{ 
            fontFamily: `"${font.name}-preview-${primaryIdx}"`,
            transform: 'translateY(0.05em)' 
          }}
        />
      </div>

      <hr className="w-full border-vintage-ink/20 shrink-0 my-0" />

      {/* 4. Lowercase a-z */}
      <div className="w-full px-2 overflow-hidden bg-vintage-ink/2 flex items-center justify-center shrink-0">
        <SpecimenMarquee
          text={projectDisplayText('abcdefghijklmnopqrstuvwxyz', primaryFile)}
          isFontReady={isFontReady}
          className={`text-3xl md:text-5xl leading-[1.6] tracking-tight py-4 text-vintage-ink transition-opacity duration-200 ${readyClass}`}
          style={{ 
            fontFamily: `"${font.name}-preview-${primaryIdx}"`,
            fontVariantLigatures: "none" 
          }}
        />
      </div>

      <hr className="w-full border-vintage-ink/20 shrink-0 my-0" />
      <SlantedSpacer />
      <hr className="w-full border-vintage-ink/20 shrink-0 my-0" />

      {/* 5. Footer: Harga & Buttons */}
      <div className="mt-8 w-full flex flex-col gap-3">
        <div className="text-base md:text-lg font-bold text-vintage-ink tracking-tight flex items-center justify-center mb-2">
          <span className="opacity-60 mr-1.5">Starting at</span>
          <div className="inline-flex items-center text-vintage-ink font-bold">
            <DollarSign size={16} strokeWidth={2.5} className="text-vintage-accent shrink-0 -mr-0.5" />
            <span>{displayPrice}</span>
          </div>
          {promo && (
            <span className="ml-2 text-xs line-through opacity-30 decoration-vintage-accent inline-flex items-center">
              <DollarSign size={12} strokeWidth={2} className="shrink-0 -mr-0.5" />
              {basePrice}
            </span>
          )}
        </div>
        
        <button 
          type="button"
          onClick={(e) => { e.stopPropagation(); onView(); }} 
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
            type="button"
            onClick={(e) => onCopyAffiliate(e, font.id)}
            className="vintage-btn py-3 text-[12px] w-full flex items-center justify-center gap-2 font-bold tracking-wider"
          >
            <Copy size={15} className="opacity-60" />
            <span>{copiedFontId === font.id ? 'COPIED!' : 'COPY LINK'}</span>
          </button>
        )}
      </div>
    </motion.div>
  );
};

// --- MAIN COMPONENT ---
const Fonts: React.FC = () => {
  const [fonts, setFonts] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [promos, setPromos] = useState<any[]>([]);
  const [viewMode, setViewMode] = useState<'thumbnail' | 'character'>('thumbnail');
  const [activePromoId, setActivePromoId] = useState<string | null>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [affiliateCode, setAffiliateCode] = useState<string | null>(null);
  const [copiedFontId, setCopiedFontId] = useState<string | null>(null);
  
  const navigate = useNavigate();
  const { openTryFree } = useCart();
  const [loadedPreviewFonts, setLoadedPreviewFonts] = useState<Record<string, boolean>>({});
  const fontsPerPage = 12;

  useEffect(() => { fetchData(); }, []);

  useEffect(() => {
    if (fonts.length > 0) {
      // Load primary font for each typeface using alphanumeric subset & isolated family name
      fonts.forEach(f => {
        const files = Array.isArray(f.font_files) ? f.font_files : [f.file_url];
        const pIdx = f.metadata?.primary_font_index || 0;
        const primaryFile = files[pIdx] || files[0];
        if (!primaryFile) return;
        const version = new Date(f.updated_at || f.created_at || Date.now()).getTime();
        const baseUrl = primaryFile.startsWith('http') || primaryFile.startsWith('/') 
          ? primaryFile 
          : `/api/fonts-preview/${primaryFile}?subset=alphanumeric&v=s4_${version}`;
        const url = appendMetricProjectionParam(baseUrl, primaryFile);
        const familyKey = `${f.name}-preview-${pIdx}`;
        loadProtectedFontFace(familyKey, url)
          .then(() => setLoadedPreviewFonts(prev => (prev[familyKey] ? prev : { ...prev, [familyKey]: true })))
          .catch(() => setLoadedPreviewFonts(prev => (prev[familyKey] ? prev : { ...prev, [familyKey]: true })));
      });
    }
  }, [fonts]);

  const fetchData = async () => {
    setLoading(true);
    const [fontsRes, promosRes, sessionRes] = await Promise.all([
      supabase.from('fonts').select('*').order('display_order', { ascending: true }),
      supabase.from('promotions').select('*').eq('is_active', true),
      supabase.auth.getSession()
    ]);
    if (fontsRes.data) {
      const publicFonts = fontsRes.data.filter((f: any) => !f.metadata?.is_draft);
      setFonts(publicFonts);
      setCachedFonts(publicFonts);
    }
    if (promosRes.data) {
      setPromos(promosRes.data);
      setCachedPromos(promosRes.data);
    }
    if (sessionRes.data.session?.user) {
      const { data: affData } = await supabase
        .from('affiliates')
        .select('affiliate_code')
        .eq('user_id', sessionRes.data.session.user.id)
        .maybeSingle();
      if (affData?.affiliate_code) {
        setAffiliateCode(affData.affiliate_code);
      }
    }
    setLoading(false);
  };

  const handleCopyAffiliate = (e: React.MouseEvent, fontId: string) => {
    e.stopPropagation();
    if (!affiliateCode) return;
    navigator.clipboard.writeText(`${window.location.origin}/c/${affiliateCode}/${fontId}`);
    setCopiedFontId(fontId);
    setTimeout(() => setCopiedFontId(null), 2000);
  };

  const getActivePromo = (fontId: string) => {
    const now = new Date();
    return promos.find(p => {
      const start = new Date(p.start_date);
      const end = new Date(p.end_date);
      const isTargeted = p.type === 'global' || p.font_ids?.includes(fontId);
      return now >= start && now <= end && isTargeted;
    });
  };

  const filteredFonts = fonts.filter(font => {
    if (!activePromoId) return true;
    const promo = promos.find(p => p.id === activePromoId);
    if (!promo || promo.type === 'global') return true;
    const fontIds = typeof promo.font_ids === 'string' ? JSON.parse(promo.font_ids) : (promo.font_ids || []);
    return fontIds.includes(font.id);
  });

  const totalPages = Math.ceil(filteredFonts.length / fontsPerPage);
  const currentFonts = filteredFonts.slice((currentPage - 1) * fontsPerPage, currentPage * fontsPerPage);

  return (
    <div className="relative z-10 text-vintage-ink selection:bg-vintage-ink selection:text-vintage-paper min-h-screen bg-transparent overflow-x-hidden">
      <div className="max-w-full mx-auto">
        <section className="text-center mb-16 md:mb-24 max-w-3xl mx-auto relative z-10 px-4 pt-12">
          <motion.p initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="text-[9px] md:text-[11px] uppercase tracking-[0.3em] font-bold text-vintage-accent mb-4">
            Archive & Library
          </motion.p>
          <motion.h2 className="text-4xl sm:text-5xl md:text-7xl lg:text-8xl font-display mb-6 leading-tight text-vintage-ink">
            All Fonts
          </motion.h2>
          <motion.p className="text-base md:text-lg lg:text-xl italic text-vintage-ink/60 leading-relaxed">
            Browse our complete collection of retail and custom typefaces.
          </motion.p>
        </section>

        {/* VIEW MODE TOGGLE & PROMO BAR */}
        <div className="sticky top-0 z-60 bg-vintage-paper/80 backdrop-blur-md border-y border-vintage-ink w-full">
          <div className="flex flex-col md:flex-row items-stretch md:items-center">
            <div className="flex-1 flex items-center gap-4 px-6 py-4 border-b md:border-b-0 md:border-r border-vintage-ink overflow-x-auto custom-scrollbar">
              <span className="text-[10px] font-black uppercase tracking-widest shrink-0">Offers:</span>
              <div className="flex gap-2">
                {promos.filter(p => new Date() >= new Date(p.start_date) && new Date() <= new Date(p.end_date)).length > 0 ? (
                  promos.filter(p => new Date() >= new Date(p.start_date) && new Date() <= new Date(p.end_date)).map(promo => (
                    <button
                      key={promo.id}
                      onClick={() => { setActivePromoId(activePromoId === promo.id ? null : promo.id); setCurrentPage(1); }}
                      className={`px-3 py-1 border border-vintage-ink text-[10px] font-bold uppercase transition-colors whitespace-nowrap ${activePromoId === promo.id ? 'bg-vintage-ink text-vintage-paper' : 'hover:bg-vintage-ink/5'}`}
                    >
                      {promo.name} <span className="text-vintage-accent">-{promo.discount_percent}%</span>
                    </button>
                  ))
                ) : (
                  <span className="text-[9px] font-bold uppercase tracking-widest text-vintage-ink/60 italic py-1">No active offers available</span>
                )}
              </div>
            </div>

            {/* View Toggle - Enhanced Active & Hover Effects */}
            <div className="flex items-center gap-3 px-6 py-4 bg-transparent">
              <span className="text-[10px] font-black uppercase tracking-widest mr-1 opacity-50">View:</span>
              <button 
                onClick={() => setViewMode('thumbnail')}
                className={`p-2.5 border transition-colors duration-300 group ${
                  viewMode === 'thumbnail' 
                  ? 'bg-vintage-ink! text-vintage-background! border-vintage-ink' 
                  : 'bg-transparent border-vintage-ink/20 text-vintage-ink/40 hover:text-vintage-ink'
                }`}
                title="Thumbnail View"
              >
                <LayoutGrid size={18} className={`transition-transform duration-500 ${viewMode === 'thumbnail' ? 'opacity-100' : 'opacity-40 group-hover:rotate-90 group-hover:opacity-100'}`} />
              </button>
              <button 
                onClick={() => setViewMode('character')}
                className={`p-2.5 border transition-colors duration-300 group ${
                  viewMode === 'character' 
                  ? 'bg-vintage-ink! text-vintage-background! border-vintage-ink' 
                  : 'bg-transparent border-vintage-ink/20 text-vintage-ink/40 hover:text-vintage-ink'
                }`}
                title="Character Preview"
              >
                <Type size={18} className={`transition-transform duration-500 ${viewMode === 'character' ? 'opacity-100' : 'opacity-40 group-hover:rotate-90 group-hover:opacity-100'}`} />
              </button>
            </div>
          </div>
        </div>

        {/* FONT GRID */}
        <main className="px-4 py-12 md:px-8">
          {loading ? (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
              {[1,2,3,4,5,6].map(i => <div key={i} className="h-80 bg-transparent animate-pulse border border-vintage-ink/10" />)}
            </div>
          ) : currentFonts.length > 0 ? (
            <AnimatePresence mode="wait">
              {viewMode === 'character' ? (
                <motion.div
                  key="character-proof-sheet"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                >
                  <VintageProofSheet
                    fonts={currentFonts}
                    loading={loading}
                    onTryFree={openTryFree}
                    title="BombasType Catalog"
                    affiliateCode={affiliateCode}
                    copiedFontId={copiedFontId}
                    onCopyAffiliate={handleCopyAffiliate}
                  />
                </motion.div>
              ) : (
                <motion.div 
                  key={viewMode}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  className="grid gap-8 grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4"
                >
                  {currentFonts.map((font) => {
                    const promo = getActivePromo(font.id);
                    return (
                      <ThumbnailCard
                        key={font.id}
                        font={font}
                        promo={promo}
                        onTryFree={() => openTryFree(font)}
                        onView={() => navigate(`/font/${getFontSlug(font)}`)}
                        affiliateCode={affiliateCode}
                        copiedFontId={copiedFontId}
                        onCopyAffiliate={handleCopyAffiliate}
                      />
                    );
                  })}
                </motion.div>
              )}
            </AnimatePresence>
          ) : (
            <div className="text-center py-20 opacity-40 font-bold uppercase tracking-widest">No matching fonts found.</div>
          )}
        </main>

        {/* PAGINATION */}
        {totalPages > 1 && (
          <div className="grid grid-cols-[1fr_1fr_2fr_1fr_1fr] w-full border-y border-vintage-ink bg-transparent relative z-50">
            <button onClick={() => { setCurrentPage(1); window.scrollTo({ top: 0, behavior: 'smooth' }); }} disabled={currentPage === 1} className="flex items-center justify-center py-8 border-r border-vintage-ink hover:bg-vintage-ink hover:text-vintage-paper transition-colors disabled:opacity-20 group">
              <ChevronsLeft size={32} strokeWidth={1} className="transition-transform group-hover:-translate-x-1" />
            </button>
            <button onClick={() => { setCurrentPage(prev => Math.max(1, prev - 1)); window.scrollTo({ top: 0, behavior: 'smooth' }); }} disabled={currentPage === 1} className="flex items-center justify-center py-8 border-r border-vintage-ink hover:bg-vintage-ink hover:text-vintage-paper transition-colors disabled:opacity-20 group">
              <ChevronLeft size={32} strokeWidth={1} className="transition-transform group-hover:-translate-x-1" />
            </button>
            <div className="flex items-center justify-center py-8 border-r border-vintage-ink text-[11px] font-bold uppercase tracking-widest">
              Page {currentPage} / {totalPages}
            </div>
            <button onClick={() => { setCurrentPage(prev => Math.min(totalPages, prev + 1)); window.scrollTo({ top: 0, behavior: 'smooth' }); }} disabled={currentPage === totalPages} className="flex items-center justify-center py-8 border-r border-vintage-ink hover:bg-vintage-ink hover:text-vintage-paper transition-colors disabled:opacity-20 group">
              <ChevronRight size={32} strokeWidth={1} className="transition-transform group-hover:translate-x-1" />
            </button>
            <button onClick={() => { setCurrentPage(totalPages); window.scrollTo({ top: 0, behavior: 'smooth' }); }} disabled={currentPage === totalPages} className="flex items-center justify-center py-8 hover:bg-vintage-ink hover:text-vintage-paper transition-colors disabled:opacity-20 group">
              <ChevronsRight size={32} strokeWidth={1} className="transition-transform group-hover:translate-x-1" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

export default Fonts;