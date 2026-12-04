/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { MessageSquare, X, ArrowRight, RotateCcw, HelpCircle, CheckCircle2 } from 'lucide-react';

interface Recommendation {
  category: string;
  tier: string;
  summary: string;
  note: string;
}

const USE_CASES = [
  {
    id: 'desktop',
    label: 'Print, Packaging, Merch or Client Artwork',
    question: 'How many team members / workstations will install the font?',
    options: [
      { label: 'Just me (1 user)', rec: { category: 'DESKTOP / PRINT', tier: '1 USER ONLY', summary: 'Covers commercial print, packaging, posters, and static client artwork for a single designer.', note: 'Upgradeable anytime if your team grows.' } },
      { label: 'Small team (up to 30 users)', rec: { category: 'DESKTOP / PRINT', tier: 'UP TO 30 USERS', summary: 'Covers agency or studio teams up to 30 workstations across unlimited commercial print projects.', note: 'Includes full character set and OpenType features.' } },
      { label: 'Studio (up to 100 users)', rec: { category: 'DESKTOP / PRINT', tier: 'UP TO 100 USERS', summary: 'Built for large design departments and multi-seat production teams.', note: 'For unlimited seats across all media, consider Corporate All-in-One.' } },
    ]
  },
  {
    id: 'logo_branding',
    label: 'Logo, Wordmark or Brand Identity',
    question: 'What is the size of the brand / client company?',
    options: [
      { label: 'Personal / Solo Creator', rec: { category: 'LOGO & BRANDING', tier: 'PERSONAL', summary: 'Covers personal brand wordmarks and non-corporate creator identities.', note: 'Automatically includes Desktop usage for designing the logo.' } },
      { label: 'Small Business (1–10 employees)', rec: { category: 'LOGO & BRANDING', tier: '1-10 EMPLOYEES', summary: 'Commercial logo and trademark usage for small businesses and independent brands.', note: 'Includes Desktop usage for logo creation.' } },
      { label: 'Growing Brand (11–50 employees)', rec: { category: 'LOGO & BRANDING', tier: '11-50 EMPLOYEES', summary: 'Commercial brand identity license for mid-sized businesses and retail brands.', note: 'Bundle 3+ licenses ($250+ each) for up to 25% off.' } },
      { label: 'Large Organization (51+ employees)', rec: { category: 'LOGO & BRANDING', tier: '51-250 / 251+ EMPLOYEES', summary: 'Enterprise brand identity coverage. If you also need Web, App, and Broadcast, Corporate All-in-One is usually best value.', note: 'Auto-switches to Corporate Suite if combined cost exceeds Corporate price.' } },
    ]
  },
  {
    id: 'social_web',
    label: 'Website, Online Store or Social Media',
    question: 'What is the approximate monthly traffic or reach?',
    options: [
      { label: 'Up to 50K monthly views', rec: { category: 'SOCIAL MEDIA & WEB', tier: '50K VIEWS', summary: 'Ideal for personal portfolios, boutique shops, and emerging social channels.', note: 'Covers webfont embedding and branded social visuals.' } },
      { label: 'Up to 500K monthly views', rec: { category: 'SOCIAL MEDIA & WEB', tier: '500K VIEWS', summary: 'Designed for established commercial websites, e-commerce stores, and active social campaigns.', note: 'Combine with Desktop if you also produce printed collateral.' } },
      { label: '2M+ or Unlimited views', rec: { category: 'SOCIAL MEDIA & WEB', tier: '2M / UNLIMITED VIEWS', summary: 'High-traffic digital platforms, media publishers, and major commercial campaigns.', note: 'No recurring annual traffic fees.' } },
    ]
  },
  {
    id: 'broadcast',
    label: 'Video, Streaming, Film or Commercial Ads',
    question: 'Where will the video or broadcast be distributed?',
    options: [
      { label: 'Regional / Online Channels', rec: { category: 'BROADCAST', tier: 'REGIONAL', summary: 'Covers monetized video channels, regional campaigns, and digital commercials.', note: 'Includes Desktop usage for title & motion design.' } },
      { label: 'National Broadcast / Streaming', rec: { category: 'BROADCAST', tier: 'NATIONAL', summary: 'Covers nationwide television, cinema, and streaming productions.', note: 'Includes Desktop usage.' } },
      { label: 'Worldwide Distribution', rec: { category: 'BROADCAST', tier: 'WORLDWIDE', summary: 'Global broadcast, film, and international advertising rights.', note: 'Consider Corporate All-in-One if combined with Web & Merch.' } },
    ]
  },
  {
    id: 'app_server',
    label: 'Mobile App, Game, eBook or SaaS Server',
    question: 'How is the font integrated into the software?',
    options: [
      { label: 'Embedded in App / Game / eBook', rec: { category: 'APP / GAME / EBOOK', tier: '1 / 10 / 50 / UNLIMITED TITLES', summary: 'Permits embedding the font binary inside compiled mobile apps, games, or digital publications.', note: 'Select tier based on total number of published titles.' } },
      { label: 'Cloud / Web Design Server (SaaS)', rec: { category: 'SERVER', tier: 'SINGLE / 50 / UNLIMITED SERVERS', summary: 'Permits server-side rendering or user-customizable design tools hosted on your servers.', note: 'Includes Desktop usage for internal design team.' } },
    ]
  },
  {
    id: 'corporate',
    label: 'Full Company / All Media (Unlimited)',
    question: '',
    directRec: {
      category: 'CORPORATE (ALL-IN-ONE PACKAGE)',
      tier: 'UNLIMITED SUITE',
      summary: 'One flat license covering Desktop, Web, Social, Logo/Branding, App, Server, and Broadcast with unlimited seats.',
      note: 'Best value for agencies, enterprise teams, and multi-channel brand rollouts.'
    }
  }
];

const QUICK_FAQS = [
  {
    q: 'Can I use the Free Trial for client work?',
    a: 'No. Free Trial / Demo files are strictly for personal testing and mockups. Any commercial or client deliverable requires a paid commercial license.'
  },
  {
    q: 'Is this a one-time payment or subscription?',
    a: 'All licenses are one-time perpetual purchases with no recurring renewal fees.'
  },
  {
    q: 'Can I buy a license on behalf of my client?',
    a: 'Yes. Enter the client company name or project details during checkout so the EULA receipt is issued properly.'
  },
  {
    q: 'Do you offer bundle discounts?',
    a: 'Yes — combining 3+ qualifying licenses ($250+ each) automatically applies 15% to 25% off, and auto-caps at the Corporate All-in-One price.'
  }
];

const HIDDEN_PREFIXES = ['/admin', '/backstage', '/checkout', '/cart', '/user'];

const LicenseAssistant: React.FC = () => {
  const { pathname } = useLocation();
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<'guide' | 'faq'>('guide');
  const [selectedCaseId, setSelectedCaseId] = useState<string | null>(null);
  const [recommendation, setRecommendation] = useState<Recommendation | null>(null);

  if (HIDDEN_PREFIXES.some((prefix) => pathname.startsWith(prefix))) {
    return null;
  }

  const activeCase = USE_CASES.find((c) => c.id === selectedCaseId) || null;

  const handleSelectCase = (c: typeof USE_CASES[number]) => {
    setSelectedCaseId(c.id);
    if (c.directRec) {
      setRecommendation(c.directRec);
    } else {
      setRecommendation(null);
    }
  };

  const resetGuide = () => {
    setSelectedCaseId(null);
    setRecommendation(null);
  };

  return (
    <div className="fixed bottom-4 left-4 md:bottom-8 md:left-8 z-[990] font-sans">
      {open ? (
        <div className="w-[calc(100vw-2rem)] sm:w-[370px] bg-vintage-paper border border-vintage-ink shadow-2xl text-vintage-ink overflow-hidden flex flex-col max-h-[78vh]">
          {/* HEADER */}
          <div className="bg-vintage-ink text-vintage-paper px-4 py-3.5 flex items-center justify-between">
            <div>
              <span className="text-[9px] font-bold uppercase tracking-[0.25em] opacity-70 block">Foundry Concierge</span>
              <span className="text-sm font-display tracking-wide">License Assistant</span>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="p-1 opacity-70 hover:opacity-100 transition-opacity cursor-pointer"
              aria-label="Close License Assistant"
            >
              <X size={18} />
            </button>
          </div>

          {/* TABS */}
          <div className="grid grid-cols-2 border-b border-vintage-ink/20 text-[10px] font-bold uppercase tracking-[0.2em]">
            <button
              type="button"
              onClick={() => setTab('guide')}
              className={`py-2.5 cursor-pointer transition-colors ${tab === 'guide' ? 'bg-vintage-ink/10 text-vintage-ink' : 'text-vintage-ink/50 hover:text-vintage-ink'}`}
            >
              Find My License
            </button>
            <button
              type="button"
              onClick={() => setTab('faq')}
              className={`py-2.5 border-l border-vintage-ink/20 cursor-pointer transition-colors ${tab === 'faq' ? 'bg-vintage-ink/10 text-vintage-ink' : 'text-vintage-ink/50 hover:text-vintage-ink'}`}
            >
              Quick FAQ
            </button>
          </div>

          {/* BODY */}
          <div className="p-4 overflow-y-auto space-y-3 custom-scrollbar text-left">
            {tab === 'guide' ? (
              recommendation ? (
                <div className="space-y-4">
                  <div className="border border-vintage-ink/30 bg-white/60 p-4 space-y-2">
                    <div className="flex items-center gap-2 text-vintage-accent text-[10px] font-bold uppercase tracking-[0.2em]">
                      <CheckCircle2 size={14} /> Recommended License
                    </div>
                    <div className="text-base font-display tracking-tight">{recommendation.category}</div>
                    <div className="inline-block text-[10px] font-mono font-bold uppercase tracking-wider bg-vintage-ink text-vintage-paper px-2.5 py-1">
                      {recommendation.tier}
                    </div>
                    <p className="text-xs font-serif leading-relaxed text-vintage-ink/80 pt-1">
                      {recommendation.summary}
                    </p>
                    <p className="text-[11px] italic font-serif text-vintage-ink/60 border-t border-vintage-ink/10 pt-2">
                      {recommendation.note}
                    </p>
                  </div>

                  <div className="flex flex-col gap-2">
                    {!pathname.startsWith('/font/') && (
                      <Link
                        to="/fonts"
                        onClick={() => setOpen(false)}
                        className="vintage-btn bg-vintage-ink! text-vintage-paper! py-3 px-4 text-[10px] font-bold uppercase tracking-[0.2em] flex items-center justify-center gap-2"
                      >
                        Browse Fonts <ArrowRight size={13} />
                      </Link>
                    )}
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={resetGuide}
                        className="flex-1 py-2.5 px-3 border border-vintage-ink/30 text-[10px] font-bold uppercase tracking-widest flex items-center justify-center gap-1.5 hover:bg-vintage-ink hover:text-vintage-paper transition-colors cursor-pointer"
                      >
                        <RotateCcw size={12} /> Start Over
                      </button>
                      <Link
                        to="/license"
                        onClick={() => setOpen(false)}
                        className="flex-1 py-2.5 px-3 border border-vintage-ink/30 text-[10px] font-bold uppercase tracking-widest text-center hover:bg-vintage-ink hover:text-vintage-paper transition-colors"
                      >
                        Full EULA
                      </Link>
                    </div>
                  </div>
                </div>
              ) : activeCase && activeCase.options ? (
                <div className="space-y-3">
                  <button
                    type="button"
                    onClick={resetGuide}
                    className="text-[10px] font-bold uppercase tracking-widest text-vintage-accent hover:underline cursor-pointer"
                  >
                    ← Change Project Type
                  </button>
                  <p className="text-xs font-bold leading-relaxed">{activeCase.question}</p>
                  <div className="flex flex-col gap-2">
                    {activeCase.options.map((opt) => (
                      <button
                        key={opt.label}
                        type="button"
                        onClick={() => setRecommendation(opt.rec)}
                        className="w-full text-left p-3 border border-vintage-ink/25 bg-white/50 hover:bg-vintage-ink hover:text-vintage-paper transition-colors text-xs flex items-center justify-between gap-2 cursor-pointer"
                      >
                        <span>{opt.label}</span>
                        <ArrowRight size={13} className="shrink-0 opacity-60" />
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  <p className="text-xs font-serif italic text-vintage-ink/70">
                    Not sure which license fits your project? Select what you are creating:
                  </p>
                  <div className="flex flex-col gap-2">
                    {USE_CASES.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => handleSelectCase(c)}
                        className="w-full text-left p-3 border border-vintage-ink/25 bg-white/50 hover:bg-vintage-ink hover:text-vintage-paper transition-colors text-xs flex items-center justify-between gap-2 cursor-pointer"
                      >
                        <span>{c.label}</span>
                        <ArrowRight size={13} className="shrink-0 opacity-60" />
                      </button>
                    ))}
                  </div>
                </div>
              )
            ) : (
              <div className="space-y-3">
                {QUICK_FAQS.map((item) => (
                  <div key={item.q} className="border-b border-vintage-ink/15 pb-3 last:border-0">
                    <div className="text-xs font-bold mb-1 flex items-start gap-1.5">
                      <HelpCircle size={13} className="text-vintage-accent shrink-0 mt-0.5" />
                      <span>{item.q}</span>
                    </div>
                    <p className="text-xs font-serif text-vintage-ink/70 leading-relaxed pl-5">{item.a}</p>
                  </div>
                ))}
                <Link
                  to="/contact"
                  onClick={() => setOpen(false)}
                  className="block text-center py-2.5 border border-vintage-ink/30 text-[10px] font-bold uppercase tracking-[0.2em] hover:bg-vintage-ink hover:text-vintage-paper transition-colors"
                >
                  Need Custom Quote? Contact Us
                </Link>
              </div>
            )}
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="flex items-center gap-2.5 px-4 py-3 bg-vintage-paper/95 backdrop-blur-sm text-vintage-ink border border-vintage-ink/30 hover:bg-vintage-ink hover:text-vintage-paper transition-all duration-300 shadow-md cursor-pointer"
          aria-label="Open License Guide"
        >
          <MessageSquare size={16} />
          <span className="text-[10px] font-bold uppercase tracking-[0.2em]">License Guide</span>
        </button>
      )}
    </div>
  );
};

export default LicenseAssistant;
