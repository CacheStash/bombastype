import React, { useState, useMemo, useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { Tag, Check, Copy, X } from 'lucide-react';
import { getActiveStorePromo } from '../utils/promoSchedule';
import { useCart } from '../context/CartContext';
import { PROMO_MODAL_EVENT, shouldDeferStickyPromoBar } from './PromoModal';

/**
 * Sticky Promo Bar pinned underneath Navbar (Refined Vintage Heritage)
 * - Larger/more prominent before scrolling down, compacts smoothly after scroll > 40px
 * - Auto-collapses smoothly when #home-promo-section enters viewport on Home, or when promo is already applied on Checkout
 * - Reappears automatically when scrolling back up
 */
const StickyPromoBar: React.FC = () => {
  const { pathname } = useLocation();
  const { setPendingPromoCode, pendingPromoCode } = useCart();
  const [dismissed, setDismissed] = useState(false);
  const [copied, setCopied] = useState(false);
  const [isCompact, setIsCompact] = useState(false);
  const [hiddenByHomeSection, setHiddenByHomeSection] = useState(false);
  const [hiddenByModal, setHiddenByModal] = useState<boolean>(() =>
    shouldDeferStickyPromoBar(pathname, Boolean(pendingPromoCode))
  );

  const promo = useMemo(() => getActiveStorePromo(), []);

  useEffect(() => {
    setHiddenByModal(shouldDeferStickyPromoBar(pathname, Boolean(pendingPromoCode)));
    const onModalState = (e: Event) => {
      const detail = (e as CustomEvent<{ active?: boolean }>).detail;
      setHiddenByModal(Boolean(detail?.active));
    };
    window.addEventListener(PROMO_MODAL_EVENT, onModalState);
    return () => window.removeEventListener(PROMO_MODAL_EVENT, onModalState);
  }, [pathname, pendingPromoCode]);

  useEffect(() => {
    const onScroll = () => setIsCompact(window.scrollY > 40);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    setHiddenByHomeSection(false);
    let observer: IntersectionObserver | null = null;
    let rafId = 0;

    const attach = () => {
      const target = document.getElementById('home-promo-section');
      if (!target) return;
      observer = new IntersectionObserver(
        (entries) => {
          setHiddenByHomeSection(Boolean(entries[0]?.isIntersecting));
        },
        { threshold: 0.12 }
      );
      observer.observe(target);
    };

    rafId = requestAnimationFrame(attach);
    const timer = window.setTimeout(() => {
      if (!observer) attach();
    }, 350);

    return () => {
      cancelAnimationFrame(rafId);
      window.clearTimeout(timer);
      observer?.disconnect();
    };
  }, [pathname]);

  const isHiddenRoute =
    pathname.startsWith('/backstage') ||
    pathname.startsWith('/admin') ||
    pathname.startsWith('/user/dashboard') ||
    pathname.startsWith('/user/receipt');

  if (dismissed || isHiddenRoute) return null;

  const isApplied = Boolean(pendingPromoCode);
  const shouldCollapse =
    hiddenByModal ||
    hiddenByHomeSection ||
    (pathname.startsWith('/checkout') && isApplied);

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
      className={`w-full bg-vintage-ink text-vintage-paper overflow-hidden transition-all duration-300 ease-out relative z-40 print:hidden ${
        shouldCollapse
          ? 'max-h-0 opacity-0 border-b-0 pointer-events-none'
          : 'max-h-28 opacity-100 border-b border-vintage-ink/20'
      }`}
      role="region"
      aria-label="Active Store Offer"
    >
      <div
        className={`max-w-6xl mx-auto px-4 flex flex-wrap items-center justify-center gap-x-3.5 gap-y-1.5 pr-8 font-sans transition-all duration-300 ${
          isCompact ? 'py-1.5 text-[11px]' : 'py-3.5 text-xs'
        }`}
      >
        <span className="inline-flex items-center gap-1.5 font-bold uppercase tracking-[0.16em] text-amber-300">
          <Tag size={isCompact ? 11 : 13} /> {promo.discountPercent}% OFF · {promo.title}
        </span>
        <span className="text-vintage-paper/85 hidden sm:inline">
          Applies to all fonts &amp; commercial/corporate licenses · {promo.endsLabel}
        </span>
        <span className="inline-flex items-center gap-2">
          <code
            className={`bg-vintage-paper/10 border border-vintage-paper/25 font-mono font-bold tracking-wider transition-all duration-300 ${
              isCompact ? 'px-2 py-0.5 text-[10px]' : 'px-2.5 py-0.5 text-[11px]'
            }`}
          >
            {promo.code}
          </code>
          <button
            type="button"
            onClick={handleApplyAndCopy}
            className={`bg-vintage-paper text-vintage-ink font-bold uppercase tracking-widest hover:bg-vintage-accent hover:text-vintage-paper transition-all inline-flex items-center gap-1 cursor-pointer ${
              isCompact ? 'px-2.5 py-0.5 text-[9px]' : 'px-3 py-1 text-[10px]'
            }`}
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
        className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-vintage-paper/55 hover:text-vintage-paper transition-colors cursor-pointer"
        aria-label="Dismiss announcement"
      >
        <X size={13} />
      </button>
    </div>
  );
};

export default StickyPromoBar;
