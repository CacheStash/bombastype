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
    question: 'What is your estimated print / merchandise production volume?',
    options: [
      { label: 'Up to 1,000 or 10,000 copies / units', rec: { category: 'PRINT & MERCH', tier: '1K / 10K COPIES', summary: 'Covers commercial print, packaging, posters, and merchandise runs. 1 PC/Mac device installation is included automatically.', note: 'Need more computers? Select Up to 3, 10, 30, 100, or Unlimited Devices in Step 02.' } },
      { label: 'Up to 50,000 or 250,000 copies / units', rec: { category: 'PRINT & MERCH', tier: '50K / 250K COPIES', summary: 'Built for retail packaging, apparel drops, and medium-to-large commercial print campaigns.', note: '1 Device included; upgrade team installation seats in Step 02 if needed.' } },
      { label: 'Up to 1M or Unlimited Print & Merch', rec: { category: 'PRINT & MERCH', tier: '1M / UNLIMITED PRINT', summary: 'High-volume global print, packaging, and commercial merchandise distribution.', note: 'For unlimited devices across all 6 media categories, consider Corporate All-in-One.' } },
    ]
  },
  {
    id: 'logo_branding',
    label: 'Logo, Wordmark or Brand Identity',
    question: 'What is the size of the brand / client company?',
    options: [
      { label: 'Personal / Solo Brand', rec: { category: 'LOGO & BRANDING', tier: 'PERSONAL / SOLO', summary: 'Covers personal brand wordmarks and independent creator identities. 1 Device installation is included automatically.', note: 'Combine with Print & Merch if you also produce commercial packaging or merchandise.' } },
      { label: 'Small Business (1–10 Employees)', rec: { category: 'LOGO & BRANDING', tier: '1–10 EMPLOYEES', summary: 'Commercial logo and trademark usage for small businesses and boutique brands.', note: 'One-time perpetual license with no annual renewals.' } },
      { label: 'Growing Brand (11–50 Employees)', rec: { category: 'LOGO & BRANDING', tier: '11–50 EMPLOYEES', summary: 'Commercial brand identity license for mid-sized businesses and retail brands.', note: 'Bundle 3+ tiers (≥ $250 each) for 15%–25% automatic savings.' } },
      { label: 'Large Organization (51–250 / 251+)', rec: { category: 'LOGO & BRANDING', tier: '51–250 / 251+ EMPLOYEES', summary: 'Enterprise brand identity coverage. If you also need Web, App, and Broadcast, Corporate All-in-One offers best value.', note: 'One flat perpetual fee for the entire organization.' } },
    ]
  },
  {
    id: 'web',
    label: 'Website or Online Store (@font-face)',
    question: 'What is the approximate monthly pageviews?',
    options: [
      { label: 'Up to 10k or 50k Pageviews/Mo', rec: { category: 'WEB LICENSE', tier: '10K / 50K PAGEVIEWS', summary: 'Ideal for portfolios, boutique shops, and emerging brand websites using @font-face.', note: 'One-time perpetual fee — no recurring monthly traffic billing.' } },
      { label: 'Up to 250k or 500k Pageviews/Mo', rec: { category: 'WEB LICENSE', tier: '250K / 500K PAGEVIEWS', summary: 'Designed for established commercial websites and active e-commerce storefronts.', note: 'Convert OTF to WOFF/WOFF2 free anytime at fontshift.bombastype.com.' } },
      { label: 'Up to 2M or Unlimited Pageviews', rec: { category: 'WEB LICENSE', tier: '2M / UNLIMITED', summary: 'High-traffic digital platforms, media publishers, and major commercial campaigns.', note: 'Perpetual web embedding rights.' } },
    ]
  },
  {
    id: 'social',
    label: 'Social Media Channels & Monetized Content',
    question: 'What is the combined follower count?',
    options: [
      { label: 'Up to 10k, 50k, or 250k Followers', rec: { category: 'SOCIAL MEDIA', tier: '10K / 50K / 250K FOLLOWERS', summary: 'Covers branded graphics, thumbnails, and video overlays for growing creator/brand channels. 1 Device installation included.', note: 'Scaled cleanly by follower reach.' } },
      { label: 'Up to 1M, 5M, or 10M Followers', rec: { category: 'SOCIAL MEDIA', tier: '1M / 5M / 10M FOLLOWERS', summary: 'Covers high-reach commercial social campaigns and established monetized creator channels.', note: 'Bundle 3+ tiers ($250+ each) for automatic multi-license savings.' } },
      { label: 'Up to 50M or Unlimited Followers', rec: { category: 'SOCIAL MEDIA', tier: '50M / UNLIMITED FOLLOWERS', summary: 'Mega-creator and unrestricted global social media usage across all brand accounts.', note: 'No recurring renewal fees.' } },
    ]
  },
  {
    id: 'app',
    label: 'Mobile App, Game or Embedded Software',
    question: 'How many monthly active users (MAU)?',
    options: [
      { label: 'Up to 10k or 50k Active Users/Mo', rec: { category: 'APP / GAME LICENSE', tier: '10K / 50K MAU', summary: 'Permits embedding the font binary inside compiled mobile apps, games, or digital publications.', note: 'Scaled by monthly active users.' } },
      { label: 'Up to 250k, 1M, or Unlimited Users', rec: { category: 'APP / GAME LICENSE', tier: '250K / 1M / UNLIMITED MAU', summary: 'Full commercial embedding rights for high-scale apps and games.', note: 'Consider Corporate All-in-One if combined with Web, Social & Broadcast.' } },
    ]
  },
  {
    id: 'broadcast',
    label: 'Broadcast, TV, Film & Motion Ads',
    question: 'What is the expected campaign reach?',
    options: [
      { label: 'Up to 100k or 1M Impressions', rec: { category: 'BROADCAST LICENSE', tier: '100K / 1M IMPRESSIONS', summary: 'Covers digital video commercials, streaming titles, and regional motion campaigns.', note: 'Perpetual rights for the licensed impression tier.' } },
      { label: 'Up to 5M or Worldwide Broadcast', rec: { category: 'BROADCAST LICENSE', tier: '5M / WORLDWIDE', summary: 'Covers national and worldwide television, cinema, and global streaming campaigns.', note: 'Corporate All-in-One includes Worldwide Broadcast automatically.' } },
    ]
  },
  {
    id: 'corporate',
    label: 'Full Company / All Media (Unlimited)',
    question: '',
    directRec: {
      category: 'CORPORATE ALL-IN-ONE',
      tier: 'UNLIMITED FULL FAMILY',
      summary: 'One flat perpetual license covering Unlimited Devices, Print & Merch, Web, Social Media, Logo & Branding, App/Game, and Worldwide Broadcast.',
      note: 'Best value for agencies, enterprise teams, and multi-channel brand rollouts.'
    }
  }
];

const QUICK_FAQS = [
  {
    q: 'How does Try Free work?',
    a: 'Click "Try Free" on any font card or detail page and subscribe with your email to unlock an instant trial ZIP for personal testing and internal mockups — saved 24/7 in your Buyer Dashboard.'
  },
  {
    q: 'Can I buy a single style instead of the full family?',
    a: 'Yes! On any font detail page, choose Full Family or an individual style (priced at 55% of the family base), then select your exact usage tiers on one screen.'
  },
  {
    q: 'Is this a one-time payment or subscription?',
    a: 'All commercial and corporate licenses are one-time perpetual purchases with no recurring renewal fees.'
  },
  {
    q: 'Do you offer multi-license bundle discounts?',
    a: 'Yes — combining 3+ qualifying tiers (≥ $250 each) automatically applies 15% to 25% off, stackable with active store promo codes.'
  },
  {
    q: 'If I add Unlimited Devices to a smaller license (like Personal Logo or 10K Webviews), does it upgrade my usage rights?',
    a: 'No. Installation Devices strictly control how many internal computers belonging to your single organization may install the font files. Your commercial usage limits (Personal Logo scope, print units, web pageviews, social followers, etc.) remain governed by the Usage Tiers you selected, and font files cannot be shared with external clients or third parties.'
  },
  {
    q: 'Can I buy a license for a client, trademark a logo, or embed fonts in a SaaS / POD customizer?',
    a: 'Each license covers 1 brand or legal entity—enter your client\'s name in "Licensed To" at checkout (each client needs their own license). Logo & Branding allows trademarking finished outlined/vector logos. Embedding in SaaS editors or Print-on-Demand text customizers requires a Custom OEM License.'
  },
  {
    q: 'Forgot your Buyer Dashboard password?',
    a: 'Use "Forgot Password?" on the Sign In page to receive a one-time reset code via email (up to 2 requests/day), or email bombastype@gmail.com for manual assistance.'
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
