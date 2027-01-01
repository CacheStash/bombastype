import React, { useEffect, useState } from 'react';
import { Sparkles, Eye, EyeOff, ChevronDown, ChevronUp, Trash2, CheckCircle2, AlertCircle, Loader2 } from 'lucide-react';
import { inspectFontBinaries } from '../../utils/fontBinaryInspector';

interface GeminiSeoAssistantProps {
  fontName: string;
  tags: string;
  styleCount: number;
  styleNames?: string[];
  localFontFiles?: File[];
  existingFontFiles?: string[];
  previewSource: File | string | null;
  onApply: (result: { tagline?: string; description?: string; tags?: string }) => void;
}

const STORAGE_KEY = 'bombastype_gemini_api_key';
const STORAGE_MODEL = 'bombastype_gemini_model';
const STORAGE_PROMPT = 'bombastype_gemini_default_prompt_v3';
const DEFAULT_MODELS = [
  'gemini-2.5-flash',
  'gemini-2.5-flash-lite',
  'gemini-2.0-flash',
];

const DEFAULT_BASIC_PROMPT = [
  'You are a senior type foundry copywriter writing a structured, factual "About the family" description.',
  'Analyze BOTH the metadata below and the attached preview image carefully. Never invent features that are not visible or listed in Style / File Names or Notes.',
  'Follow this exact 5-part editorial structure using plain text with real line breaks (no HTML, no markdown # headings):',
  '',
  '1. Intro paragraph: Start directly with "{FontName} is a ..." describing the exact classification (serif/script/blackletter/display/etc.), visual character, inspiration, and surface feel.',
  '2. Family & styles paragraph: State the exact count and list the actual style/cut names (e.g. Regular, Bold, Outline, Shadow, Inline, Engraved, Variable) and explain briefly how they work standalone, paired, or stacked.',
  '3. Features & glyph paragraph: Mention only verified/visible OpenType features (stylistic alternates, ligatures, swashes, variable axes, ornaments) plus standard coverage when supported (uppercase, lowercase, numerals, punctuation, kerning, multilingual support).',
  '4. Bullet section: Write the heading "Where {FontName} shines:" followed by exactly 5 crisp bullet lines starting with "• " describing specific real-world applications (e.g. labels, packaging, signage, posters, branding, merch).',
  '5. Closing line: End with 1 short, concrete sentence summarizing the typeface character with "{FontName}".',
  '',
  'Rules:',
  '- Never misclassify a font (never call a sans a serif).',
  '- BANNED AI CLICHÉS: "elevate", "excels", "merges", "retro flair", "modern elegance", "packed with", "high-impact", "unleash", "timeless", "effortlessly", "delve", "tapestry", "game-changer", "perfect for", "ideal for".',
  '- Never mention third-party marketplaces, software brands, or competitors.',
].join('\n');

function cleanStyleFileName(raw: string): string {
  return raw
    .replace(/^ingest-[0-9a-f-]+-/i, '')
    .replace(/^\d{10,}-/, '')
    .replace(/\.(otf|ttf|woff2?)$/i, '')
    .replace(/_/g, ' ')
    .trim();
}

type ConnStatus = 'idle' | 'testing' | 'connected' | 'error';

async function sourceToBase64Jpeg(source: File | string | null): Promise<{ data: string; mimeType: string } | null> {
  if (!source) return null;
  try {
    let imgUrl = '';
    let revoke = false;
    if (source instanceof File) {
      imgUrl = URL.createObjectURL(source);
      revoke = true;
    } else {
      imgUrl = source.startsWith('http') ? source : `/api/images/${source}`;
    }

    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.crossOrigin = 'anonymous';
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Image load failed'));
      el.src = imgUrl;
    });

    const maxDim = 768;
    const scale = Math.min(1, maxDim / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
    const w = Math.max(1, Math.round((img.naturalWidth || 1) * scale));
    const h = Math.max(1, Math.round((img.naturalHeight || 1) * scale));

    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.fillStyle = '#ececee';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);

    if (revoke) URL.revokeObjectURL(imgUrl);

    const dataUrl = canvas.toDataURL('image/jpeg', 0.78);
    const commaIdx = dataUrl.indexOf(',');
    if (commaIdx === -1) return null;
    return { data: dataUrl.slice(commaIdx + 1), mimeType: 'image/jpeg' };
  } catch {
    return null;
  }
}

export const GeminiSeoAssistant: React.FC<GeminiSeoAssistantProps> = ({
  fontName,
  tags,
  styleCount,
  styleNames = [],
  localFontFiles = [],
  existingFontFiles = [],
  previewSource,
  onApply,
}) => {
  const [open, setOpen] = useState(false);
  const [apiKey, setApiKey] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [model, setModel] = useState(DEFAULT_MODELS[0]);
  const [availableModels, setAvailableModels] = useState<string[]>(DEFAULT_MODELS);
  const [status, setStatus] = useState<ConnStatus>('idle');
  const [statusMsg, setStatusMsg] = useState('Not connected');
  const [generating, setGenerating] = useState(false);
  const [genMsg, setGenMsg] = useState<string | null>(null);
  const [extraNotes, setExtraNotes] = useState('');
  const [basePrompt, setBasePrompt] = useState(() => {
    try {
      return localStorage.getItem(STORAGE_PROMPT) || DEFAULT_BASIC_PROMPT;
    } catch {
      return DEFAULT_BASIC_PROMPT;
    }
  });

  const runConnectionTest = async (keyToTest: string, savedModel?: string) => {
    const trimmed = keyToTest.trim();
    if (!trimmed) {
      setStatus('error');
      setStatusMsg('API key is empty.');
      return;
    }

    setStatus('testing');
    setStatusMsg('Testing connection...');
    try {
      const resp = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models?pageSize=100&key=${encodeURIComponent(trimmed)}`
      );
      const data = await resp.json().catch(() => null);
      if (!resp.ok) {
        const msg = data?.error?.message || `HTTP ${resp.status}`;
        setStatus('error');
        setStatusMsg(msg.slice(0, 140));
        return;
      }

      const rawModels: Array<{ name?: string }> = Array.isArray(data?.models) ? data.models : [];
      const flashList = rawModels
        .map((m) => (m.name || '').replace(/^models\//, ''))
        .filter((n) => n.includes('gemini') && n.includes('flash') && !n.includes('tts') && !n.includes('image'));

      const mergedModels = flashList.length > 0 ? flashList : DEFAULT_MODELS;
      setAvailableModels(mergedModels);

      const preferred = savedModel || model;
      const nextModel = mergedModels.includes(preferred) ? preferred : mergedModels[0];
      setModel(nextModel);

      try {
        localStorage.setItem(STORAGE_KEY, trimmed);
        localStorage.setItem(STORAGE_MODEL, nextModel);
      } catch {
        // ignore storage errors
      }

      setStatus('connected');
      setStatusMsg(`Connected · ${rawModels.length} models`);
    } catch (err: any) {
      setStatus('error');
      setStatusMsg(err?.message || 'Network error');
    }
  };

  useEffect(() => {
    try {
      const savedKey = localStorage.getItem(STORAGE_KEY) || '';
      const savedModel = localStorage.getItem(STORAGE_MODEL) || DEFAULT_MODELS[0];
      setApiKey(savedKey);
      setModel(savedModel);
      if (savedKey.trim()) {
        // Auto-check cached key silently (zero-token GET /models) so admin never has to re-enter or re-test
        void runConnectionTest(savedKey, savedModel);
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  const handleApiKeyChange = (val: string) => {
    setApiKey(val);
    try {
      if (val.trim()) {
        localStorage.setItem(STORAGE_KEY, val.trim());
      } else {
        localStorage.removeItem(STORAGE_KEY);
      }
    } catch {
      // ignore
    }
  };

  const testAndSaveKey = async () => {
    await runConnectionTest(apiKey, model);
  };

  const clearKey = () => {
    setApiKey('');
    setStatus('idle');
    setStatusMsg('Not connected');
    setGenMsg(null);
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      // ignore
    }
  };

  const handleModelChange = (val: string) => {
    setModel(val);
    try {
      localStorage.setItem(STORAGE_MODEL, val);
    } catch {
      // ignore
    }
  };

  const handleGenerate = async () => {
    const trimmed = apiKey.trim();
    if (!trimmed) {
      setOpen(true);
      setStatus('error');
      setStatusMsg('Save an API key first.');
      return;
    }
    if (!fontName.trim()) {
      setGenMsg('Enter Font Name first.');
      return;
    }

    setGenerating(true);
    setGenMsg('Inspecting .otf/.ttf binaries & preview image...');
    try {
      const [imgPart, binarySpecs] = await Promise.all([
        sourceToBase64Jpeg(previewSource),
        inspectFontBinaries(localFontFiles, existingFontFiles),
      ]);
      const cleanedStyles = Array.from(
        new Set(styleNames.map(cleanStyleFileName).filter(Boolean))
      ).slice(0, 24);
      const prompt = [
        basePrompt.trim() || DEFAULT_BASIC_PROMPT,
        '',
        '=== FONT METADATA ===',
        `Font Name: ${fontName.trim()}`,
        `Style File Count: ${Math.max(1, styleCount)}`,
        cleanedStyles.length > 0 ? `Style / File Names: ${cleanedStyles.join(', ')}` : '',
        tags.trim() ? `Existing Tags: ${tags.trim()}` : '',
        extraNotes.trim() ? `Designer Notes / Real Features: ${extraNotes.trim()}` : '',
        imgPart ? 'Preview Image: ATTACHED — read visible headline text, style badges, alternates, and letterform construction closely.' : 'Preview Image: Not available.',
        binarySpecs ? `\n${binarySpecs.promptBlock}` : '',
        '',
        '=== OUTPUT FORMAT ===',
        'Return strict JSON: {"seo_tagline": "...", "description": "...", "tags": ["...", "..."]}',
        '- seo_tagline: 40 to 65 characters MAX, natural English, describing classification + primary use (e.g. "Victorian Layered Display Font for Labels & Posters"). Do NOT repeat the font name in seo_tagline. No quotes or emojis.',
        `- description: exact 5-part structured foundry copy starting with "${fontName.trim()} is ..." with "\\n\\n" between paragraphs, a "Where ${fontName.trim()} shines:" line, 5 "• " bullet lines separated by "\\n", and 1 short closing sentence.`,
        '- tags: array of 7 to 10 short English SEO tags (1-2 words each, Title Case). No hashtags, no font name.',
      ]
        .filter(Boolean)
        .join('\n');

      const parts: Array<Record<string, any>> = [{ text: prompt }];
      if (imgPart) {
        parts.push({ inline_data: { mime_type: imgPart.mimeType, data: imgPart.data } });
      }

      const callGemini = async (includeThinkingZero: boolean) => {
        const generationConfig: Record<string, any> = {
          temperature: 0.4,
          maxOutputTokens: 900,
          responseMimeType: 'application/json',
        };
        if (includeThinkingZero) {
          generationConfig.thinkingConfig = { thinkingBudget: 0 };
        }
        const r = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(trimmed)}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              contents: [{ parts }],
              generationConfig,
            }),
          }
        );
        const data = await r.json().catch(() => null);
        return { r, data };
      };

      let { r: resp, data: json } = await callGemini(true);
      if (!resp.ok && resp.status === 400 && /thinking/i.test(String(json?.error?.message || ''))) {
        ({ r: resp, data: json } = await callGemini(false));
      }
      if (!resp.ok) {
        const msg = json?.error?.message || `HTTP ${resp.status}`;
        setStatus('error');
        setStatusMsg(msg.slice(0, 120));
        setGenMsg(`Failed: ${msg.slice(0, 120)}`);
        return;
      }

      const textOut = json?.candidates?.[0]?.content?.parts?.[0]?.text || '';
      const cleaned = textOut.replace(/^```json\s*/i, '').replace(/```\s*$/i, '').trim();
      const parsed = JSON.parse(cleaned);
      const tagline = typeof parsed?.seo_tagline === 'string' ? parsed.seo_tagline.trim().slice(0, 70) : '';
      const description = typeof parsed?.description === 'string' ? parsed.description.trim() : '';
      const rawTags = Array.isArray(parsed?.tags)
        ? parsed.tags.map((t: any) => String(t || '').trim()).filter(Boolean)
        : (typeof parsed?.tags === 'string' ? parsed.tags.split(',').map((t: string) => t.trim()).filter(Boolean) : []);
      const tagsStr = Array.from(new Set(rawTags)).slice(0, 12).join(', ');

      if (!tagline && !description && !tagsStr) {
        setGenMsg('Empty response. Try again.');
        return;
      }

      onApply({
        tagline: tagline || undefined,
        description: description || undefined,
        tags: tagsStr || undefined,
      });
      setStatus('connected');
      const partsSummary = [
        binarySpecs ? `binary (${binarySpecs.shortLabel})` : '',
        imgPart ? 'preview image' : '',
      ].filter(Boolean).join(' + ') || 'metadata';
      setGenMsg(`Generated from ${partsSummary}.`);
    } catch (err: any) {
      setGenMsg(`Error: ${err?.message || 'Generation failed'}`);
    } finally {
      setGenerating(false);
    }
  };

  const hasSavedKey = apiKey.trim().length > 0;
  const dotColor =
    status === 'connected'
      ? 'bg-emerald-600'
      : status === 'error'
        ? 'bg-red-600'
        : hasSavedKey
          ? 'bg-amber-600'
          : 'bg-neutral-400';

  return (
    <div className="border border-vintage-ink/20 bg-vintage-paper/60">
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="flex items-center gap-2 text-left text-[10px] font-bold uppercase tracking-[0.2em] text-vintage-ink cursor-pointer"
        >
          <Sparkles size={13} className="text-vintage-accent" />
          <span>Optional AI SEO Assistant</span>
          <span className="inline-flex items-center gap-1.5 ml-1 px-2 py-0.5 border border-vintage-ink/20 text-[9px] font-mono normal-case tracking-normal text-vintage-ink/70">
            <span className={`w-1.5 h-1.5 rounded-full ${dotColor}`} />
            {status === 'connected' ? 'Connected' : status === 'error' ? 'Error' : hasSavedKey ? 'Key Saved' : 'Not Connected'}
          </span>
          {open ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
        </button>

        <button
          type="button"
          onClick={handleGenerate}
          disabled={generating}
          className="px-3 py-1.5 bg-vintage-ink text-vintage-paper hover:bg-vintage-accent hover:text-white disabled:opacity-50 text-[10px] font-bold uppercase tracking-wider inline-flex items-center gap-1.5 transition-colors cursor-pointer"
        >
          {generating ? <Loader2 size={12} className="animate-spin" /> : <Sparkles size={12} />}
          {generating ? 'Generating...' : 'Auto Tagline, Tags & Desc'}
        </button>
      </div>

      {genMsg && (
        <div className="px-4 pb-2 text-[10px] font-mono text-vintage-ink/70">
          {genMsg}
        </div>
      )}

      {open && (
        <div className="border-t border-vintage-ink/15 p-4 space-y-3 bg-white/40">
          <p className="text-[11px] font-serif italic text-vintage-ink/65 leading-snug">
            Stored only in this browser&apos;s localStorage — never uploaded to the database. Zero-token test via model list endpoint.
          </p>

          <div className="flex flex-col sm:flex-row gap-2">
            <div className="relative flex-1">
              <input
                type={showKey ? 'text' : 'password'}
                value={apiKey}
                onChange={(e) => handleApiKeyChange(e.target.value)}
                placeholder="Paste free Gemini API key..."
                className="w-full border border-vintage-ink/20 bg-white/80 px-3 py-2 pr-9 text-xs font-mono outline-none focus:border-vintage-ink"
              />
              <button
                type="button"
                onClick={() => setShowKey((s) => !s)}
                aria-label={showKey ? 'Hide API key' : 'Show API key'}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-vintage-ink/50 hover:text-vintage-ink cursor-pointer"
              >
                {showKey ? <EyeOff size={13} /> : <Eye size={13} />}
              </button>
            </div>

            <button
              type="button"
              onClick={testAndSaveKey}
              disabled={status === 'testing'}
              className="px-3 py-2 border border-vintage-ink bg-transparent text-vintage-ink hover:bg-vintage-ink hover:text-vintage-paper disabled:opacity-50 text-[10px] font-bold uppercase tracking-wider cursor-pointer transition-colors"
            >
              {status === 'testing' ? 'Testing...' : 'Save & Test'}
            </button>

            {hasSavedKey && (
              <button
                type="button"
                onClick={clearKey}
                aria-label="Clear saved API key"
                className="px-2.5 py-2 border border-vintage-ink/20 text-vintage-ink/50 hover:border-red-600 hover:text-red-600 cursor-pointer transition-colors"
              >
                <Trash2 size={13} />
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] font-mono">
            <div className="flex items-center gap-1.5 text-vintage-ink/75">
              {status === 'connected' ? (
                <CheckCircle2 size={12} className="text-emerald-600" />
              ) : status === 'error' ? (
                <AlertCircle size={12} className="text-red-600" />
              ) : null}
              <span>{statusMsg}</span>
            </div>

            <label className="flex items-center gap-1.5 text-vintage-ink/60">
              <span>Model:</span>
              <select
                value={model}
                onChange={(e) => handleModelChange(e.target.value)}
                className="border border-vintage-ink/20 bg-white/80 text-vintage-ink px-2 py-1 text-[10px] font-mono outline-none focus:border-vintage-ink"
              >
                {availableModels.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="pt-2 border-t border-vintage-ink/15 space-y-2">
            <label className="block space-y-1">
              <span className="text-[10px] font-mono uppercase tracking-wider text-vintage-ink/60">
                Optional Font Notes / Real Features (for this font)
              </span>
              <input
                type="text"
                value={extraNotes}
                onChange={(e) => setExtraNotes(e.target.value)}
                placeholder="e.g. Layered cuts, stylistic alternates, ornaments, multilingual..."
                className="w-full border border-vintage-ink/20 bg-white/80 text-vintage-ink px-3 py-1.5 text-xs font-mono outline-none focus:border-vintage-ink"
              />
            </label>

            <div className="space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-mono uppercase tracking-wider text-vintage-ink/60">
                  Basic Default Prompt (saved in browser)
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setBasePrompt(DEFAULT_BASIC_PROMPT);
                    try { localStorage.removeItem(STORAGE_PROMPT); } catch {}
                  }}
                  className="text-[10px] font-mono uppercase tracking-wider text-vintage-accent hover:underline cursor-pointer"
                >
                  Reset Default
                </button>
              </div>
              <textarea
                rows={5}
                value={basePrompt}
                onChange={(e) => {
                  const val = e.target.value;
                  setBasePrompt(val);
                  try { localStorage.setItem(STORAGE_PROMPT, val); } catch {}
                }}
                className="w-full border border-vintage-ink/20 bg-white/80 text-vintage-ink px-3 py-2 text-[11px] font-mono leading-relaxed outline-none focus:border-vintage-ink resize-y"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
