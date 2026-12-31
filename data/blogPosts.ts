/**
 * Editorial Blog Catalog for Bombastype (/blog & /blog/:slug)
 * Grounded 100% in the 14 real published typefaces in Bombastype's catalog.
 */

export interface BlogSection {
  heading: string;
  paragraphs: string[];
  bullets?: string[];
  fontSlug?: string;
  callout?: string;
}

export interface BlogFaq {
  q: string;
  a: string;
}

export interface BlogPost {
  slug: string;
  title: string;
  seoTitle: string;
  excerpt: string;
  category: 'Font Guides' | 'Tutorials' | 'Packaging' | 'Type Craft';
  publishedAt: string;
  updatedAt: string;
  readTime: string;
  tags: string[];
  featuredFonts: string[];
  sections: BlogSection[];
  faqs: BlogFaq[];
}

export const BLOG_CATEGORIES = [
  'All',
  'Font Guides',
  'Tutorials',
  'Packaging',
  'Type Craft',
] as const;

export const BLOG_POSTS: BlogPost[] = [
  {
    slug: 'best-victorian-layered-fonts-for-vintage-branding',
    title: 'Best Victorian Layered Fonts for Vintage Branding, Labels, and Packaging',
    seoTitle: 'Best Victorian Layered Fonts for Vintage Branding & Packaging | Bombastype',
    excerpt:
      'Compare authentic Victorian layered display families crafted for heritage packaging, ornate signage, and multi-ink print — with free personal trials.',
    category: 'Font Guides',
    publishedAt: '2026-12-20',
    updatedAt: '2026-12-31',
    readTime: '6 min read',
    tags: ['victorian', 'layered', 'vintage', 'branding', 'packaging', 'signage'],
    featuredFonts: ['sacred-bridge', 'briswood', 'hondurhas', 'hophus-roghus'],
    sections: [
      {
        heading: 'Why Authentic Victorian Layering Beats Flat Faux Effects',
        paragraphs: [
          'True 19th-century signage and letterpress labels earned their depth from stacked ink passes: a crisp solid face, a carved bevel or inline highlight, and a deep cast shadow anchored behind every letter.',
          'Manually offsetting paths in design software breaks the moment you need to revise a word. Coordinated layered font families lock every cut to the same advance widths so you can edit text live without losing registration.',
        ],
      },
      {
        heading: '1. Sacred Bridge — 12-Style Letterpress & Victorian Signage System',
        paragraphs: [
          'Sacred Bridge is inspired by traditional sign lettering, classic letterpress printing, and Victorian storefront fascia signs. Twelve coordinated styles let you build deep engraved and shaded headlines effortlessly.',
        ],
        fontSlug: 'sacred-bridge',
      },
      {
        heading: '2. Briswood — 9-Style Heritage Combination Family',
        paragraphs: [
          'Engineered for classic branding, sign painting, and heritage packaging, Briswood pairs sturdy letterforms with refined serif detailing across nine coordinated layered cuts.',
        ],
        fontSlug: 'briswood',
      },
      {
        heading: '3. Hondurhas — Late 19th-Century Serif & Script Combo',
        paragraphs: [
          'With seven coordinated styles uniting bold Victorian display letterforms and heritage script accents, Hondurhas excels on crests, apparel graphics, and antique packaging lockups.',
        ],
        fontSlug: 'hondurhas',
      },
      {
        heading: '4. Hophus Roghus — Ornate Letterhead & Liquor Label Display',
        paragraphs: [
          'Rooted in Victorian letterheads, classic liquor labels, and antique packaging, Hophus Roghus delivers four bold decorative layered styles that instantly anchor heritage identity systems.',
        ],
        fontSlug: 'hophus-roghus',
      },
    ],
    faqs: [
      {
        q: 'Are Bombastype Victorian fonts available as free personal trials?',
        a: 'Yes. Every typeface includes a free personal-use trial (limited glyph set) so you can preview your brand name and verify label layout before purchasing a commercial license.',
      },
      {
        q: 'Do all layers align when I change the headline wording?',
        a: 'Yes. Keep identical font size, tracking, and line height across every stacked layer and edit the text cleanly without shifting coordinates.',
      },
    ],
  },
  {
    slug: 'how-to-use-layered-vintage-fonts-for-sign-painting',
    title: 'How to Stack Layered Vintage Fonts for Authentic Sign Painting & Letterpress',
    seoTitle: 'How to Stack Layered Vintage Fonts (Step-by-Step Guide) | Bombastype',
    excerpt:
      'Learn how to combine base, shadow, inline, and engraved layers with zero-offset alignment using real Victorian families from Bombastype.',
    category: 'Tutorials',
    publishedAt: '2026-12-22',
    updatedAt: '2026-12-31',
    readTime: '6 min read',
    tags: ['tutorial', 'layered', 'vintage', 'sign painting', 'letterpress', 'print'],
    featuredFonts: ['rosvard', 'south-bend', 'hungry-beast', 'sacred-bridge'],
    sections: [
      {
        heading: 'Zero-Offset Stacking Workflow',
        paragraphs: [
          '1. Typeset your headline in the Base or Regular cut at final point size, tracking, and optical kerning.',
          '2. Duplicate the text frame directly in place (zero X/Y shift), switch the font style to Shadow or Outline, and place it behind the base layer.',
          '3. Duplicate above the base layer for Inline, Highlight, or Texture cuts to simulate real gilded sign painting and carved bevels.',
        ],
        callout:
          'Heritage print tip: Avoid pure digital black (#000000) and pure white (#FFFFFF). Warm espresso ink (#2C241A), antique gold (#8B6B4A), and cream paper (#FDF6E3) read immediately like authentic letterpress stock.',
      },
      {
        heading: '1. Rosvard — 6-Style Sign-Painting & Emblem Family',
        paragraphs: [
          'Rosvard captures classic heritage emblems and antique storefront lettering across six coordinated layered cuts engineered for fast multi-tone separation.',
        ],
        fontSlug: 'rosvard',
      },
      {
        heading: '2. South Bend & Hungry Beast — High-Impact Bold Stacks',
        paragraphs: [
          'Both South Bend and Hungry Beast pack four strong vintage layered cuts built for bold signage, merchandise, and unmistakable shelf presence.',
        ],
        fontSlug: 'south-bend',
      },
    ],
    faqs: [
      {
        q: 'Which layer order works best for a classic gold-leaf sign look?',
        a: 'Place the darkest Shadow cut at the bottom, warm antique Gold or Cream as the solid Base in the middle, and a crisp Inline highlight directly on top.',
      },
    ],
  },
  {
    slug: 'best-retro-baseball-and-athletic-script-fonts',
    title: 'Best Retro Baseball & Athletic Script Fonts for Apparel, Patches, and Logos',
    seoTitle: 'Best Retro Baseball & Athletic Script Fonts for Apparel | Bombastype',
    excerpt:
      'Bold sign-painter scripts built for varsity jackets, sports jerseys, embroidered patches, and punchy retro wordmarks.',
    category: 'Font Guides',
    publishedAt: '2026-12-24',
    updatedAt: '2026-12-31',
    readTime: '4 min read',
    tags: ['baseball', 'athletic', 'retro', 'script', 'apparel', 'logo'],
    featuredFonts: ['headster', 'mattoa'],
    sections: [
      {
        heading: 'Built for Jerseys, Tail Swashes, and Bold Badges',
        paragraphs: [
          'Classic athletic wordmarks balance forward slant momentum with thick, stitch-friendly strokes that hold up clearly in chenille embroidery, screen printing, and woven neck labels.',
        ],
      },
      {
        heading: '1. Headster — 5-Style Layered Retro Baseball Script',
        paragraphs: [
          'Inspired by classic baseball jerseys and vintage logotypes, Headster delivers five coordinated layered styles so you can stack crisp outlines, inline stripes, and bold vintage shadows directly inside your layout.',
        ],
        fontSlug: 'headster',
      },
      {
        heading: '2. Mattoa — Energetic Display Script & Companion Pair',
        paragraphs: [
          'Mattoa fuses retro sign-painting rhythm with athletic punch, giving you two coordinated cuts tailored for sports branding, apparel drops, and bold merch wordmarks.',
        ],
        fontSlug: 'mattoa',
      },
    ],
    faqs: [
      {
        q: 'Can I use Headster and Mattoa for team jerseys and merch?',
        a: 'Yes — select a commercial license covering your intended usage (Desktop, Logo & Branding, or Apparel/Merch production) directly on each font detail page.',
      },
    ],
  },
  {
    slug: 'best-vintage-serif-and-script-fonts-for-luxury-packaging',
    title: 'Best Vintage Serif & Script Fonts for Luxury Packaging and Editorial Layouts',
    seoTitle: 'Best Vintage Serif & Script Fonts for Luxury Packaging | Bombastype',
    excerpt:
      'Timeless early 20th-century serifs, botanical script duos, and refined Victorian companions designed for cosmetics, wine labels, and editorial print.',
    category: 'Packaging',
    publishedAt: '2026-12-26',
    updatedAt: '2026-12-31',
    readTime: '5 min read',
    tags: ['luxury', 'serif', 'script', 'editorial', 'packaging', 'botanical'],
    featuredFonts: ['alstoria', 'alyssum-blossom', 'hondurhas'],
    sections: [
      {
        heading: 'Timeless Restraint for Premium Labels',
        paragraphs: [
          'Luxury vintage packaging relies on graceful proportions, generous white space, and deliberate pairing between authoritative serifs and delicate organic scripts.',
        ],
      },
      {
        heading: '1. Alstoria — Early 20th-Century Vintage Serif',
        paragraphs: [
          'Alstoria pairs refined serif terminals with expressive swash alternates, tailored for wine labels, editorial mastheads, boutique hotels, and heritage packaging.',
        ],
        fontSlug: 'alstoria',
      },
      {
        heading: '2. Alyssum Blossom — Modern Botanical Script & Serif Duo',
        paragraphs: [
          'With soft botanical curves and poised serif contrast, Alyssum Blossom offers a ready-made two-style pairing suited for cosmetics, stationery, and romantic editorial spreads.',
        ],
        fontSlug: 'alyssum-blossom',
      },
    ],
    faqs: [
      {
        q: 'Which font pairs best with foil stamping and embossed stock?',
        a: 'Alstoria’s balanced serif weight and generous counters stay crisp under both blind deboss and gold foil stamping on textured cotton paper.',
      },
    ],
  },
  {
    slug: 'best-gothic-and-blackletter-display-fonts-for-dark-labels',
    title: 'Best Dark Gothic & Blackletter Display Fonts for Labels, Merch, and Posters',
    seoTitle: 'Best Gothic & Blackletter Display Fonts for Dark Labels | Bombastype',
    excerpt:
      'Sharp angular spurs, heavy metal attitude, and dark Victorian contrast for spirits packaging, apparel drops, and concert posters.',
    category: 'Font Guides',
    publishedAt: '2026-12-28',
    updatedAt: '2026-12-31',
    readTime: '5 min read',
    tags: ['gothic', 'blackletter', 'dark', 'metal', 'label', 'vintage'],
    featuredFonts: ['black-drama', 'sacred-bridge', 'hungry-beast'],
    sections: [
      {
        heading: 'Engineering Dark Authority Without Losing Legibility',
        paragraphs: [
          'Sharp gothic display lettering shines when aggressive spurs and diamond terminals sit on disciplined spacing so titles stay razor-sharp on craft bottle labels, vinyl jackets, and chest prints.',
        ],
      },
      {
        heading: '1. Black Drama — 9-Style Modern Gothic & Blackletter Family',
        paragraphs: [
          'Built with sharp, aggressive spurs and blackletter heritage across nine coordinated styles, Black Drama commands dark spirits labels, streetwear drops, and heavy-metal artwork.',
        ],
        fontSlug: 'black-drama',
      },
      {
        heading: '2. Hungry Beast — Heavy Vintage Impact',
        paragraphs: [
          'When you want thick Victorian weight with unmistakable dark presence, Hungry Beast pairs four bold layered styles ideal for poster headlines and emblem centers.',
        ],
        fontSlug: 'hungry-beast',
      },
    ],
    faqs: [
      {
        q: 'Does Black Drama work for both modern dark labels and vintage posters?',
        a: 'Yes. With nine styles spanning sharp clean silhouettes and expressive display treatments, it bridges contemporary streetwear and classic dark label packaging.',
      },
    ],
  },
  {
    slug: 'best-ornamental-cultural-and-variable-display-fonts',
    title: 'Ornamental, Cultural & Variable Display Fonts for Festive and Editorial Design',
    seoTitle: 'Ornamental, Cultural & Variable Display Fonts: Thanjavur & Barakah | Bombastype',
    excerpt:
      'Explore South Asian temple-inspired variable script Thanjavur and classic Arabic-inspired layered display Barakah for standout cultural branding.',
    category: 'Type Craft',
    publishedAt: '2026-12-30',
    updatedAt: '2026-12-31',
    readTime: '5 min read',
    tags: ['variable', 'ornamental', 'cultural', 'script', 'festive', 'display'],
    featuredFonts: ['thanjavur', 'barakah', 'hophus-roghus'],
    sections: [
      {
        heading: 'Distinctive Cultural Character With Modern Engineering',
        paragraphs: [
          'Cultural and ornamental display fonts deserve the same structural precision as classic editorial serifs — smooth curve continuity, thoughtful spacing, and versatile styling options for festive campaigns, hospitality, and packaging.',
        ],
      },
      {
        heading: '1. Thanjavur — 8-Style Variable Ornamental Script',
        paragraphs: [
          'Inspired by traditional South Asian architecture and temple carvings, Thanjavur brings expressive ornamental detail across eight coordinated cuts with variable flexibility.',
        ],
        fontSlug: 'thanjavur',
      },
      {
        heading: '2. Barakah — 4-Style Layered Festive Display',
        paragraphs: [
          'Drawing from classic calligraphic rhythm and heritage ornament, Barakah ships in four layered cuts ideal for festive campaigns, gourmet gifting boxes, and spiritual editorial headlines.',
        ],
        fontSlug: 'barakah',
      },
    ],
    faqs: [
      {
        q: 'Can I preview Thanjavur and Barakah before buying a license?',
        a: 'Yes. Open either font page on Bombastype to test live text, inspect styles, and download a free personal-use trial.',
      },
    ],
  },
  {
    slug: 'best-vintage-fonts-for-liquor-labels-and-heritage-emblems',
    title: 'Best Heritage Fonts for Craft Beverage Labels, Coffee Tins, and Emblems',
    seoTitle: 'Best Heritage Fonts for Beverage Labels & Emblems | Bombastype',
    excerpt:
      'A practical guide to picking bold antique letterforms, filigree accents, and sturdy label display families for spirits, coffee, and apothecary packaging.',
    category: 'Packaging',
    publishedAt: '2026-12-31',
    updatedAt: '2026-12-31',
    readTime: '6 min read',
    tags: ['liquor label', 'coffee', 'beverage', 'emblem', 'heritage', 'packaging'],
    featuredFonts: ['hophus-roghus', 'briswood', 'alstoria', 'rosvard'],
    sections: [
      {
        heading: 'Anatomy of a Memorable Heritage Label',
        paragraphs: [
          'Classic beverage labels rarely rely on a single font size. They build visual trust through hierarchy: one unmistakable arched display wordmark, a crisp serif descriptor, and subtle engraved border accents framing the origin story.',
        ],
        bullets: [
          'Anchor the brand name with Hophus Roghus, Briswood, or Rosvard layered cuts.',
          'Set batch numbers, origin notes, and flavor profiles in clean Alstoria or Source Serif.',
          'Keep ink contrast high against textured kraft or cream cotton stocks.',
        ],
      },
      {
        heading: 'Recommended Label Anchor: Hophus Roghus',
        paragraphs: [
          'Inspired directly by Victorian letterheads and antique liquor labels, Hophus Roghus gives craft distilleries, cold-brew roasters, and heritage apothecaries instant historical gravity.',
        ],
        fontSlug: 'hophus-roghus',
      },
      {
        heading: 'Refined Companion: Alstoria',
        paragraphs: [
          'Pair a layered anchor with Alstoria for vintage subheads, reserve edition callouts, and classic neck labels that stay legible on curved glass bottles.',
        ],
        fontSlug: 'alstoria',
      },
    ],
    faqs: [
      {
        q: 'Which license tier covers commercial bottle and packaging labels?',
        a: 'Desktop covers artwork production, while Logo & Branding covers brand wordmarks and identity systems. Configure exact usage directly on each font page.',
      },
    ],
  },
];

export function getBlogPostBySlug(slug?: string): BlogPost | undefined {
  if (!slug) return undefined;
  return BLOG_POSTS.find((p) => p.slug === slug);
}
