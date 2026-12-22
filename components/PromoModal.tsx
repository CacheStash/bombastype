import React, { useEffect, useMemo, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { Tag, Check, Copy, X, ArrowRight } from 'lucide-react';
import { getActiveStorePromo } from '../utils/promoSchedule';
import { useCart } from '../context/CartContext';
import { useAdmin } from '../context/AdminContext';

const SESSION_SEEN_KEY = 'bt_promo_modal_seen';
export const PROMO_MODAL_EVENT = 'bt:promo-modal-state';

export function isPromoModalEligibleRoute(pathname: string): boolean {
  if (!pathname) return false;
  if (
    pathname.startsWith('/backstage') ||
    pathname.startsWith('/admin') ||
    pathname.startsWith('/user') ||
    pathname.startsWith('/checkout') ||
    pathname.startsWith('/cart') ||
    pathname.startsWith('/sale') ||
    pathname.startsWith('/deals')
  ) {
    return false;
  }
  return true;
}

export function hasSeenPromoModal(): boolean {
  try {
    return sessionStorage.getItem(SESSION_SEEN_KEY) === '1';
  } catch (_) {
    return true;
  }
}

function markPromoModalSeen(): void {
  try {
    sessionStorage.setItem(SESSION_SEEN_KEY, '1');
  } catch (_) {}
}

function emitPromoModalState(active: boolean): void {
  try {
    window.dispatchEvent(new CustomEvent(PROMO_MODAL_EVENT, { detail: { active } }));
  } catch (_) {}
}

/**
 * Returns true while the first-visit PromoModal is pending or open,
 * so StickyPromoBar stays hidden and never stacks on top of the modal.
 */
export function shouldDeferStickyPromoBar(pathname: string, hasAppliedPromo: boolean): boolean {
  if (hasAppliedPromo) return false;
  if (!isPromoModalEligibleRoute(pathname)) return false;
  return !hasSeenPromoModal();
}

/**
 * Auto-Aware Store Promo Modal (Bombastype — Refined Vintage Heritage)
 * - Shows at most once per browser session after initial page settle
 * - Displays the single active store promo from getActiveStorePromo() (zero stacked offers)
 * - Hides StickyPromoBar while active; closing smoothly hands off to StickyPromoBar under Navbar
 */
const PromoModal: React.FC = () => {
  const { pathname } = useLocation();
  const { isAdmin } = useAdmin();
  const { setPendingPromoCode, pendingPromoCode } = useCart();
  const [isOpen, setIsOpen] = useState(false);
  const [copied, setCopied] = useState(false);

  const promo = useMemo(() => getActiveStorePromo(), []);
  const isApplied = Boolean(pendingPromoCode);

  useEffect(() => {
    if (isAdmin || isApplied || !isPromoModalEligibleRoute(pathname) || hasSeenPromoModal()) {
      setIsOpen(false);
      emitPromoModalState(false);
      return;
    }

    // Inform StickyPromoBar to stay hidden while we wait for brief settle
    emitPromoModalState(true);

    const timer = window.setTimeout(() => {
      if (hasSeenPromoModal()) {
        emitPromoModalState(false);
        return;
      }
      setIsOpen(true);
      emitPromoModalState(true);
    }, 550);

    return () => {
      window.clearTimeout(timer);
    };
  }, [pathname, isApplied, isAdmin]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        handleClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen]);

  const handleClose = () => {
    markPromoModalSeen();
    setIsOpen(false);
    emitPromoModalState(false);
  };

  const handleApplyAndClose = () => {
    setPendingPromoCode(promo.code);
    try {
      navigator.clipboard.writeText(promo.code);
    } catch (_) {}
    setCopied(true);
    markPromoModalSeen();
    window.setTimeout(() => {
      setIsOpen(false);
      emitPromoModalState(false);
      setCopied(false);
    }, 450);
  };

  if (!isOpen || isAdmin) return null;

  return (
    <div
      className="fixed inset-0 z-[1100] flex items-center justify-center p-4 sm:p-6 bg-vintage-ink/55 backdrop-blur-[2px] animate-in fade-in duration-200 print:hidden"
      role="dialog"
      aria-modal="true"
      aria-labelledby="bt-promo-modal-title"
      onClick={handleClose}
    >
      <div
        className="relative w-full max-w-md bg-vintage-paper text-vintage-ink border border-vintage-ink/25 shadow-2xl overflow-hidden animate-in zoom-in-95 slide-in-from-bottom-3 duration-200"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Heritage Accent Strip */}
        <div className="bg-vintage-ink text-vintage-paper px-6 py-3 flex items-center justify-between border-b border-vintage-ink/20">
          <span className="inline-flex items-center gap-2 text-[10px] font-sans font-bold uppercase tracking-[0.22em] text-amber-300">
            <Tag size={12} /> Active Foundry Offer
          </span>
          <button
            type="button"
            onClick={handleClose}
            className="p-1 -mr-1 text-vintage-paper/65 hover:text-vintage-paper transition-colors cursor-pointer"
            aria-label="Close promotion"
          >
            <X size={16} />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 sm:p-7 space-y-5">
          <div className="space-y-2">
            <div className="flex items-baseline justify-between gap-3">
              <span className="text-4xl sm:text-5xl font-display font-bold tracking-tight text-vintage-ink leading-none">
                {promo.discountPercent}% OFF
              </span>
              <span className="text-[10px] font-mono uppercase tracking-[0.18em] text-vintage-ink/60 border border-vintage-ink/20 px-2.5 py-1">
                {promo.endsLabel}
              </span>
            </div>
            <h2
              id="bt-promo-modal-title"
              className="text-lg sm:text-xl font-display italic text-vintage-ink/90"
            >
              {promo.title}
            </h2>
            <p className="text-xs sm:text-[13px] font-sans leading-relaxed text-vintage-ink/70">
              {promo.subtitle}. Use the code below at checkout or apply it right now.
            </p>
          </div>

          {/* Code Box */}
          <div className="flex items-center justify-between gap-3 px-4 py-3 bg-vintage-ink/[0.04] border border-vintage-ink/20">
            <div>
              <span className="block text-[9px] font-sans font-bold uppercase tracking-[0.2em] text-vintage-ink/50">
                Promo Code
              </span>
              <code className="font-mono text-sm sm:text-base font-bold tracking-[0.15em] text-vintage-ink">
                {promo.code}
              </code>
            </div>
            <button
              type="button"
              onClick={handleApplyAndClose}
              className="px-4 py-2.5 bg-vintage-ink text-vintage-paper text-[10px] font-sans font-bold uppercase tracking-[0.18em] hover:bg-vintage-accent transition-colors inline-flex items-center gap-1.5 cursor-pointer"
            >
              {copied ? (
                <>
                  <Check size={12} /> Applied
                </>
              ) : (
                <>
                  <Copy size={12} /> Copy &amp; Apply
                </>
              )}
            </button>
          </div>

          {/* Footer Action */}
          <div className="flex items-center justify-between pt-1 border-t border-vintage-ink/15">
            <span className="text-[10px] font-sans text-vintage-ink/55">
              Single active offer · Cannot be combined
            </span>
            <button
              type="button"
              onClick={handleClose}
              className="inline-flex items-center gap-1 text-[10px] font-sans font-bold uppercase tracking-[0.18em] text-vintage-ink/70 hover:text-vintage-ink transition-colors cursor-pointer"
            >
              Continue <ArrowRight size={11} />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default PromoModal;
