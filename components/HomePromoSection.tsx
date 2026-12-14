import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Tag, Check, Copy, ArrowRight } from 'lucide-react';
import { getActiveStorePromo } from '../utils/promoSchedule';
import { useCart } from '../context/CartContext';

const HomePromoSection: React.FC = () => {
  const promo = useMemo(() => getActiveStorePromo(), []);
  const { setPendingPromoCode, pendingPromoCode } = useCart();
  const [copied, setCopied] = useState(false);

  const isApplied = pendingPromoCode === promo.code;

  const handleApply = () => {
    setPendingPromoCode(promo.code);
    try {
      navigator.clipboard.writeText(promo.code);
    } catch (_) {}
    setCopied(true);
    setTimeout(() => setCopied(false), 2400);
  };

  return (
    <section id="home-promo-section" className="max-w-6xl mx-auto px-4 md:px-8 my-16 md:my-20">
      <div className="border border-vintage-ink/20 bg-white/55 p-8 md:p-12 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-8">
        <div className="space-y-2.5 max-w-2xl">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.25em] text-vintage-accent">
              <Tag size={12} /> {promo.title}
            </span>
            <span className="text-[10px] font-mono uppercase tracking-wider px-2 py-0.5 border border-vintage-ink/20 text-vintage-ink/70">
              {promo.endsLabel}
            </span>
          </div>

          <h2 className="text-3xl md:text-5xl font-display tracking-tight text-vintage-ink leading-tight">
            {promo.discountPercent}% Off Every Font &amp; Commercial License
          </h2>

          <p className="text-sm md:text-base font-serif italic text-vintage-ink/75 leading-relaxed">
            Use code <strong className="not-italic font-mono text-vintage-ink">{promo.code}</strong> at checkout. Valid on all Desktop, Web, Logo &amp; Branding, Broadcast, and Corporate licenses — stackable with multi-license bundle savings.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row lg:flex-col items-stretch sm:items-center lg:items-end gap-3 w-full lg:w-auto shrink-0">
          <div className="flex items-center gap-2 border border-dashed border-vintage-ink/40 bg-vintage-paper px-4 py-2.5 justify-between">
            <span className="font-mono text-sm font-bold tracking-[0.2em] text-vintage-ink">
              {promo.code}
            </span>
            <button
              type="button"
              onClick={handleApply}
              className="px-3 py-1.5 bg-vintage-ink text-vintage-paper text-[10px] font-bold uppercase tracking-widest hover:opacity-90 transition-opacity inline-flex items-center gap-1.5 cursor-pointer"
            >
              {copied || isApplied ? (
                <>
                  <Check size={12} /> {copied ? 'Applied' : 'Active'}
                </>
              ) : (
                <>
                  <Copy size={12} /> Copy &amp; Apply
                </>
              )}
            </button>
          </div>

          <Link
            to="/fonts"
            className="vintage-btn btn-reverse px-6 py-3 text-[10px] font-bold uppercase tracking-[0.25em] inline-flex items-center justify-center gap-2"
          >
            Browse All Fonts <ArrowRight size={13} />
          </Link>
        </div>
      </div>
    </section>
  );
};

export default HomePromoSection;
