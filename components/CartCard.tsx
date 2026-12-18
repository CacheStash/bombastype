/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useMemo, useEffect, useReducer } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Plus, Info, ArrowRight, Check, X, ShoppingCart, ChevronDown, ShieldCheck, AlertCircle, Tag } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { useCart } from '../context/CartContext';
import { configuratorReducer, createInitialConfiguratorState } from '../lib/machines/configuratorMachine';
import { getActiveStorePromo } from '../utils/promoSchedule';

interface TierPrices { solo: number; team: number; studio: number; enterprise: number; }
interface WebTierPrices { small_50k: number; medium_500k: number; large_5m: number; enterprise_unlimited: number; }
interface LicensePrices {
  desktop: TierPrices; logo_branding: TierPrices; app: TierPrices;
  broadcast: TierPrices; server: TierPrices; social_web: WebTierPrices;
  corporate_full_suite: number;
}

interface CartCardProps {
  fontId: string; fontName: string; prices: LicensePrices; font_files: string[];
  trialFileUrl?: string; discount?: number; directCheckout?: boolean; initialOption?: 'trial' | 'corporate';
}

const CartCard: React.FC<CartCardProps> = ({ 
  fontId, fontName, prices, font_files, trialFileUrl, 
  discount = 0, directCheckout = false, initialOption 
}) => {
  const { addToCart, closeConfigurator, setPendingPromoCode } = useCart();
  const navigate = useNavigate();
  const [showEnterprise, setShowEnterprise] = useState(initialOption === 'corporate');
  const activeStorePromo = useMemo(() => getActiveStorePromo(), []);

  // Explicit Deterministic State Machine
  const [machineState, dispatch] = useReducer(
    configuratorReducer,
    createInitialConfiguratorState(initialOption, discount)
  );

  // Backward-compatible projections (100% preserves existing JSX and handlers)
  const isTrial = machineState.mode === 'trial';
  const isCorporate = machineState.mode === 'corporate';
  const isAdded = machineState.status === 'added';
  const selectedUsages = machineState.selectedUsages;
  const selectedTiers = machineState.selectedTiers;

  // --- LOGIC BLOCKS ---
  useEffect(() => {
    if (initialOption === 'trial') {
      dispatch({ type: 'SWITCH_MODE', mode: 'trial' });
    } else if (initialOption === 'corporate') {
      dispatch({ type: 'SWITCH_MODE', mode: 'corporate' });
    }
  }, [initialOption, fontId]);

  useEffect(() => {
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = 'unset'; };
  }, []);

  const higherTierUsages = ['logo_branding', 'app', 'broadcast', 'server'];
  const hasHigherTier = useMemo(() => selectedUsages.some(u => higherTierUsages.includes(u)), [selectedUsages]);

  const tierMap: Record<string, { key: string; label: string }[]> = {
    desktop: [{key:'solo',label:'1 USER ONLY'}, {key:'team',label:'UP TO 30 USERS'}, {key:'studio',label:'UP TO 100 USERS'}, {key:'enterprise',label:'UNLIMITED USERS'}],
    social_web: [{key:'small_50k',label:'50K VIEWS'}, {key:'medium_500k',label:'500K VIEWS'}, {key:'large_5m',label:'2M VIEWS'}, {key:'enterprise_unlimited',label:'UNLIMITED VIEWS'}],
    logo_branding: [{key:'personal',label:'PERSONAL'}, {key:'solo',label:'1-10 EMPLOYEES'}, {key:'team',label:'11-50 EMPLOYEES'}, {key:'studio',label:'51-250 EMPLOYEES'}, {key:'enterprise',label:'251+ EMPLOYEES'}],
    app: [{key:'solo',label:'1 TITLE ONLY'}, {key:'team',label:'UP TO 10 TITLES'}, {key:'studio',label:'UP TO 50 TITLES'}, {key:'enterprise',label:'UNLIMITED TITLES'}],
    server: [{key:'solo',label:'SINGLE SERVER'}, {key:'studio',label:'UP TO 50 SERVERS'}, {key:'enterprise',label:'UNLIMITED SERVERS'}],
    broadcast: [{key:'solo',label:'REGIONAL'}, {key:'studio',label:'NATIONAL'}, {key:'enterprise',label:'WORLDWIDE'}]
  };

  const webTierDetails: Record<string, string> = {
    small_50k: 'UP TO 50K VIEWS', medium_500k: 'UP TO 500K VIEWS', large_5m: 'UP TO 2M VIEWS', enterprise_unlimited: 'UNLIMITED VIEWS'
  };

  useEffect(() => {
    if (isTrial || isCorporate || !prices) return;
    let currentSum = 0;
    let qualifyingCount = 0;
    selectedUsages.forEach(u => {
      const categoryData = (prices as any)[u];
      const itemPrice = categoryData ? Number(categoryData[selectedTiers[u]]) || 0 : 0;
      currentSum += itemPrice;
      if (itemPrice >= 250) qualifyingCount++;
    });
    let bundleDiscount = qualifyingCount === 3 ? 0.15 : qualifyingCount === 4 ? 0.20 : qualifyingCount >= 5 ? 0.25 : 0;
    const afterBundle = currentSum * (1 - bundleDiscount);
    if (prices.corporate_full_suite > 0 && afterBundle >= prices.corporate_full_suite && !isCorporate) {
      dispatch({ type: 'SWITCH_MODE', mode: 'corporate' });
    }
  }, [selectedUsages, selectedTiers, prices, isTrial, isCorporate]);

  const isValidSelection = useMemo(() => isTrial || isCorporate || selectedUsages.length > 0, [isTrial, isCorporate, selectedUsages]);

  const totalPrice = useMemo(() => {
    if (!prices || isTrial) return 0;
    if (isCorporate) {
      const baseCorporate = Number(prices.corporate_full_suite) || 0;
      return discount > 0 
        ? Number((baseCorporate * (1 - discount / 100)).toFixed(2)) 
        : baseCorporate;
    }
    let total = 0, qualifyingCount = 0;
    selectedUsages.forEach(usage => {
      const itemPrice = Number((prices as any)[usage]?.[selectedTiers[usage]]) || 0;
      total += itemPrice;
      if (itemPrice >= 250) qualifyingCount++;
    });
    let bundleDiscount = qualifyingCount === 3 ? 0.15 : qualifyingCount === 4 ? 0.20 : qualifyingCount >= 5 ? 0.25 : 0;
    const baseAfterBundle = total * (1 - bundleDiscount);
    return discount > 0 
      ? Number((baseAfterBundle * (1 - discount / 100)).toFixed(2)) 
      : Number(baseAfterBundle.toFixed(2));
  }, [selectedUsages, selectedTiers, isCorporate, isTrial, prices, discount]);

  const savingsInfo = useMemo(() => {
    if (!prices || isTrial) return null;
    let originalPrice = 0;
    if (isCorporate) {
      Object.keys(tierMap).forEach(u => {
        const tiers = (prices as any)[u];
        if (tiers) {
          const values = Object.values(tiers).map(v => Number(v) || 0);
          originalPrice += Math.max(...values);
        }
      });
    } else {
      if (selectedUsages.length === 0) return null;
      selectedUsages.forEach(u => { 
        originalPrice += Number((prices as any)[u]?.[selectedTiers[u]]) || 0; 
      });
    }
    const savedAmount = Number((originalPrice - totalPrice).toFixed(2));
    return savedAmount > 0 ? { amount: savedAmount.toFixed(2), percent: Math.round((savedAmount / originalPrice) * 100) } : null;
  }, [prices, isCorporate, isTrial, selectedUsages, selectedTiers, totalPrice, tierMap]);

  // --- HANDLERS ---
  const handleAdd = (redirect: boolean = false) => {
    const finalUsages = [...selectedUsages];
    if (hasHigherTier && !finalUsages.includes('desktop')) finalUsages.push('desktop');
    const currentWebTier = selectedTiers['social_web'];
    addToCart({
      cartId: crypto.randomUUID(), id: fontId, fontId: fontName, name: fontName, price: totalPrice,
      font_files: font_files, trialFileUrl: trialFileUrl,
      tier: isTrial ? 'DEMO' : (isCorporate ? 'CORPORATE' : selectedTiers[selectedUsages[selectedUsages.length - 1] || 'desktop'].toUpperCase()),
      usages: isTrial ? ['PERSONAL USE'] : (isCorporate ? ['ALL-IN-ONE'] : finalUsages),
      webTierLabel: selectedUsages.includes('social_web') && !isCorporate && !isTrial ? currentWebTier : undefined,
      metadata: { mpv: selectedUsages.includes('social_web') && !isCorporate && !isTrial ? webTierDetails[currentWebTier] : undefined }
    });
    if (redirect) { navigate('/checkout'); closeConfigurator(); } else { dispatch({ type: 'FINISH_ADD' }); }
  };

  const toggleUsage = (id: string) => {
    if (isCorporate) return;
    dispatch({ type: 'TOGGLE_USAGE', usage: id });
  };

  const handleCorporateToggle = () => {
    dispatch({ type: 'SWITCH_MODE', mode: isCorporate ? 'commercial' : 'corporate' });
  };

  const handleTrialToggle = () => {
    dispatch({ type: 'SWITCH_MODE', mode: isTrial ? 'commercial' : 'trial' });
  };

  const handleTierSelect = (usageId: string, tierKey: string) => {
    dispatch({ type: 'SET_TIER', usage: usageId, tier: tierKey });
  };

  const licenseCoverage = useMemo(() => {
    if (isTrial) {
      return {
        included: ['Personal evaluation & internal client mockups', 'Desktop testing in design applications'],
        notAllowed: [
          'Commercial products, client deliverables, or published work (choose Desktop or Small Brand)',
          'Logos, wordmarks, or trademarked brand identities (choose Logo & Branding)',
          'Websites, monetized YouTube/TikTok, or merchandise (choose Social Media & Web)',
        ],
      };
    }
    if (isCorporate) {
      return {
        included: [
          'Unlimited desktop seats, web/social views, and worldwide commercial distribution',
          'Full Logo & Branding, App/Game/eBook, Server, and Broadcast rights included',
          'VIP access to Bombastype Canvas Studio & full OpenType alternates',
        ],
        notAllowed: [],
      };
    }
    const inc: string[] = [];
    const excl: string[] = [];
    if (selectedUsages.includes('desktop')) {
      inc.push('Print, packaging, commercial artwork & static graphics');
    } else {
      excl.push('Desktop installation & print/packaging production (add Desktop / Print)');
    }
    if (selectedUsages.includes('logo_branding')) {
      inc.push('Brand logos, wordmarks & commercial identity systems');
    } else {
      excl.push('Company logos, brand wordmarks & trademarked identities (add Logo & Branding)');
    }
    if (selectedUsages.includes('social_web')) {
      inc.push('Website embedding (@font-face) & monetized social/video channels');
    } else {
      excl.push('Websites, online stores & monetized social media channels (add Social Media & Web)');
    }
    if (selectedUsages.includes('app')) {
      inc.push('Embedding inside mobile apps, games & digital publications');
    } else {
      excl.push('Mobile apps, video games & embedded eBooks (add App / Game / eBook)');
    }
    if (selectedUsages.includes('server')) {
      inc.push('Cloud SaaS & on-demand design server rendering');
    }
    if (selectedUsages.includes('broadcast')) {
      inc.push('TV, film, streaming & video broadcast commercials');
    }
    if (inc.length > 0) {
      inc.push('Instant download + Official License Certificate + VIP Canvas Studio access');
    }
    return { included: inc, notAllowed: excl };
  }, [isTrial, isCorporate, selectedUsages]);

  return (
    <div className="fixed inset-0 z-100 flex items-center justify-center p-4 bg-vintage-ink/40 backdrop-blur-md">
      <motion.div 
        initial={{ opacity: 0, scale: 0.95, y: 20 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        className="w-full max-w-4xl bg-vintage-paper border border-vintage-ink/20 relative font-sans text-vintage-ink overflow-hidden uppercase shadow-2xl"
      >
        <button onClick={closeConfigurator} className="absolute top-6 right-6 z-30 p-2 hover:rotate-90 transition-transform duration-500 text-vintage-ink/40 hover:text-vintage-ink">
          <X size={24} />
        </button>

        <div className="p-6 md:p-10 pt-10 pb-10 overflow-y-auto max-h-[90vh] custom-scrollbar">
          <div className="border-b border-vintage-ink/10 pb-6 mb-7 text-left">
            <span className="text-[10px] tracking-[0.4em] font-bold text-vintage-accent block mb-1.5">
              {isTrial ? 'FREE PERSONAL TRIAL' : 'COMMERCIAL LICENSE CONFIGURATOR'}
            </span>
            <h2 className="text-4xl md:text-6xl font-display leading-[0.85] tracking-tighter">{fontName}</h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-12 gap-8">
            <div className="md:col-span-12">
              <div className="flex flex-col gap-4">
                {/* QUICK PRESETS FOR COMMERCIAL BUYERS */}
                {!isTrial && (
                  <div className="pb-1">
                    <span className="text-[9px] font-bold tracking-[0.25em] text-vintage-accent block mb-2.5">
                      RECOMMENDED PACKAGES
                    </span>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      {[
                        {
                          label: 'Solo Creator',
                          desc: 'Desktop (1 User) + Social/Web (50K)',
                          badge: null as string | null,
                          usages: ['desktop', 'social_web'],
                          tiers: { desktop: 'solo', social_web: 'small_50k' }
                        },
                        {
                          label: 'Small Brand',
                          desc: 'Desktop + Logo (1–10) + Web (50K)',
                          badge: 'MOST POPULAR',
                          usages: ['desktop', 'logo_branding', 'social_web'],
                          tiers: { desktop: 'solo', logo_branding: 'solo', social_web: 'small_50k' }
                        },
                        {
                          label: 'Agency Pack',
                          desc: 'Desktop (30) + Logo (11–50) + Web (500K)',
                          badge: 'BEST FOR CLIENTS',
                          usages: ['desktop', 'logo_branding', 'social_web'],
                          tiers: { desktop: 'team', logo_branding: 'team', social_web: 'medium_500k' }
                        }
                      ].map((preset) => {
                        const presetSum = preset.usages.reduce((acc, u) => {
                          return acc + (Number((prices as any)?.[u]?.[(preset.tiers as any)[u]]) || 0);
                        }, 0);
                        const isPresetActive =
                          !isTrial &&
                          !isCorporate &&
                          preset.usages.length === selectedUsages.length &&
                          preset.usages.every((u) => selectedUsages.includes(u) && selectedTiers[u] === (preset.tiers as any)[u]);
                        return (
                          <button
                            key={preset.label}
                            type="button"
                            onClick={() => dispatch({ type: 'APPLY_PRESET', usages: preset.usages, tiers: preset.tiers as Record<string, string> })}
                            className={`p-3.5 border text-left transition-all cursor-pointer relative ${
                              isPresetActive
                                ? 'bg-vintage-ink text-vintage-paper border-vintage-ink shadow-md'
                                : preset.badge === 'MOST POPULAR'
                                  ? 'bg-white border-vintage-accent text-vintage-ink hover:border-vintage-ink'
                                  : 'bg-white/80 border-vintage-ink/25 text-vintage-ink hover:border-vintage-ink'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2 mb-1">
                              <span className="text-xs font-bold tracking-[0.08em]">{preset.label}</span>
                              {presetSum > 0 && (
                                <span className={`text-xs font-mono font-bold ${isPresetActive ? 'text-vintage-paper' : 'text-vintage-accent'}`}>
                                  ${presetSum}
                                </span>
                              )}
                            </div>
                            {preset.badge && (
                              <span className={`inline-block text-[8px] font-bold tracking-[0.18em] px-1.5 py-0.5 mb-1.5 ${
                                isPresetActive
                                  ? 'bg-vintage-accent text-vintage-paper'
                                  : 'bg-vintage-accent/15 text-vintage-accent'
                              }`}>
                                {preset.badge}
                              </span>
                            )}
                            <span className={`block text-[11px] normal-case font-sans not-italic font-normal leading-snug ${isPresetActive ? 'text-vintage-paper/85' : 'text-vintage-ink/75'}`}>
                              {preset.desc}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {isTrial && (
                  <button
                    type="button"
                    onClick={handleTrialToggle}
                    className="vintage-btn flex items-center justify-between py-4 px-5 bg-vintage-ink! text-vintage-background! transition-all"
                  >
                    <span className="text-[11px] font-bold tracking-[0.2em]">PERSONAL DEMO SELECTED — CLICK TO SWITCH TO COMMERCIAL</span>
                    <Check size={16} />
                  </button>
                )}

                <label className="text-[9px] font-bold tracking-[0.3em] pt-2 block text-vintage-ink/50">
                  CUSTOMIZE LICENSE CATEGORIES
                </label>

                {/* PRIMARY USAGE BUTTONS */}
                {[
                  { id: 'desktop', label: 'DESKTOP / PRINT', hint: 'Print, packaging, merch & commercial artwork', popular: false },
                  { id: 'social_web', label: 'SOCIAL MEDIA & WEB', hint: 'Websites, online stores & monetized social channels', popular: false },
                  { id: 'logo_branding', label: 'LOGO & BRANDING', hint: 'Wordmarks, client logos & brand identity systems', popular: true },
                ].map((u) => {
                  const isActive = selectedUsages.includes(u.id);
                  const isDisabled = isCorporate;
                  const categoryPrices = (prices as any)?.[u.id] || {};
                  const minPrice = Object.values(categoryPrices).map(v => Number(v) || 0).filter(v => v > 0).sort((a, b) => a - b)[0];

                  return (
                    <div key={u.id} className="space-y-3">
                      <button onClick={() => toggleUsage(u.id)} disabled={isDisabled} 
                        className={`vintage-btn w-full flex items-center justify-between py-4 px-5 transition-all duration-300 text-left ${
                          isDisabled ? 'opacity-10 cursor-not-allowed' : 
                          isActive ? 'bg-vintage-ink! text-vintage-background!' : 'bg-transparent border-vintage-ink/20'
                        }`}>
                        <div className="flex flex-col gap-0.5 pr-4">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-sm font-bold tracking-[0.08em] leading-tight">{u.label}</span>
                            {u.popular && (
                              <span className={`text-[8px] font-bold tracking-[0.18em] px-1.5 py-0.5 ${isActive ? 'bg-vintage-accent text-vintage-paper' : 'bg-vintage-accent/15 text-vintage-accent'}`}>
                                MOST POPULAR
                              </span>
                            )}
                          </div>
                          <span className={`text-[11px] normal-case font-sans not-italic font-normal tracking-normal leading-snug ${isActive ? 'opacity-80' : 'opacity-65'}`}>{u.hint}</span>
                        </div>
                        <div className="flex items-center gap-3 shrink-0">
                          {minPrice ? <span className={`text-[10px] font-mono tracking-wider ${isActive ? 'opacity-80' : 'opacity-60'}`}>FROM ${minPrice}</span> : null}
                          <Plus size={16} className={`transition-transform duration-500 ${isActive ? 'rotate-45' : 'opacity-40'}`} />
                        </div>
                      </button>
                      
                      <AnimatePresence>
                        {isActive && !isCorporate && (
                          <motion.div 
                            initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }}
                            className="flex flex-wrap gap-1.5 pl-4 border-l border-vintage-ink/15 overflow-hidden"
                          >
                            {tierMap[u.id].map((t) => {
                              const tierVal = Number(categoryPrices[t.key]) || 0;
                              return (
                                <button key={t.key} onClick={() => handleTierSelect(u.id, t.key)}
                                  className={`vintage-btn font-sans! flex-1 min-w-35 py-3 px-2 flex flex-col items-center justify-center gap-1 text-[10px] font-bold tracking-wider transition-all duration-300 ${
                                    selectedTiers[u.id] === t.key 
                                    ? 'bg-vintage-ink! text-vintage-background! border-vintage-ink!' 
                                    : 'bg-transparent border-vintage-ink/30 text-vintage-ink hover:bg-vintage-ink! hover:text-vintage-background!'
                                  }`}>
                                  <span className="block leading-tight">{t.label}</span>
                                  {tierVal > 0 && <span className="block text-[10px] font-mono opacity-80 leading-tight">${tierVal}</span>}
                                </button>
                              );
                            })}
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </div>
                  );
                })}

                {/* COLLAPSIBLE ENTERPRISE & SPECIALTY LICENSES */}
                <div className="pt-1">
                  <button
                    type="button"
                    onClick={() => setShowEnterprise((prev) => !prev)}
                    className="w-full py-3 px-4 border border-vintage-ink/20 bg-vintage-ink/3 hover:border-vintage-ink/50 transition-colors flex items-center justify-between text-[10px] font-bold tracking-[0.22em] text-vintage-ink/75 cursor-pointer"
                  >
                    <span>MORE LICENSES (APP, SERVER, BROADCAST &amp; CORPORATE)</span>
                    <ChevronDown size={15} className={`transition-transform duration-300 ${showEnterprise ? 'rotate-180' : ''}`} />
                  </button>

                  <AnimatePresence>
                    {(showEnterprise || isCorporate || selectedUsages.some((u) => ['app', 'server', 'broadcast'].includes(u))) && (
                      <motion.div
                        initial={{ height: 0, opacity: 0 }}
                        animate={{ height: 'auto', opacity: 1 }}
                        exit={{ height: 0, opacity: 0 }}
                        className="overflow-hidden pt-3 space-y-3"
                      >
                        {[
                          { id: 'app', label: 'APP / GAME / EBOOK', hint: 'Embedded in mobile apps, games & digital publications' },
                          { id: 'server', label: 'SERVER', hint: 'Cloud tools, SaaS & on-demand design servers' },
                          { id: 'broadcast', label: 'BROADCAST', hint: 'TV, film, streaming & video commercials' },
                        ].map((u) => {
                          const isActive = selectedUsages.includes(u.id);
                          const isDisabled = isCorporate;
                          const categoryPrices = (prices as any)?.[u.id] || {};
                          const minPrice = Object.values(categoryPrices).map(v => Number(v) || 0).filter(v => v > 0).sort((a, b) => a - b)[0];

                          return (
                            <div key={u.id} className="space-y-3">
                              <button onClick={() => toggleUsage(u.id)} disabled={isDisabled} 
                                className={`vintage-btn w-full flex items-center justify-between py-4 px-5 transition-all duration-300 text-left ${
                                  isDisabled ? 'opacity-10 cursor-not-allowed' : 
                                  isActive ? 'bg-vintage-ink! text-vintage-background!' : 'bg-transparent border-vintage-ink/20'
                                }`}>
                                <div className="flex flex-col gap-0.5 pr-4">
                                  <span className="text-sm font-bold tracking-[0.08em] leading-tight">{u.label}</span>
                                  <span className={`text-[11px] normal-case font-sans not-italic font-normal tracking-normal leading-snug ${isActive ? 'opacity-80' : 'opacity-65'}`}>{u.hint}</span>
                                </div>
                                <div className="flex items-center gap-3 shrink-0">
                                  {minPrice ? <span className={`text-[10px] font-mono tracking-wider ${isActive ? 'opacity-80' : 'opacity-60'}`}>FROM ${minPrice}</span> : null}
                                  <Plus size={16} className={`transition-transform duration-500 ${isActive ? 'rotate-45' : 'opacity-40'}`} />
                                </div>
                              </button>
                              
                              <AnimatePresence>
                                {isActive && !isCorporate && (
                                  <motion.div 
                                    initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }}
                                    className="flex flex-wrap gap-1.5 pl-4 border-l border-vintage-ink/15 overflow-hidden"
                                  >
                                    {tierMap[u.id].map((t) => {
                                      const tierVal = Number(categoryPrices[t.key]) || 0;
                                      return (
                                        <button key={t.key} onClick={() => handleTierSelect(u.id, t.key)}
                                          className={`vintage-btn font-sans! flex-1 min-w-35 py-3 px-2 flex flex-col items-center justify-center gap-1 text-[10px] font-bold tracking-wider transition-all duration-300 ${
                                            selectedTiers[u.id] === t.key 
                                            ? 'bg-vintage-ink! text-vintage-background! border-vintage-ink!' 
                                            : 'bg-transparent border-vintage-ink/30 text-vintage-ink hover:bg-vintage-ink! hover:text-vintage-background!'
                                          }`}>
                                          <span className="block leading-tight">{t.label}</span>
                                          {tierVal > 0 && <span className="block text-[10px] font-mono opacity-80 leading-tight">${tierVal}</span>}
                                        </button>
                                      );
                                    })}
                                  </motion.div>
                                )}
                              </AnimatePresence>
                            </div>
                          );
                        })}

                        {/* CORPORATE BUTTON */}
                        <button onClick={handleCorporateToggle} 
                          className={`vintage-btn w-full flex items-center justify-between py-4 px-5 border transition-all duration-300 ${
                            isCorporate 
                            ? 'bg-vintage-ink! text-vintage-background! shadow-md' 
                            : 'bg-transparent border-vintage-accent/40 text-vintage-accent hover:border-vintage-accent'
                          }`}>
                          <div className="text-left">
                            <span className="block text-[11px] font-bold tracking-[0.2em]">CORPORATE (ALL-IN-ONE PACKAGE)</span>
                            <span className={`block text-[11px] normal-case font-sans font-normal mt-0.5 ${isCorporate ? 'opacity-80' : 'opacity-75'}`}>
                              Unlimited seats, worldwide web, logos, apps, server &amp; broadcast
                            </span>
                          </div>
                          <div className="flex items-center gap-3 shrink-0">
                            {prices?.corporate_full_suite ? <span className="text-xs font-mono font-bold">${prices.corporate_full_suite}</span> : null}
                            {isCorporate ? <Check size={18} /> : <Plus size={18} />}
                          </div>
                        </button>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>

                {/* DYNAMIC SELF-QUALIFICATION COVERAGE BLOCK */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2 normal-case font-sans">
                  <div className="p-4 border border-vintage-ink/15 bg-white/60 space-y-2">
                    <span className="text-[10px] font-bold uppercase tracking-[0.2em] text-green-800 flex items-center gap-1.5">
                      <ShieldCheck size={13} /> Included In Your Selection
                    </span>
                    <ul className="space-y-1.5 text-xs text-vintage-ink/85 leading-snug">
                      {licenseCoverage.included.map((line) => (
                        <li key={line} className="flex items-start gap-2">
                          <Check size={12} className="text-green-700 shrink-0 mt-0.5" />
                          <span>{line}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  {licenseCoverage.notAllowed.length > 0 && (
                    <div className="p-4 border border-vintage-accent/25 bg-vintage-accent/5 space-y-2">
                      <span className="text-[10px] font-bold uppercase tracking-[0.2em] text-vintage-accent flex items-center gap-1.5">
                        <AlertCircle size={13} /> Not Covered (Upgrade Needed)
                      </span>
                      <ul className="space-y-1.5 text-xs text-vintage-ink/80 leading-snug">
                        {licenseCoverage.notAllowed.map((line) => (
                          <li key={line} className="flex items-start gap-2">
                            <X size={12} className="text-vintage-accent shrink-0 mt-0.5" />
                            <span>{line}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] normal-case font-sans text-vintage-ink/65 pt-1">
                  <span>
                    Need a custom or exclusive buyout license?{' '}
                    <Link to="/contact" onClick={closeConfigurator} className="underline font-semibold text-vintage-ink hover:text-vintage-accent">
                      Contact us
                    </Link>
                  </span>
                  {!isTrial && (
                    <button
                      type="button"
                      onClick={() => setPendingPromoCode(activeStorePromo.code)}
                      className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-vintage-accent hover:text-vintage-ink transition-colors cursor-pointer"
                    >
                      <Tag size={11} /> Save {activeStorePromo.discountPercent}% at checkout with code {activeStorePromo.code}
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>

          <div className="space-y-4 mt-8">
            {isTrial && (
              <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="p-5 bg-vintage-ink/3 border border-vintage-ink/10 border-dashed">
                <span className="text-[10px] font-bold block mb-1 tracking-widest text-vintage-accent uppercase">Demo Terms:</span>
                <p className="text-[10px] normal-case leading-relaxed font-serif italic text-vintage-ink/60">
                  Personal use only. Character set is restricted. Professional/Client work requires a full license.
                </p>
              </motion.div>
            )}

            {isCorporate && (
              <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="p-5 bg-vintage-accent/3 border border-vintage-accent/20 border-dashed">
                <span className="text-[10px] font-bold block mb-1 tracking-widest text-vintage-accent uppercase">Corporate Suite:</span>
                <p className="text-[10px] normal-case leading-relaxed font-serif italic text-vintage-ink/60">
                  Covers all digital and physical touchpoints for large-scale organizations with unlimited seats.
                </p>
              </motion.div>
            )}

            {!isCorporate && !isTrial && selectedUsages.length > 0 && (
              <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="p-4 bg-vintage-accent text-vintage-paper text-center">
                <p className="text-[10px] font-bold uppercase tracking-[0.2em]">
                  Bundle 3+ licenses (min $250 each) for up to 25% discount.
                </p>
              </motion.div>
            )}
          </div>

          <div className="border-t border-vintage-ink/10 border-dashed mt-12 pt-10 flex flex-col md:flex-row justify-between items-center md:items-end gap-10">
            <div className="flex flex-col text-center md:text-left">
              <span className="text-[9px] font-bold tracking-[0.3em] text-vintage-ink/40 mb-3 uppercase">Investment Total</span>
              <div className="flex items-start justify-center md:justify-start">
                <span className="text-2xl font-bold mt-2 mr-1 tracking-tighter text-vintage-ink">$</span>
                <span className="text-8xl font-display tracking-tighter leading-[0.7] text-vintage-ink">{Number(totalPrice).toFixed(2)}</span>
              </div>
              {savingsInfo && (
                <div className="mt-4">
                  <span className="text-[10px] font-bold text-vintage-accent tracking-widest uppercase italic">
                    — You save ${savingsInfo.amount} ({savingsInfo.percent}% OFF)
                  </span>
                </div>
              )}
            </div>

            <div className="flex flex-col items-center md:items-end gap-6 w-full md:w-auto">
              <Link to="/license" className="text-[10px] font-bold tracking-widest text-vintage-ink/40 hover:text-vintage-accent transition-colors flex items-center gap-2 uppercase">
                <Info size={14} /> License Information
              </Link>
              
              {!isAdded ? (
                <div className="flex gap-2 w-full md:w-auto">
                  <button onClick={() => handleAdd(false)} disabled={!isValidSelection}
                    className="vintage-btn flex-1 md:w-44 bg-transparent py-5 px-4 font-bold text-[10px] tracking-[0.25em] hover:bg-vintage-ink hover:text-vintage-background disabled:opacity-10 uppercase">
                    Add to Cart
                  </button>
                  <button onClick={() => handleAdd(true)} disabled={!isValidSelection}
                    className="vintage-btn flex-1 md:w-48 bg-vintage-ink! text-vintage-background! py-5 px-4 flex items-center justify-center gap-3 transition-all duration-500 hover:opacity-90 font-bold text-[10px] tracking-[0.25em] disabled:opacity-10 group uppercase">
                    Checkout
                    <ArrowRight size={16} className="group-hover:translate-x-1 transition-transform" />
                  </button>
                </div>
              ) : (
                <motion.div initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} className="flex flex-col gap-2 w-full md:w-72">
                  <Link to="/cart" onClick={closeConfigurator} className="vintage-btn bg-vintage-ink! text-vintage-background! w-full py-5 px-8 flex items-center justify-center gap-4 hover:opacity-90 transition-all">
                    <ShoppingCart size={18} /> <span className="text-[11px] font-bold tracking-[0.3em]">VIEW CART</span>
                  </Link>
                  <button onClick={closeConfigurator} className="vintage-btn w-full py-3 text-[9px] font-bold border border-vintage-ink/20 text-vintage-ink/40 hover:text-vintage-ink transition-colors uppercase">
                    Continue Browsing
                  </button>
                </motion.div>
              )}
            </div>
          </div>
        </div>
      </motion.div>
    </div>
  );
};

export default CartCard;