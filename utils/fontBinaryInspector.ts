import opentype from 'opentype.js';
import { fetchDisplayBuffer } from './secureFontLoader';

export interface FontBinarySummary {
  totalFilesScanned: number;
  styleLabels: string[];
  maxGlyphs: number;
  minGlyphs: number;
  gsubFeatures: string[];
  alternateChars: string[];
  alternateCount: number;
  ligatureCount: number;
  variableAxes: Array<{ tag: string; min: number; default: number; max: number }>;
  hasUpper: boolean;
  hasLower: boolean;
  hasDigits: boolean;
  hasPunctuation: boolean;
  accentedCount: number;
  familyName?: string;
  promptBlock: string;
  shortLabel: string;
}

function cleanStyleFileName(raw: string): string {
  return raw
    .replace(/^ingest-[0-9a-f-]+-/i, '')
    .replace(/^\d{10,}-/, '')
    .replace(/\.(otf|ttf|woff2?)$/i, '')
    .replace(/_/g, ' ')
    .trim();
}

function getCoverageGlyphs(coverage: any): number[] {
  if (!coverage) return [];
  if (Array.isArray(coverage.glyphs)) return coverage.glyphs;
  if (Array.isArray(coverage.ranges)) {
    const out: number[] = [];
    for (const r of coverage.ranges) {
      for (let g = r.start; g <= r.end; g++) out.push(g);
    }
    return out;
  }
  return [];
}

function inspectSingleParsedFont(font: any, fallbackLabel: string) {
  const numGlyphs = Number(font?.numGlyphs || 0);
  const nameTable = font?.names || {};
  const familyName =
    nameTable.preferredFamily?.en ||
    nameTable.fontFamily?.en ||
    undefined;
  const styleLabel =
    nameTable.preferredSubfamily?.en ||
    nameTable.fontSubfamily?.en ||
    fallbackLabel;

  const glyphByIdx = new Map<number, string>();
  let hasUpper = false;
  let hasLower = false;
  let hasDigits = false;
  let hasPunctuation = false;
  const accentedSet = new Set<number>();

  const glyphsObj = font?.glyphs?.glyphs || {};
  for (const key of Object.keys(glyphsObj)) {
    const g = glyphsObj[key];
    const idx = Number(g?.index ?? key);
    const cp = g?.unicode;
    if (typeof cp === 'number' && cp > 0) {
      const ch = String.fromCodePoint(cp);
      glyphByIdx.set(idx, ch);
      if (cp >= 0x41 && cp <= 0x5a) hasUpper = true;
      else if (cp >= 0x61 && cp <= 0x7a) hasLower = true;
      else if (cp >= 0x30 && cp <= 0x39) hasDigits = true;
      else if (
        (cp >= 0x21 && cp <= 0x2f) ||
        (cp >= 0x3a && cp <= 0x40) ||
        cp === 0x5b ||
        cp === 0x5d ||
        cp === 0x2d
      ) {
        hasPunctuation = true;
      } else if (cp >= 0x00c0 && cp <= 0x024f) {
        accentedSet.add(cp);
      }
    }
  }

  const gsubFeatures = new Set<string>();
  const altChars = new Set<string>();
  let altCount = 0;
  let ligCount = 0;
  const ALT_TAGS = /^(salt|ss\d\d|swsh|titl|aalt|cswh|hist)$/i;
  const LIG_TAGS = /^(liga|dlig|hlig|clig)$/i;

  const gsub = font?.tables?.gsub;
  if (gsub && Array.isArray(gsub.features) && Array.isArray(gsub.lookups)) {
    for (const fr of gsub.features) {
      const tag = String(fr?.tag || '').trim();
      if (!tag) continue;
      gsubFeatures.add(tag);

      const lookupIndexes: number[] = fr?.feature?.lookupListIndexes || [];
      for (const lIdx of lookupIndexes) {
        const lu = gsub.lookups[lIdx];
        if (!lu || !Array.isArray(lu.subtables)) continue;

        for (const st of lu.subtables) {
          if (ALT_TAGS.test(tag)) {
            const cov = getCoverageGlyphs(st.coverage);
            if (lu.lookupType === 3) {
              const sets = st.alternateSets || st.alternates || [];
              cov.forEach((gid, i) => {
                const list = sets[i];
                if (Array.isArray(list) && list.length > 0) {
                  const ch = glyphByIdx.get(gid);
                  if (ch) altChars.add(ch);
                  altCount += list.length;
                }
              });
            } else if (lu.lookupType === 1) {
              cov.forEach((gid) => {
                const ch = glyphByIdx.get(gid);
                if (ch) altChars.add(ch);
                altCount += 1;
              });
            }
          } else if (LIG_TAGS.test(tag) && lu.lookupType === 4) {
            const sets = st.ligatureSets || [];
            sets.forEach((ls: any) => {
              if (Array.isArray(ls)) ligCount += ls.length;
            });
          }
        }
      }
    }
  }

  const axes: Array<{ tag: string; min: number; default: number; max: number }> = [];
  const fvarAxes = font?.tables?.fvar?.axes;
  if (Array.isArray(fvarAxes)) {
    for (const ax of fvarAxes) {
      if (ax?.tag) {
        axes.push({
          tag: String(ax.tag),
          min: Number(ax.minValue ?? 0),
          default: Number(ax.defaultValue ?? 0),
          max: Number(ax.maxValue ?? 0),
        });
      }
    }
  }

  return {
    familyName,
    styleLabel,
    numGlyphs,
    gsubFeatures: Array.from(gsubFeatures),
    altChars: Array.from(altChars),
    altCount,
    ligCount,
    axes,
    hasUpper,
    hasLower,
    hasDigits,
    hasPunctuation,
    accentedCount: accentedSet.size,
  };
}

export async function inspectFontBinaries(
  localFiles: File[] = [],
  existingFiles: string[] = [],
  maxFiles = 16
): Promise<FontBinarySummary | null> {
  const candidates: Array<{ label: string; load: () => Promise<ArrayBuffer> }> = [];

  for (const f of localFiles) {
    if (/\.(otf|ttf|woff)$/i.test(f.name)) {
      candidates.push({
        label: cleanStyleFileName(f.name),
        load: () => f.arrayBuffer(),
      });
    }
  }

  for (const raw of existingFiles) {
    if (!raw || !/\.(otf|ttf|woff)$/i.test(raw)) continue;
    const url = raw.startsWith('http') || raw.startsWith('/') ? raw : `/api/fonts/${raw}`;
    candidates.push({
      label: cleanStyleFileName(raw),
      load: () => fetchDisplayBuffer(url),
    });
  }

  if (candidates.length === 0) return null;

  const scored = candidates.map((c, idx) => {
    const l = c.label.toLowerCase();
    let score = 0;
    if (/variable|\bvar\b|\bvf\b/.test(l)) score += 30;
    if (/regular|base|book|roman/.test(l)) score += 20;
    if (/bold|black/.test(l)) score += 10;
    return { c, score, idx };
  });
  scored.sort((a, b) => b.score - a.score || a.idx - b.idx);

  const selected = scored.slice(0, maxFiles).map((s) => s.c);

  const results = await Promise.all(
    selected.map(async (item) => {
      try {
        const buf = await item.load();
        const font = opentype.parse(buf);
        return inspectSingleParsedFont(font, item.label);
      } catch {
        return null;
      }
    })
  );

  const valid = results.filter(Boolean) as NonNullable<typeof results[number]>[];
  if (valid.length === 0) return null;

  const styleLabels = Array.from(new Set(valid.map((v) => v.styleLabel).filter(Boolean)));
  const maxGlyphs = Math.max(...valid.map((v) => v.numGlyphs));
  const minGlyphs = Math.min(...valid.map((v) => v.numGlyphs));
  const gsubFeatures = Array.from(new Set(valid.flatMap((v) => v.gsubFeatures))).sort();
  const alternateChars = Array.from(new Set(valid.flatMap((v) => v.altChars))).sort();
  const alternateCount = Math.max(...valid.map((v) => v.altCount), 0);
  const ligatureCount = Math.max(...valid.map((v) => v.ligCount), 0);

  const axisMap = new Map<string, { tag: string; min: number; default: number; max: number }>();
  for (const v of valid) {
    for (const ax of v.axes) {
      if (!axisMap.has(ax.tag)) axisMap.set(ax.tag, ax);
    }
  }
  const variableAxes = Array.from(axisMap.values());

  const hasUpper = valid.some((v) => v.hasUpper);
  const hasLower = valid.some((v) => v.hasLower);
  const hasDigits = valid.some((v) => v.hasDigits);
  const hasPunctuation = valid.some((v) => v.hasPunctuation);
  const accentedCount = Math.max(...valid.map((v) => v.accentedCount), 0);
  const familyName = valid.find((v) => v.familyName)?.familyName;

  const coverageParts: string[] = [];
  if (hasUpper) coverageParts.push('Uppercase A-Z');
  if (hasLower) coverageParts.push('Lowercase a-z');
  if (hasDigits) coverageParts.push('Numerals 0-9');
  if (hasPunctuation) coverageParts.push('Punctuation');
  if (accentedCount >= 20) {
    coverageParts.push(`Extended Latin / Multilingual (${accentedCount} accented glyphs)`);
  } else if (accentedCount > 0) {
    coverageParts.push(`Basic Accented Latin (${accentedCount} accented glyphs)`);
  }

  const lines: string[] = [
    '=== VERIFIED BINARY FONT SPECS (parsed directly from uploaded .otf/.ttf) ===',
    familyName ? `Internal Family Name: ${familyName}` : '',
    `Files Inspected: ${valid.length}`,
    styleLabels.length > 0 ? `Verified Style Names: ${styleLabels.join(', ')}` : '',
    `Glyph Count: ${minGlyphs === maxGlyphs ? `${maxGlyphs} glyphs` : `${minGlyphs}–${maxGlyphs} glyphs across styles`}`,
    variableAxes.length > 0
      ? `Variable Axes (fvar): ${variableAxes.map((a) => `${a.tag} (${a.min}–${a.max}, default ${a.default})`).join(', ')}`
      : 'Variable Axes (fvar): None (static font files only)',
    gsubFeatures.length > 0
      ? `OpenType GSUB Features: ${gsubFeatures.join(', ')}`
      : 'OpenType GSUB Features: None detected',
    alternateCount > 0
      ? `Stylistic Alternates: ${alternateCount} alternates mapped on (${alternateChars.slice(0, 36).join(', ')})`
      : 'Stylistic Alternates: None detected in GSUB',
    ligatureCount > 0 ? `Ligatures: ${ligatureCount} detected` : '',
    coverageParts.length > 0 ? `Verified Character Coverage: ${coverageParts.join(', ')}` : '',
  ].filter(Boolean);

  const shortParts = [
    `${valid.length} file${valid.length === 1 ? '' : 's'}`,
    `${maxGlyphs} glyphs`,
    variableAxes.length > 0 ? `var(${variableAxes.map((a) => a.tag).join('+')})` : '',
    gsubFeatures.length > 0 ? gsubFeatures.slice(0, 4).join('/') : '',
  ].filter(Boolean);

  return {
    totalFilesScanned: valid.length,
    styleLabels,
    maxGlyphs,
    minGlyphs,
    gsubFeatures,
    alternateChars,
    alternateCount,
    ligatureCount,
    variableAxes,
    hasUpper,
    hasLower,
    hasDigits,
    hasPunctuation,
    accentedCount,
    familyName,
    promptBlock: lines.join('\n'),
    shortLabel: shortParts.join(' · '),
  };
}
