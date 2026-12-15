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
    <section
      id="home-promo-section"
      className="w-full mx-auto px-4 md:px-8 lg:px-12 my-16 md:my-24 relative z-10"
    >
      <div className="w-full border border-vintage-ink/25 bg-vintage-ink text-vintage-paper p-8 md:p-12 lg:p-14 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-8">
        <div className="space-y-3 max-w-2xl">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="inline-flex items-center gap-1.5 text-[10px] font-sans font-bold uppercase tracking-[0.24em] text-amber-300">
              <Tag size={12} /> {promo.title}
            </span>
            <span className="text-[10px] font-mono uppercase tracking-wider px-2.5 py-0.5 border border-vintage-paper/25 text-vintage-paper/80">
              {promo.endsLabel}
            </span>
          </div>

          <h2 className="text-3xl md:text-5xl font-display tracking-tight text-vintage-paper leading-tight">
            {promo.discountPercent}% Off Every Font &amp; Commercial License
          </h2>

          <p className="text-sm md:text-base font-sans text-vintage-paper/90 leading-relaxed">
            Use code <strong className="font-mono text-amber-300">{promo.code}</strong> at checkout. Valid on all Print/Desktop, Web, Social Media, Logo &amp; Branding, App/Game, Broadcast, and Corporate licenses — stackable with multi-license bundle savings.
          </p>
        </div>

        {/* Aligned Equal-Width Action Column */}
        <div className="flex flex-col items-stretch gap-3 w-full sm:w-[260px] shrink-0">
          <div className="w-full flex items-center justify-between gap-2 border border-dashed border-vintage-paper/35 bg-vintage-paper/10 px-4 py-2.5">
            <span className="font-mono text-sm font-bold tracking-[0.18em] text-vintage-paper">
              {promo.code}
            </span>
            <button
              type="button"
              onClick={handleApply}
              className="px-3 py-1.5 bg-vintage-paper text-vintage-ink text-[10px] font-sans font-bold uppercase tracking-widest hover:bg-amber-300 hover:text-vintage-ink transition-colors inline-flex items-center gap-1.5 cursor-pointer shrink-0"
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
            className="w-full px-5 py-3.5 bg-vintage-paper text-vintage-ink border border-vintage-paper text-[10px] font-sans font-bold uppercase tracking-[0.22em] hover:bg-amber-300 hover:border-amber-300 transition-colors inline-flex items-center justify-center gap-2"
          >
            Browse All Fonts <ArrowRight size={13} />
          </Link>
        </div>
      </div>
    </section>
  );
};

export default HomePromoSection;
