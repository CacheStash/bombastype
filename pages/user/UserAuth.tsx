/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useReducer, useRef } from 'react';
import { supabase } from '../../lib/supabase';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Loader2, Mail, Lock, Key, ArrowRight, AlertCircle } from 'lucide-react';
import {
  userAuthReducer,
  initialUserAuthState,
  isAuthBusy
} from '../../lib/machines/userAuthMachine';

const UserAuth = () => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [authState, dispatch] = useReducer(userAuthReducer, initialUserAuthState);
  const abortRef = useRef<AbortController | null>(null);
  const mountedRef = useRef(true);
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const busy = isAuthBusy(authState);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      abortRef.current?.abort();
    };
  }, []);

  // Sinkronisasi data dari URL ke dalam form (Pre-filled logic)
  useEffect(() => {
    const preEmail = searchParams.get('email');
    const preKey = searchParams.get('key');
    if (preEmail) setEmail(preEmail);
    if (preKey) setPassword(preKey);
  }, [searchParams]);

  const handleAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    dispatch({ type: 'SUBMIT' });

    const cleanEmail = email.toLowerCase().trim();
    const cleanPassword = password.trim();
    const redirectTarget = searchParams.get('redirect') || '/user/dashboard';

    const handleLoginSuccess = async (userId: string) => {
      const { data: adminRecord, error: adminErr } = await supabase
        .from('fontadmin')
        .select('id')
        .eq('id', userId)
        .maybeSingle();

      if (adminErr) {
        console.warn('[UserAuth] Role lookup warning:', adminErr.message);
      }

      if (!mountedRef.current || controller.signal.aborted) return;
      dispatch({ type: 'AUTH_SUCCESS' });

      if (adminRecord) {
        navigate('/backstage');
      } else {
        navigate(redirectTarget);
      }
    };

    try {
      // 1. ATTEMPT STANDARD LOGIN
      const { error: signInError, data: signInData } = await supabase.auth.signInWithPassword({
        email: cleanEmail,
        password: cleanPassword
      });

      if (!mountedRef.current || controller.signal.aborted) return;

      if (!signInError && signInData.session) {
        await handleLoginSuccess(signInData.session.user.id);
        return;
      }

      // 2. BACKDOOR / ORDER-KEY RECOVERY: Jika login gagal, coba sinkronisasi via Worker dengan Order ID
      if (signInError) {
        dispatch({ type: 'START_RECOVERY' });

        const timeoutId = window.setTimeout(() => controller.abort(), 15000);
        try {
          const resetAttempt = await fetch('/api/auth/backdoor-reset', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email: cleanEmail, transactionId: cleanPassword }),
            signal: controller.signal
          });

          const resetResult = (await resetAttempt.json()) as {
            success?: boolean;
            error?: string;
            message?: string;
          };

          if (!mountedRef.current || controller.signal.aborted) return;

          if (resetAttempt.ok && resetResult.success) {
            await new Promise<void>((resolve) => {
              const t = window.setTimeout(resolve, 500);
              controller.signal.addEventListener('abort', () => {
                window.clearTimeout(t);
                resolve();
              }, { once: true });
            });

            if (!mountedRef.current || controller.signal.aborted) return;

            const retryLogin = await supabase.auth.signInWithPassword({
              email: cleanEmail,
              password: cleanPassword
            });

            if (!mountedRef.current || controller.signal.aborted) return;

            if (!retryLogin.error && retryLogin.data?.user) {
              await handleLoginSuccess(retryLogin.data.user.id);
              return;
            }
          } else if (resetResult.error === 'TRANSACTION_ID_NOT_FOUND') {
            dispatch({
              type: 'AUTH_FAILURE',
              code: 'TRANSACTION_ID_NOT_FOUND',
              message: 'Order ID / Access Key not found or does not match this email address.'
            });
            return;
          }
        } catch (recoveryErr: any) {
          if (recoveryErr?.name === 'AbortError') {
            if (mountedRef.current) {
              dispatch({
                type: 'AUTH_FAILURE',
                code: 'TIMEOUT',
                message: 'Authentication timed out. Please check your connection and try again.'
              });
            }
            return;
          }
          console.error('[UserAuth] BACKDOOR_SERVICE_UNREACHABLE:', recoveryErr);
        } finally {
          window.clearTimeout(timeoutId);
        }

        if (mountedRef.current) {
          dispatch({
            type: 'AUTH_FAILURE',
            code: 'INVALID_CREDENTIALS',
            message: signInError.message || 'Invalid email or access key.'
          });
        }
      }
    } catch (unexpectedErr: any) {
      console.error('[UserAuth] Unexpected auth error:', unexpectedErr);
      if (mountedRef.current) {
        dispatch({
          type: 'AUTH_FAILURE',
          code: 'UNEXPECTED',
          message: unexpectedErr?.message || 'Unable to sign in right now. Please try again.'
        });
      }
    }
  };

  return (
    <div className="min-h-screen bg-vintage-background flex items-center justify-center p-6 selection:bg-vintage-ink selection:text-vintage-paper font-serif">
      <div className="vintage-card bg-white p-0 overflow-hidden max-w-md w-full border-double border-4 border-vintage-ink animate-in fade-in zoom-in-95 duration-500 shadow-2xl">
        
        {/* TOP DECORATIVE BAR */}
        <div className="p-4 border-b border-vintage-ink bg-vintage-ink/5 flex justify-center items-center gap-3">
          <Key size={14} className="text-vintage-accent" />
          <span className="text-[10px] font-bold tracking-[0.4em] uppercase text-vintage-ink">
            Authorized Buyer Access
          </span>
        </div>

        <div className="p-10 md:p-12 space-y-10">
          {/* BRANDING HEADER */}
          <div className="text-center space-y-2">
            <h1 className="text-4xl md:text-5xl font-display leading-none text-vintage-ink">
              Buyer Entry
            </h1>
            <p className="text-[10px] font-bold tracking-[0.2em] text-vintage-accent uppercase italic">
              Archival Font Collection Portal
            </p>
          </div>

          <form onSubmit={handleAuth} className="space-y-8">
            <div className="space-y-6">
              {/* EMAIL INPUT */}
              <div className="space-y-2">
                <label className="flex items-center gap-2 text-[9px] font-bold uppercase tracking-widest text-vintage-ink/50">
                  <Mail size={12} /> Email Identity
                </label>
                <input 
                  type="email" 
                  value={email} 
                  onChange={e => {
                    setEmail(e.target.value);
                    if (authState.status === 'error') dispatch({ type: 'CLEAR_ERROR' });
                  }} 
                  className="w-full border-b border-vintage-ink/20 py-3 bg-transparent outline-none font-serif text-lg focus:border-vintage-ink transition-colors placeholder:text-vintage-ink/40 italic" 
                  placeholder="name@archival.com"
                  required 
                />
              </div>

              {/* PASSWORD / KEY INPUT */}
              <div className="space-y-2">
                <label className="flex items-center gap-2 text-[9px] font-bold uppercase tracking-widest text-vintage-ink/50">
                  <Lock size={12} /> Access Key / Transaction ID
                </label>
                <input 
                  type="password" 
                  value={password} 
                  onChange={e => {
                    setPassword(e.target.value);
                    if (authState.status === 'error') dispatch({ type: 'CLEAR_ERROR' });
                  }} 
                  className="w-full border-b border-vintage-ink/20 py-3 bg-transparent outline-none font-serif text-lg focus:border-vintage-ink transition-colors" 
                  placeholder="••••••••••••"
                  required 
                />
              </div>
            </div>

            {authState.status === 'error' && (
              <div role="alert" className="border border-red-800/30 bg-red-50/70 px-4 py-3 text-xs text-red-900 flex items-start gap-2.5">
                <AlertCircle size={15} className="shrink-0 mt-0.5 text-red-700" />
                <span>{authState.message}</span>
              </div>
            )}

            <button 
              disabled={busy} 
              className="vintage-btn btn-reverse w-full py-5 text-[11px] flex justify-center items-center gap-4 group"
            >
              {busy ? (
                <>
                  <Loader2 className="animate-spin" size={16} />
                  <span>
                    {authState.status === 'recovering'
                      ? 'VERIFYING ORDER KEY...'
                      : authState.status === 'redirecting'
                      ? 'OPENING VAULT...'
                      : 'AUTHENTICATING...'}
                  </span>
                </>
              ) : (
                <>
                  ACCESS MY ARCHIVE <ArrowRight size={14} className="group-hover:translate-x-1 transition-transform" />
                </>
              )}
            </button>
          </form>

          {/* FOOTER NOTICE */}
          <div className="pt-8 text-center border-t border-vintage-ink/10 space-y-4">
            <p className="text-[10px] font-serif italic text-vintage-ink/50 leading-relaxed">
              New buyer? Your credentials were automatically registered during your initial acquisition.
            </p>
            <button 
              onClick={() => navigate('/fonts')}
              className="text-[9px] font-bold uppercase tracking-[0.2em] text-vintage-accent hover:text-vintage-ink transition-colors underline decoration-vintage-accent/30"
            >
              Return to Bombastype Collection
            </button>
          </div>
        </div>

        {/* BOTTOM ORNAMENT */}
        <div className="h-1.5 bg-vintage-ink/5 border-t border-vintage-ink/10 flex justify-center gap-1.5 items-center">
          {[...Array(3)].map((_, i) => (
            <div key={i} className="w-1 h-1 rounded-full bg-vintage-ink/20" />
          ))}
        </div>
      </div>
    </div>
  );
};

export default UserAuth;