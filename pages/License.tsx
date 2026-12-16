/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { supabase } from '../lib/supabase';
import { InContextCardWrapper, InContextAddSectionButton } from '../components/admin/InContextCardWrapper';

interface ContentItem {
  id: string;
  title: string;
  content: string;
  section_id: string;
  type?: string;
  updated_at?: string;
}

const transformHTMLContent = (html: string): React.ReactNode => {
  let transformed = html
    .replace(/text-black/g, 'text-vintage-ink')
    .replace(/text-gray-\d+/g, 'text-vintage-ink')
    .replace(/text-gray-600/g, 'text-vintage-ink')
    .replace(/text-gray-400/g, 'text-vintage-ink')
    .replace(/text-vintage-ink\/\d+/g, 'text-vintage-ink')
    .replace(/opacity-\d+/g, '')
    .replace(/text-opacity-\d+/g, '')
    .replace(/text-\d+xl/g, 'text-lg md:text-xl')
    .replace(/class="([^"]*)"/g, (match, classes) => {
      const classList = classes
        .split(/\s+/)
        .filter((cls: string) => !cls.startsWith('mb-') && !cls.startsWith('mt-'))
        .join(' ');
      return `class="${classList}"`;
    });

  return (
    <div
      dangerouslySetInnerHTML={{ __html: transformed }}
      className="space-y-6 [&_p]:text-base [&_p]:md:text-lg [&_p]:leading-relaxed [&_p]:text-vintage-ink [&_p.italic]:text-vintage-ink [&_em]:text-vintage-ink [&_i]:text-vintage-ink [&_span]:text-vintage-ink [&_div]:flex [&_div]:gap-6 [&_div]:items-start [&_span]:font-bold"
    />
  );
};

const LicenseTable: React.FC<{ headers: string[]; rows: string[][] }> = ({ headers, rows }) => (
  <div className="w-full border border-vintage-ink mb-8 overflow-hidden">
    <div className="overflow-x-auto">
      <table className="w-full text-left border-collapse">
        <thead>
          <tr className="border-b border-vintage-ink bg-vintage-ink/5">
            {headers.map((h, i) => (
              <th
                key={i}
                className="p-3 border-r border-vintage-ink last:border-0 font-bold text-xs uppercase tracking-wider text-vintage-ink"
              >
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr key={i} className="border-b border-vintage-ink/30 last:border-0 hover:bg-vintage-ink/5">
              {row.map((cell, j) => (
                <td
                  key={j}
                  className="p-3 border-r border-vintage-ink/30 last:border-0 text-sm text-vintage-ink leading-relaxed"
                >
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  </div>
);

const License: React.FC = () => {
  const [licenses, setLicenses] = useState<ContentItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [lastUpdated, setLastUpdated] = useState<string>('');

  const formatLastUpdated = (items: ContentItem[]) => {
    const dates = items
      .map((i) => (i.updated_at ? new Date(i.updated_at).getTime() : 0))
      .filter((d) => d > 0);
    if (!dates.length) return '';
    return new Date(Math.max(...dates)).toLocaleDateString('en-US', {
      month: 'long',
      day: 'numeric',
      year: 'numeric',
    }).toUpperCase();
  };

  const fetchLicenses = async () => {
    try {
      const { data } = await supabase
        .from('site_content')
        .select('*')
        .eq('category', 'license')
        .order('sort_order', { ascending: true });

      if (data) {
        setLicenses(data);
        setLastUpdated(formatLastUpdated(data));
      }
    } catch (err) {
      console.error('Failed to fetch license content:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchLicenses();
  }, []);

  const LicenseCard: React.FC<{
    number: string;
    title: string;
    children: React.ReactNode;
  }> = ({ number, title, children }) => (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: '-100px' }}
      transition={{ duration: 0.6 }}
      className="mb-12 md:mb-16 w-full relative z-10"
    >
      {/* Title with Number */}
      <div className="mb-4">
        <h3 className="text-2xl md:text-5xl font-display leading-tight tracking-tight mb-4">
          <span className="opacity-40 mr-3 md:mr-6">{number}</span>
          {title}
        </h3>
      </div>

      {/* HR Line */}
      <hr className="w-full border-vintage-ink/30 mb-6 md:mb-8" />

      {/* Quick Matcher: Which License Do I Need? */}
      <section className="mb-14 md:mb-20 relative z-10 px-4 md:px-8 lg:px-12 max-w-[1720px] mx-auto">
        <div className="border border-vintage-ink/20 bg-white/50 p-6 md:p-10">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-vintage-ink/15 pb-5 mb-6">
            <div>
              <span className="text-[10px] font-bold uppercase tracking-[0.28em] text-vintage-accent block mb-1">
                Quick License Matcher
              </span>
              <h3 className="text-2xl md:text-4xl font-display tracking-tight text-vintage-ink">
                Which License Do I Need?
              </h3>
            </div>
            <Link
              to="/contact"
              className="text-xs font-bold uppercase tracking-widest text-vintage-accent hover:text-vintage-ink underline"
            >
              Need a Custom or Exclusive Buyout? Contact Us →
            </Link>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 font-sans">
            {[
              {
                scenario: 'Print, packaging, posters & physical merchandise',
                tier: 'Print & Merch License',
                note: 'Scaled by production volume (1k to Unlimited copies). 1 PC/Mac device installation is included with every commercial license.',
              },
              {
                scenario: 'Company logo, wordmark or brand identity',
                tier: 'Logo & Branding (Most Popular)',
                note: 'Required whenever the typeface is used in a logo, wordmark, or trademarked brand identity.',
              },
              {
                scenario: 'Websites, online stores & monetized YouTube/TikTok',
                tier: 'Social Media & Web',
                note: 'Covers @font-face web embedding and monetized social/video channel graphics.',
              },
              {
                scenario: 'Small business needing logo + print + website',
                tier: 'Multi-Tier Bundle (15%–25% Off)',
                note: 'Combine Print & Merch, Logo & Branding, and Web/Social freely — 1 Device included, or add team devices in Step 02.',
              },
              {
                scenario: 'Mobile apps, games, SaaS servers & TV/film ads',
                tier: 'App / Server / Broadcast',
                note: 'Dedicated rights for software embedding, cloud generators, and regional/worldwide broadcast.',
              },
              {
                scenario: 'Enterprise-wide unlimited usage across all media',
                tier: 'Corporate All-in-One',
                note: 'Unlimited seats, worldwide web, logos, apps, servers & broadcast — or request an exclusive buyout.',
              },
            ].map((card) => (
              <div key={card.tier} className="p-4 border border-vintage-ink/15 bg-vintage-paper/60 flex flex-col justify-between gap-2">
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-[0.18em] text-vintage-accent block mb-1">
                    {card.tier}
                  </span>
                  <p className="text-sm font-bold text-vintage-ink leading-snug mb-1.5">
                    {card.scenario}
                  </p>
                  <p className="text-xs text-vintage-ink/70 leading-relaxed">
                    {card.note}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Content Section */}
      <div className="space-y-6 text-base md:text-lg leading-relaxed text-vintage-ink">
        {children}
      </div>
    </motion.div>
  );

  return (
    <div className="pb-12 relative z-10">
      {/* Hero Section */}
      <section className="text-center mb-16 md:mb-24 max-w-5xl mx-auto relative z-10 px-4 pt-12">
        <motion.p className="text-[9px] md:text-[11px] uppercase tracking-[0.3em] font-bold text-vintage-accent mb-4">
          Terms & Conditions
        </motion.p>
        <motion.h2 className="text-4xl sm:text-5xl md:text-7xl lg:text-8xl font-display mb-6 leading-tight">
          License Agreement
        </motion.h2>
        <motion.p className="text-base md:text-lg lg:text-xl italic text-vintage-ink leading-relaxed">
          Clear Additive Terms for Creative Freedom
        </motion.p>
      </section>

      {/* Quick Matcher: Which License Do I Need? */}
      <section className="mb-14 md:mb-20 relative z-10 px-4 md:px-8 lg:px-12 max-w-[1720px] mx-auto">
        <div className="border border-vintage-ink/20 bg-white/50 p-6 md:p-10">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-vintage-ink/15 pb-5 mb-6">
            <div>
              <span className="text-[10px] font-bold uppercase tracking-[0.28em] text-vintage-accent block mb-1">
                Quick License Matcher
              </span>
              <h3 className="text-2xl md:text-4xl font-display tracking-tight text-vintage-ink">
                Which License Do I Need?
              </h3>
            </div>
            <Link
              to="/contact"
              className="text-xs font-bold uppercase tracking-widest text-vintage-accent hover:text-vintage-ink underline"
            >
              Need a Custom or Exclusive Buyout? Contact Us →
            </Link>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 font-sans">
            {[
              {
                scenario: 'Print, packaging, posters & physical merchandise',
                tier: 'Print & Merch License',
                note: 'Scaled by production volume (1k to Unlimited copies). 1 PC/Mac device installation is included with every commercial license.',
              },
              {
                scenario: 'Company logo, wordmark or brand identity',
                tier: 'Logo & Branding (Most Popular)',
                note: 'Required whenever the typeface is used in a logo, wordmark, or trademarked brand identity.',
              },
              {
                scenario: 'Websites, online stores & monetized YouTube/TikTok',
                tier: 'Social Media & Web',
                note: 'Covers @font-face web embedding and monetized social/video channel graphics.',
              },
              {
                scenario: 'Small business needing logo + print + website',
                tier: 'Multi-Tier Bundle (15%–25% Off)',
                note: 'Combine Print & Merch, Logo & Branding, and Web/Social freely — 1 Device included, or add team devices in Step 02.',
              },
              {
                scenario: 'Mobile apps, games, SaaS servers & TV/film ads',
                tier: 'App / Server / Broadcast',
                note: 'Dedicated rights for software embedding, cloud generators, and regional/worldwide broadcast.',
              },
              {
                scenario: 'Enterprise-wide unlimited usage across all media',
                tier: 'Corporate All-in-One',
                note: 'Unlimited seats, worldwide web, logos, apps, servers & broadcast — or request an exclusive buyout.',
              },
            ].map((card) => (
              <div key={card.tier} className="p-4 border border-vintage-ink/15 bg-vintage-paper/60 flex flex-col justify-between gap-2">
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-[0.18em] text-vintage-accent block mb-1">
                    {card.tier}
                  </span>
                  <p className="text-sm font-bold text-vintage-ink leading-snug mb-1.5">
                    {card.scenario}
                  </p>
                  <p className="text-xs text-vintage-ink/70 leading-relaxed">
                    {card.note}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Content Section */}
      <section className="mb-16 md:mb-24 relative z-10 px-4 md:px-8 lg:px-12 max-w-[1720px] mx-auto">
        {loading ? (
          <div className="animate-pulse font-bold text-vintage-ink">LOADING_LICENSE_TERMS...</div>
        ) : (
          licenses.map((item, index) => (
            <InContextCardWrapper
              key={item.id}
              item={{ ...item, category: 'license', page_path: '/license', sort_order: index }}
              category="license"
              pagePath="/license"
              onRefresh={fetchLicenses}
            >
              <LicenseCard
                number={item.section_id || String(index + 1).padStart(2, '0')}
                title={item.title}
              >
                {item.content && (
                  (() => {
                    // Logika untuk tipe AUTO (HTML/Text + JSON Table)
                    if (item.type === 'auto') {
                      const jsonStartIndex = item.content.indexOf('{');
                      if (jsonStartIndex !== -1) {
                        const textPart = item.content.substring(0, jsonStartIndex).trim();
                        const jsonPart = item.content.substring(jsonStartIndex).trim();
                        try {
                          const tableData = JSON.parse(jsonPart);
                          return (
                            <div className="space-y-8">
                              {textPart && (
                                textPart.includes('<') ? transformHTMLContent(textPart) : 
                                <p className="text-base md:text-lg leading-relaxed">{textPart}</p>
                              )}
                              <LicenseTable headers={tableData.headers} rows={tableData.rows} />
                            </div>
                          );
                        } catch (e) {
                          console.error("License auto-type parsing error:", e);
                        }
                      }
                    }

                    // Logika untuk tipe TABLE murni
                    if (item.type === 'table') {
                      try {
                        const tableData = JSON.parse(item.content);
                        return <LicenseTable headers={tableData.headers} rows={tableData.rows} />;
                      } catch (e) {
                        return <div className="text-red-500 font-bold text-sm">Error rendering table</div>;
                      }
                    }

                    // Render Default (PAGE/HTML)
                    return item.content.includes('<') ? (
                      transformHTMLContent(item.content)
                    ) : (
                      <div className="space-y-4">
                        {item.content.split('\n').map((paragraph, i) => (
                          paragraph.trim() && (
                            <p key={i} className="text-base md:text-lg leading-relaxed">
                              {paragraph.trim()}
                            </p>
                          )
                        ))}
                      </div>
                    );
                  })()
                )}
              </LicenseCard>
            </InContextCardWrapper>
          ))
        )}

        <InContextAddSectionButton category="license" pagePath="/license" onRefresh={fetchLicenses} />
      </section>

      {/* Last Updated Footer */}
      <section className="text-center py-12 px-4 border-t border-vintage-ink/20">
        <p className="text-[10px] md:text-xs font-bold uppercase tracking-[0.3em] text-vintage-ink">
          Last Updated: {lastUpdated || 'N/A'}
        </p>
      </section>
    </div>
  );
};

export default License;