/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useReducer, useRef } from 'react';
import { supabase } from '../../lib/supabase';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Loader2, Mail, Lock, Key, ArrowRight, AlertCircle, CheckCircle2 } from 'lucide-react';
import {
  userAuthReducer,
  initialUserAuthState,
  isAuthBusy
} from '../../lib/machines/userAuthMachine';

type AuthViewMode = 'login' | 'forgot' | 'reset';

const UserAuth = () => {
  const [mode, setMode] = useState<AuthViewMode>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [resetCode, setResetCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [resetBusy, setResetBusy] = useState(false);
  const [resetNotice, setResetNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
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

  // Sync URL query params (?mode=reset&email=...&code=... or ?email=...&key=...)
  useEffect(() => {
    const preMode = searchParams.get('mode');
    const preEmail = searchParams.get('email');
    const preKey = searchParams.get('key');
    const preCode = searchParams.get('code');
    if (preEmail) setEmail(preEmail);
    if (preKey) setPassword(preKey);
    if (preCode) setResetCode(preCode.toUpperCase());
    if (preMode === 'reset' || preCode) {
      setMode('reset');
    } else if (preMode === 'forgot') {
      setMode('forgot');
    }
  }, [searchParams]);

  const handleLoginSuccess = async (userId: string) => {
    const redirectTarget = searchParams.get('redirect') || '/user/dashboard';
    const { data: adminRecord, error: adminErr } = await supabase
      .from('fontadmin')
      .select('id')
      .eq('id', userId)
      .maybeSingle();

    if (adminErr) {
      console.warn('[UserAuth] Role lookup warning:', adminErr.message);
    }

    if (!mountedRef.current) return;
    dispatch({ type: 'AUTH_SUCCESS' });

    if (adminRecord) {
      navigate('/backstage');
    } else {
      navigate(redirectTarget);
    }
  };

  const handleAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    dispatch({ type: 'SUBMIT' });
    setResetNotice(null);

    const cleanEmail = email.toLowerCase().trim();
    const cleanPassword = password.trim();

    try {
      const { error: signInError, data: signInData } = await supabase.auth.signInWithPassword({
        email: cleanEmail,
        password: cleanPassword
      });

      if (!mountedRef.current || controller.signal.aborted) return;

      if (!signInError && signInData.session) {
        await handleLoginSuccess(signInData.session.user.id);
        return;
      }

      if (signInError && mountedRef.current) {
        dispatch({
          type: 'AUTH_FAILURE',
          code: 'INVALID_CREDENTIALS',
          message:
            'Invalid email or password. Returning buyers keep their existing password (or first Order ID) — use Forgot Password below to reset via email.'
        });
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

  const handleRequestReset = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanEmail = email.toLowerCase().trim();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      setResetNotice({ type: 'error', text: 'Please enter your buyer email address.' });
      return;
    }

    setResetBusy(true);
    setResetNotice(null);
    try {
      const res = await fetch('/api/auth/request-reset', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: cleanEmail })
      });
      const data = (await res.json()) as { success?: boolean; message?: string };
      if (!mountedRef.current) return;

      if (!res.ok) {
        setResetNotice({
          type: 'error',
          text: data?.message || 'Unable to send reset code right now. Please email bombastype@gmail.com.'
        });
      } else {
        setResetNotice({
          type: 'success',
          text: data?.message || `Reset code sent to ${cleanEmail}. Enter it below with your new password.`
        });
        setMode('reset');
      }
    } catch (err: any) {
      if (mountedRef.current) {
        setResetNotice({
          type: 'error',
          text: err?.message || 'Network error. Please try again or email bombastype@gmail.com.'
        });
      }
    } finally {
      if (mountedRef.current) setResetBusy(false);
    }
  };

  const handleConfirmReset = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanEmail = email.toLowerCase().trim();
    const cleanCode = resetCode.toUpperCase().trim();
    const cleanNewPass = newPassword.trim();

    if (!cleanEmail || !cleanCode || cleanNewPass.length < 6) {
      setResetNotice({
        type: 'error',
        text: 'Please enter your email, the one-time reset code, and a new password (min. 6 characters).'
      });
      return;
    }

    setResetBusy(true);
    setResetNotice(null);
    try {
      const res = await fetch('/api/auth/confirm-reset', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: cleanEmail,
          code: cleanCode,
          newPassword: cleanNewPass
        })
      });
      const data = (await res.json()) as { success?: boolean; message?: string };
      if (!mountedRef.current) return;

      if (!res.ok || !data?.success) {
        setResetNotice({
          type: 'error',
          text: data?.message || 'Invalid or expired reset code.'
        });
        return;
      }

      const { data: signInData, error: signInErr } = await supabase.auth.signInWithPassword({
        email: cleanEmail,
        password: cleanNewPass
      });

      if (!mountedRef.current) return;
      if (!signInErr && signInData?.session) {
        await handleLoginSuccess(signInData.session.user.id);
      } else {
        setPassword(cleanNewPass);
        setMode('login');
        setResetNotice({
          type: 'success',
          text: 'Password updated! You can now sign in with your new password.'
        });
      }
    } catch (err: any) {
      if (mountedRef.current) {
        setResetNotice({
          type: 'error',
          text: err?.message || 'Could not reset password. Please try again.'
        });
      }
    } finally {
      if (mountedRef.current) setResetBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-vintage-background flex items-center justify-center p-6 selection:bg-vintage-ink selection:text-vintage-paper font-serif">
      <div className="vintage-card bg-white p-0 overflow-hidden max-w-md w-full border border-vintage-ink/20 animate-in fade-in zoom-in-95 duration-500 shadow-xl">
        
        {/* TOP DECORATIVE BAR */}
        <div className="p-4 border-b border-vintage-ink/15 bg-vintage-ink/5 flex justify-center items-center gap-3">
          <Key size={14} className="text-vintage-accent" />
          <span className="text-[10px] font-bold tracking-[0.35em] uppercase text-vintage-ink">
            Buyer Account Access
          </span>
        </div>

        <div className="p-9 md:p-11 space-y-8">
          {/* BRANDING HEADER */}
          <div className="text-center space-y-2">
            <h1 className="text-4xl md:text-5xl font-display leading-none text-vintage-ink">
              {mode === 'login' ? 'Buyer Sign In' : 'Reset Password'}
            </h1>
            <p className="text-[10px] font-bold tracking-[0.2em] text-vintage-accent uppercase italic">
              BombasType Customer Portal
            </p>
          </div>

          {mode === 'login' && (
            <form onSubmit={handleAuth} className="space-y-7">
              <div className="space-y-6">
                <div className="space-y-2">
                  <label className="flex items-center gap-2 text-[9px] font-bold uppercase tracking-widest text-vintage-ink/60">
                    <Mail size={12} /> Email Address
                  </label>
                  <input 
                    type="email" 
                    value={email} 
                    onChange={e => {
                      setEmail(e.target.value);
                      if (authState.status === 'error') dispatch({ type: 'CLEAR_ERROR' });
                    }} 
                    className="w-full border-b border-vintage-ink/20 py-3 bg-transparent outline-none font-serif text-lg focus:border-vintage-ink transition-colors placeholder:text-vintage-ink/35 italic" 
                    placeholder="you@studio.com"
                    required 
                  />
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="flex items-center gap-2 text-[9px] font-bold uppercase tracking-widest text-vintage-ink/60">
                      <Lock size={12} /> Password (or First Order ID)
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setResetNotice(null);
                        setMode('forgot');
                      }}
                      className="text-[9px] font-bold uppercase tracking-wider text-vintage-accent hover:underline cursor-pointer"
                    >
                      Forgot Password?
                    </button>
                  </div>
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
                <div role="alert" className="border border-red-800/25 bg-red-50/70 px-4 py-3 text-xs text-red-900 flex items-start gap-2.5 leading-relaxed">
                  <AlertCircle size={15} className="shrink-0 mt-0.5 text-red-700" />
                  <span>{authState.message}</span>
                </div>
              )}

              {resetNotice && (
                <div role="status" className={`border px-4 py-3 text-xs flex items-start gap-2.5 leading-relaxed ${resetNotice.type === 'success' ? 'border-emerald-700/25 bg-emerald-50/70 text-emerald-950' : 'border-red-800/25 bg-red-50/70 text-red-900'}`}>
                  {resetNotice.type === 'success' ? <CheckCircle2 size={15} className="shrink-0 mt-0.5 text-emerald-700" /> : <AlertCircle size={15} className="shrink-0 mt-0.5 text-red-700" />}
                  <span>{resetNotice.text}</span>
                </div>
              )}

              <button 
                disabled={busy} 
                className="vintage-btn btn-reverse w-full py-4 text-[11px] flex justify-center items-center gap-3 group cursor-pointer"
              >
                {busy ? (
                  <>
                    <Loader2 className="animate-spin" size={16} />
                    <span>{authState.status === 'redirecting' ? 'OPENING DASHBOARD...' : 'SIGNING IN...'}</span>
                  </>
                ) : (
                  <>
                    ACCESS MY FONTS <ArrowRight size={14} className="group-hover:translate-x-1 transition-transform" />
                  </>
                )}
              </button>
            </form>
          )}

          {mode === 'forgot' && (
            <form onSubmit={handleRequestReset} className="space-y-6">
              <p className="text-xs text-vintage-ink/70 leading-relaxed">
                Enter your buyer email and we will send a one-time recovery code (up to 2 requests per day).
              </p>

              <div className="space-y-2">
                <label className="flex items-center gap-2 text-[9px] font-bold uppercase tracking-widest text-vintage-ink/60">
                  <Mail size={12} /> Buyer Email Address
                </label>
                <input
                  type="email"
                  value={email}
                  onChange={e => setEmail(e.target.value)}
                  className="w-full border-b border-vintage-ink/20 py-3 bg-transparent outline-none font-serif text-lg focus:border-vintage-ink transition-colors placeholder:text-vintage-ink/35 italic"
                  placeholder="you@studio.com"
                  required
                />
              </div>

              {resetNotice && (
                <div role="status" className={`border px-4 py-3 text-xs flex items-start gap-2.5 leading-relaxed ${resetNotice.type === 'success' ? 'border-emerald-700/25 bg-emerald-50/70 text-emerald-950' : 'border-red-800/25 bg-red-50/70 text-red-900'}`}>
                  {resetNotice.type === 'success' ? <CheckCircle2 size={15} className="shrink-0 mt-0.5 text-emerald-700" /> : <AlertCircle size={15} className="shrink-0 mt-0.5 text-red-700" />}
                  <span>{resetNotice.text}</span>
                </div>
              )}

              <button
                disabled={resetBusy}
                className="vintage-btn btn-reverse w-full py-4 text-[11px] flex justify-center items-center gap-3 cursor-pointer"
              >
                {resetBusy ? <><Loader2 className="animate-spin" size={15} /> SENDING RESET CODE...</> : 'SEND RESET CODE TO EMAIL'}
              </button>

              <div className="flex items-center justify-between pt-1">
                <button
                  type="button"
                  onClick={() => { setResetNotice(null); setMode('login'); }}
                  className="text-[10px] font-sans font-bold uppercase tracking-wider text-vintage-ink/60 hover:text-vintage-ink cursor-pointer"
                >
                  ← Back to Sign In
                </button>
                <button
                  type="button"
                  onClick={() => { setResetNotice(null); setMode('reset'); }}
                  className="text-[10px] font-sans font-bold uppercase tracking-wider text-vintage-accent hover:underline cursor-pointer"
                >
                  Already have a code?
                </button>
              </div>
            </form>
          )}

          {mode === 'reset' && (
            <form onSubmit={handleConfirmReset} className="space-y-5">
              <div className="space-y-1.5">
                <label className="block text-[9px] font-bold uppercase tracking-widest text-vintage-ink/60">
                  Buyer Email Address
                </label>
                <input
                  type="email"
                  value={email}
                  onChange={e => setEmail(e.target.value)}
                  className="w-full border-b border-vintage-ink/20 py-2.5 bg-transparent outline-none font-serif text-base focus:border-vintage-ink"
                  placeholder="you@studio.com"
                  required
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-[9px] font-bold uppercase tracking-widest text-vintage-ink/60">
                  One-Time Reset Code
                </label>
                <input
                  type="text"
                  value={resetCode}
                  onChange={e => setResetCode(e.target.value.toUpperCase())}
                  className="w-full border-b border-vintage-ink/20 py-2.5 bg-transparent outline-none font-mono text-base uppercase tracking-wider focus:border-vintage-ink"
                  placeholder="BT-XXXX-XXXX"
                  required
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-[9px] font-bold uppercase tracking-widest text-vintage-ink/60">
                  New Password (min. 6 chars)
                </label>
                <input
                  type="password"
                  value={newPassword}
                  onChange={e => setNewPassword(e.target.value)}
                  className="w-full border-b border-vintage-ink/20 py-2.5 bg-transparent outline-none font-serif text-base focus:border-vintage-ink"
                  placeholder="Enter new password"
                  minLength={6}
                  required
                />
              </div>

              {resetNotice && (
                <div role="status" className={`border px-4 py-3 text-xs flex items-start gap-2.5 leading-relaxed ${resetNotice.type === 'success' ? 'border-emerald-700/25 bg-emerald-50/70 text-emerald-950' : 'border-red-800/25 bg-red-50/70 text-red-900'}`}>
                  {resetNotice.type === 'success' ? <CheckCircle2 size={15} className="shrink-0 mt-0.5 text-emerald-700" /> : <AlertCircle size={15} className="shrink-0 mt-0.5 text-red-700" />}
                  <span>{resetNotice.text}</span>
                </div>
              )}

              <button
                disabled={resetBusy}
                className="vintage-btn btn-reverse w-full py-4 text-[11px] flex justify-center items-center gap-3 cursor-pointer"
              >
                {resetBusy ? <><Loader2 className="animate-spin" size={15} /> UPDATING PASSWORD...</> : 'SET NEW PASSWORD & SIGN IN'}
              </button>

              <div className="flex items-center justify-between pt-1">
                <button
                  type="button"
                  onClick={() => { setResetNotice(null); setMode('login'); }}
                  className="text-[10px] font-sans font-bold uppercase tracking-wider text-vintage-ink/60 hover:text-vintage-ink cursor-pointer"
                >
                  ← Back to Sign In
                </button>
                <button
                  type="button"
                  onClick={() => { setResetNotice(null); setMode('forgot'); }}
                  className="text-[10px] font-sans font-bold uppercase tracking-wider text-vintage-accent hover:underline cursor-pointer"
                >
                  Request New Code
                </button>
              </div>
            </form>
          )}

          {/* FOOTER NOTICE */}
          <div className="pt-6 text-center border-t border-vintage-ink/15 space-y-3">
            <p className="text-[10px] font-serif italic text-vintage-ink/60 leading-relaxed">
              Need manual assistance? Contact{' '}
              <a href="mailto:bombastype@gmail.com" className="text-vintage-accent underline">
                bombastype@gmail.com
              </a>
            </p>
            <button 
              onClick={() => navigate('/fonts')}
              className="text-[9px] font-bold uppercase tracking-[0.2em] text-vintage-accent hover:text-vintage-ink transition-colors underline decoration-vintage-accent/30 cursor-pointer"
            >
              Return to Font Catalog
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
