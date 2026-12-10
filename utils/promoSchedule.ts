/**
 * Deterministic Global Annual Store Promo Schedule Engine (Bombastype)
 * - 100% offline/pure JS computation (zero external API keys, rate limits, or latency)
 * - Includes Global Fixed, Floating Gregorian (Black Friday / Cyber Monday),
 *   and Hijri Lunar events (Ramadan & Eid al-Fitr via Intl islamic-umalqura)
 * - Auto-merges overlapping or adjacent events (<= 3 days apart) into 1 unified promo
 * - Falls back to 15% OFF default offer during gaps between events
 */

export interface ComputedPromoEvent {
  id: string;
  name: string;
  shortName: string;
  start: Date;
  end: Date;
  discountPercent: number;
  codeSuffix: string;
}

export interface ActiveStorePromo {
  id: string;
  title: string;
  subtitle: string;
  code: string;
  discountPercent: number;
  isDefaultFallback: boolean;
  isMerged: boolean;
  endsLabel: string;
  startDateISO: string;
  endDateISO: string;
}

export interface ScheduledPromoCluster {
  id: string;
  title: string;
  code: string;
  discountPercent: number;
  start: Date;
  end: Date;
  isMerged: boolean;
  sourceEvents: string[];
  status: 'active' | 'upcoming' | 'past';
}

const MERGE_GAP_DAYS = 3;
const BRAND_PREFIX = 'BT';
const DEFAULT_DISCOUNT = 15;
const DEFAULT_CODE = 'BT15OFF';

function makeDate(year: number, month1: number, day: number, endOfDay = false): Date {
  return endOfDay
    ? new Date(year, month1 - 1, day, 23, 59, 59, 999)
    : new Date(year, month1 - 1, day, 0, 0, 0, 0);
}

function addDays(d: Date, days: number, endOfDay = false): Date {
  const next = new Date(d.getFullYear(), d.getMonth(), d.getDate() + days);
  return endOfDay
    ? new Date(next.getFullYear(), next.getMonth(), next.getDate(), 23, 59, 59, 999)
    : new Date(next.getFullYear(), next.getMonth(), next.getDate(), 0, 0, 0, 0);
}

/** 4th Thursday of November + 1 day = Black Friday */
function getBlackFridayDate(year: number): Date {
  const nov1 = new Date(year, 10, 1);
  const dow = nov1.getDay(); // 0=Sun..4=Thu
  const firstThuOffset = (4 - dow + 7) % 7;
  const fourthThuDay = 1 + firstThuOffset + 21;
  return makeDate(year, 11, fourthThuDay + 1);
}

/** Finds Gregorian start date of a Hijri month/day within a given Gregorian year using Intl */
function findHijriDateInGregorianYear(year: number, targetHijriMonth: number, targetHijriDay: number): Date | null {
  try {
    const fmt = new Intl.DateTimeFormat('en-u-ca-islamic-umalqura', {
      month: 'numeric',
      day: 'numeric',
    });
    const d = new Date(year, 0, 1);
    while (d.getFullYear() === year) {
      const parts = fmt.formatToParts(d);
      const m = Number(parts.find((p) => p.type === 'month')?.value || 0);
      const day = Number(parts.find((p) => p.type === 'day')?.value || 0);
      if (m === targetHijriMonth && day === targetHijriDay) {
        return makeDate(d.getFullYear(), d.getMonth() + 1, d.getDate());
      }
      d.setDate(d.getDate() + 1);
    }
  } catch (_) {}
  return null;
}

function generateEventsForYear(year: number): ComputedPromoEvent[] {
  const events: ComputedPromoEvent[] = [
    {
      id: `new-year-${year}`,
      name: 'New Year Foundry Sale',
      shortName: 'New Year',
      start: makeDate(year - 1, 12, 29),
      end: makeDate(year, 1, 5, true),
      discountPercent: 20,
      codeSuffix: 'NEWYEAR20',
    },
    {
      id: `valentine-${year}`,
      name: "Valentine's Design Sale",
      shortName: "Valentine's",
      start: makeDate(year, 2, 12),
      end: makeDate(year, 2, 16, true),
      discountPercent: 20,
      codeSuffix: 'LOVE20',
    },
    {
      id: `st-patrick-${year}`,
      name: "St. Patrick's Day Sale",
      shortName: "St. Patrick's",
      start: makeDate(year, 3, 15),
      end: makeDate(year, 3, 18, true),
      discountPercent: 20,
      codeSuffix: 'LUCKY20',
    },
    {
      id: `earth-day-${year}`,
      name: 'Earth Day Creative Sale',
      shortName: 'Earth Day',
      start: makeDate(year, 4, 20),
      end: makeDate(year, 4, 24, true),
      discountPercent: 20,
      codeSuffix: 'EARTH20',
    },
    {
      id: `mid-year-${year}`,
      name: 'Mid-Year Foundry Sale',
      shortName: 'Mid-Year',
      start: makeDate(year, 6, 15),
      end: makeDate(year, 6, 24, true),
      discountPercent: 20,
      codeSuffix: 'MIDYEAR20',
    },
    {
      id: `back-to-studio-${year}`,
      name: 'Back to Studio Sale',
      shortName: 'Back to Studio',
      start: makeDate(year, 8, 25),
      end: makeDate(year, 9, 3, true),
      discountPercent: 20,
      codeSuffix: 'STUDIO20',
    },
    {
      id: `halloween-${year}`,
      name: 'Halloween Type Event',
      shortName: 'Halloween',
      start: makeDate(year, 10, 25),
      end: makeDate(year, 11, 1, true),
      discountPercent: 20,
      codeSuffix: 'SPOOKY20',
    },
  ];

  // Dynamic Ramadan (Hijri month 9, first 10 days) & Eid al-Fitr (Hijri month 10, days 1-5)
  const ramadanStart = findHijriDateInGregorianYear(year, 9, 1);
  if (ramadanStart) {
    events.push({
      id: `ramadan-${year}`,
      name: 'Ramadan Creative Sale',
      shortName: 'Ramadan',
      start: ramadanStart,
      end: addDays(ramadanStart, 9, true),
      discountPercent: 20,
      codeSuffix: 'RAMADAN20',
    });
  }

  const eidStart = findHijriDateInGregorianYear(year, 10, 1);
  if (eidStart) {
    events.push({
      id: `eid-${year}`,
      name: 'Eid al-Fitr Celebration Sale',
      shortName: 'Eid al-Fitr',
      start: addDays(eidStart, -2),
      end: addDays(eidStart, 4, true),
      discountPercent: 25,
      codeSuffix: 'EID25',
    });
  }

  // Dynamic Black Friday & Cyber Monday (auto-merges cleanly!)
  const bf = getBlackFridayDate(year);
  events.push({
    id: `black-friday-${year}`,
    name: 'Black Friday Sale',
    shortName: 'Black Friday',
    start: addDays(bf, -1),
    end: addDays(bf, 2, true),
    discountPercent: 25,
    codeSuffix: 'BFCM25',
  });
  events.push({
    id: `cyber-monday-${year}`,
    name: 'Cyber Monday Sale',
    shortName: 'Cyber Monday',
    start: addDays(bf, 3),
    end: addDays(bf, 4, true),
    discountPercent: 25,
    codeSuffix: 'BFCM25',
  });

  // Christmas & Year-End (auto-merges cleanly!)
  events.push({
    id: `christmas-${year}`,
    name: 'Christmas Foundry Sale',
    shortName: 'Christmas',
    start: makeDate(year, 12, 20),
    end: makeDate(year, 12, 26, true),
    discountPercent: 25,
    codeSuffix: 'XMAS25',
  });
  events.push({
    id: `year-end-${year}`,
    name: 'Year-End Sale',
    shortName: 'Year-End',
    start: makeDate(year, 12, 27),
    end: makeDate(year, 12, 31, true),
    discountPercent: 25,
    codeSuffix: 'YEAREND25',
  });

  return events;
}

const NATURAL_MERGE_PAIRS: Array<[string, string]> = [
  ['Black Friday', 'Cyber Monday'],
  ['Christmas', 'Year-End'],
  ['Christmas', 'New Year'],
  ['Year-End', 'New Year'],
];

function isNaturalPair(a: string, b: string): boolean {
  return NATURAL_MERGE_PAIRS.some(
    ([x, y]) => (a === x && b === y) || (a === y && b === x)
  );
}

function buildMergedClusters(referenceYear: number, now: Date): ScheduledPromoCluster[] {
  const raw = [
    ...generateEventsForYear(referenceYear - 1),
    ...generateEventsForYear(referenceYear),
    ...generateEventsForYear(referenceYear + 1),
  ].sort((a, b) => a.start.getTime() - b.start.getTime());

  const gapMs = MERGE_GAP_DAYS * 24 * 60 * 60 * 1000;
  const groups: Array<{ events: ComputedPromoEvent[]; start: Date; end: Date }> = [];

  for (const ev of raw) {
    const last = groups[groups.length - 1];
    if (last && ev.start.getTime() <= last.end.getTime() + gapMs) {
      if (!last.events.some((e) => e.shortName === ev.shortName)) {
        last.events.push(ev);
      }
      if (ev.end.getTime() > last.end.getTime()) {
        last.end = ev.end;
      }
    } else {
      groups.push({ events: [ev], start: ev.start, end: ev.end });
    }
  }

  const nowMs = now.getTime();
  return groups.map((g) => {
    const sortedByPriority = [...g.events].sort((a, b) => {
      if (b.discountPercent !== a.discountPercent) return b.discountPercent - a.discountPercent;
      const aDur = a.end.getTime() - a.start.getTime();
      const bDur = b.end.getTime() - b.start.getTime();
      return bDur - aDur;
    });
    const primary = sortedByPriority[0];
    const distinctNames = g.events.map((e) => e.shortName);
    const hasNaturalMerge =
      distinctNames.length >= 2 && isNaturalPair(distinctNames[0], distinctNames[1]);
    const title = hasNaturalMerge
      ? `${distinctNames[0]} & ${distinctNames[1]} Sale`
      : primary.name;
    const status: 'active' | 'upcoming' | 'past' =
      nowMs >= g.start.getTime() && nowMs <= g.end.getTime()
        ? 'active'
        : nowMs < g.start.getTime()
          ? 'upcoming'
          : 'past';

    return {
      id: g.events.map((e) => e.id).join('+'),
      title,
      code: `${BRAND_PREFIX}${primary.codeSuffix}`,
      discountPercent: primary.discountPercent,
      start: g.start,
      end: g.end,
      isMerged: hasNaturalMerge,
      sourceEvents: distinctNames,
      status,
    };
  });
}

function formatShortDate(d: Date): string {
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

export function getActiveStorePromo(now: Date = new Date()): ActiveStorePromo {
  const clusters = buildMergedClusters(now.getFullYear(), now);
  const active = clusters.find((c) => c.status === 'active');

  if (active) {
    return {
      id: active.id,
      title: active.title,
      subtitle: `${active.discountPercent}% off any font & any license — including Commercial, Brand & Corporate`,
      code: active.code,
      discountPercent: active.discountPercent,
      isDefaultFallback: false,
      isMerged: active.isMerged,
      endsLabel: `Ends ${formatShortDate(active.end)}`,
      startDateISO: active.start.toISOString(),
      endDateISO: active.end.toISOString(),
    };
  }

  const startOfMonth = makeDate(now.getFullYear(), now.getMonth() + 1, 1);
  const endOfMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999);
  const nextUpcoming = clusters.find((c) => c.status === 'upcoming');
  const dayBeforeNext = nextUpcoming ? addDays(nextUpcoming.start, -1, true) : null;
  const gapEnd =
    dayBeforeNext && dayBeforeNext.getTime() >= now.getTime() && dayBeforeNext.getTime() < endOfMonth.getTime()
      ? dayBeforeNext
      : endOfMonth;

  return {
    id: 'default-foundry-15',
    title: 'Foundry Special Offer',
    subtitle: `${DEFAULT_DISCOUNT}% off any font & any license — including Commercial, Brand & Corporate`,
    code: DEFAULT_CODE,
    discountPercent: DEFAULT_DISCOUNT,
    isDefaultFallback: true,
    isMerged: false,
    endsLabel: `Ends ${formatShortDate(gapEnd)}`,
    startDateISO: startOfMonth.toISOString(),
    endDateISO: gapEnd.toISOString(),
  };
}

export function getNextUpcomingPromo(now: Date = new Date()): (ScheduledPromoCluster & { daysUntil: number }) | null {
  const clusters = buildMergedClusters(now.getFullYear(), now);
  const next = clusters.find((c) => c.status === 'upcoming');
  if (!next) return null;
  const daysUntil = Math.max(1, Math.ceil((next.start.getTime() - now.getTime()) / (24 * 60 * 60 * 1000)));
  return { ...next, daysUntil };
}

export function getUpcomingAnnualSchedule(now: Date = new Date()): ScheduledPromoCluster[] {
  const clusters = buildMergedClusters(now.getFullYear(), now);
  const horizonMs = now.getTime() + 370 * 24 * 60 * 60 * 1000;
  return clusters.filter((c) => c.status !== 'past' && c.start.getTime() <= horizonMs);
}

export const TRIAL_UPGRADE_CODE = 'TRIAL15';
export const TRIAL_UPGRADE_DISCOUNT = 15;

export function matchBuiltInPromoCode(rawCode: string, now: Date = new Date()): {
  id: string;
  code: string;
  discount_type: 'percentage';
  discount_value: number;
  label: string;
  isBuiltIn: true;
} | null {
  const normalized = rawCode.trim().toUpperCase();
  if (!normalized) return null;

  const active = getActiveStorePromo(now);
  if (normalized === active.code.toUpperCase()) {
    return {
      id: `auto:${active.id}`,
      code: active.code,
      discount_type: 'percentage',
      discount_value: active.discountPercent,
      label: active.title,
      isBuiltIn: true,
    };
  }

  if (normalized === TRIAL_UPGRADE_CODE) {
    return {
      id: 'builtin:trial-upgrade-15',
      code: TRIAL_UPGRADE_CODE,
      discount_type: 'percentage',
      discount_value: TRIAL_UPGRADE_DISCOUNT,
      label: 'Trial-to-Commercial Upgrade Offer',
      isBuiltIn: true,
    };
  }

  return null;
}
