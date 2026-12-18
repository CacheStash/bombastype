/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useMemo, useEffect, useReducer } from 'react';
import { useCart } from '../../context/CartContext';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { ArrowLeft, Plus, Copy, Download, ShieldCheck, DollarSign, Tag, Sparkles, Lock } from 'lucide-react';
import { PayPalScriptProvider, PayPalButtons } from "@paypal/react-paypal-js";
import { supabase } from '../../lib/supabase';
import { User } from '@supabase/supabase-js';
import { motion } from 'framer-motion';
import { calculateAffiliateMilestone, getClaimedMilestones, markMilestoneClaimed } from '../../utils/affiliateMilestone';
import { checkoutMachineReducer, initialCheckoutMachineState } from '../../lib/machines/checkoutMachine';
import { getActiveStorePromo, matchBuiltInPromoCode, TRIAL_UPGRADE_CODE, TRIAL_UPGRADE_DISCOUNT } from '../../utils/promoSchedule';
import { getFontSlug } from '../../utils/fontCache';

const Checkout: React.FC = () => {
  const { cart, clearCart, checkExistingTrials, pendingPromoCode, setPendingPromoCode } = useCart();
  const navigate = useNavigate();
  const location = useLocation();
  const activeStorePromo = useMemo(() => getActiveStorePromo(), []);

  // --- DETERMINISTIC STATE MACHINE ---
  const [machine, dispatchMachine] = useReducer(checkoutMachineReducer, initialCheckoutMachineState);

  // Backward-compatible projections (Zero breaking change for JSX & handlers)
  const isPaid = machine.phase === 'completed';
  const loading = machine.phase === 'processing_trial' || machine.phase === 'processing_payment';
  const isApplyingCoupon = machine.phase === 'applying_coupon';
  const appliedCoupon = machine.appliedCoupon;
  const couponMessage = machine.couponMessage;
  const purchasedItems = machine.purchasedItems;
  const successfulOrderId = machine.successfulOrderId;

  // --- LOGIC STATES ---
  const [user, setUser] = useState<User | null>(null);
  const [trialConflicts, setTrialConflicts] = useState<string[]>([]);
  const [name, setName] = useState('');
  const [email, setEmail] = useState(''); 
  const [address, setAddress] = useState('');
  const [subscribe, setSubscribe] = useState(true);

  const [isSandbox, setIsSandbox] = useState(false);

  // Hydrate direct Trial Success state coming from newsletter-gated TryFreeModal
  useEffect(() => {
    const trialState = (location.state as any)?.trialSuccess;
    if (trialState && trialState.orderId && Array.isArray(trialState.items) && !isPaid) {
      if (trialState.email) setEmail(trialState.email);
      if (trialState.name) setName(trialState.name);
      dispatchMachine({
        type: 'SETTLEMENT_SUCCESS',
        orderId: trialState.orderId,
        items: trialState.items,
      });
    }
  }, [location.state, isPaid]);

 const [isReady, setIsReady] = useState(false);

  useEffect(() => {
    const fetchPaypalMode = async () => {
      try {
        const { data } = await supabase
          .from('site_settings')
          .select('value')
          .eq('key', 'paypal_sandbox_mode')
          .maybeSingle();
        if (data) {
          setIsSandbox(data.value === true || data.value === 'true');
        }
      } catch (e) {
        console.error('Failed to load PayPal mode:', e);
      } finally {
        setIsReady(true);
      }
    };
    fetchPaypalMode();
  }, []);

  // COUPON STATES
  const [couponCodeInput, setCouponCodeInput] = useState('');

  // CREATOR MILESTONE REWARD STATE
  const [creatorMilestone, setCreatorMilestone] = useState<{
    affiliateId: string;
    discountPercent: number;
    rawTier: number;
    currentCycle: number;
    grossSales: number;
  } | null>(null);

  // BT Prefix Rebranding
  const orderId = useMemo(() => `BT-${Math.floor(100000 + Math.random() * 900000)}`, []);
  const total = cart.reduce((acc, curr) => acc + (Number(curr.price) || 0), 0);

  // CALCULATE FINAL TOTAL WITH COUPON OR CREATOR REWARD
  const finalTotal = useMemo(() => {
    let discountPercent = 0;
    let fixedDiscount = 0;

    if (appliedCoupon) {
      if (appliedCoupon.discount_type === 'percentage') {
        discountPercent = Number(appliedCoupon.discount_value) || 0;
      } else {
        fixedDiscount = Number(appliedCoupon.discount_value) || 0;
      }
    } else if (creatorMilestone) {
      discountPercent = creatorMilestone.discountPercent;
    }

    let calculated = total;
    if (discountPercent > 0) {
      calculated = total - (total * (discountPercent / 100));
    } else if (fixedDiscount > 0) {
      calculated = total - fixedDiscount;
    }

    return calculated > 0 ? Number(calculated.toFixed(2)) : 0;
  }, [total, appliedCoupon, creatorMilestone]);

  const handleCopy = (text: string, label: string) => {
    navigator.clipboard.writeText(text);
    alert(`${label} COPIED TO CLIPBOARD`);
  };

  // --- AUTH & PROFILE LOGIC ---
  useEffect(() => {
    const checkCreatorMilestoneReward = async (userId: string) => {
      try {
        const { data: aff } = await supabase
          .from('affiliates')
          .select('id, affiliate_code')
          .eq('user_id', userId)
          .maybeSingle();

        if (aff) {
          const { data: comms } = await supabase
            .from('affiliate_commissions')
            .select('gross_amount')
            .eq('affiliate_id', aff.id);
          
          const gross = (comms || []).reduce((sum, c) => sum + Number(c.gross_amount || 0), 0);
          const claimed = getClaimedMilestones(aff.id, Math.floor(gross / 1000));
          const info = calculateAffiliateMilestone(gross, claimed);

          if (info.activeDiscountPercent > 0) {
            setCreatorMilestone({
              affiliateId: aff.id,
              discountPercent: info.activeDiscountPercent,
              rawTier: info.rawTier,
              currentCycle: info.currentCycle,
              grossSales: gross
            });
          }
        }
      } catch (e) {
        console.warn("Could not check creator milestone:", e);
      }
    };

    const fetchBuyerProfile = async (userId: string) => {
      const { data, error } = await supabase
        .from('fontbuyer')
        .select('full_name, address')
        .eq('id', userId)
        .single();
      
      if (data && !error) {
        setName(data.full_name || '');
        setAddress(data.address || '');
      }
    };

    supabase.auth.getSession().then(({ data: { session } }) => {
      if (session?.user) {
        setUser(session.user);
        setEmail(session.user.email || '');
        fetchBuyerProfile(session.user.id);
        checkCreatorMilestoneReward(session.user.id);
      }
    });

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      if (session?.user) {
        setUser(session.user);
        setEmail(session.user.email || '');
        fetchBuyerProfile(session.user.id);
        checkCreatorMilestoneReward(session.user.id);
      } else {
        setUser(null); setEmail(''); setName(''); setAddress(''); setCreatorMilestone(null);
      }
    });
    return () => subscription.unsubscribe();
  }, []);
  
  // --- TRIAL VALIDATION LOGIC ---
  useEffect(() => {
    const validateTrials = async () => {
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (emailRegex.test(email) && cart.some(item => item.price === 0)) {
        const claimedIds = await checkExistingTrials(email);
        const conflicts = cart
          .filter(item => item.price === 0 && claimedIds.includes(item.id))
          .map(item => item.name);
        setTrialConflicts(conflicts);
      } else {
        setTrialConflicts([]);
      }
    };
    validateTrials();
  }, [email, cart, checkExistingTrials]);

  // --- COUPON HANDLERS ---
  const applyCouponByCode = async (rawCode: string) => {
    const cleanCode = rawCode.trim().toUpperCase();
    if (!cleanCode) return;
    dispatchMachine({ type: 'START_COUPON' });

    try {
      // 1. Check active annual auto-promo or built-in trial upgrade code first
      const builtIn = matchBuiltInPromoCode(cleanCode);
      if (builtIn) {
        const successText = `${builtIn.label.toUpperCase()}: ${builtIn.discount_value}% OFF APPLIED`;
        dispatchMachine({ type: 'COUPON_SUCCESS', coupon: builtIn, message: successText });
        setCouponCodeInput(builtIn.code);
        setPendingPromoCode(builtIn.code);
        return;
      }

      const { data: coupon, error } = await supabase
        .from('coupons')
        .select('*')
        .ilike('code', cleanCode)
        .eq('is_active', true)
        .single();

      if (error || !coupon) throw new Error("INVALID_OR_INACTIVE_COUPON");

      const now = new Date();
      const startDate = new Date(coupon.start_date);
      const endDate = new Date(coupon.end_date);
      endDate.setHours(23, 59, 59, 999);
      if (now < startDate || now > endDate) throw new Error("COUPON_EXPIRED");

      if (coupon.max_uses !== null && coupon.used_count >= coupon.max_uses) {
        throw new Error("COUPON_USAGE_LIMIT_REACHED");
      }

      // Proactive Self-Referral Prevention: Block affiliate from applying their own audience coupon
      if (coupon.affiliate_id) {
        const { data: linkedAff } = await supabase
          .from('affiliates')
          .select('user_id, paypal_email')
          .eq('id', coupon.affiliate_id)
          .maybeSingle();

        if (linkedAff) {
          const isOwnUser = Boolean(user?.id && linkedAff.user_id === user.id);
          const isOwnEmail = Boolean(email && (
            (linkedAff.paypal_email && linkedAff.paypal_email.toLowerCase() === email.trim().toLowerCase()) ||
            (user?.email && user.email.toLowerCase() === email.trim().toLowerCase())
          ));

          if (isOwnUser || isOwnEmail) {
            throw new Error("SELF_COUPON_NOT_ALLOWED");
          }
        }
      }

      const successText = `PROMO APPLIED: ${coupon.discount_type === 'percentage' ? coupon.discount_value + '% OFF' : '$' + coupon.discount_value + ' OFF'}`;
      dispatchMachine({ type: 'COUPON_SUCCESS', coupon, message: successText });
    } catch (err: any) {
      let msg = "INVALID PROMO CODE";
      if (err.message === "SELF_COUPON_NOT_ALLOWED") msg = "YOU CANNOT USE YOUR OWN AFFILIATE PROMO CODE";
      else if (err.message === "COUPON_EXPIRED") msg = "THIS PROMO CODE HAS EXPIRED OR IS NOT YET ACTIVE";
      else if (err.message === "COUPON_USAGE_LIMIT_REACHED") msg = "PROMO CODE USAGE LIMIT HAS BEEN REACHED";
      dispatchMachine({ type: 'COUPON_ERROR', message: msg });
    }
  };

  const handleApplyCoupon = () => applyCouponByCode(couponCodeInput);

  // Auto-apply pending 1-click promo code when arriving at Checkout with paid items
  useEffect(() => {
    if (total > 0 && pendingPromoCode && !appliedCoupon && !isPaid) {
      setCouponCodeInput(pendingPromoCode);
      applyCouponByCode(pendingPromoCode);
    }
  }, [total, pendingPromoCode, appliedCoupon, isPaid]);

  const handleRemoveCoupon = () => {
    dispatchMachine({ type: 'REMOVE_COUPON' });
    setCouponCodeInput('');
    setPendingPromoCode(null);
  };

  // --- PURCHASE SUCCESS HANDLER ---
  const handlePurchaseSuccess = async (
    finalOrderId: string, 
    paypalBreakdown?: any,
    paypalOrderId?: string,
    paypalCaptureId?: string
  ) => {
    dispatchMachine({ type: 'START_PAYMENT' });
    try {
      const storedRef = localStorage.getItem('affiliate_ref') || (appliedCoupon as any)?.affiliate_code || null;
      const response = await fetch('/api/checkout', {
        signal: AbortSignal.timeout?.(30000),
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email,
          name,
          address,
          fontName: cart.map(i => i.name).join(', '),
          type: 'full',
          metadata: { 
            order_id: finalOrderId,
            paypal_order_id: paypalOrderId || null,
            paypal_capture_id: paypalCaptureId || null,
            cart_items: cart,
            paypal_breakdown: paypalBreakdown || null,
            affiliate_ref: storedRef,
            traffic_source: localStorage.getItem('first_touch_source') || 'direct',
            coupon_code: appliedCoupon?.code || (creatorMilestone ? `CREATOR-${creatorMilestone.discountPercent}OFF` : null),
            coupon_id: appliedCoupon?.id || null,
            creator_milestone_discount: creatorMilestone ? `${creatorMilestone.discountPercent}%` : null
          }
        })
      });

      const result = await response.json() as { success?: boolean; error?: string; transactionId?: string };
      if (!response.ok || result?.success !== true || typeof result.transactionId !== 'string' || !result.transactionId.trim()) {
        throw new Error(result?.error || 'Order confirmation unavailable.');
      }
      const serverOrderId = result.transactionId.trim();

      dispatchMachine({ type: 'SETTLEMENT_SUCCESS', orderId: serverOrderId, items: [...cart] });
      clearCart();
      setPendingPromoCode(null);
      void (async () => {
        if (!subscribe) return;
        const { error } = await supabase.from('fontsubscribers').upsert(
          { email: email.toLowerCase().trim(), source: 'checkout_purchase', status: 'active' },
          { onConflict: 'email' }
        ).select();
        if (error) throw error;
      })().catch(error => console.warn('Subscriber update', error));

      void (async () => {
        if (appliedCoupon && !appliedCoupon.isBuiltIn) {
          const { error } = await supabase.rpc('increment_coupon_usage', { p_coupon_id: appliedCoupon.id });
          if (error) throw error;
        } else if (creatorMilestone) {
          markMilestoneClaimed(creatorMilestone.affiliateId, creatorMilestone.currentCycle, creatorMilestone.rawTier);
        }
      })().catch(error => console.warn('Coupon usage', error));
      return true;
    } catch (err: any) {
      dispatchMachine({ type: 'SETTLEMENT_ERROR', message: err.message });
      alert(paypalOrderId
        ? 'Payment captured. Order confirmation unavailable. Do not pay again. Contact support with reference ' + paypalOrderId
        : 'ERROR: ' + err.message);
      return false;
    }
  };



  // --- SECURE DOWNLOAD HANDLER ---
  const handleSecureDownload = async (fileName: string, type: 'trial' | 'full' = 'full') => {
    const { data: { session } } = await supabase.auth.getSession();
    const targetOrder = successfulOrderId || orderId;

    if (!fileName || fileName === 'null' || fileName === 'undefined') {
      return alert("DOWNLOAD_ERROR: FILE_NOT_FOUND.");
    }

    try {
      const url = `/api/download-zip?file=${encodeURIComponent(fileName)}&order=${encodeURIComponent(targetOrder)}&type=${type}&email=${encodeURIComponent(email)}`;
      const fetchHeaders: Record<string, string> = {};
      if (session?.access_token) {
        fetchHeaders['Authorization'] = `Bearer ${session.access_token}`;
      }
      const res = await fetch(url, {
        headers: fetchHeaders
      });
      
      if (!res.ok) {
        let serverErr = "UNAUTHORIZED_OR_FILE_NOT_FOUND";
        try {
          const errText = await res.text();
          const parsed = JSON.parse(errText);
          serverErr = parsed?.message || parsed?.error || serverErr;
        } catch (_) {}
        throw new Error(serverErr);
      }

      const blob = await res.blob();
      const urlBlob = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = urlBlob;
      const contentDisposition = res.headers.get('Content-Disposition');
      let downloadName = `BT_Font_Asset.zip`;
      
      if (contentDisposition && contentDisposition.includes('filename=')) {
        downloadName = contentDisposition.split('filename=')[1].split(';')[0].replace(/["']/g, '').trim();
      }
      a.download = downloadName;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.URL.revokeObjectURL(urlBlob);
    } catch (e: any) {
      alert("DOWNLOAD_FAILED: " + e.message);
    }
  };

  // --- FREE TRIAL HANDLER ---
  const handleFreeTrial = async () => {
    const { validateLegitEmail } = await import('../../lib/emailValidator');
    const validation = await validateLegitEmail(email);
    if (!validation.isValid) {
      alert(validation.message || "PLEASE ENTER A VALID EMAIL ADDRESS");
      return;
    }

    dispatchMachine({ type: 'START_TRIAL' });
    try {
      const response = await fetch('/api/claim-trial', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email, name, address, type: 'trial',
          metadata: { order_id: orderId, cart_items: cart, traffic_source: localStorage.getItem('first_touch_source') || 'direct' }
        })
      });

      const result = await response.json() as { error?: string; transactionId?: string };
      if (!response.ok) throw new Error(result.error || "API_TRIAL_FAILED");
      const serverOrderId = result.transactionId || orderId;

      if (subscribe) {
        await supabase.from('fontsubscribers').upsert(
          { email: email.toLowerCase().trim(), source: 'checkout_trial', status: 'active' }, 
          { onConflict: 'email' }
        ).select();
      }
      dispatchMachine({ type: 'SETTLEMENT_SUCCESS', orderId: serverOrderId, items: [...cart] });
      clearCart();
    } catch (err: any) {
      const msg = err.message === "TRIAL_ALREADY_CLAIMED" ? "DEMO_ALREADY_CLAIMED" : err.message;
      dispatchMachine({ type: 'SETTLEMENT_ERROR', message: msg });
      alert("ERROR: " + msg);
    }
  };


  return (
   <PayPalScriptProvider 
      key={isReady ? (isSandbox ? "paypal-sandbox" : "paypal-live") : "paypal-loading"}
      options={{ 
        clientId: isSandbox 
          ? "BAAl21EWKL0l9jdL9W2fU-Tevct10hnk5HoXW74YiQfjjX5JqjPBVa11vOYqV3aEsW5W6Rz-PUBu0-X20c" // Sandbox
          : "BAAr90ETql33exxbBATrkJlqLOeEDbIvsRKhk6NXu1_e_YNVLv3ykM7WjuAenJdjS1syyLgGHr27h4Qxlg", // Live
        currency: "USD", 
        intent: "capture", 
        locale: "en_US" 
      }}
    >

            <div className="min-h-screen bg-vintage-paper py-12 px-6 md:px-12 flex flex-col items-center text-vintage-ink print:bg-white">
          
        {/* HEADER TOOLS */}
        <div className="w-full max-w-5xl mb-12 flex justify-between items-center text-[10px] font-bold print:hidden">
          <Link to="/cart" className="flex items-center gap-2 hover:text-vintage-accent transition-colors">
            <ArrowLeft size={14} /> BACK TO SUMMARY
          </Link>
          <Link to="/fonts" className="vintage-btn py-1.5 px-4 text-[9px] hover:bg-vintage-ink! hover:text-vintage-background!">
            <Plus size={12} className="mr-2" /> BROWSE ARCHIVE
          </Link>
        </div>

        {/* MAIN RECEIPT CONTENT */}
        <div className="w-full max-w-5xl border border-vintage-ink/10 relative flex flex-col items-center overflow-hidden print:border-none bg-vintage-paper/50 shadow-none">

          <div className="w-full p-6 md:p-12 pt-10 pb-12">
            {/* Header: BOMBASTYPE */}
            <section className="text-center mb-10 md:mb-14 max-w-3xl mx-auto relative z-10 px-4 pt-2">
              <motion.p 
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                className="text-[9px] md:text-[11px] uppercase tracking-[0.3em] font-bold text-vintage-accent mb-3"
              >
                Secure Foundry Checkout
              </motion.p>
              
              <motion.h1 
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.1 }}
                className="text-4xl sm:text-5xl md:text-6xl font-display mb-4 leading-tight"
              >
                BombasType
              </motion.h1>
              
              <motion.p 
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.2 }}
                className="text-sm md:text-base italic text-vintage-ink/65 mb-2 leading-relaxed normal-case"
              >
                Instant download with your official commercial license certificate and 24/7 library access.
              </motion.p>
            </section>

            {/* Transaction Data */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-10 text-[9px] md:text-[11px] mb-12 border-b border-vintage-ink/10 border-dashed pb-12 font-bold tracking-widest">
              <div className="space-y-3">
                <div className="flex justify-between border-b border-vintage-ink/5 pb-1">
                  <span className="text-vintage-accent uppercase">Order ID</span> <span>{orderId}</span>
                </div>
                <div className="flex justify-between border-b border-vintage-ink/5 pb-1">
                  <span className="text-vintage-accent uppercase">Date</span> <span>{new Date().toLocaleDateString('en-GB')}</span>
                </div>
                <div className="flex justify-between border-b border-vintage-ink/5 pb-1">
                  <span className="text-vintage-accent uppercase">Time</span> <span>{new Date().toLocaleTimeString()}</span>
                </div>
              </div>
              <div className="space-y-3 md:text-right">
                <div className="flex justify-between md:justify-end md:gap-12 border-b border-vintage-ink/5 pb-1">
                  <span className="text-vintage-accent uppercase">Terminal</span> <span>TYPE_LAB_01</span>
                </div>
                <div className="flex justify-between md:justify-end md:gap-12 border-b border-vintage-ink/5 pb-1">
                  <span className="text-vintage-accent uppercase">Status</span>
                  <span className={isPaid ? "text-green-700" : finalTotal === 0 ? "text-vintage-accent" : "text-red-700 animate-pulse"}>
                    {isPaid ? "PAID" : (finalTotal === 0 ? "FREE" : "UNPAID")}
                  </span>
                </div>
              </div>
            </div>

            {/* Cart Items */}
            <div className="space-y-8 mb-12">
              {(isPaid ? purchasedItems : cart).map((item) => (
                <div key={item.cartId} className="flex flex-col gap-2">
                  <div className="flex justify-between items-end">
                    <span className="text-xl md:text-3xl font-display tracking-tight capitalize">
                      {item.name.toLowerCase()}
                    </span>
                    <div className="flex items-start text-vintage-ink">
                      <DollarSign size={20} className="mt-2 md:mt-1.5 text-vintage-accent" strokeWidth={3} />
                      <span className="text-xl md:text-3xl font-display leading-none">{Number(item.price).toFixed(2)}</span>
                    </div>
                  </div>
                  <div className="flex justify-between text-[9px] text-vintage-accent font-bold tracking-[0.2em]">
                    <span>{item.tier} TIER — {item.usages.join(', ')}</span>
                    <span>QTY: 1</span>
                  </div>
                </div>
              ))}
            </div>

            {/* Discount Row */}
            {appliedCoupon ? (
              <div className="flex justify-between items-center mb-6 text-vintage-accent font-bold text-sm md:text-base border-b border-vintage-ink/10 border-dashed pb-6">
                <span>EXCLUSIVE TOKEN ({appliedCoupon.code})</span>
                <span>-${(total - finalTotal).toFixed(2)}</span>
              </div>
            ) : creatorMilestone ? (
              <div className="flex justify-between items-center mb-6 text-amber-900 font-bold text-sm md:text-base border-b border-vintage-ink/10 border-dashed pb-6">
                <span className="flex items-center gap-1.5"><Sparkles size={14} className="text-amber-700" /> CREATOR MILESTONE REWARD ({creatorMilestone.discountPercent}% OFF)</span>
                <span>-${(total - finalTotal).toFixed(2)}</span>
              </div>
            ) : null}

            {/* TOTAL */}
            <div className="border-y-2 border-vintage-ink py-10 flex justify-between items-center mb-12">
              <span className="text-lg md:text-xl font-bold tracking-[0.3em]">GRAND TOTAL</span>
              <div className="flex flex-col items-end">
                {(appliedCoupon || creatorMilestone) && (
                  <span className="text-lg md:text-2xl font-bold tracking-tighter line-through opacity-30 text-vintage-ink mb-1">
                    ${total.toFixed(2)}
                  </span>
                )}
                <div className="flex items-start text-vintage-ink">
                  <DollarSign size={45} className="mt-9 md:mt-9 text-vintage-accent" strokeWidth={2.5} />
                  <span className="text-7xl md:text-9xl font-display tracking-tighter leading-none">{finalTotal.toFixed(2)}</span>
                </div>
              </div>
            </div>

            {!isPaid && (
              <div className="space-y-10">
                {/* COUPON SECTION */}
                {total > 0 && (
                  <div className="p-8 border border-vintage-ink/10 bg-vintage-accent/5 space-y-4">
                    {/* CREATOR MILESTONE ACTIVE BANNER */}
                    {creatorMilestone && !appliedCoupon && (
                      <div className="p-5 bg-amber-50 border border-amber-300 text-amber-950 space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="font-bold text-xs uppercase tracking-wider flex items-center gap-1.5 text-amber-900 font-sans">
                            <Sparkles size={14} className="text-amber-700" />
                            EXCLUSIVE CREATOR REWARD: {creatorMilestone.discountPercent}% OFF AUTO-APPLIED!
                          </span>
                          <span className="font-mono font-bold text-xs bg-amber-200 px-2.5 py-0.5 border border-amber-400">
                            -${(total - finalTotal).toFixed(2)} USD
                          </span>
                        </div>
                        <p className="text-[11px] font-sans text-amber-900/90 leading-relaxed">
                          As an affiliate creator who unlocked the <strong>{creatorMilestone.rawTier}% tier milestone</strong> (${creatorMilestone.grossSales.toFixed(2)} gross sales), your personal discount is automatically applied to this order.
                        </p>
                        <div className="text-[10px] text-amber-800/80 font-sans italic border-t border-amber-200/60 pt-1">
                          * Single-use per tier and does not stack with store coupons.
                        </div>
                      </div>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[10px] font-bold tracking-[0.25em] uppercase text-vintage-accent flex items-center gap-2">
                        <Tag size={14} /> Promo / Discount Code
                      </span>
                      <span className="text-[10px] font-sans text-vintage-ink/55 normal-case italic">
                        Applies to all commercial &amp; corporate licenses
                      </span>
                    </div>

                    {!appliedCoupon && !creatorMilestone && (
                      <div className="flex flex-wrap items-center justify-between gap-2 p-3 bg-white/70 border border-vintage-ink/15 text-xs font-sans">
                        <span className="text-vintage-ink/85">
                          <strong className="text-vintage-accent">{activeStorePromo.title}:</strong> Save {activeStorePromo.discountPercent}% with code <code className="font-mono font-bold text-vintage-ink">{activeStorePromo.code}</code>
                        </span>
                        <button
                          type="button"
                          onClick={() => applyCouponByCode(activeStorePromo.code)}
                          className="px-3 py-1 bg-vintage-ink text-vintage-paper text-[10px] font-bold uppercase tracking-widest hover:opacity-90 cursor-pointer"
                        >
                          1-Click Apply
                        </button>
                      </div>
                    )}

                    <div className="flex gap-3">
                      <input 
                        type="text" 
                        value={couponCodeInput}
                        onChange={(e) => setCouponCodeInput(e.target.value.toUpperCase().replace(/\s/g, ''))}
                        disabled={!!appliedCoupon || isApplyingCoupon}
                        className="flex-1 border border-vintage-ink/20 p-4 bg-vintage-background font-bold uppercase text-xs tracking-widest outline-none focus:border-vintage-ink disabled:opacity-50"
                        placeholder="PASTE COUPON CODE HERE"
                      />
                      {!appliedCoupon ? (
                        <button 
                          onClick={handleApplyCoupon}
                          disabled={isApplyingCoupon || !couponCodeInput.trim()}
                          className="vintage-btn bg-vintage-ink! text-vintage-background! px-8 text-[10px] font-bold tracking-[0.3em] uppercase hover:opacity-90 disabled:opacity-30"
                        >
                          {isApplyingCoupon ? 'VERIFYING...' : 'APPLY'}
                        </button>
                      ) : (
                        <button 
                          onClick={handleRemoveCoupon}
                          className="vintage-btn bg-red-900! text-white! px-8 text-[10px] font-bold tracking-[0.3em] uppercase hover:opacity-90"
                        >
                          REMOVE
                        </button>
                      )}
                    </div>

                    {couponMessage && (
                      <p className={`text-[10px] font-bold tracking-widest uppercase ${couponMessage.type === 'success' ? 'text-green-800' : 'text-red-800'}`}>
                        {couponMessage.type === 'success' ? '✓ ' : '✕ '}{couponMessage.text}
                      </p>
                    )}
                  </div>
                )}

                {/* PURCHASER INFO */}
                <div className="p-6 md:p-8 border border-vintage-ink/20 bg-vintage-accent/5">
                  <div className="flex items-center justify-between gap-2 mb-5">
                    <label className="block text-xs font-bold tracking-[0.22em] text-vintage-accent uppercase">Purchaser &amp; License Holder Details</label>
                    {Boolean(user) && (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-vintage-ink text-vintage-paper text-[9px] font-bold tracking-wider uppercase font-sans">
                        <Lock size={11} className="text-vintage-accent" /> Account Locked
                      </span>
                    )}
                  </div>

                  {Boolean(user) && (
                    <div className="mb-4 p-3 bg-vintage-background/80 border border-vintage-ink/15 text-[11px] font-sans text-vintage-ink flex items-start gap-2.5 leading-relaxed">
                      <Lock size={14} className="text-vintage-accent shrink-0 mt-0.5" />
                      <span>
                        Profile details are locked to your authenticated buyer account. To update your name, email, or billing address, please visit <Link to="/dashboard" className="underline font-bold text-vintage-accent hover:text-vintage-ink">Account Settings</Link> in your dashboard.
                      </span>
                    </div>
                  )}

                  <div className="flex flex-col gap-px bg-vintage-ink/10 border border-vintage-ink/10 overflow-hidden mb-6">
                    <input 
                      type="text" value={name} 
                      readOnly={Boolean(user)}
                      onChange={(e) => !user && setName(e.target.value.replace(/\b\w/g, l => l.toUpperCase()))}
                      className={`w-full p-5 bg-vintage-background font-bold outline-none text-sm placeholder:text-vintage-ink/20 border-b border-vintage-ink/10 ${
                        user ? 'cursor-not-allowed text-vintage-ink/80 select-none bg-vintage-ink/2' : ''
                      }`}
                      placeholder="FULL NAME" required 
                    />
                    <input 
                      type="email" value={email} 
                      readOnly={Boolean(user)}
                      onChange={(e) => !user && setEmail(e.target.value.toLowerCase())}
                      className={`w-full p-5 bg-vintage-background font-bold outline-none text-sm placeholder:text-vintage-ink/20 border-b border-vintage-ink/10 ${
                        user ? 'cursor-not-allowed text-vintage-ink/80 select-none bg-vintage-ink/2' : ''
                      }`}
                      placeholder="EMAIL@DOMAIN.COM" required 
                    />
                    <textarea 
                      value={address} 
                      readOnly={Boolean(user)}
                      onChange={(e) => !user && setAddress(e.target.value.replace(/\b\w/g, l => l.toUpperCase()))}
                      className={`w-full p-5 bg-vintage-background font-bold outline-none text-sm placeholder:text-vintage-ink/20 min-h-24 resize-none ${
                        user ? 'cursor-not-allowed text-vintage-ink/80 select-none bg-vintage-ink/2' : ''
                      }`}
                      placeholder={user ? "NO BILLING ADDRESS RECORDED (OPTIONAL)" : "COMPLETE ADDRESS (STREET, CITY, ZIP CODE) — OPTIONAL"} 
                    />
                  </div>

                  {trialConflicts.length > 0 && (
                    <div className="mb-6 p-4 bg-red-900 text-white text-[10px] font-bold tracking-widest leading-relaxed">
                      DUPLICATE_TRIAL_DETECTED: YOU ALREADY CLAIMED THE DEMO FOR: {trialConflicts.join(', ')}. PLEASE REMOVE THEM FROM YOUR CART.
                    </div>
                  )}

                  <label className="flex items-center gap-4 cursor-pointer group select-none">
                    <div className="relative w-5 h-5 border border-vintage-ink flex items-center justify-center bg-transparent">
                      <input type="checkbox" checked={subscribe} onChange={() => setSubscribe(!subscribe)} className="sr-only" />
                      {subscribe && <div className="w-3 h-3 bg-vintage-ink" />}
                    </div>
                    <span className="text-[10px] font-bold tracking-widest opacity-60 group-hover:opacity-100 transition-opacity uppercase">Subscribe to newsletter & new releases</span>
                  </label>

                  {total === 0 && name && email && trialConflicts.length === 0 && (
                    <button onClick={handleFreeTrial} disabled={loading} className="vintage-btn w-full mt-8 py-6 text-xs bg-vintage-ink! text-vintage-background! tracking-[0.4em] hover:opacity-90 transition-all">
                      {loading ? "PROCESSING..." : "CLAIM FREE DEMO ACCESS"}
                    </button>
                  )}
                </div>

                {/* DELIVERY INFO */}
                <div className="p-6 md:p-8 border border-vintage-ink/15 space-y-6 bg-vintage-ink/3">
                  <div className="space-y-3">
                    <h4 className="text-xs md:text-sm font-bold tracking-[0.22em] uppercase flex items-center gap-2.5 text-vintage-accent">
                      <ShieldCheck size={17} /> Instant Delivery &amp; Library Access
                    </h4>
                    <div className="text-sm font-normal leading-relaxed text-vintage-ink/85 normal-case space-y-2 font-sans">
                      <p>
                        Your font package (OTF + official commercial license certificate) is available for immediate download right after payment, and permanently stored in your <strong>User Dashboard</strong>.
                      </p>
                    </div>
                  </div>

                  <div className="pt-8 border-t border-vintage-ink/5 grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="border border-vintage-ink/10 p-5 bg-vintage-ink/3 flex justify-between items-center group">
                      <div>
                        <span className="text-[8px] font-bold text-vintage-accent block uppercase tracking-widest mb-1">Username</span>
                        <span className="text-xs font-bold">{email || "YOUR_EMAIL"}</span>
                      </div>
                      <button onClick={() => handleCopy(email, "USERNAME")} className="p-2 hover:text-vintage-accent transition-colors"><Copy size={14}/></button>
                    </div>
                    <div className="border border-vintage-ink/10 p-5 bg-vintage-ink/3 flex justify-between items-center group">
                      <div>
                        <span className="text-[8px] font-bold text-vintage-accent block uppercase tracking-widest mb-1">Access Key</span>
                        <span className="text-xs font-bold">{orderId}</span>
                      </div>
                      <button onClick={() => handleCopy(orderId, "ACCESS KEY")} className="p-2 hover:text-vintage-accent transition-colors"><Copy size={14}/></button>
                    </div>
                  </div>
                </div>

                {/* PAYPAL GATEWAY */}
                {finalTotal > 0 && (
                  <div className="p-8 border-2 border-dashed border-vintage-ink/20 bg-vintage-ink/3 flex flex-col items-center gap-8">
                    <div className="flex flex-col items-center text-center">
                      <span className="text-[10px] font-bold tracking-[0.4em] text-vintage-ink">SECURE PAYMENT GATEWAY</span>
                      <span className="text-[8px] font-bold tracking-widest text-vintage-accent mt-1 uppercase">Paypal / Credit Card (USD)</span>
                    </div>

<div className={`w-full max-w-md transition-all ${(loading || !name || !email || trialConflicts.length > 0) ? 'opacity-10 grayscale pointer-events-none' : 'opacity-100'}`}>
                        <PayPalButtons 
                        style={{ 
                          layout: "vertical", 
                          shape: "rect", 
                          label: "pay", 
                          height: 50 
                        }}
                       onClick={async (data, actions) => {
                          const { validateLegitEmail } = await import('../../lib/emailValidator');
                          const validation = await validateLegitEmail(email);
                          if (!validation.isValid) {
                            alert(validation.message || "PLEASE PROVIDE A VALID RECEIVER EMAIL (BLOCK 00) BEFORE PROCEEDING.");
                            return actions.reject();
                          }
                          return actions.resolve();
                        }}
                        createOrder={(_data, actions) => actions.order.create({
                          intent: "CAPTURE",
                          purchase_units: [{ 
                            amount: { currency_code: "USD", value: finalTotal.toFixed(2) }, 
                            description: `BOMBASTYPE Font Purchase - Order ${orderId}` 
                          }]
                        })}
                        onApprove={async (_data, actions) => {
                          const details = await actions.order?.capture();
                          if (details?.status === "COMPLETED" && details.id) {
                            const capture = details?.purchase_units?.[0]?.payments?.captures?.[0];
                            const breakdown = capture?.seller_receivable_breakdown;
                            if (!await handlePurchaseSuccess(orderId, breakdown, details.id, capture?.id)) return;
                            alert(`TRANSACTION SUCCESSFUL! WELCOME, ${details?.payer?.name?.given_name || 'BUYER'}.`);
                          } else {
                            alert('Payment could not be confirmed. Check your order before paying again.');
                          }
                        }}
                        onError={(err) => {
                          console.error("PayPal Error:", err);
                          alert("GATEWAY_ERROR: COULD NOT INITIALIZE TRANSACTION.");
                        }}
                      />
                    </div>
                  </div>
                )}

                {/* 100% DISCOUNT CLAIM BUTTON */}
                {total > 0 && finalTotal === 0 && (
                  <div className="p-8 border border-vintage-accent bg-vintage-accent/10 text-center space-y-4">
                    <h4 className="text-2xl font-display text-vintage-accent tracking-tight">100% Token Discount Granted</h4>
                    <p className="text-[10px] font-bold text-vintage-ink/60 uppercase tracking-[0.2em]">
                      No payment gateway required. Proceed to claim your assets directly.
                    </p>
                    <button 
                      onClick={async () => {
                        const { validateLegitEmail } = await import('../../lib/emailValidator');
                        const validation = await validateLegitEmail(email);
                        if (!validation.isValid) {
                          alert(validation.message || "PLEASE ENTER A VALID EMAIL ADDRESS (BLOCK 00)");
                          return;
                        }
                        await handlePurchaseSuccess(orderId);
                      }}
                      disabled={loading || !name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || trialConflicts.length > 0}
                      className="vintage-btn w-full py-6 text-xs bg-vintage-ink! text-vintage-background! tracking-[0.4em] hover:opacity-90 transition-all disabled:opacity-30"
                    >
                      {loading ? "PROCESSING..." : "COMPLETE FREE CLAIM"}
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* SUCCESS / INSTANT DOWNLOAD */}
            {isPaid && (
              <div className="mb-12 p-10 border-4 border-double border-green-800 bg-green-50/50 text-center animate-in zoom-in-95">
                <h4 className="text-3xl font-display italic text-green-900 mb-4 tracking-tight">Access Granted</h4>
                <p className="text-[10px] font-bold mb-8 text-green-900/60 uppercase tracking-[0.2em]">
                  {purchasedItems.length} asset(s) verified & registered to {email}.
                </p>
                <div className="flex flex-col gap-3">
                  {purchasedItems.map((item) => (
                    <button 
                      key={item.cartId} 
                      onClick={() => handleSecureDownload(
                        Number(item.price) === 0
                          ? (item.trialFileUrl || item.trial_file_url || item.name)
                          : ((item.metadata?.is_single_style && item.metadata?.selected_style_file)
                              ? item.metadata.selected_style_file
                              : item.font_files?.[0]),
                        Number(item.price) === 0 ? 'trial' : 'full'
                      )}
                      className="vintage-btn bg-vintage-ink! text-vintage-background! py-5 text-xs tracking-[0.3em] flex items-center justify-center gap-4 hover:opacity-90"
                    >
                      <Download size={16} /> DOWNLOAD_{item.name.replace(/\s+/g, '_').toUpperCase()}{Number(item.price) === 0 ? '_TRIAL' : ''}_ZIP
                    </button>
                  ))}
                  {/* ZERO-GAS TRIAL-TO-COMMERCIAL UPGRADE OFFER */}
                  {purchasedItems.length > 0 && purchasedItems.every(item => Number(item.price) === 0) && (
                    <div className="mt-6 p-6 border border-vintage-accent/40 bg-vintage-paper text-left space-y-4">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-vintage-ink/15 pb-3">
                        <div>
                          <span className="text-[10px] font-bold uppercase tracking-[0.25em] text-vintage-accent block">
                            Personal Evaluation Only
                          </span>
                          <h5 className="text-xl font-display text-vintage-ink">
                            Ready for Commercial or Client Work? Save {TRIAL_UPGRADE_DISCOUNT}%
                          </h5>
                        </div>
                        <span className="font-mono text-xs font-bold px-3 py-1 bg-vintage-ink text-vintage-paper w-fit">
                          CODE: {TRIAL_UPGRADE_CODE}
                        </span>
                      </div>
                      <p className="text-xs font-sans text-vintage-ink/80 leading-relaxed normal-case">
                        This trial build is strictly for personal testing and internal client mockups. You can re-download your trial anytime by signing in to your <strong>Buyer Dashboard</strong> (Username: <code className="font-mono">{email}</code> · First-Time Password: <code className="font-mono">{successfulOrderId || orderId}</code>; returning buyers use your existing password). When you are ready for commercial or client work, paid licenses always include active store savings — currently <strong>{activeStorePromo.discountPercent}% OFF</strong> with <code className="font-mono">{activeStorePromo.code}</code> or <strong>{TRIAL_UPGRADE_DISCOUNT}% OFF</strong> with <code className="font-mono">{TRIAL_UPGRADE_CODE}</code>!
                      </p>
                      <div className="flex flex-wrap gap-2">
                        {purchasedItems.map((item) => (
                          <button
                            key={`upgrade-${item.cartId}`}
                            type="button"
                            onClick={() => {
                              setPendingPromoCode(TRIAL_UPGRADE_CODE);
                              navigate(`/font/${getFontSlug({ name: item.name, id: item.id })}`);
                            }}
                            className="vintage-btn btn-reverse px-5 py-2.5 text-[10px] font-bold uppercase tracking-widest cursor-pointer"
                          >
                            Upgrade {item.name} ({TRIAL_UPGRADE_DISCOUNT}% OFF) →
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* FONT CANVAS USER VAULT PERKS */}
                  {purchasedItems.some(item => Number(item.price) > 0) && (
                    <div className="mt-8 p-6 md:p-8 border-2 border-vintage-ink bg-vintage-background/80 text-left space-y-4">
                      <div className="flex flex-col md:flex-row md:items-center justify-between gap-2 border-b border-vintage-ink/20 pb-4">
                        <div>
                          <span className="text-[9px] font-bold text-vintage-accent uppercase tracking-[0.3em] block">Exclusive VIP Bonus</span>
                          <h5 className="text-xl md:text-2xl font-display italic text-vintage-ink">Font Canvas Access & User Vault</h5>
                        </div>
                        <a 
                          href="https://canvas.bombastype.com" 
                          target="_blank" 
                          rel="noopener noreferrer" 
                          className="vintage-btn btn-reverse px-5 py-2.5 text-[10px] tracking-widest uppercase flex items-center justify-center gap-2 w-fit self-start md:self-auto"
                        >
                          OPEN FONT CANVAS ↗
                        </a>
                      </div>

                      <div className="bg-white/60 p-4 border border-vintage-ink/20 text-[11px] font-mono space-y-1">
                        <p><span className="font-bold opacity-60">Portal URL :</span> <a href="https://canvas.bombastype.com" target="_blank" rel="noopener noreferrer" className="underline font-bold text-vintage-ink">https://canvas.bombastype.com</a></p>
                        <p><span className="font-bold opacity-60">Username   :</span> <span className="font-bold text-vintage-ink">{email}</span></p>
                        <p><span className="font-bold opacity-60">Order ID :</span> <span className="font-bold text-vintage-ink">{successfulOrderId || orderId}</span> <span className="opacity-60 text-[10px]">(Initial password for first-time buyers; returning buyers use your existing password)</span></p>
                      </div>

                      <div className="space-y-2 pt-2">
                        <p className="text-[10px] font-bold uppercase tracking-widest text-vintage-accent">Your Vault Perks:</p>
                        <ul className="text-xs space-y-1.5 list-disc list-inside text-vintage-ink/80 italic font-serif">
                          <li><strong className="not-italic font-bold">Auto-Unlocked Fonts:</strong> All fonts you purchased are automatically unlocked in your Canvas library.</li>
                          <li><strong className="not-italic font-bold">Free Extras & Ornaments:</strong> Complimentary access to all font extras, ornaments, and exclusive dingbats catalog-wide.</li>
                          <li><strong className="not-italic font-bold">Full Pro Creator Suite:</strong> Unrestricted access to locked features including high-res export, project save, and custom import.</li>
                        </ul>
                      </div>
                    </div>
                  )}

                  <Link 
                    to="/user/auth" 
                    className="vintage-btn py-5 mt-6 border-vintage-ink/20 text-vintage-ink/60 hover:bg-vintage-ink! hover:text-vintage-background! flex items-center justify-center gap-4 group"
                  >
                    LOGIN TO LIBRARY DASHBOARD <Plus size={18} className="group-hover:rotate-90 transition-transform"/>
                  </Link>
                </div>
              </div>
            )}
          </div>

          <div className="h-4 w-full bg-vintage-ink/5" />
        </div>
        
        <div className="mt-10 text-[10px] font-bold tracking-[0.35em] text-vintage-ink/50 uppercase">BombasType Foundry — Official Order Receipt</div>
      </div>
    </PayPalScriptProvider>
  );
};

export default Checkout;