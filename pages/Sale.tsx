/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ArrowRight, Clock, Tag, Check } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useCart } from '../context/CartContext';
import { getFontSlug } from '../utils/fontCache';

const resolvePreviewUrl = (filename?: string) => {
  if (!filename) return null;
  if (filename.startsWith('http')) return filename;
  return `/api/images/${filename}`;
};

const formatCountdown = (ms: number) => {
  if (ms <= 0) return { days: '00', hours: '00', mins: '00', secs: '00' };
  const totalSec = Math.floor(ms / 1000);
  const days = String(Math.floor(totalSec / 86400)).padStart(2, '0');
  const hours = String(Math.floor((totalSec % 86400) / 3600)).padStart(2, '0');
  const mins = String(Math.floor((totalSec % 3600) / 60)).padStart(2, '0');
  const secs = String(totalSec % 60).padStart(2, '0');
  return { days, hours, mins, secs };
};

const Sale: React.FC = () => {
  const { openConfigurator } = useCart();
  const [promos, setPromos] = useState<any[]>([]);
  const [fonts, setFonts] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [now, setNow] = useState(() => Date.now());
  const [email, setEmail] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [subscribed, setSubscribed] = useState(false);

  useEffect(() => {
    const prevTitle = document.title;
    document.title = 'Special Offers & Typeface Deals | Bombastype';
    return () => { document.title = prevTitle; };
  }, []);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    const loadData = async () => {
      try {
        const [promoRes, fontRes] = await Promise.all([
          supabase.from('promotions').select('*').eq('is_active', true),
          supabase.from('fonts').select('*').order('created_at', { ascending: false })
        ]);
        if (promoRes.data) setPromos(promoRes.data);
        if (fontRes.data) setFonts(fontRes.data.filter((f: any) => !f.metadata?.is_draft));
      } catch (err) {
        console.error('Failed to load sale data:', err);
      } finally {
        setLoading(false);
      }
    };
    loadData();
  }, []);

  const activePromos = useMemo(() => {
    return promos
      .filter((p) => {
        const start = new Date(p.start_date).getTime();
        const end = new Date(p.end_date).getTime();
        return now >= start && now <= end;
      })
      .sort((a, b) => (b.discount_percent || 0) - (a.discount_percent || 0));
  }, [promos, now]);

  const primaryPromo = activePromos[0] || null;
  const countdown = primaryPromo
    ? formatCountdown(new Date(primaryPromo.end_date).getTime() - now)
    : null;

  const discountedFonts = useMemo(() => {
    if (activePromos.length === 0) return [];
    return fonts
      .map((font) => {
        const matched = activePromos.find((p) => {
          const ids = typeof p.font_ids === 'string' ? JSON.parse(p.font_ids) : (p.font_ids || []);
          return p.type === 'global' || ids.includes(font.id);
        });
        if (!matched) return null;
        return { font, promo: matched };
      })
      .filter(Boolean) as Array<{ font: any; promo: any }>;
  }, [fonts, activePromos]);

  const handleWaitlistSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = email.trim().toLowerCase();
    if (!cleaned || !cleaned.includes('@')) return;
    setSubmitting(true);
    try {
      await supabase
        .from('fontsubscribers')
        .upsert({ email: cleaned, source: 'sale_waitlist', status: 'active' }, { onConflict: 'email' });
      setSubscribed(true);
      setEmail('');
    } catch (err) {
      console.error('Waitlist signup failed:', err);
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center uppercase font-bold tracking-[0.3em] text-xs text-vintage-ink animate-pulse">
        LOADING_ARCHIVE_OFFERS...
      </div>
    );
  }

  return (
    <div className="pb-24 relative z-10 text-vintage-ink px-4 md:px-8 max-w-[1600px] mx-auto">
      {primaryPromo && discountedFonts.length > 0 ? (
        <>
          {/* ACTIVE EVENT HERO */}
          <section className="text-center pt-12 pb-16 border-b border-vintage-ink/20 mb-14 max-w-4xl mx-auto">
            <span className="inline-flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.3em] text-vintage-accent border border-vintage-accent/40 px-4 py-1.5 mb-6">
              <Tag size={12} /> Limited-Time Foundry Event
            </span>
            <motion.h1
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              className="text-4xl sm:text-6xl md:text-7xl font-display leading-tight tracking-tight mb-4"
            >
              {primaryPromo.name}
            </motion.h1>
            <p className="text-base md:text-lg italic font-serif text-vintage-ink/70 max-w-2xl mx-auto mb-10">
              {primaryPromo.description || `Save up to ${primaryPromo.discount_percent}% on official commercial typeface licenses.`}
            </p>

            {/* LIVE COUNTDOWN */}
            {countdown && (
              <div className="inline-flex flex-wrap items-center justify-center gap-3 md:gap-5 border border-vintage-ink bg-vintage-paper/80 px-6 py-4">
                <span className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.25em] text-vintage-accent">
                  <Clock size={14} /> Ends In
                </span>
                {[
                  { val: countdown.days, label: 'Days' },
                  { val: countdown.hours, label: 'Hrs' },
                  { val: countdown.mins, label: 'Min' },
                  { val: countdown.secs, label: 'Sec' }
                ].map((unit) => (
                  <div key={unit.label} className="text-center min-w-[46px]">
                    <span className="block text-2xl md:text-3xl font-mono font-bold leading-none">{unit.val}</span>
                    <span className="block text-[9px] uppercase tracking-widest text-vintage-ink/50 mt-1">{unit.label}</span>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* DISCOUNTED FONTS GRID */}
          <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-8">
            {discountedFonts.map(({ font, promo }) => {
              const slug = getFontSlug(font);
              const imgUrl = Array.isArray(font.preview_images) && font.preview_images[0]
                ? resolvePreviewUrl(font.preview_images[0])
                : null;
              const basePrice = Number(font.price) || 25;
              const salePrice = (basePrice * (1 - (promo.discount_percent || 0) / 100)).toFixed(0);

              return (
                <div key={font.id} className="border border-vintage-ink/25 bg-white/40 flex flex-col justify-between group hover:border-vintage-ink transition-colors">
                  <div>
                    <Link to={`/font/${slug}`} className="block relative aspect-[3/2] overflow-hidden bg-vintage-ink/5 border-b border-vintage-ink/15">
                      {imgUrl ? (
                        <img
                          src={imgUrl}
                          alt={`${font.name} specimen`}
                          loading="lazy"
                          className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-500"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center font-display text-3xl text-vintage-ink/30">
                          {font.name}
                        </div>
                      )}
                      <span className="absolute top-3 left-3 bg-vintage-ink text-vintage-paper text-[10px] font-bold uppercase tracking-[0.2em] px-3 py-1">
                        {promo.discount_percent}% OFF
                      </span>
                    </Link>

                    <div className="p-6">
                      <div className="flex items-start justify-between gap-4 mb-2">
                        <Link to={`/font/${slug}`} className="text-2xl font-display tracking-tight capitalize hover:text-vintage-accent transition-colors">
                          {font.name}
                        </Link>
                        <div className="text-right shrink-0 font-mono">
                          <span className="text-xs line-through text-vintage-ink/40 mr-2">${basePrice}</span>
                          <span className="text-lg font-bold text-vintage-accent">${salePrice}</span>
                        </div>
                      </div>
                      <p className="text-xs font-serif italic text-vintage-ink/60 line-clamp-2">
                        {font.description || 'Commercial desktop, web & branding typeface family.'}
                      </p>
                    </div>
                  </div>

                  <div className="p-6 pt-0 flex gap-2">
                    <Link
                      to={`/font/${slug}`}
                      className="vintage-btn flex-1 py-3 text-center text-[10px] font-bold uppercase tracking-[0.2em] bg-transparent border border-vintage-ink/30 hover:bg-vintage-ink hover:text-vintage-paper transition-colors"
                    >
                      Specimen
                    </Link>
                    <button
                      type="button"
                      onClick={() =>
                        openConfigurator({
                          ...font,
                          trialFileUrl: font.trial_file_url,
                          activeDiscount: promo.discount_percent,
                          directCheckout: false
                        })
                      }
                      className="vintage-btn flex-1 py-3 text-[10px] font-bold uppercase tracking-[0.2em] bg-vintage-ink! text-vintage-paper! hover:opacity-90 transition-opacity cursor-pointer"
                    >
                      Select License
                    </button>
                  </div>
                </div>
              );
            })}
          </section>
        </>
      ) : (
        /* NO ACTIVE PROMO FALLBACK */
        <section className="max-w-2xl mx-auto text-center py-20">
          <span className="text-[10px] font-bold uppercase tracking-[0.3em] text-vintage-accent block mb-4">
            Seasonal Releases &amp; Deals
          </span>
          <h1 className="text-4xl md:text-6xl font-display leading-tight mb-6">
            No Active Sale Right Now
          </h1>
          <p className="text-base italic font-serif text-vintage-ink/70 mb-10 leading-relaxed">
            Join our early-access list to receive private discount codes and first notice whenever a foundry sale goes live.
          </p>

          {subscribed ? (
            <div className="inline-flex items-center gap-2 border border-vintage-ink px-6 py-4 text-xs font-bold uppercase tracking-[0.2em] mb-10">
              <Check size={16} className="text-vintage-accent" /> You are on the priority sale list.
            </div>
          ) : (
            <form onSubmit={handleWaitlistSubmit} className="flex flex-col sm:flex-row gap-3 max-w-md mx-auto mb-10">
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Enter your email address"
                className="flex-1 border border-vintage-ink bg-white/60 px-4 py-3 text-xs font-mono outline-none focus:bg-white"
              />
              <button
                type="submit"
                disabled={submitting}
                className="vintage-btn bg-vintage-ink! text-vintage-paper! px-6 py-3 text-[10px] font-bold uppercase tracking-[0.25em] disabled:opacity-50 cursor-pointer"
              >
                {submitting ? 'Saving...' : 'Notify Me'}
              </button>
            </form>
          )}

          <div>
            <Link
              to="/fonts"
              className="inline-flex items-center gap-3 text-xs font-bold uppercase tracking-[0.25em] border-b border-vintage-ink pb-1 hover:text-vintage-accent hover:border-vintage-accent transition-colors"
            >
              Explore Full Typeface Archive <ArrowRight size={14} />
            </Link>
          </div>
        </section>
      )}
    </div>
  );
};

export default Sale;
