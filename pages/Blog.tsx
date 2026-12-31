import React, { useMemo, useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Clock } from 'lucide-react';
import { BLOG_CATEGORIES, BLOG_POSTS } from '../data/blogPosts';
import { applySeoMeta } from '../utils/seo';

const Blog: React.FC = () => {
  const [activeCategory, setActiveCategory] = useState<string>('All');

  useEffect(() => {
    applySeoMeta({
      title: 'Blog — Vintage Typography Guides & Tutorials | Bombastype',
      description:
        'Explore Victorian layered font guides, sign-painting stacking tutorials, retro athletic scripts, and heritage packaging tips built around Bombastype typefaces.',
      canonical: '/blog',
      keywords:
        'victorian fonts, layered vintage fonts, sign painting fonts, retro baseball script, luxury vintage serif, heritage label fonts, bombastype blog',
      jsonLd: {
        '@context': 'https://schema.org',
        '@type': 'Blog',
        name: 'Bombastype Blog',
        url: 'https://bombastype.com/blog',
        description:
          'Guides, tutorials, and packaging typography insights crafted around Bombastype heritage typefaces.',
        publisher: {
          '@type': 'Organization',
          name: 'Bombastype Foundry',
          url: 'https://bombastype.com',
        },
        blogPost: BLOG_POSTS.map((p) => ({
          '@type': 'BlogPosting',
          headline: p.title,
          url: `https://bombastype.com/blog/${p.slug}`,
          datePublished: p.publishedAt,
          dateModified: p.updatedAt,
          description: p.excerpt,
          image: `https://bombastype.com/blog-covers/${p.slug}.jpg`,
        })),
      },
    });
  }, []);

  const filteredPosts = useMemo(() => {
    if (activeCategory === 'All') return BLOG_POSTS;
    return BLOG_POSTS.filter((p) => p.category === activeCategory);
  }, [activeCategory]);

  return (
    <div className="text-vintage-ink min-h-screen py-12 md:py-16">
      {/* Header */}
      <header className="border-b border-vintage-ink/20 pb-10 mb-10">
        <p className="font-mono text-[11px] uppercase tracking-[0.25em] text-vintage-accent mb-3">
          BOMBASTYPE JOURNAL
        </p>
        <h1 className="font-display text-4xl sm:text-6xl font-bold tracking-tight leading-[1.05]">
          Typography Guides &amp;{' '}
          <span className="italic font-normal text-vintage-accent">Tutorials</span>
        </h1>
        <p className="mt-4 max-w-2xl text-base md:text-lg text-vintage-ink/75 leading-relaxed font-serif">
          Practical articles crafted around our heritage display families — compare Victorian layered systems, sign-painting workflows, athletic scripts, and label pairings.
        </p>

        {/* Category Filter Pills */}
        <div className="mt-8 flex flex-wrap gap-2">
          {BLOG_CATEGORIES.map((cat) => {
            const active = activeCategory === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setActiveCategory(cat)}
                className={`px-4 py-2 text-[11px] font-mono uppercase tracking-[0.18em] border transition-colors cursor-pointer ${
                  active
                    ? 'bg-vintage-ink text-vintage-paper border-vintage-ink'
                    : 'bg-transparent text-vintage-ink border-vintage-ink/30 hover:border-vintage-ink'
                }`}
              >
                {cat}
              </button>
            );
          })}
        </div>
      </header>

      {/* Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {filteredPosts.map((post) => (
          <article
            key={post.slug}
            className="group border border-vintage-ink/20 bg-vintage-paper hover:border-vintage-accent transition-colors flex flex-col overflow-hidden"
          >
            <Link
              to={`/blog/${post.slug}`}
              className="block aspect-[16/10] border-b border-vintage-ink/20 overflow-hidden relative bg-vintage-ink/5"
            >
              <img
                src={`/blog-covers/${post.slug}.jpg`}
                alt={`${post.title} — Bombastype`}
                loading="lazy"
                className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
              />
              <span className="absolute top-3 left-3 px-2.5 py-1 bg-vintage-ink/85 text-vintage-paper font-mono text-[10px] uppercase tracking-[0.18em]">
                {post.category}
              </span>
            </Link>

            <div className="p-6 flex flex-col flex-1">
              <div className="flex items-center gap-4 text-[11px] font-mono text-vintage-ink/55 uppercase tracking-wider mb-3">
                <span>{post.publishedAt}</span>
                <span className="inline-flex items-center gap-1">
                  <Clock size={12} /> {post.readTime}
                </span>
              </div>

              <h2 className="font-display text-xl font-bold leading-snug mb-3 group-hover:text-vintage-accent transition-colors">
                <Link to={`/blog/${post.slug}`}>{post.title}</Link>
              </h2>

              <p className="text-sm text-vintage-ink/75 leading-relaxed flex-1 font-serif">
                {post.excerpt}
              </p>

              <div className="mt-6 pt-4 border-t border-vintage-ink/15 flex items-center justify-between">
                <Link
                  to={`/blog/${post.slug}`}
                  className="inline-flex items-center gap-2 font-mono text-xs font-semibold uppercase tracking-[0.16em] text-vintage-ink group-hover:text-vintage-accent transition-colors"
                >
                  <span>Read Guide</span>
                  <ArrowRight size={14} className="transition-transform group-hover:translate-x-1" />
                </Link>
              </div>
            </div>
          </article>
        ))}
      </div>
    </div>
  );
};

export default Blog;
