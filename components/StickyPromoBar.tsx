import React, { useState, useMemo } from 'react';
import { useLocation } from 'react-router-dom';
import { Tag, Check, Copy, X } from 'lucide-react';
import { getActiveStorePromo } from '../utils/promoSchedule';
import { useCart } from '../context/CartContext';

/**
 * Top Announcement Bar (Refined Vintage Heritage)
 * Placed cleanly above Navbar across storefront pages — zero overlap with BackToTop or License Guide.
 */
const StickyPromoBar: React.FC = () => {
  const { pathname } = useLocation();
  const { setPendingPromoCode, pendingPromoCode } = useCart();
  const [dismissed, setDismissed] = useState(false);
  const [copied, setCopied] = useState(false);

  const promo = useMemo(() => getActiveStorePromo(), []);

  const isHiddenRoute =
    pathname.startsWith('/backstage') ||
    pathname.startsWith('/admin') ||
    pathname.startsWith('/checkout') ||
    pathname.startsWith('/user/receipt');

  if (dismissed || isHiddenRoute) return null;

  const isApplied = pendingPromoCode === promo.code;

  const handleApplyAndCopy = () => {
    setPendingPromoCode(promo.code);
    try {
      navigator.clipboard.writeText(promo.code);
    } catch (_) {}
    setCopied(true);
    setTimeout(() => setCopied(false), 2400);
  };

  return (
    <div
      className="w-full bg-vintage-ink text-vintage-paper border-b border-vintage-ink/20 px-4 py-2 text-center relative z-40 print:hidden"
      role="region"
      aria-label="Active Store Offer"
    >
      <div className="max-w-6xl mx-auto flex flex-wrap items-center justify-center gap-x-3 gap-y-1.5 pr-6 text-[11px] font-sans">
        <span className="inline-flex items-center gap-1.5 font-bold uppercase tracking-[0.16em] text-vintage-accent">
          <Tag size={12} /> {promo.discountPercent}% OFF · {promo.title}
        </span>
        <span className="text-vintage-paper/80 hidden sm:inline">
          Applies to all fonts &amp; commercial/corporate licenses · {promo.endsLabel}
        </span>
        <span className="inline-flex items-center gap-2">
          <code className="px-2 py-0.5 bg-vintage-paper/10 border border-vintage-paper/25 font-mono text-[10px] font-bold tracking-wider">
            {promo.code}
          </code>
          <button
            type="button"
            onClick={handleApplyAndCopy}
            className="px-2.5 py-0.5 bg-vintage-paper text-vintage-ink text-[9px] font-bold uppercase tracking-widest hover:bg-vintage-accent hover:text-vintage-paper transition-colors inline-flex items-center gap-1 cursor-pointer"
          >
            {copied || isApplied ? (
              <>
                <Check size={10} /> {copied ? 'Applied' : 'Active'}
              </>
            ) : (
              <>
                <Copy size={10} /> Copy &amp; Apply
              </>
            )}
          </button>
        </span>
      </div>

      <button
        type="button"
        onClick={() => setDismissed(true)}
        className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-vintage-paper/50 hover:text-vintage-paper transition-colors cursor-pointer"
        aria-label="Dismiss announcement"
      >
        <X size={13} />
      </button>
    </div>
  );
};

export default StickyPromoBar;
