import React, { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { X, Download, ArrowRight, Loader2, Tag } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { getActiveStorePromo, TRIAL_UPGRADE_CODE, TRIAL_UPGRADE_DISCOUNT } from '../utils/promoSchedule';

interface TryFreeModalProps {
  font: any | null;
  onClose: () => void;
}

/**
 * Newsletter-Gated Free Personal Trial Modal (Refined Vintage Heritage)
 * - 0 GAS email sent
 * - Claims trial via /api/claim-trial & subscribes to fontsubscribers
 * - Redirects straight to /checkout with instant trial ZIP download + Dashboard login info + upgrade discount notice
 */
export const TryFreeModal: React.FC<TryFreeModalProps> = ({ font, onClose }) => {
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [subscribe, setSubscribe] = useState(true);
  const [loading, setLoading] = useState(false);
  const [checkingMember, setCheckingMember] = useState(false);
  const [isLoggedInAccount, setIsLoggedInAccount] = useState(false);
  const [downloadingZip, setDownloadingZip] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isAlreadyClaimedError, setIsAlreadyClaimedError] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  const executeTrialClaim = async (rawEmail: string, rawName: string, skipEmailValidation = false) => {
    if (!font || loading) return;
    const cleanedEmail = rawEmail.trim().toLowerCase();
    const cleanedName = rawName.trim() || cleanedEmail.split('@')[0] || 'Designer';

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setLoading(true);
    setDownloadingZip(false);
    setError(null);
    setIsAlreadyClaimedError(false);
    try {
      if (!skipEmailValidation) {
        const { validateLegitEmail } = await import('../lib/emailValidator');
        const validation = await validateLegitEmail(cleanedEmail);
        if (!validation.isValid) {
          throw new Error(validation.message || 'Please enter a valid email address.');
        }
      }

      const orderId = `BT-${Math.floor(100000 + Math.random() * 900000)}`;
      const trialItem = {
        cartId: crypto.randomUUID(),
        id: font.id,
        fontId: font.name,
        name: font.name,
        price: 0,
        tier: 'DEMO',
        usages: ['PERSONAL USE'],
        font_files: font.font_files || [],
        trialFileUrl: font.trial_file_url || font.trialFileUrl || '',
        hasTrial: true,
      };

      const res = await fetch('/api/claim-trial', {
        signal: controller.signal,
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: cleanedEmail,
          name: cleanedName,
          address: '',
          type: 'trial',
          metadata: {
            order_id: orderId,
            cart_items: [trialItem],
            traffic_source: (() => {
              try {
                return localStorage.getItem('first_touch_source') || 'direct';
              } catch {
                return 'direct';
              }
            })(),
          },
        }),
      });

      const result = (await res.json()) as { error?: string; transactionId?: string };
      let finalOrderId = result.transactionId || orderId;
      const { data: { session: activeSession } } = await supabase.auth.getSession();

      if (!res.ok) {
        if (result.error === 'TRIAL_ALREADY_CLAIMED') {
          if (activeSession?.user?.id) {
            const { data: existingRows } = await supabase
              .from('font_history')
              .select('transaction_id')
              .eq('user_id', activeSession.user.id)
              .eq('font_id', font.id)
              .eq('download_type', 'trial')
              .order('download_date', { ascending: false })
              .limit(1);
            const existingTxId = existingRows?.[0]?.transaction_id;
            if (existingTxId) {
              finalOrderId = existingTxId;
            } else {
              setIsAlreadyClaimedError(true);
              setError('You have already claimed this trial. Open your Buyer Dashboard to re-download it anytime.');
              return;
            }
          } else {
            setIsAlreadyClaimedError(true);
            setError(
              'You have already claimed this trial with this email. Sign in to your Buyer Dashboard to re-download it anytime.'
            );
            return;
          }
        } else {
          throw new Error(result.error || 'Could not unlock trial download. Please try again.');
        }
      }

      if (subscribe) {
        void Promise.resolve(
          supabase
            .from('fontsubscribers')
            .upsert(
              { email: cleanedEmail, source: 'try_free_modal', status: 'active' },
              { onConflict: 'email' }
            )
            .select()
        ).catch(() => {});
      }

      // Langsung proses auto-download ZIP trial begitu claim valid (fallback button tetap tersedia di /checkout)
      setDownloadingZip(true);
      try {
        const targetFile = trialItem.trialFileUrl || trialItem.name;
        const dlUrl = `/api/download-zip?file=${encodeURIComponent(targetFile)}&order=${encodeURIComponent(finalOrderId)}&type=trial&email=${encodeURIComponent(cleanedEmail)}`;
        const dlHeaders: Record<string, string> = {};
        if (activeSession?.access_token) {
          dlHeaders['Authorization'] = `Bearer ${activeSession.access_token}`;
        }
        const dlRes = await fetch(dlUrl, { signal: controller.signal, headers: dlHeaders });
        if (dlRes.ok) {
          const blob = await dlRes.blob();
          const urlBlob = window.URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = urlBlob;
          const cd = dlRes.headers.get('Content-Disposition');
          let downloadName = `BT_${font.name.replace(/\s+/g, '_')}_Trial.zip`;
          if (cd && cd.includes('filename=')) {
            downloadName = cd.split('filename=')[1].split(';')[0].replace(/["']/g, '').trim();
          }
          a.download = downloadName;
          document.body.appendChild(a);
          a.click();
          a.remove();
          setTimeout(() => window.URL.revokeObjectURL(urlBlob), 4000);
        }
      } catch (dlErr) {
        console.warn('Auto trial download fallback to checkout button:', dlErr);
      }

      onClose();
      navigate('/checkout', {
        state: {
          trialSuccess: {
            orderId: finalOrderId,
            email: cleanedEmail,
            name: cleanedName,
            items: [trialItem],
          },
        },
      });
    } catch (err: any) {
      if (err?.name !== 'AbortError') {
        setError(err.message || 'Failed to unlock trial.');
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setError(null);
    setIsAlreadyClaimedError(false);
    setLoading(false);
    setDownloadingZip(false);
    setIsLoggedInAccount(false);
    if (!font) return;

    let cancelled = false;
    (async () => {
      setCheckingMember(true);
      try {
        const { data: { user } } = await supabase.auth.getUser();
        if (cancelled || !user?.email) return;
        const userEmail = user.email.trim().toLowerCase();
        const userName = (user.user_metadata?.full_name || userEmail.split('@')[0] || 'Designer').trim();
        setIsLoggedInAccount(true);
        setEmail(userEmail);
        setName(userName);

        const { data: subRow } = await supabase
          .from('fontsubscribers')
          .select('id, status')
          .eq('email', userEmail)
          .maybeSingle();

        if (!cancelled && subRow && subRow.status !== 'unsubscribed') {
          setCheckingMember(false);
          await executeTrialClaim(userEmail, userName, true);
          return;
        }
      } catch (_) {
      } finally {
        if (!cancelled) setCheckingMember(false);
      }
    })();

    return () => {
      cancelled = true;
      abortRef.current?.abort();
    };
  }, [font?.id]);

  if (!font) return null;

  const activePromo = getActiveStorePromo();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!subscribe) {
      setError('Please check the newsletter subscription box to unlock your free personal trial.');
      return;
    }
    await executeTrialClaim(email, name, false);
  };

  return (
    <div
      className="fixed inset-0 z-[220] bg-black/65 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg bg-white text-vintage-ink border border-vintage-ink/25 shadow-2xl p-6 sm:p-8 relative"
      >
        <button
          type="button"
          onClick={onClose}
          className="absolute top-5 right-5 w-8 h-8 border border-vintage-ink/20 hover:border-vintage-ink flex items-center justify-center text-vintage-ink/60 hover:text-vintage-ink cursor-pointer transition-colors"
          aria-label="Close modal"
        >
          <X size={16} />
        </button>

        <span className="font-sans text-[10px] font-bold uppercase tracking-[0.22em] text-vintage-accent flex items-center gap-1.5 mb-2">
          <Download size={12} /> Free Personal Trial
        </span>

        <h3 className="text-2xl sm:text-3xl font-display tracking-tight text-vintage-ink">
          Try <span className="italic text-vintage-accent">{font.name}</span> for Free
        </h3>

        <p className="text-sm font-sans text-vintage-ink/85 leading-relaxed mt-2">
          Enter your email to download the trial ZIP for personal projects, portfolios, and client pitches. Your trial will also be saved in your Buyer Dashboard for 24/7 re-download.
        </p>

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <div className="space-y-3">
            <input
              type="email"
              required
              autoFocus
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Enter your email address *"
              className="w-full h-11 px-4 bg-vintage-paper border border-vintage-ink/20 focus:border-vintage-ink text-sm font-serif text-vintage-ink placeholder:text-vintage-ink/40 outline-none"
            />
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value.replace(/(^|\s)([a-z])/g, (_, s, c) => s + c.toUpperCase()))}
              placeholder="Your name or studio (optional)"
              className="w-full h-10 px-4 bg-vintage-paper border border-vintage-ink/20 focus:border-vintage-ink text-sm font-serif text-vintage-ink placeholder:text-vintage-ink/40 outline-none"
            />
          </div>

          <label className="flex items-start gap-3 cursor-pointer select-none text-xs font-sans text-vintage-ink/75">
            <input
              type="checkbox"
              required
              checked={subscribe}
              onChange={(e) => setSubscribe(e.target.checked)}
              className="mt-0.5 accent-vintage-ink"
            />
            <span>
              Subscribe to receive new font releases, updates, and private foundry discount codes{' '}
              <strong className="text-vintage-ink">(required for free trial)</strong>.
            </span>
          </label>

          {error && (
            <div className="p-3 border border-red-800/25 bg-red-50 text-red-900 text-xs font-sans space-y-2.5">
              <p>{error}</p>
              {isAlreadyClaimedError && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    navigate(`/user/auth?email=${encodeURIComponent(email.trim().toLowerCase())}`);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-vintage-ink text-vintage-paper text-[10px] font-bold uppercase tracking-widest cursor-pointer hover:opacity-90"
                >
                  Sign In to Buyer Dashboard <ArrowRight size={12} />
                </button>
              )}
            </div>
          )}

          <button
            type="submit"
            disabled={loading || checkingMember || !email.trim() || !subscribe}
            className="vintage-btn btn-reverse w-full py-3.5 text-[11px] font-bold uppercase tracking-[0.2em] flex items-center justify-center gap-2 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
          >
            {loading || checkingMember ? (
              <>
                <Loader2 size={15} className="animate-spin" /> {downloadingZip ? 'Downloading Trial ZIP...' : 'Preparing Trial...'}
              </>
            ) : (
              <>
                Download Free Trial <ArrowRight size={14} />
              </>
            )}
          </button>

          {!isLoggedInAccount && (
            <div className="pt-1 text-center">
              <button
                type="button"
                onClick={() => {
                  onClose();
                  navigate('/user/auth');
                }}
                className="font-sans text-[11px] text-vintage-ink/60 hover:text-vintage-accent transition-colors cursor-pointer"
              >
                Already subscribed? <span className="underline text-vintage-ink">Sign in for 1-click trial downloads</span>
              </button>
            </div>
          )}
        </form>

        <div className="mt-5 pt-4 border-t border-vintage-ink/15 flex items-start gap-2.5 text-xs font-sans text-vintage-ink/65">
          <Tag size={14} className="text-vintage-accent shrink-0 mt-0.5" />
          <p className="leading-relaxed">
            Need commercial rights later? Paid licenses always include active store savings (currently{' '}
            <strong className="text-vintage-ink">{activePromo.discountPercent}% OFF</strong> with{' '}
            <code className="font-mono text-vintage-ink">{activePromo.code}</code> or{' '}
            <code className="font-mono text-vintage-ink">{TRIAL_UPGRADE_CODE}</code> for {TRIAL_UPGRADE_DISCOUNT}% off).
          </p>
        </div>
      </div>
    </div>
  );
};

export default TryFreeModal;
