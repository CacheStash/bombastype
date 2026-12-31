import React, { useEffect, useMemo, useState } from 'react';
import { Link, Navigate, useParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, ArrowUpRight, Calendar, ChevronDown, Clock, Download } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { getFontSlug, setCachedFonts } from '../utils/fontCache';
import { applySeoMeta } from '../utils/seo';
import { BLOG_POSTS, getBlogPostBySlug } from '../data/blogPosts';
import TryFreeModal from '../components/TryFreeModal';

const resolvePreviewUrl = (filename?: string | null): string | null => {
  if (!filename) return null;
  if (filename.startsWith('http')) return filename;
  return `/api/images/${filename}`;
};

const BlogDetail: React.FC = () => {
  const { slug } = useParams();
  const post = useMemo(() => getBlogPostBySlug(slug), [slug]);
  const [fonts, setFonts] = useState<any[]>([]);
  const [tryFreeFont, setTryFreeFont] = useState<any | null>(null);
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const { data } = await supabase
          .from('fonts')
          .select('*')
          .order('display_order', { ascending: true });
        if (active && data) {
          const pub = data.filter((f: any) => !f?.metadata?.is_draft);
          setFonts(pub);
          setCachedFonts(pub);
        }
      } catch (err) {
        console.warn('BlogDetail fonts preload warning:', err);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const fontBySlug = useMemo(() => {
    const map = new Map<string, any>();
    fonts.forEach((f) => map.set(getFontSlug(f), f));
    return map;
  }, [fonts]);

  useEffect(() => {
    if (!post) return;
    const absoluteOgImage = `https://bombastype.com/blog-covers/${post.slug}.jpg`;

    const graph: Record<string, any>[] = [
      {
        '@type': 'BlogPosting',
        headline: post.title,
        description: post.excerpt,
        image: absoluteOgImage,
        datePublished: post.publishedAt,
        dateModified: post.updatedAt,
        author: { '@type': 'Organization', name: 'Bombastype Foundry', url: 'https://bombastype.com' },
        publisher: { '@type': 'Organization', name: 'Bombastype Foundry', url: 'https://bombastype.com' },
        mainEntityOfPage: `https://bombastype.com/blog/${post.slug}`,
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Home', item: 'https://bombastype.com/' },
          { '@type': 'ListItem', position: 2, name: 'Blog', item: 'https://bombastype.com/blog' },
          { '@type': 'ListItem', position: 3, name: post.title, item: `https://bombastype.com/blog/${post.slug}` },
        ],
      },
    ];

    if (post.faqs.length > 0) {
      graph.push({
        '@type': 'FAQPage',
        mainEntity: post.faqs.map((faq) => ({
          '@type': 'Question',
          name: faq.q,
          acceptedAnswer: { '@type': 'Answer', text: faq.a },
        })),
      });
    }

    applySeoMeta({
      title: post.seoTitle,
      description: post.excerpt,
      canonical: `/blog/${post.slug}`,
      ogType: 'article',
      ogImage: absoluteOgImage,
      keywords: post.tags.join(', '),
      jsonLd: { '@context': 'https://schema.org', '@graph': graph },
    });
  }, [post]);

  if (!post) return <Navigate to="/blog" replace />;

  const featuredRecords = post.featuredFonts.map((s) => fontBySlug.get(s)).filter(Boolean);
  const relatedPosts = BLOG_POSTS.filter((p) => p.slug !== post.slug).slice(0, 3);

  const renderFontCard = (font: any, compact = false) => {
    const fSlug = getFontSlug(font);
    const imgUrl = resolvePreviewUrl(font?.preview_images?.[0]);
    const tags = Array.isArray(font?.tags) ? font.tags.slice(0, 3) : [];

    return (
      <div
        key={font.id || fSlug}
        className={`border border-vintage-ink/20 bg-vintage-paper hover:border-vintage-accent transition-colors overflow-hidden ${
          compact ? 'flex flex-col' : 'grid grid-cols-1 md:grid-cols-12'
        }`}
      >
        <Link
          to={`/font/${fSlug}`}
          className={`${
            compact ? 'aspect-[16/10] border-b' : 'md:col-span-5 aspect-[16/10] md:aspect-auto border-b md:border-b-0 md:border-r'
          } border-vintage-ink/20 bg-vintage-ink/5 block overflow-hidden`}
        >
          {imgUrl && (
            <img
              src={imgUrl}
              alt={`${font.name} font preview`}
              loading="lazy"
              className="w-full h-full object-cover transition-transform duration-500 hover:scale-[1.03]"
            />
          )}
        </Link>

        <div className={`${compact ? 'p-4' : 'md:col-span-7 p-5 sm:p-6'} flex flex-col justify-between gap-4`}>
          <div>
            <div className="flex items-start justify-between gap-3">
              <h3 className={`${compact ? 'text-base' : 'text-xl'} font-display font-bold uppercase`}>
                <Link to={`/font/${fSlug}`} className="hover:text-vintage-accent transition-colors">
                  {font.name}
                </Link>
              </h3>
              {font.price ? (
                <span className="font-mono text-xs text-vintage-ink/60 shrink-0">
                  From ${font.price}
                </span>
              ) : null}
            </div>

            {tags.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {tags.map((t: string) => (
                  <span
                    key={t}
                    className="px-2 py-0.5 border border-vintage-ink/20 font-mono text-[10px] uppercase tracking-wider text-vintage-ink/65"
                  >
                    {t}
                  </span>
                ))}
              </div>
            )}

            {!compact && font.description && (
              <p className="mt-3 text-sm text-vintage-ink/75 leading-relaxed font-serif line-clamp-3">
                {font.description}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => setTryFreeFont(font)}
              className="vintage-btn bg-vintage-ink! text-vintage-paper! px-4 py-2 text-[11px] inline-flex items-center gap-1.5"
            >
              <Download size={12} />
              <span>Try Free*</span>
            </button>
            <Link
              to={`/font/${fSlug}`}
              className="vintage-btn px-4 py-2 text-[11px] inline-flex items-center gap-1.5"
            >
              <span>Full Details</span>
              <ArrowUpRight size={12} />
            </Link>
          </div>
        </div>
      </div>
    );
  };

  return (
    <article className="text-vintage-ink py-12 md:py-16">
      {/* Header */}
      <header className="border-b border-vintage-ink/20 pb-10 mb-10">
        <nav aria-label="Breadcrumb" className="mb-6 flex flex-wrap items-center gap-2 font-mono text-[11px] uppercase tracking-[0.2em] text-vintage-ink/55">
          <Link to="/" className="hover:text-vintage-ink">Home</Link>
          <span>/</span>
          <Link to="/blog" className="hover:text-vintage-ink">Blog</Link>
          <span>/</span>
          <span className="text-vintage-accent">{post.category}</span>
        </nav>

        <h1 className="font-display text-3xl sm:text-5xl lg:text-6xl font-bold tracking-tight leading-[1.08] max-w-5xl">
          {post.title}
        </h1>

        <p className="mt-4 text-base md:text-lg text-vintage-ink/75 leading-relaxed max-w-4xl font-serif">
          {post.excerpt}
        </p>

        <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-2 font-mono text-xs uppercase tracking-wider text-vintage-ink/60">
          <span className="inline-flex items-center gap-1.5">
            <Calendar size={13} /> Published {post.publishedAt}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Clock size={13} /> {post.readTime}
          </span>
        </div>
      </header>

      {/* Cover Image */}
      <div className="border border-vintage-ink/20 overflow-hidden mb-10 bg-vintage-paper">
        <img
          src={`/blog-covers/${post.slug}.jpg`}
          alt={`${post.title} — Bombastype`}
          className="w-full aspect-[16/10] max-h-[560px] object-cover"
        />
      </div>

      {/* Trial Notice */}
      <div className="border border-vintage-ink/20 bg-vintage-ink/5 px-5 py-3.5 text-xs font-mono text-vintage-ink/80 leading-relaxed mb-12">
        <strong className="uppercase tracking-wider mr-2">*Trial Notice:</strong>
        Free trial downloads are for personal use only with a limited glyph set. Full character sets, OpenType alternates, and commercial licenses are available on each font&apos;s detail page.
      </div>

      {/* Body Sections */}
      <div className="space-y-12 w-full">
        {post.sections.map((section, idx) => {
          const sectionFont = section.fontSlug ? fontBySlug.get(section.fontSlug) : null;
          return (
            <section key={idx} className="space-y-5">
              <h2 className="font-display text-2xl sm:text-3xl font-bold leading-tight">
                {section.heading}
              </h2>

              {section.paragraphs.map((p, pIdx) => (
                <p key={pIdx} className="text-base text-vintage-ink/80 leading-relaxed font-serif">
                  {p}
                </p>
              ))}

              {section.bullets && section.bullets.length > 0 && (
                <ul className="space-y-2 pl-5 list-disc marker:text-vintage-accent text-base text-vintage-ink/80 leading-relaxed font-serif">
                  {section.bullets.map((b, bIdx) => (
                    <li key={bIdx}>{b}</li>
                  ))}
                </ul>
              )}

              {section.callout && (
                <div className="border-l-2 border-vintage-accent bg-vintage-ink/5 px-5 py-4 text-sm text-vintage-ink leading-relaxed font-serif italic">
                  {section.callout}
                </div>
              )}

              {sectionFont && <div className="pt-2">{renderFontCard(sectionFont, false)}</div>}
            </section>
          );
        })}
      </div>

      {/* Featured Fonts Grid */}
      {featuredRecords.length > 0 && (
        <section className="mt-14 pt-10 border-t border-vintage-ink/20 space-y-6">
          <div className="flex items-end justify-between gap-4">
            <h2 className="font-display text-2xl font-bold">Fonts Featured in This Guide</h2>
            <Link to="/fonts" className="font-mono text-xs uppercase tracking-wider text-vintage-accent hover:underline">
              Explore Full Catalog →
            </Link>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {featuredRecords.map((f) => renderFontCard(f, true))}
          </div>
        </section>
      )}

      {/* FAQ */}
      {post.faqs.length > 0 && (
        <section className="mt-14 pt-10 border-t border-vintage-ink/20 space-y-4">
          <h2 className="font-display text-2xl font-bold mb-4">Frequently Asked Questions</h2>
          <div className="border-t border-vintage-ink/20">
            {post.faqs.map((faq, idx) => {
              const isOpen = openFaq === idx;
              return (
                <div key={idx} className="border-b border-vintage-ink/20">
                  <button
                    type="button"
                    onClick={() => setOpenFaq(isOpen ? null : idx)}
                    className="w-full py-4 flex items-center justify-between gap-4 text-left cursor-pointer group"
                  >
                    <span className="font-display text-base font-bold group-hover:text-vintage-accent transition-colors">
                      {faq.q}
                    </span>
                    <ChevronDown
                      size={16}
                      className={`shrink-0 transition-transform ${isOpen ? 'rotate-180 text-vintage-accent' : 'text-vintage-ink/50'}`}
                    />
                  </button>
                  {isOpen && (
                    <p className="pb-5 text-sm text-vintage-ink/75 leading-relaxed font-serif">
                      {faq.a}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Related Posts */}
      <section className="mt-14 pt-10 border-t border-vintage-ink/20 space-y-6">
        <div className="flex items-center justify-between gap-4">
          <h2 className="font-display text-xl font-bold">More From Bombastype Blog</h2>
          <Link to="/blog" className="inline-flex items-center gap-1.5 font-mono text-xs uppercase tracking-wider text-vintage-ink/60 hover:text-vintage-accent">
            <ArrowLeft size={13} /> All Articles
          </Link>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {relatedPosts.map((rp) => (
            <Link
              key={rp.slug}
              to={`/blog/${rp.slug}`}
              className="group border border-vintage-ink/20 bg-vintage-paper hover:border-vintage-accent p-5 flex flex-col justify-between gap-4 transition-colors"
            >
              <div>
                <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-vintage-accent block mb-2">
                  {rp.category}
                </span>
                <h3 className="font-display text-base font-bold leading-snug group-hover:text-vintage-accent transition-colors">
                  {rp.title}
                </h3>
              </div>
              <span className="inline-flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-wider text-vintage-ink/60 group-hover:text-vintage-ink">
                Read Guide <ArrowRight size={12} />
              </span>
            </Link>
          ))}
        </div>
      </section>

      <TryFreeModal font={tryFreeFont} onClose={() => setTryFreeFont(null)} />
    </article>
  );
};

export default BlogDetail;
