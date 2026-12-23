import React, { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, Check, X, ShoppingCart, Tag, ShieldCheck, Info, ChevronDown } from 'lucide-react';
import { useCart } from '../context/CartContext';
import { getActiveStorePromo } from '../utils/promoSchedule';

interface InlineLicenseConfiguratorProps {
  font: any;
  activeDiscount?: number;
}

interface ScaleOption {
  key: string;
  label: string;
  multiplier: number;
}

interface LicenseRowDef {
  id: 'desktop' | 'web' | 'social' | 'logo_branding' | 'app' | 'broadcast';
  label: string;
  badge?: string;
  scales: ScaleOption[];
}

export const DEVICE_TIERS: ScaleOption[] = [
  { key: 'dev_1', label: '1 Device (Included)', multiplier: 0 },
  { key: 'dev_3', label: 'Up to 3 Devices', multiplier: 1.5 },
  { key: 'dev_10', label: 'Up to 10 Devices', multiplier: 4 },
  { key: 'dev_30', label: 'Up to 30 Devices', multiplier: 8 },
  { key: 'dev_100', label: 'Up to 100 Devices', multiplier: 14 },
  { key: 'dev_unlimited', label: 'Unlimited Devices', multiplier: 22 },
];

const LICENSE_ROWS: LicenseRowDef[] = [
  {
    id: 'desktop',
    label: 'Print & Merch License',
    scales: [
      { key: 'solo', label: 'Up to 1,000 copies / units', multiplier: 1 },
      { key: 'ws3', label: 'Up to 10,000 copies / units', multiplier: 2.5 },
      { key: 'ws10', label: 'Up to 50,000 copies / units', multiplier: 5 },
      { key: 'team', label: 'Up to 250,000 copies / units', multiplier: 9 },
      { key: 'studio', label: 'Up to 1M copies / units', multiplier: 15 },
      { key: 'enterprise', label: 'Unlimited Print & Merch', multiplier: 24 },
    ],
  },
  {
    id: 'web',
    label: 'Web License',
    scales: [
      { key: 'small_10k', label: 'Up to 10k Pageviews/Mo', multiplier: 1 },
      { key: 'small_50k', label: 'Up to 50k Pageviews/Mo', multiplier: 2.5 },
      { key: 'medium_250k', label: 'Up to 250k Pageviews/Mo', multiplier: 5 },
      { key: 'medium_500k', label: 'Up to 500k Pageviews/Mo', multiplier: 8 },
      { key: 'large_2m', label: 'Up to 2M Pageviews/Mo', multiplier: 15 },
      { key: 'enterprise_unlimited', label: 'Unlimited Pageviews', multiplier: 24 },
    ],
  },
  {
    id: 'social',
    label: 'Social Media License',
    scales: [
      { key: 'soc_10k', label: 'Up to 10k Followers', multiplier: 1 },
      { key: 'soc_50k', label: 'Up to 50k Followers', multiplier: 3 },
      { key: 'soc_250k', label: 'Up to 250k Followers', multiplier: 6 },
      { key: 'soc_1m', label: 'Up to 1M Followers', multiplier: 11 },
      { key: 'soc_5m', label: 'Up to 5M Followers', multiplier: 16 },
      { key: 'soc_10m', label: 'Up to 10M Followers', multiplier: 22 },
      { key: 'soc_50m', label: 'Up to 50M Followers', multiplier: 32 },
      { key: 'soc_unlimited', label: 'Unlimited Followers', multiplier: 45 },
    ],
  },
  {
    id: 'logo_branding',
    label: 'Logo & Branding License',
    badge: 'MOST POPULAR',
    scales: [
      { key: 'personal', label: 'Personal / Solo Brand', multiplier: 4 },
      { key: 'solo', label: '1–10 Employees', multiplier: 8 },
      { key: 'team', label: '11–50 Employees', multiplier: 15 },
      { key: 'studio', label: '51–250 Employees', multiplier: 28 },
      { key: 'enterprise', label: '251+ Employees', multiplier: 48 },
    ],
  },
  {
    id: 'app',
    label: 'App / Game License',
    scales: [
      { key: 'app_10k', label: 'Up to 10k Active Users/Mo', multiplier: 5 },
      { key: 'app_50k', label: 'Up to 50k Active Users/Mo', multiplier: 10 },
      { key: 'app_250k', label: 'Up to 250k Active Users/Mo', multiplier: 20 },
      { key: 'app_1m', label: 'Up to 1M Active Users/Mo', multiplier: 32 },
      { key: 'enterprise', label: 'Unlimited Active Users', multiplier: 48 },
    ],
  },
  {
    id: 'broadcast',
    label: 'Broadcast License',
    scales: [
      { key: 'bc_100k', label: 'Up to 100k Impressions', multiplier: 6 },
      { key: 'bc_1m', label: 'Up to 1M Impressions', multiplier: 12 },
      { key: 'bc_5m', label: 'Up to 5M Impressions', multiplier: 24 },
      { key: 'enterprise', label: 'Worldwide Broadcast', multiplier: 48 },
    ],
  },
];

function cleanStyleLabel(fileName: string, fontName: string): string {
  const noPrefix = String(fileName || '').replace(/^\d{10,}-/, '').replace(/\.[^/.]+$/, '');
  const stripped = noPrefix
    .replace(new RegExp(`^${fontName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}[-_\\s]*`, 'i'), '')
    .trim();
  return stripped || noPrefix || 'Regular';
}

const LAYER_EFFECT_RE = /(shadow|extrude|outline|inline|bevel|shade|3d|inner|layer|deco|fill|engraved|drop|grain|paper|gradient|dual|wall|texture|noise|dust|speckle|distress|grunge|halftone|stamp|scratched|overlay)/i;
const STANDALONE_ROUGH_RE = /(^|[-_\s])rough/i;
const VARIABLE_STYLE_RE = /(\bvar\b|\bvariable\b|\bvf\b|-var\b|_var\b)/i;
const LIGHT_THIN_RE = /(thin|hairline|extralight|ultralight|light)/i;
const MID_WEIGHT_RE = /(medium|semibold|demibold|demi)/i;
const HIGH_WEIGHT_RE = /(regular|bold|black|heavy|ultra|book|roman|rough|base|solid|italic)/i;

function computeSingleStyleBase(
  fullFamilyBase: number,
  fileName: string,
  fontName: string,
  _allFiles: string[],
  font?: any
): number {
  // 0. Manual admin override if configured in metadata.single_style_prices
  const manualMap = font?.metadata?.single_style_prices;
  if (manualMap && typeof manualMap === 'object') {
    const manualVal = Number(manualMap[fileName]);
    if (Number.isFinite(manualVal) && manualVal > 0) return Math.round(manualVal);
  }
  const label = cleanStyleLabel(fileName, fontName);
  const raw = `${fileName} ${label}`;
  // 1. Variable font IS the full family -> 100%
  if (VARIABLE_STYLE_RE.test(raw)) return fullFamilyBase;
  // 2. Standalone Rough cuts (e.g. RoughEdge, RoughGrain, RoughPaper, RoughGradientGrain)
  //    MUST run before LAYER_EFFECT_RE because they embed full base + texture and work standalone.
  if (STANDALONE_ROUGH_RE.test(label)) return Math.max(12, Math.round(fullFamilyBase * 0.74));
  // 3. Layered/overlay effect & texture cuts (Shadow, Extrude, Outline, Grain, PaperGrain, DualGradientGrain, etc.)
  //    Cannot stand alone without a base style -> lowest tier (48%)
  if (LAYER_EFFECT_RE.test(label)) return Math.max(10, Math.round(fullFamilyBase * 0.48));
  // 4. Light -> Thin weights (lowest weight tier: 48%)
  if (LIGHT_THIN_RE.test(label)) return Math.max(10, Math.round(fullFamilyBase * 0.48));
  // 5. Medium -> SemiBold weights (mid weight tier: 62%)
  if (MID_WEIGHT_RE.test(label)) return Math.max(11, Math.round(fullFamilyBase * 0.62));
  // 6. Regular -> Bold -> Black / Primary Base (highest single-style tier: 74%)
  if (HIGH_WEIGHT_RE.test(label)) return Math.max(12, Math.round(fullFamilyBase * 0.74));
  // Fallback for other display cuts
  return Math.max(10, Math.round(fullFamilyBase * 0.55));
}

export const InlineLicenseConfigurator: React.FC<InlineLicenseConfiguratorProps> = ({
  font,
  activeDiscount = 0,
}) => {
  const { addToCart, setPendingPromoCode } = useCart();
  const navigate = useNavigate();
  const activeStorePromo = useMemo(() => getActiveStorePromo(), []);

  const fontFiles: string[] = Array.isArray(font?.font_files) ? font.font_files : [];
  const styleCount = Math.max(1, fontFiles.length);
  const fullFamilyBase = Number(font?.license_prices?.desktop?.solo || font?.price || 22);
  const corporateBase = Math.max(
    Number(font?.license_prices?.corporate_full_suite || 0),
    fullFamilyBase * 90
  );

  // Step 1: Full Family vs Individual Style
  const [selectedPackage, setSelectedPackage] = useState<string>('full_family');
  // Step 2: Installation Devices (PC / Mac) — 1 Device included in every commercial license
  const [selectedDeviceTier, setSelectedDeviceTier] = useState<string>('dev_1');
  const [isCorporate, setIsCorporate] = useState(false);
  const [licensedTo, setLicensedTo] = useState('');
  const [addedFeedback, setAddedFeedback] = useState(false);
  const [showCoverage, setShowCoverage] = useState(true);

  // Step 2: Active license rows + chosen scale key
  const [selectedScales, setSelectedScales] = useState<Record<string, string | null>>({
    desktop: 'solo',
    web: null,
    social: null,
    logo_branding: null,
    app: null,
    broadcast: null,
  });

  const sortedStyleOptions = useMemo(() => {
    if (fontFiles.length <= 1) return [];
    return fontFiles
      .map((file) => {
        const label = cleanStyleLabel(file, font.name);
        const price = computeSingleStyleBase(fullFamilyBase, file, font.name, fontFiles, font);
        const isVariable = VARIABLE_STYLE_RE.test(`${file} ${label}`);
        return { file, label, price, isVariable };
      })
      .sort((a, b) => b.price - a.price || a.label.localeCompare(b.label));
  }, [fontFiles, fullFamilyBase, font]);

  const isSingleStyle = selectedPackage !== 'full_family';
  const effectiveBase = isSingleStyle
    ? computeSingleStyleBase(fullFamilyBase, selectedPackage, font.name, fontFiles, font)
    : fullFamilyBase;

  const activeDeviceOption = useMemo(
    () => DEVICE_TIERS.find((d) => d.key === selectedDeviceTier) || DEVICE_TIERS[0],
    [selectedDeviceTier]
  );
  const deviceAddonPrice = isCorporate ? 0 : Math.round(effectiveBase * activeDeviceOption.multiplier);

  const getRowPrice = (row: LicenseRowDef, scaleKey: string): number => {
    const opt = row.scales.find((s) => s.key === scaleKey);
    if (!opt) return 0;
    return Math.round(effectiveBase * opt.multiplier);
  };

  const { subtotal, bundleSavings, activeCount, autoUpgradedToCorporate } = useMemo(() => {
    if (isCorporate) {
      const corp = activeDiscount > 0 ? Math.round(corporateBase * (1 - activeDiscount / 100)) : corporateBase;
      return { subtotal: corp, bundleSavings: 0, activeCount: 1, autoUpgradedToCorporate: false };
    }
    let sum = 0;
    let qualifying = 0;
    let count = 0;
    LICENSE_ROWS.forEach((row) => {
      const key = selectedScales[row.id];
      if (key) {
        const p = getRowPrice(row, key);
        sum += p;
        count++;
        if (p >= 250) qualifying++;
      }
    });
    if (count > 0 && deviceAddonPrice > 0) {
      sum += deviceAddonPrice;
    }
    const bundleRate = qualifying === 3 ? 0.15 : qualifying === 4 ? 0.2 : qualifying >= 5 ? 0.25 : 0;
    const afterBundle = sum * (1 - bundleRate);
    const hitCorporateCap = count > 0 && afterBundle >= corporateBase;
    const cappedPreDiscount = Math.min(afterBundle, corporateBase);
    const finalVal = activeDiscount > 0 ? cappedPreDiscount * (1 - activeDiscount / 100) : cappedPreDiscount;
    return {
      subtotal: Math.round(finalVal),
      bundleSavings: Math.round(sum - afterBundle),
      activeCount: count,
      autoUpgradedToCorporate: hitCorporateCap,
    };
  }, [isCorporate, selectedScales, effectiveBase, corporateBase, activeDiscount, deviceAddonPrice]);

  const effectiveCorporate = isCorporate || autoUpgradedToCorporate;

  const coverageBreakdown = useMemo(() => {
    if (effectiveCorporate) {
      return {
        allowed: [
          'Full Font Family — Install on Unlimited Internal Devices (PC / Mac — OTF / TTF)',
          'Unlimited commercial print, packaging, merchandise & static graphics',
          'Outlined brand logos, wordmarks & trademarkable identity systems (1 legal entity)',
          'Unlimited web (@font-face), social/video channels, apps, games & global broadcast',
        ],
        notAllowed: [
          'SaaS / online design editors or POD customizers where end-users type custom text (requires Custom OEM License)',
          'Sharing or redistributing font files to external clients or third parties',
        ],
      };
    }
    const allowed: string[] = [];
    const notAllowed: string[] = [];
    const hasAnyUsage = Object.values(selectedScales).some(Boolean);
    if (hasAnyUsage) {
      allowed.push(`Install on ${activeDeviceOption.label.replace(' (Included)', '')} (internal seats — 1 legal entity)`);
    }
    if (selectedScales.desktop) {
      allowed.push('Commercial print, packaging, posters & merchandise production');
    } else {
      notAllowed.push('Commercial print runs, packaging & merchandise (add Print & Merch)');
    }
    if (selectedScales.web) {
      allowed.push('Website embedding via @font-face (WOFF / WOFF2)');
    } else {
      notAllowed.push('Website @font-face embedding (add Web License)');
    }
    if (selectedScales.social) {
      allowed.push('Monetized social media & video channels (YouTube, TikTok, Reels)');
    } else {
      notAllowed.push('Monetized social media & video channels (add Social Media)');
    }
    if (selectedScales.logo_branding) {
      allowed.push(
        selectedScales.logo_branding === 'personal'
          ? '1 Personal / solo freelancer brand logo (non-corporate, outlined vector)'
          : 'Outlined company logos, wordmarks & trademarkable brand identity (1 entity)'
      );
    } else {
      notAllowed.push('Brand logos & wordmarks (add Logo & Branding)');
    }
    if (selectedScales.app) {
      allowed.push('Embedding in mobile apps, games & digital publications');
    } else {
      notAllowed.push('Mobile apps, games & embedded eBooks (add App / Game)');
    }
    if (selectedScales.broadcast) {
      allowed.push('TV, streaming & motion broadcast advertising');
    } else {
      notAllowed.push('TV & broadcast advertising (add Broadcast)');
    }
    notAllowed.push('SaaS / online editors or POD end-user customizers (requires Custom OEM License)');
    return { allowed, notAllowed };
  }, [effectiveCorporate, selectedScales, activeDeviceOption]);

  const toggleRow = (row: LicenseRowDef) => {
    setIsCorporate(false);
    setSelectedScales((prev) => ({
      ...prev,
      [row.id]: prev[row.id] ? null : row.scales[0].key,
    }));
  };

  const setRowScale = (rowId: string, scaleKey: string) => {
    setIsCorporate(false);
    setSelectedScales((prev) => ({
      ...prev,
      [rowId]: scaleKey === '' ? null : scaleKey,
    }));
  };

  const handleCommit = (goToCheckout: boolean) => {
    if (!effectiveCorporate && activeCount === 0) return;

    const commitSingleStyle = !effectiveCorporate && isSingleStyle;
    const chosenFiles = commitSingleStyle
      ? fontFiles.filter((f) => f === selectedPackage)
      : fontFiles;

    const packageLabel = commitSingleStyle
      ? `Single Style (${cleanStyleLabel(selectedPackage, font.name)})`
      : `Full Family (${styleCount} ${styleCount === 1 ? 'Style' : 'Styles'})`;

    const activeUsages: string[] = [];
    const usageSummaryParts: string[] = [];
    let primaryTier = 'SOLO';

    if (effectiveCorporate) {
      activeUsages.push('ALL-IN-ONE');
      primaryTier = 'CORPORATE';
      usageSummaryParts.push('Corporate All-in-One');
    } else {
      LICENSE_ROWS.forEach((row) => {
        const key = selectedScales[row.id];
        if (key) {
          const opt = row.scales.find((s) => s.key === key);
          if (!activeUsages.includes(row.id)) activeUsages.push(row.id);
          primaryTier = key.toUpperCase();
          if (opt) usageSummaryParts.push(`${row.label.replace(' License', '')}: ${opt.label}`);
        }
      });
    }

    addToCart({
      cartId: crypto.randomUUID(),
      id: font.id,
      fontId: font.name,
      name: commitSingleStyle ? `${font.name} — ${cleanStyleLabel(selectedPackage, font.name)}` : font.name,
      price: subtotal,
      tier: primaryTier,
      usages: activeUsages,
      font_files: chosenFiles.length > 0 ? chosenFiles : fontFiles,
      trialFileUrl: font.trial_file_url || '',
      metadata: {
        mpv: (effectiveCorporate ? usageSummaryParts : [`Devices: ${activeDeviceOption.label.replace(' (Included)', '')}`, ...usageSummaryParts]).join(' · '),
        ...(licensedTo.trim() ? { licensed_to: licensedTo.trim() } : {}),
        package_label: packageLabel,
        is_single_style: commitSingleStyle,
        selected_style_file: commitSingleStyle ? selectedPackage : null,
        selected_style_label: commitSingleStyle ? cleanStyleLabel(selectedPackage, font.name) : null,
        is_corporate: effectiveCorporate,
        device_tier: effectiveCorporate ? 'dev_unlimited' : selectedDeviceTier,
        device_label: effectiveCorporate ? 'Unlimited Devices' : activeDeviceOption.label,
        selected_scales: effectiveCorporate ? null : selectedScales,
      } as any,
    });

    if (goToCheckout) {
      navigate('/checkout');
    } else {
      setAddedFeedback(true);
      setTimeout(() => setAddedFeedback(false), 2200);
    }
  };

  return (
    <section
      id="buy"
      className="scroll-mt-24 border-y border-vintage-ink/20 bg-vintage-paper text-vintage-ink relative z-10"
    >
      <div className="max-w-7xl mx-auto px-4 md:px-8 py-16 md:py-20">
        <div className="text-center max-w-2xl mx-auto mb-12">
          <span className="font-sans text-[10px] font-bold uppercase tracking-[0.28em] text-vintage-accent block mb-2">
            Commercial Licensing
          </span>
          <h2 className="text-3xl sm:text-5xl font-display tracking-tight text-vintage-ink">
            License <span className="italic text-vintage-accent">{font.name}</span>
          </h2>
          <p className="mt-2.5 text-sm font-sans text-vintage-ink/80 leading-relaxed">
            Configure your package and exact usage scale on one screen — instant download, commercial license certificate, and VIP Canvas Studio access included.
          </p>
        </div>

        {/* 1-SCREEN 2-COLUMN CONFIGURATOR */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-start">
          {/* LEFT COLUMN: STEP 1 PACKAGE + STEP 2 6-ROW DROPDOWNS */}
          <div className="lg:col-span-8 space-y-7">
            {/* STEP 1: PACKAGE / PER-STYLE SELECTOR */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="font-sans text-[10px] font-bold uppercase tracking-[0.22em] text-vintage-ink/60">
                  01 · Select Package
                </span>
                <span className="font-mono text-[10px] uppercase tracking-wider text-vintage-ink/50">
                  {styleCount} {styleCount === 1 ? 'Style' : 'Styles'} Available
                </span>
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedPackage('full_family')}
                  className={`px-4 py-2.5 border text-xs font-sans font-bold uppercase tracking-wider transition-colors cursor-pointer ${
                    !isSingleStyle
                      ? 'bg-vintage-ink text-vintage-paper border-vintage-ink'
                      : 'bg-white text-vintage-ink/80 border-vintage-ink/20 hover:border-vintage-ink'
                  }`}
                >
                  Full Family ({styleCount} {styleCount === 1 ? 'Style' : 'Styles'}) · From ${fullFamilyBase}
                </button>

                {styleCount > 1 &&
                  sortedStyleOptions.map((opt) => {
                    const active = selectedPackage === opt.file;
                    return (
                      <button
                        key={opt.file}
                        type="button"
                        onClick={() => {
                          setSelectedPackage(opt.file);
                          setIsCorporate(false);
                        }}
                        className={`px-3.5 py-2.5 border text-xs font-sans font-semibold uppercase tracking-wider transition-colors cursor-pointer ${
                          active
                            ? 'bg-vintage-ink text-vintage-paper border-vintage-ink'
                            : 'bg-white text-vintage-ink/75 border-vintage-ink/20 hover:border-vintage-ink'
                        }`}
                      >
                        {opt.label} · From ${opt.price}
                      </button>
                    );
                  })}
              </div>
            </div>

            {/* STEP 2: INSTALLATION DEVICES (PC / MAC) */}
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-sans text-[10px] font-bold uppercase tracking-[0.22em] text-vintage-ink/60">
                  02 · Installation Devices (PC / Mac)
                </span>
                <span className="font-mono text-[10px] text-vintage-ink/55">
                  1 device included with every commercial license
                </span>
              </div>

              <div className="border border-vintage-ink/20 bg-white p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center gap-3 sm:gap-4">
                <div className="sm:w-[235px] shrink-0">
                  <span className="text-sm font-serif font-semibold text-vintage-ink block leading-tight">
                    Workstations / Devices
                  </span>
                  <span className="font-sans text-[10px] text-vintage-ink/55">
                    Computers allowed to install OTF/TTF
                  </span>
                </div>
                <div className="flex-1 min-w-0 relative">
                  <select
                    aria-label="Installation devices"
                    value={isCorporate ? 'dev_unlimited' : selectedDeviceTier}
                    onChange={(e) => {
                      setIsCorporate(false);
                      setSelectedDeviceTier(e.target.value);
                    }}
                    className="w-full h-10 pl-3 pr-9 bg-vintage-paper border border-vintage-ink/20 focus:border-vintage-ink text-xs font-sans text-vintage-ink appearance-none outline-none cursor-pointer"
                  >
                    {DEVICE_TIERS.map((d) => {
                      const addon = Math.round(effectiveBase * d.multiplier);
                      return (
                        <option key={d.key} value={d.key}>
                          {d.label}{addon > 0 ? ` — +$${addon}` : ''}
                        </option>
                      );
                    })}
                  </select>
                  <ChevronDown
                    size={14}
                    className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-vintage-ink/50"
                  />
                </div>
                <div className="sm:w-24 text-right font-mono text-sm font-bold shrink-0">
                  {isCorporate ? (
                    <span className="text-vintage-accent text-xs uppercase">Unlimited</span>
                  ) : deviceAddonPrice > 0 ? (
                    <span className="text-vintage-ink">+${deviceAddonPrice.toLocaleString()}</span>
                  ) : (
                    <span className="text-vintage-ink/55 text-xs uppercase">Included</span>
                  )}
                </div>
              </div>
              <p className="text-[11px] leading-relaxed font-sans text-vintage-ink/70">
                <strong className="text-vintage-ink font-semibold">Internal seats only.</strong> Device seats cover computers owned or controlled by a single licensee (individual or company) and <strong className="text-vintage-ink font-semibold">do not</strong> expand your selected usage limits (e.g., Personal Logo, Web traffic, or Print caps) or permit sharing font files with external clients or third parties.
              </p>
            </div>

            {/* STEP 3: USAGE LICENSES */}
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-sans text-[10px] font-bold uppercase tracking-[0.22em] text-vintage-ink/60">
                  03 · Choose License Types &amp; Production Scale
                </span>
                <span className="font-mono text-[10px] text-vintage-accent">
                  Bundle 3+ tiers (≥ $250 each) for up to 25% off
                </span>
              </div>

              <div className="border border-vintage-ink/20 bg-white divide-y divide-vintage-ink/15">
                {LICENSE_ROWS.map((row) => {
                  const chosenKey = selectedScales[row.id];
                  const isActive = !isCorporate && Boolean(chosenKey);
                  const rowPrice = isActive && chosenKey ? getRowPrice(row, chosenKey) : 0;
                  const isFeaturedRow = Boolean(row.badge);

                  return (
                    <div
                      key={row.id}
                      className={`relative overflow-hidden p-4 sm:px-5 sm:py-4 flex flex-col sm:flex-row sm:items-center gap-3 sm:gap-4 transition-colors ${
                        isActive
                          ? 'bg-vintage-accent/[0.08]'
                          : isFeaturedRow
                            ? 'bg-vintage-accent/[0.04] hover:bg-vintage-accent/[0.07]'
                            : 'bg-white hover:bg-vintage-paper/60'
                      }`}
                    >
                      {isFeaturedRow && (
                        <span
                          aria-hidden="true"
                          className="pointer-events-none absolute inset-y-0 left-0 w-[30%] bg-gradient-to-r from-transparent via-vintage-accent/15 to-transparent promo-sheen-parallelogram z-0"
                        />
                      )}
                      <button
                        type="button"
                        onClick={() => toggleRow(row)}
                        className="relative z-10 flex items-center gap-3 text-left sm:w-[235px] shrink-0 cursor-pointer"
                      >
                        <span
                          className={`w-4 h-4 border flex items-center justify-center shrink-0 transition-colors ${
                            isActive
                              ? 'bg-vintage-ink border-vintage-ink text-vintage-paper'
                              : 'border-vintage-ink/30 bg-white'
                          }`}
                        >
                          {isActive && <Check size={11} strokeWidth={3} />}
                        </span>
                        <div>
                          <span className="text-sm font-serif font-semibold text-vintage-ink block leading-tight">
                            {row.label}
                          </span>
                          {row.badge && (
                            <span className="inline-flex items-center mt-1 font-sans text-[9px] font-bold uppercase tracking-widest px-2 py-0.5 bg-vintage-accent/15 border border-vintage-accent/35 text-vintage-accent">
                              {row.badge}
                            </span>
                          )}
                        </div>
                      </button>

                      <div className="flex-1 min-w-0">
                        <div className="relative">
                          <select
                            aria-label={`${row.label} scale`}
                            value={isActive && chosenKey ? chosenKey : ''}
                            onChange={(e) => setRowScale(row.id, e.target.value)}
                            className="w-full h-10 pl-3 pr-9 bg-vintage-paper border border-vintage-ink/20 focus:border-vintage-ink text-xs font-sans text-vintage-ink appearance-none outline-none cursor-pointer"
                          >
                            <option value="">Not selected</option>
                            {row.scales.map((s) => (
                              <option key={s.key} value={s.key}>
                                {s.label} — ${Math.round(effectiveBase * s.multiplier)}
                              </option>
                            ))}
                          </select>
                          <ChevronDown
                            size={14}
                            className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-vintage-ink/50"
                          />
                        </div>
                      </div>

                      <div className="sm:w-24 text-right font-mono text-sm font-bold shrink-0">
                        {isActive ? (
                          <span className="text-vintage-ink">${rowPrice.toLocaleString()}</span>
                        ) : (
                          <span className="text-vintage-ink/30">—</span>
                        )}
                      </div>
                    </div>
                  );
                })}

                {/* CORPORATE ALL-IN-ONE OPTION */}
                <div
                  className={`p-4 sm:px-5 sm:py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-colors ${
                    effectiveCorporate ? 'bg-vintage-ink text-vintage-paper' : 'bg-vintage-paper/70 hover:bg-vintage-paper'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedPackage('full_family');
                      setIsCorporate((v) => !v);
                    }}
                    className="flex items-start gap-3 text-left cursor-pointer"
                  >
                    <span
                      className={`mt-0.5 w-4 h-4 border flex items-center justify-center shrink-0 ${
                        effectiveCorporate
                          ? 'bg-vintage-paper border-vintage-paper text-vintage-ink'
                          : 'border-vintage-ink/35 bg-white'
                      }`}
                    >
                      {effectiveCorporate && <Check size={11} strokeWidth={3} />}
                    </span>
                    <div>
                      <span className={`text-sm font-serif font-semibold block ${effectiveCorporate ? 'text-vintage-paper' : 'text-vintage-ink'}`}>
                        Corporate All-in-One License {autoUpgradedToCorporate ? '(Auto-Upgraded)' : ''}
                      </span>
                      <span className={`text-xs block mt-0.5 ${effectiveCorporate ? 'text-vintage-paper/75' : 'text-vintage-ink/65'}`}>
                        Unlimited Devices, Print &amp; Merch, Web, Social, Logo &amp; Branding, App/Game &amp; Worldwide Broadcast — Full Family forever.
                      </span>
                    </div>
                  </button>
                  <div className={`font-mono text-base font-bold shrink-0 ${effectiveCorporate ? 'text-amber-300' : 'text-vintage-ink'}`}>
                    ${corporateBase.toLocaleString()}
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* RIGHT COLUMN: STICKY SUMMARY CARD */}
          <div className="lg:col-span-4 lg:sticky lg:top-28 border border-vintage-ink/20 bg-white p-6 space-y-5 shadow-sm">
            <div className="border-b border-vintage-ink/15 pb-4">
              <span className="font-sans text-[10px] font-bold uppercase tracking-[0.22em] text-vintage-accent block mb-1">
                Order Summary
              </span>
              <div className="flex items-baseline justify-between gap-2">
                <h3 className="text-xl font-display text-vintage-ink truncate">{font.name}</h3>
                <span className="font-mono text-[10px] uppercase text-vintage-ink/55 shrink-0">
                  {isSingleStyle ? cleanStyleLabel(selectedPackage, font.name) : `${styleCount} Styles`}
                </span>
              </div>
            </div>

            {/* OPTIONAL LICENSEE NAME */}
            <div>
              <label className="block font-sans text-[10px] font-bold uppercase tracking-wider text-vintage-ink/60 mb-1.5">
                Licensed To (Optional — Client / Company)
              </label>
              <input
                type="text"
                value={licensedTo}
                onChange={(e) => setLicensedTo(e.target.value.replace(/(^|\s)([a-z])/g, (_, s, c) => s + c.toUpperCase()))}
                placeholder="e.g. Acme Creative LLC"
                className="w-full h-10 px-3 bg-vintage-paper border border-vintage-ink/20 focus:border-vintage-ink text-xs font-serif text-vintage-ink placeholder:text-vintage-ink/40 outline-none"
              />
              <p className="text-[10px] font-sans leading-relaxed text-vintage-ink/65 mt-1">
                1 license covers 1 brand or legal entity. Buying for a client? Enter the client&apos;s company/brand name — each client requires its own license.
              </p>
            </div>

            {/* ALLOWED / NOT ALLOWED CLARITY PANEL */}
            <div className="border border-vintage-ink/15 bg-vintage-paper/60 p-3.5 space-y-2.5">
              <button
                type="button"
                onClick={() => setShowCoverage((v) => !v)}
                className="w-full flex items-center justify-between text-[10px] font-sans font-bold uppercase tracking-wider text-vintage-ink cursor-pointer"
              >
                <span className="inline-flex items-center gap-1.5">
                  <ShieldCheck size={13} className="text-vintage-accent" />
                  License Coverage
                </span>
                <ChevronDown size={13} className={`transition-transform ${showCoverage ? 'rotate-180' : ''}`} />
              </button>

              {showCoverage && (
                <div className="space-y-2 pt-1 text-[11px] font-sans leading-snug">
                  {coverageBreakdown.allowed.length > 0 && (
                    <ul className="space-y-1">
                      {coverageBreakdown.allowed.map((item, idx) => (
                        <li key={idx} className="flex items-start gap-1.5 text-emerald-900">
                          <Check size={12} className="text-emerald-700 shrink-0 mt-0.5" />
                          <span>{item}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                  {coverageBreakdown.notAllowed.length > 0 && (
                    <ul className="space-y-1 pt-1 border-t border-vintage-ink/10">
                      {coverageBreakdown.notAllowed.map((item, idx) => (
                        <li key={idx} className="flex items-start gap-1.5 text-vintage-ink/55">
                          <X size={12} className="text-vintage-ink/40 shrink-0 mt-0.5" />
                          <span>{item}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>

            {/* PRICE BREAKDOWN */}
            <div className="space-y-2 pt-1 border-t border-vintage-ink/15">
              {autoUpgradedToCorporate && (
                <div className="text-[11px] font-sans font-semibold text-vintage-accent bg-vintage-accent/10 border border-vintage-accent/30 px-2.5 py-1.5">
                  Auto-upgraded to Corporate All-in-One (Full Family + Unlimited Devices + All 6 Licenses)
                </div>
              )}
              {bundleSavings > 0 && !autoUpgradedToCorporate && (
                <div className="flex items-center justify-between text-xs font-sans text-emerald-800">
                  <span>Multi-License Bundle Savings</span>
                  <span className="font-mono font-bold">−${bundleSavings.toLocaleString()}</span>
                </div>
              )}
              <div className="flex items-baseline justify-between">
                <span className="font-sans text-xs font-bold uppercase tracking-wider text-vintage-ink/70">
                  One-Time Total
                </span>
                <span className="font-mono text-3xl font-bold text-vintage-ink">
                  ${subtotal.toLocaleString()}
                </span>
              </div>
              <p className="text-xs font-sans text-vintage-ink/80">
                Perpetual commercial license · No recurring subscription.
              </p>
            </div>

            {/* ACTIVE PROMO HINT */}
            <div className="border border-dashed border-vintage-ink/25 bg-vintage-paper px-3.5 py-2.5 flex items-center justify-between gap-2 text-[11px]">
              <span className="inline-flex items-center gap-1.5 font-sans text-vintage-ink/80">
                <Tag size={12} className="text-vintage-accent shrink-0" />
                Save {activeStorePromo.discountPercent}% with <strong className="font-mono">{activeStorePromo.code}</strong>
              </span>
              <button
                type="button"
                onClick={() => setPendingPromoCode(activeStorePromo.code)}
                className="font-sans text-[10px] font-bold uppercase tracking-wider text-vintage-accent hover:underline shrink-0 cursor-pointer"
              >
                Apply
              </button>
            </div>

            {/* CTA BUTTONS */}
            <div className="space-y-2.5 pt-1">
              <button
                type="button"
                disabled={!isCorporate && activeCount === 0}
                onClick={() => handleCommit(true)}
                className="vintage-btn btn-reverse w-full py-3.5 text-[11px] font-bold uppercase tracking-[0.2em] flex items-center justify-center gap-2 disabled:opacity-40 cursor-pointer"
              >
                Buy Now &amp; Checkout <ArrowRight size={14} />
              </button>

              <button
                type="button"
                disabled={!isCorporate && activeCount === 0}
                onClick={() => handleCommit(false)}
                className="w-full py-3 border border-vintage-ink/25 bg-white text-vintage-ink hover:bg-vintage-paper text-[11px] font-sans font-bold uppercase tracking-[0.18em] flex items-center justify-center gap-2 transition-colors disabled:opacity-40 cursor-pointer"
              >
                {addedFeedback ? (
                  <>
                    <Check size={14} className="text-emerald-700" /> Added to Cart
                  </>
                ) : (
                  <>
                    <ShoppingCart size={14} /> Add to Cart
                  </>
                )}
              </button>
            </div>

            <div className="pt-2 border-t border-vintage-ink/10 flex items-center justify-between text-[10px] font-sans uppercase tracking-wider text-vintage-ink/60">
              <Link to="/license" className="inline-flex items-center gap-1 hover:text-vintage-ink transition-colors">
                <Info size={12} /> Full License Guide
              </Link>
              <Link to="/contact" className="hover:text-vintage-accent transition-colors">
                Need Custom Quote?
              </Link>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};

export default InlineLicenseConfigurator;
