import React, { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Clock } from 'lucide-react';
import { BLOG_POSTS } from '../data/blogPosts';

export const RecentBlogSection: React.FC = () => {
  const recentPosts = useMemo(() => {
    return [...BLOG_POSTS]
      .sort((a, b) => new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime())
      .slice(0, 3);
  }, []);

  return (
    <section className="w-full max-w-[1720px] mx-auto px-4 sm:px-6 md:px-8 mt-14 md:mt-20 pt-12 border-t border-vintage-ink/20">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-10">
        <div>
          <p className="font-mono text-[11px] uppercase tracking-[0.25em] text-vintage-accent mb-2">
            BOMBASTYPE JOURNAL
          </p>
          <h2 className="font-display text-3xl sm:text-4xl md:text-5xl font-bold tracking-tight">
            Recent <span className="italic font-normal text-vintage-accent">Articles</span>
          </h2>
        </div>

        <Link
          to="/blog"
          className="vintage-btn self-start sm:self-auto px-5 py-2.5 text-[11px] inline-flex items-center gap-2"
        >
          <span>View All Articles</span>
          <ArrowRight size={13} />
        </Link>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {recentPosts.map((post) => (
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

            <div className="p-5 flex flex-col flex-1">
              <div className="flex items-center gap-4 text-[11px] font-mono text-vintage-ink/55 uppercase tracking-wider mb-2.5">
                <span>{post.publishedAt}</span>
                <span className="inline-flex items-center gap-1">
                  <Clock size={12} /> {post.readTime}
                </span>
              </div>

              <h3 className="font-display text-lg font-bold leading-snug mb-2 group-hover:text-vintage-accent transition-colors">
                <Link to={`/blog/${post.slug}`}>{post.title}</Link>
              </h3>

              <p className="text-sm text-vintage-ink/75 leading-relaxed flex-1 font-serif line-clamp-3">
                {post.excerpt}
              </p>

              <div className="mt-5 pt-3.5 border-t border-vintage-ink/15">
                <Link
                  to={`/blog/${post.slug}`}
                  className="inline-flex items-center gap-2 font-mono text-[11px] font-semibold uppercase tracking-[0.16em] text-vintage-ink group-hover:text-vintage-accent transition-colors"
                >
                  <span>Read Guide</span>
                  <ArrowRight size={13} className="transition-transform group-hover:translate-x-1" />
                </Link>
              </div>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
};

export default RecentBlogSection;
