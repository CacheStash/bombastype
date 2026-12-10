/**
 * Deterministic Annual Store Promo Schedule Engine
 * - Evaluates annual foundry events automatically without manual campaign toggling
 * - Auto-merges overlapping or adjacent events (<= 3 days apart) into 1 unified promo
 * - Falls back to a 15% OFF default commercial offer during gaps between events
 * - Zero Worker/DB polling overhead
 */

export interface AnnualPromoEvent {
  id: string;
  name: string;
  shortName: string;
  /** 1-indexed month (1-12) and day (1-31) */
  startMonth: number;
  startDay: number;
  endMonth: number;
  endDay: number;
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
  endsLabel: string;
  endDateISO: string;
}

const MERGE_GAP_DAYS = 3;

const ANNUAL_EVENTS: AnnualPromoEvent[] = [
  {
    id: 'new-year',
    name: 'New Year Foundry Sale',
    shortName: 'New Year',
    startMonth: 12,
    startDay: 29,
    endMonth: 1,
    endDay: 5,
    discountPercent: 20,
    codeSuffix: 'NEWYEAR20',
  },
  {
    id: 'valentine',
    name: "Valentine's Design Sale",
    shortName: "Valentine's",
    startMonth: 2,
    startDay: 12,
    endMonth: 2,
    endDay: 16,
    discountPercent: 20,
    codeSuffix: 'LOVE20',
  },
  {
    id: 'spring',
    name: 'Spring Studio Sale',
    shortName: 'Spring',
    startMonth: 3,
    startDay: 20,
    endMonth: 3,
    endDay: 26,
    discountPercent: 20,
    codeSuffix: 'SPRING20',
  },
  {
    id: 'mid-year',
    name: 'Mid-Year Foundry Sale',
    shortName: 'Mid-Year',
    startMonth: 6,
    startDay: 15,
    endMonth: 6,
    endDay: 24,
    discountPercent: 20,
    codeSuffix: 'MIDYEAR20',
  },
  {
    id: 'back-to-studio',
    name: 'Back to Studio Sale',
    shortName: 'Back to Studio',
    startMonth: 8,
    startDay: 25,
    endMonth: 9,
    endDay: 3,
    discountPercent: 20,
    codeSuffix: 'STUDIO20',
  },
  {
    id: 'halloween',
    name: 'Halloween Type Event',
    shortName: 'Halloween',
    startMonth: 10,
    startDay: 25,
    endMonth: 11,
    endDay: 1,
    discountPercent: 20,
    codeSuffix: 'SPOOKY20',
  },
  {
    id: 'black-friday',
    name: 'Black Friday Sale',
    shortName: 'Black Friday',
    startMonth: 11,
    startDay: 24,
    endMonth: 11,
    endDay: 29,
    discountPercent: 25,
    codeSuffix: 'BFCM25',
  },
  {
    id: 'cyber-monday',
    name: 'Cyber Monday Sale',
    shortName: 'Cyber Monday',
    startMonth: 11,
    startDay: 30,
    endMonth: 12,
    endDay: 2,
    discountPercent: 25,
    codeSuffix: 'BFCM25',
  },
  {
    id: 'holiday',
    name: 'Holiday Foundry Sale',
    shortName: 'Holiday',
    startMonth: 12,
    startDay: 18,
    endMonth: 12,
    endDay: 26,
    discountPercent: 25,
    codeSuffix: 'HOLIDAY25',
  },
  {
    id: 'year-end',
    name: 'Year-End Sale',
    shortName: 'Year-End',
    startMonth: 12,
    startDay: 27,
    endMonth: 12,
    endDay: 31,
    discountPercent: 25,
    codeSuffix: 'YEAREND25',
  },
];

interface ResolvedWindow {
  event: AnnualPromoEvent;
  start: Date;
  end: Date;
}

function buildWindowsForYear(year: number): ResolvedWindow[] {
  const windows: ResolvedWindow[] = [];
  for (const yr of [year - 1, year, year + 1]) {
    for (const ev of ANNUAL_EVENTS) {
      const start = new Date(yr, ev.startMonth - 1, ev.startDay, 0, 0, 0, 0);
      const endYear = ev.endMonth < ev.startMonth ? yr + 1 : yr;
      const end = new Date(endYear, ev.endMonth - 1, ev.endDay, 23, 59, 59, 999);
      windows.push({ event: ev, start, end });
    }
  }
  return windows.sort((a, b) => a.start.getTime() - b.start.getTime());
}

function formatShortDate(d: Date): string {
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

/**
 * Returns the single active store promo for today (auto-merged if events are adjacent,
 * or 15% OFF default fallback during gaps).
 */
export function getActiveStorePromo(now: Date = new Date()): ActiveStorePromo {
  const nowMs = now.getTime();
  const windows = buildWindowsForYear(now.getFullYear());
  const gapMs = MERGE_GAP_DAYS * 24 * 60 * 60 * 1000;

  // Group overlapping or adjacent (<= MERGE_GAP_DAYS) event windows into single merged clusters
  const clusters: Array<{
    events: AnnualPromoEvent[];
    start: Date;
    end: Date;
  }> = [];

  for (const w of windows) {
    const last = clusters[clusters.length - 1];
    if (last && w.start.getTime() <= last.end.getTime() + gapMs) {
      if (!last.events.some((e) => e.id === w.event.id)) {
        last.events.push(w.event);
      }
      if (w.end.getTime() > last.end.getTime()) {
        last.end = w.end;
      }
    } else {
      clusters.push({ events: [w.event], start: w.start, end: w.end });
    }
  }

  const activeCluster = clusters.find(
    (c) => nowMs >= c.start.getTime() && nowMs <= c.end.getTime()
  );

  if (activeCluster) {
    const sortedByDiscount = [...activeCluster.events].sort(
      (a, b) => b.discountPercent - a.discountPercent
    );
    const primary = sortedByDiscount[0];
    const distinctNames = activeCluster.events.map((e) => e.shortName);
    const title =
      distinctNames.length >= 2
        ? `${distinctNames.slice(0, 2).join(' & ')} Sale`
        : primary.name;

    return {
      id: activeCluster.events.map((e) => e.id).join('+'),
      title,
      subtitle: `${primary.discountPercent}% off any font & any license — including Commercial, Brand & Corporate`,
      code: `BT${primary.codeSuffix}`,
      discountPercent: primary.discountPercent,
      isDefaultFallback: false,
      endsLabel: `Ends ${formatShortDate(activeCluster.end)}`,
      endDateISO: activeCluster.end.toISOString(),
    };
  }

  // Default 15% OFF fallback during gaps between annual events
  const endOfMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999);
  return {
    id: 'default-foundry-15',
    title: 'Foundry Special Offer',
    subtitle: '15% off any font & any license — including Commercial, Brand & Corporate',
    code: 'BT15OFF',
    discountPercent: 15,
    isDefaultFallback: true,
    endsLabel: `Ends ${formatShortDate(endOfMonth)}`,
    endDateISO: endOfMonth.toISOString(),
  };
}

export const TRIAL_UPGRADE_CODE = 'TRIAL15';
export const TRIAL_UPGRADE_DISCOUNT = 15;

/**
 * Validates whether a user-entered code matches the currently active auto-promo
 * or the built-in trial-to-commercial upgrade code.
 */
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
