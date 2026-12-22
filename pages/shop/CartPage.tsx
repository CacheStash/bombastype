/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, Trash2, X, ShoppingBag, ArrowUpRight } from 'lucide-react';
import { useCart } from '../../context/CartContext';
import { supabase } from '../../lib/supabase';
import { getFontSlug } from '../../utils/fontCache';

const CartPage: React.FC = () => {
  const { cart, removeFromCart } = useCart();
  const navigate = useNavigate();
  const total = cart.reduce((acc, curr) => acc + (Number(curr.price) || 0), 0);
  const [pairFonts, setPairFonts] = useState<any[]>([]);

  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' as ScrollBehavior });
    document.documentElement.scrollTop = 0;
  }, []);

  useEffect(() => {
    if (cart.length === 0) {
      setPairFonts([]);
      return;
    }
    const cartIds = new Set(cart.map((c) => c.id));
    supabase
      .from('fonts')
      .select('id,name,price,license_prices,font_files,trial_file_url,preview_images,metadata')
      .order('created_at', { ascending: false })
      .limit(8)
      .then(({ data }) => {
        if (data) {
          setPairFonts(data.filter((f: any) => !cartIds.has(f.id) && !f.metadata?.is_draft).slice(0, 3));
        }
      });
  }, [cart]);

  return (
    <div className="min-h-screen bg-vintage-background text-vintage-ink px-5 sm:px-8 py-12 sm:py-16">
      <div className="w-full max-w-6xl mx-auto">
        {/* HEADER */}
        <div className="flex items-end justify-between gap-4 pb-8 border-b border-vintage-ink/20 mb-10">
          <div>
            <span className="font-sans text-[10px] font-bold uppercase tracking-[0.28em] text-vintage-accent block mb-2">
              BombasType · Order Review
            </span>
            <h1 className="text-4xl sm:text-5xl font-display tracking-tight text-vintage-ink">
              Shopping <span className="italic text-vintage-accent">Bag</span>
            </h1>
          </div>
          <button
            type="button"
            onClick={() => navigate(-1)}
            className="w-10 h-10 border border-vintage-ink/20 bg-white hover:border-vintage-ink flex items-center justify-center text-vintage-ink/70 hover:text-vintage-ink transition-colors cursor-pointer"
            aria-label="Go back"
          >
            <X size={18} />
          </button>
        </div>

        {cart.length > 0 ? (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            {/* LEFT: ITEMIZED CART + RECOMMENDED PAIRINGS */}
            <div className="lg:col-span-7 space-y-8">
              <div className="border border-vintage-ink/20 bg-white divide-y divide-vintage-ink/15">
                {cart.map((item) => (
                  <div key={item.cartId} className="p-5 sm:p-6 flex items-start justify-between gap-4">
                    <div className="space-y-1.5 min-w-0">
                      <h3 className="text-2xl font-display text-vintage-ink leading-tight">{item.name}</h3>
                      <p className="font-mono text-[11px] uppercase tracking-wider text-vintage-accent font-semibold">
                        {item.tier} · {Array.isArray(item.usages) ? item.usages.join(', ') : ''}
                      </p>
                      {(item.metadata as any)?.package_label && (
                        <p className="text-xs font-sans text-vintage-ink/70">
                          {(item.metadata as any).package_label}
                        </p>
                      )}
                      {(item.metadata as any)?.mpv && (
                        <p className="text-sm font-sans text-vintage-ink/85 leading-relaxed">
                          {(item.metadata as any).mpv}
                        </p>
                      )}
                      {(item.metadata as any)?.licensed_to && (
                        <p className="font-mono text-xs text-vintage-ink/80">
                          Licensed to: <strong className="text-vintage-ink">{(item.metadata as any).licensed_to}</strong>
                        </p>
                      )}
                    </div>

                    <div className="text-right shrink-0 space-y-2">
                      <div className="font-mono text-xl font-bold text-vintage-ink">
                        ${Number(item.price).toFixed(2)}
                      </div>
                      <button
                        type="button"
                        onClick={() => removeFromCart(item.cartId)}
                        className="inline-flex items-center gap-1 text-[10px] font-sans font-bold uppercase tracking-wider text-vintage-ink/50 hover:text-red-700 transition-colors cursor-pointer"
                      >
                        <Trash2 size={12} /> Remove
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              {pairFonts.length > 0 && (
                <div className="border border-vintage-ink/20 bg-vintage-paper/60 p-6">
                  <span className="font-sans text-[10px] font-bold uppercase tracking-[0.25em] text-vintage-accent block mb-4">
                    Pair With Another Typeface
                  </span>
                  <div className="space-y-2.5">
                    {pairFonts.map((f) => (
                      <div
                        key={f.id}
                        className="flex items-center justify-between gap-3 p-3.5 border border-vintage-ink/15 bg-white"
                      >
                        <button
                          type="button"
                          onClick={() => navigate(`/font/${getFontSlug(f)}`)}
                          className="text-left hover:text-vintage-accent transition-colors cursor-pointer"
                        >
                          <span className="block text-lg font-display capitalize leading-tight text-vintage-ink">
                            {f.name}
                          </span>
                          <span className="block text-xs font-mono font-semibold text-vintage-ink/80 mt-0.5">
                            From ${f.price || 25}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => navigate(`/font/${getFontSlug(f)}`)}
                          className="px-3.5 py-1.5 border border-vintage-ink/25 bg-vintage-paper text-[10px] font-sans font-bold uppercase tracking-widest inline-flex items-center gap-1 hover:bg-vintage-ink hover:text-vintage-paper transition-colors shrink-0 cursor-pointer"
                        >
                          Explore <ArrowUpRight size={12} />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* RIGHT: STICKY ORDER SUMMARY */}
            <div className="lg:col-span-5 lg:sticky lg:top-28 border border-vintage-ink/20 bg-white p-6 sm:p-8 space-y-6 shadow-xs">
              <div className="border-b border-vintage-ink/15 pb-4">
                <span className="font-sans text-[10px] font-bold uppercase tracking-[0.25em] text-vintage-accent block mb-1">
                  Order Summary
                </span>
                <div className="flex items-baseline justify-between">
                  <span className="text-xs font-sans uppercase tracking-wider text-vintage-ink/60">
                    {cart.length} {cart.length === 1 ? 'Item' : 'Items'}
                  </span>
                  <span className="font-mono text-3xl font-bold text-vintage-ink">
                    ${total.toFixed(2)}
                  </span>
                </div>
              </div>

              <p className="text-sm font-sans text-vintage-ink/85 leading-relaxed">
                Promo codes and affiliate discounts can be applied on the next step. All commercial licenses are one-time perpetual purchases with instant ZIP download and VIP Canvas Studio access.
              </p>

              <div className="space-y-3">
                <button
                  type="button"
                  onClick={() => navigate('/checkout')}
                  className="vintage-btn btn-reverse w-full py-4 text-[11px] font-bold uppercase tracking-[0.22em] flex items-center justify-center gap-2 cursor-pointer"
                >
                  Proceed to Checkout <ArrowRight size={14} />
                </button>

                <Link
                  to="/fonts"
                  className="w-full py-3 border border-vintage-ink/20 bg-vintage-paper/50 hover:border-vintage-ink text-vintage-ink text-[10px] font-sans font-bold uppercase tracking-[0.2em] flex items-center justify-center transition-colors"
                >
                  Continue Browsing Fonts
                </Link>
              </div>
            </div>
          </div>
        ) : (
          /* EMPTY STATE */
          <div className="border border-vintage-ink/20 bg-white text-center py-24 px-6 flex flex-col items-center">
            <ShoppingBag size={44} className="text-vintage-ink/20 mb-5" />
            <h2 className="text-3xl font-display text-vintage-ink mb-2">Your Shopping Bag is Empty</h2>
            <p className="text-sm font-sans text-vintage-ink/80 mb-8 max-w-md leading-relaxed">
              Explore our catalog of vintage display, script, and layered typefaces to configure a commercial license.
            </p>
            <Link
              to="/fonts"
              className="vintage-btn btn-reverse px-8 py-3.5 text-[11px] font-bold uppercase tracking-[0.22em] inline-flex items-center gap-2"
            >
              Explore Now <ArrowRight size={14} />
            </Link>
          </div>
        )}
      </div>
    </div>
  );
};

export default CartPage;
