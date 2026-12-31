/**
 * Lightweight client-side SEO meta & JSON-LD manager for Bombastype SPA navigation.
 */
export interface SeoConfig {
  title: string;
  description: string;
  canonical?: string;
  ogType?: 'website' | 'article';
  ogImage?: string;
  keywords?: string;
  jsonLd?: Record<string, any> | Array<Record<string, any>>;
}

const SITE_ORIGIN = 'https://bombastype.com';
const DEFAULT_IMAGE = `${SITE_ORIGIN}/Logo.png`;

function upsertMeta(attr: 'name' | 'property', key: string, content: string) {
  if (typeof document === 'undefined') return;
  let el = document.head.querySelector(`meta[${attr}="${key}"]`) as HTMLMetaElement | null;
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

function upsertCanonical(href: string) {
  if (typeof document === 'undefined') return;
  let el = document.head.querySelector('link[rel="canonical"]') as HTMLLinkElement | null;
  if (!el) {
    el = document.createElement('link');
    el.setAttribute('rel', 'canonical');
    document.head.appendChild(el);
  }
  el.setAttribute('href', href);
}

export function applySeoMeta(config: SeoConfig) {
  if (typeof document === 'undefined') return;
  const fullTitle = config.title.includes('Bombastype') ? config.title : `${config.title} | Bombastype`;
  const canonicalUrl = config.canonical
    ? config.canonical.startsWith('http')
      ? config.canonical
      : `${SITE_ORIGIN}${config.canonical.startsWith('/') ? '' : '/'}${config.canonical}`
    : `${SITE_ORIGIN}${window.location.pathname}`;
  const ogImage = config.ogImage || DEFAULT_IMAGE;

  document.title = fullTitle;
  upsertCanonical(canonicalUrl);
  upsertMeta('name', 'description', config.description);
  if (config.keywords) upsertMeta('name', 'keywords', config.keywords);

  upsertMeta('property', 'og:type', config.ogType || 'website');
  upsertMeta('property', 'og:title', fullTitle);
  upsertMeta('property', 'og:description', config.description);
  upsertMeta('property', 'og:url', canonicalUrl);
  upsertMeta('property', 'og:image', ogImage);

  upsertMeta('name', 'twitter:card', 'summary_large_image');
  upsertMeta('name', 'twitter:title', fullTitle);
  upsertMeta('name', 'twitter:description', config.description);
  upsertMeta('name', 'twitter:image', ogImage);

  document.head.querySelectorAll('script[data-bombastype-seo-ld="1"]').forEach((n) => n.remove());
  if (config.jsonLd) {
    const script = document.createElement('script');
    script.type = 'application/ld+json';
    script.setAttribute('data-bombastype-seo-ld', '1');
    script.textContent = JSON.stringify(config.jsonLd);
    document.head.appendChild(script);
  }
}
