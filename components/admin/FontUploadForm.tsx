import React, { useState, useReducer, useEffect } from 'react';
import { Plus, Loader2, Eye, EyeOff, ChevronUp, ChevronDown, Trash2, GripVertical } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { uploadMachineReducer, initialUploadMachineState } from '../../lib/machines/uploadMachine';
import { loadProtectedFontFace, appendMetricProjectionParam, projectGlyphChar } from '../../utils/secureFontLoader';
import { GeminiSeoAssistant } from './GeminiSeoAssistant';

interface UploadResponse {
  success: boolean;
  fileName: string;
  url: string;
  error?: string;
}

const FontUploadForm = ({ initialData, onSuccess }: { initialData?: any, onSuccess?: () => void }) => {
  // 1. State Dasar Font
  const [fontName, setFontName] = useState(initialData?.name || '');
  const FONT_TAGS_LIBRARY = [
    // 1. Klasifikasi Utama & Teknis
    "Blackletter", "Calligraphy", "Dingbats", "Display", "Experimental", "Fraktur", "Handwritten",
    "Layered", "Monospace", "OpenType Features", "Pixel", "Rough", "Rustic", "Sans Serif", "Script",
    "Serif", "Signature", "Slab Serif", "Stencil", "Text", "Variable Font",

    // 2. Sub-Klasifikasi Serif & Sans
    "Didone", "Didot", "Garalde", "Geometric Sans", "Glyphic", "Grotesk", "Grotesque", "Humanist Sans",
    "Humanist Serif", "Modern Serif", "Neo-Grotesque", "Old Style", "Rustic Serif", "Square Sans",
    "Transitional", "Tuscan", "Wedge Serif",

    // 3. Sistem Layered, Chromatic & 3D
    "Bevel", "Chromatic", "Color Font", "Drop Shadow", "Embossed", "Extrude", "Fill Layer", "Gradient",
    "Hatch", "Inline", "Layered System", "Multilayer", "Offset", "Ornamental Layer", "Outline", "Ribbon",
    "Shadow", "Staggered", "Volume",

    // 4. Era, Historis & Vintage Heritage
    "1800s", "1900s", "1920s", "1930s", "1950s", "1960s", "1970s", "1980s", "1990s", "50s", "60s",
    "70s", "80s", "90s", "Americana", "Antique", "Art Deco", "Art Nouveau", "Baroque", "Bauhaus",
    "Circus", "Colonial", "Cyberpunk", "Early American", "Edwardian", "Futuristic", "Gilded Age",
    "Industrial", "Medieval", "Mid-Century", "Mid-Century Modern", "Nostalgic", "Old West", "Psychedelic",
    "Renaissance", "Retro", "Steampunk", "Victorian", "Vintage", "Western", "Wild West", "Y2K",

    // 5. Karakteristik Fisik, Geometri & Outline
    "Clean", "Condensed", "Distressed", "Expanded", "Extra Bold", "Heavy", "High Contrast", "Inktraps",
    "Light", "Low Contrast", "Medium", "Narrow", "Oblique", "Pencil Stroke", "Reverse Contrast", "Ribbon Cut",
    "Rounded", "Rough Edges", "Semi Bold", "Sharp", "Soft Edges", "Spurred", "Stamp Effect", "Swash",
    "Tall", "Textured", "Thin", "Tight Kerning", "Wide",

    // 6. Tema Khusus & Vibe (Horror, Halloween, Holiday, Holiday Festive)
    "Christmas", "Creepy", "Dark", "Decorative", "Festive", "Gothic", "Grunge", "Halloween", "Holiday",
    "Horror", "Macabre", "Old English", "Ornament", "Ornamental", "Scary", "Seasonal", "Spooky", "Winter",
    "Witchy", "Zombie",

    // 7. Penggunaan, Vibe & Mood Industri
    "Acid", "Advertising", "Apparel", "Archival", "Authoritative", "Badges", "Beer Label", "Beverage",
    "Bold Header", "Book Cover", "Bootleg", "Branding", "Brutalism", "Cafe Menu", "Casual", "Chicano",
    "Chiseled", "Classic", "Coffee Shop", "Commercial", "Corporate", "Craft", "Cyber", "Editorial",
    "Elegant", "Emblem", "Esoteric", "Exclusive", "Fairground", "Fashion", "Film Poster",
    "Hardcore", "Header", "Heritage", "Hero Title", "High End", "Label Design", "Letterpress",
    "Logotype", "Luxury", "Magazine", "Masculine", "Minimalist", "Monogram", "Motorcycle", "Music Poster",
    "Mystical", "Neoclassical", "Packaging", "Period Piece", "Playful", "Postage Stamp", "Poster",
    "Premium", "Prohibition", "Pub Sign", "Saloon", "Signage", "Sign Painting", "Streetwear", "Subcultural",
    "Tattoo", "Theater", "Tiki", "Timeless", "Title", "Typography", "Urban", "Whiskey Label", "Woodcut", "Wood Type"
  ].sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }));

  // Curated Theme Preset Bundles for 1-Click Fast Tagging
  const THEME_TAG_PRESETS = [
    {
      name: "Horror / Halloween",
      key: "horror",
      tags: ["Horror", "Halloween", "Creepy", "Scary", "Spooky", "Display", "Grunge", "Dark"]
    },
    {
      name: "Vintage / Victorian",
      key: "vintage",
      tags: ["Vintage", "Victorian", "Ornament", "Retro", "Classic", "Display", "Serif", "Heritage"]
    },
    {
      name: "Holiday / Festive",
      key: "holiday",
      tags: ["Holiday", "Christmas", "Festive", "Winter", "Celebration", "Decorative", "Seasonal"]
    },
    {
      name: "Blackletter / Gothic",
      key: "blackletter",
      tags: ["Blackletter", "Gothic", "Medieval", "Fraktur", "Tattoo", "Calligraphy", "Old English"]
    },
    {
      name: "Western / Saloon",
      key: "western",
      tags: ["Western", "Cowboy", "Saloon", "Rustic", "Wood Type", "Slab Serif", "Whiskey Label"]
    },
    {
      name: "Signage / Lettering",
      key: "signage",
      tags: ["Signage", "Sign Painting", "Hand Lettering", "Bold", "Headline", "Logotype", "Poster"]
    },
    {
      name: "Modern / Minimalist",
      key: "modern",
      tags: ["Modern", "Minimalist", "Clean", "Geometric", "Branding", "Editorial", "Sans Serif"]
    },
    {
      name: "Script / Signature",
      key: "script",
      tags: ["Script", "Calligraphy", "Handwritten", "Signature", "Cursive", "Elegant", "Flowing"]
    },
    {
      name: "Cyber / Y2K",
      key: "cyber",
      tags: ["Futuristic", "Cyberpunk", "Techno", "Y2K", "Sci-Fi", "Hi-Tech", "Bold"]
    }
  ];

  const [description, setDescription] = useState(initialData?.description || '');
  const [seoTagline, setSeoTagline] = useState<string>(initialData?.metadata?.seo_tagline || '');
  const [tags, setTags] = useState(initialData?.tags?.join(', ') || ''); 
  
  // 2. Matriks Harga EULA
  const [licensePrices, setLicensePrices] = useState(initialData?.license_prices || {
    desktop: { solo: 0, team: 0, studio: 0, enterprise: 0 },
    logo_branding: { personal: 0, solo: 0, team: 0, studio: 0, enterprise: 0 },
    social_web: { small_50k: 0, medium_500k: 0, large_5m: 0, enterprise_unlimited: 0 },
    app: { solo: 0, team: 0, studio: 0, enterprise: 0 },
    broadcast: { solo: 0, team: 0, studio: 0, enterprise: 0 },
    server: { solo: 0, team: 0, studio: 0, enterprise: 0 },
    corporate_full_suite: 0
  });

  const [price, setPrice] = useState(initialData?.price?.toString() || ''); 

  // 3. File & Preview State
  const [fontFiles, setFontFiles] = useState<File[]>([]);
  const [trialFiles, setTrialFiles] = useState<File[]>([]);
  const [previewImages, setPreviewImages] = useState<File[]>([]);

  const currentTagQuery = tags.split(',').pop()?.trimStart() || '';
  
  const activeSuggestion = currentTagQuery.length >= 1
    ? FONT_TAGS_LIBRARY.find(tag => tag.toLowerCase().startsWith(currentTagQuery.toLowerCase())) || ''
    : '';

  // Bagian sisa karakter yang ditampilkan sebagai teks bayangan (ghost suffix)
  const ghostSuffix = (activeSuggestion && activeSuggestion.toLowerCase().startsWith(currentTagQuery.toLowerCase()))
    ? activeSuggestion.slice(currentTagQuery.length)
    : '';

  // Up to 6 interactive matching tag pills for the currently typed tag
  const matchingSuggestions = currentTagQuery.length >= 1
    ? FONT_TAGS_LIBRARY.filter(tag => tag.toLowerCase().includes(currentTagQuery.toLowerCase())).slice(0, 6)
    : [];

  const activeTagList: string[] = String(tags || '')
    .split(',')
    .map((t: string) => t.trim())
    .filter(Boolean);

  const handleTagKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if ((e.key === 'Tab' || e.key === 'Enter') && activeSuggestion) {
      e.preventDefault();
      const parts = tags.split(',');
      parts[parts.length - 1] = (parts[parts.length - 1].startsWith(' ') ? ' ' : '') + activeSuggestion;
      setTags(parts.join(',') + ', ');
    }
  };

  const handleApplyThemePreset = (presetTags: string[]) => {
    const existingLower = new Set(activeTagList.map(t => t.toLowerCase()));
    const toAdd = presetTags.filter(t => !existingLower.has(t.toLowerCase()));
    if (toAdd.length > 0) {
      const merged = [...activeTagList, ...toAdd];
      setTags(merged.join(', ') + ', ');
    }
  };

  const handleRemoveTag = (tagToRemove: string) => {
    const updated = activeTagList.filter(t => t.toLowerCase() !== tagToRemove.toLowerCase());
    setTags(updated.length > 0 ? updated.join(', ') + ', ' : '');
  };

  const handleAddSingleTag = (tagToAdd: string) => {
    const existingLower = new Set(activeTagList.map(t => t.toLowerCase()));
    if (!existingLower.has(tagToAdd.toLowerCase())) {
      setTags([...activeTagList, tagToAdd].join(', ') + ', ');
    }
  };

  const [existingFontFiles, setExistingFontFiles] = useState<string[]>(initialData?.font_files || []);
  const [existingPreviewImages, setExistingPreviewImages] = useState<string[]>(initialData?.preview_images || []);
  const [existingTrialFiles, setExistingTrialFiles] = useState<string[]>(() => {
    if (Array.isArray(initialData?.metadata?.trial_files) && initialData.metadata.trial_files.length > 0) {
      return initialData.metadata.trial_files.filter(Boolean);
    }
    return initialData?.trial_file_url ? [initialData.trial_file_url] : [];
  });
  const [trialDriveZipInput, setTrialDriveZipInput] = useState<string>(initialData?.metadata?.trial_drive_zip_id || '');
  const [isDraft, setIsDraft] = useState<boolean>(Boolean(initialData?.metadata?.is_draft));

  const extractDriveFileId = (raw: string): string => {
    const v = String(raw || '').trim();
    if (!v) return '';
    const fileMatch = v.match(/\/file\/d\/([a-zA-Z0-9_-]{20,60})/);
    if (fileMatch) return fileMatch[1];
    const idParam = v.match(/[?&]id=([a-zA-Z0-9_-]{20,60})/);
    if (idParam) return idParam[1];
    if (/^[a-zA-Z0-9_-]{20,60}$/.test(v)) return v;
    return '';
  };
  const extractedTrialDriveZipId = extractDriveFileId(trialDriveZipInput);
  const previewSlug = String(fontName || '').toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

  // --- DETERMINISTIC STATE MACHINE ---
  const [uploadMachine, dispatchUpload] = useReducer(uploadMachineReducer, initialUploadMachineState);
  const isUploading = uploadMachine.phase === 'uploading_r2' || uploadMachine.phase === 'saving_database';
  const isSearchingDrive = uploadMachine.phase === 'searching_drive';

  const [driveResults, setDriveResults] = useState<{images: any[], fonts: any[], trial: any[]} | null>(null);
  const [previewCacheBust, setPreviewCacheBust] = useState<number>(() =>
    Number(initialData?.metadata?.preview_version) || 0
  );
  const [driveSyncStatus, setDriveSyncStatus] = useState<string | null>(null);

  const isDriveFileId = (val: string) =>
    /^[a-zA-Z0-9_-]{25,45}$/.test(String(val || '')) && !String(val || '').includes('.');
  const [primaryFontIndex, setPrimaryFontIndex] = useState<number>(initialData?.metadata?.primary_font_index || 0);
  const [isLayered, setIsLayered] = useState<boolean>(initialData?.metadata?.is_layered || false);
  const [layerFontIndices, setLayerFontIndices] = useState<number[]>(
    initialData?.metadata?.layer_font_indices || []
  );
  const [defaultLayerStack, setDefaultLayerStack] = useState<Array<{ fontIndex: number; color: string; visible: boolean }>>(
    Array.isArray(initialData?.metadata?.layered_config?.layers)
      ? initialData.metadata.layered_config.layers.map((l: any) => ({
          fontIndex: typeof l.fontIndex === 'number' ? l.fontIndex : 0,
          color: l.color || '#2B2621',
          visible: l.visible !== false,
        }))
      : []
  );
  const [previewSampleText, setPreviewSampleText] = useState<string>(initialData?.name || 'Briswood');
  const [previewFontsReady, setPreviewFontsReady] = useState<Record<number, boolean>>({});
  const [draggedImgIndex, setDraggedImgIndex] = useState<number | null>(null);
  const [draggedStackIndex, setDraggedStackIndex] = useState<number | null>(null);
  const [singleStylePrices, setSingleStylePrices] = useState<Record<string, string>>(() => {
    const raw = initialData?.metadata?.single_style_prices;
    if (!raw || typeof raw !== 'object') return {};
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(raw)) {
      if (v !== null && v !== undefined && String(v).trim() !== '') out[k] = String(v);
    }
    return out;
  });

  // Load existing font files untuk live stacking preview di Admin (sinkron 1:1 dengan TypeTester)
  useEffect(() => {
    if (!isLayered || existingFontFiles.length < 2) return;
    let cancelled = false;
    existingFontFiles.forEach((rawFile, idx) => {
      const fam = `BTAdminStackPrev_${idx}`;
      const baseUrl = rawFile.startsWith('http') || rawFile.startsWith('/')
        ? rawFile
        : `/api/fonts/${rawFile}`;
      const url = appendMetricProjectionParam(baseUrl, rawFile);
      loadProtectedFontFace(fam, url)
        .then(() => {
          if (!cancelled) setPreviewFontsReady((prev) => ({ ...prev, [idx]: true }));
        })
        .catch(() => {});
    });
    return () => {
      cancelled = true;
    };
  }, [isLayered, existingFontFiles]);

  // Drag and drop reordering untuk Preview Images
  const deleteFromR2 = async (fileName: string): Promise<boolean> => {
    if (!fileName || (/^[a-zA-Z0-9_-]{25,}$/.test(fileName) && !fileName.includes('.'))) return true;

    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) {
        alert("Sesi admin habis, silakan login ulang sebelum menghapus file font.");
        return false;
      }
      const res = await fetch(`/api/admin/delete/${encodeURIComponent(fileName)}`, {
        method: 'DELETE',
        headers: {
          'Authorization': `Bearer ${session.access_token}`
        }
      });
      if (!res.ok) {
        const errBody = await res.json().catch(() => ({} as any));
        alert(errBody?.error || `Gagal menghapus file dari R2 (HTTP ${res.status}).`);
        return false;
      }
      return true;
    } catch (err: any) {
      console.error("Gagal menghapus file dari R2:", err);
      alert("Gagal menghapus file dari R2: " + (err?.message || "Unknown error"));
      return false;
    }
  };

  // Drag and drop reordering untuk Preview Images
  const handleDragStart = (index: number) => setDraggedImgIndex(index);
  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
  };

  const handleDrop = (index: number) => {
    if (draggedImgIndex === null) return;
    const newArray = [...existingPreviewImages];
    const draggedItem = newArray[draggedImgIndex];
    newArray.splice(draggedImgIndex, 1);
    newArray.splice(index, 0, draggedItem);
    setExistingPreviewImages(newArray);
    setDraggedImgIndex(null);
  };

  const handleSelectAllDrive = (type: 'fonts' | 'previews') => {
    if (!driveResults) return;
    if (type === 'fonts') {
      const unselected = driveResults.fonts.filter(f => !existingFontFiles.includes(f.id));
      setExistingFontFiles(prev => [...prev, ...unselected.map(f => f.id)]);
    } else {
      const unselected = driveResults.images.filter(img => !existingPreviewImages.includes(img.id));
      if (existingPreviewImages.length + previewImages.length + unselected.length > 20) return alert("Maksimal 20 gambar!");
      setExistingPreviewImages(prev => [...prev, ...unselected.map(img => img.id)]);
    }
  };

  const fetchFromDrive = async () => {
    if (!fontName) return alert("Isi nama font dulu!");
    dispatchUpload({ type: 'START_DRIVE_SEARCH' });
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const res = await fetch(`/api/admin/drive-search?q=${encodeURIComponent(fontName)}`, {
        headers: { 'Authorization': `Bearer ${session?.access_token}` }
      });
      const data = (await res.json()) as { images: any[]; fonts: any[]; trial: any[]; error?: string };
      
      if (data.error) {
        alert("Drive Error: " + data.error);
        setDriveResults({ images: [], fonts: [], trial: [] });
      } else {
        // Natural alphanumeric sort untuk menjaga urutan 1, 2, 3... 10
        const sortedImages = (data.images || []).sort((a, b) => 
          (a.name || '').localeCompare(b.name || '', undefined, { numeric: true, sensitivity: 'base' })
        );
        const sortedFonts = (data.fonts || []).sort((a, b) => 
          (a.name || '').localeCompare(b.name || '', undefined, { numeric: true, sensitivity: 'base' })
        );
        const sortedTrial = (data.trial || []).sort((a, b) => 
          (a.name || '').localeCompare(b.name || '', undefined, { numeric: true, sensitivity: 'base' })
        );

        setDriveResults({
          images: sortedImages,
          fonts: sortedFonts,
          trial: sortedTrial
        });

        // Auto-sync preview images from Drive to existing font + purge Cloudflare edge cache
        if (initialData?.id && sortedImages.length > 0) {
          const syncedDriveIds = sortedImages.map((img) => img.id).filter(Boolean);
          const prevDriveIds = existingPreviewImages.filter((id) => isDriveFileId(id));
          const r2Previews = existingPreviewImages.filter((id) => !isDriveFileId(id));
          const nextPreviews = [...syncedDriveIds, ...r2Previews].slice(0, 20);
          const idsChanged =
            nextPreviews.length !== existingPreviewImages.length ||
            nextPreviews.some((id, idx) => id !== existingPreviewImages[idx]);

          const nextVersion = Date.now();
          setExistingPreviewImages(nextPreviews);
          setPreviewCacheBust(nextVersion);

          const nextMetadata = {
            ...(initialData.metadata || {}),
            preview_version: nextVersion,
          };

          const { error: syncDbErr } = await supabase
            .from('fonts')
            .update({ preview_images: nextPreviews, metadata: nextMetadata })
            .eq('id', initialData.id)
            .select('id');

          let cachePurgedCount = 0;
          try {
            const purgeTargets = Array.from(new Set([...syncedDriveIds, ...prevDriveIds]));
            const purgeRes = await fetch('/api/admin/purge-image-cache', {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${session?.access_token}`
              },
              body: JSON.stringify({ ids: purgeTargets })
            });
            if (purgeRes.ok) {
              const purgeData = (await purgeRes.json()) as { purged?: number };
              cachePurgedCount = purgeData.purged || 0;
            }
          } catch (_) {}

          if (syncDbErr) {
            setDriveSyncStatus(`Synced ${syncedDriveIds.length} preview(s) from Drive locally — click Update to save (${syncDbErr.message}).`);
          } else {
            const changeLabel = idsChanged ? 'font previews updated' : 'previews refreshed';
            setDriveSyncStatus(`Synced ${syncedDriveIds.length} preview(s) from Drive · ${changeLabel} · ${cachePurgedCount} edge cache entry purged.`);
          }
        } else if (sortedImages.length === 0) {
          setDriveSyncStatus('No preview images found in Drive for this font name. Existing previews kept.');
        } else {
          setDriveSyncStatus(`Found ${sortedImages.length} preview(s) in Drive. Click Select All to attach.`);
        }
      }
    } catch (err) { 
      alert("Gagal koneksi ke Worker"); 
    } finally { 
      dispatchUpload({ type: 'DRIVE_SEARCH_DONE' }); 
    }
  };

  React.useEffect(() => {
    if (initialData) {
      setFontName(initialData.name || '');
      setDescription(initialData.description || '');
      setSeoTagline(initialData?.metadata?.seo_tagline || '');
      setPrice(initialData.price?.toString() || '');
      setLicensePrices(initialData.license_prices || licensePrices);
      setTags(initialData.tags?.join(', ') || '');
      setExistingFontFiles(initialData.font_files || []);
      setExistingPreviewImages(initialData.preview_images || []);
      setPreviewCacheBust(Number(initialData?.metadata?.preview_version) || 0);
      setExistingTrialFiles(
        Array.isArray(initialData?.metadata?.trial_files) && initialData.metadata.trial_files.length > 0
          ? initialData.metadata.trial_files.filter(Boolean)
          : (initialData.trial_file_url ? [initialData.trial_file_url] : [])
      );
      setTrialFiles([]);
      setTrialDriveZipInput(initialData?.metadata?.trial_drive_zip_id || '');
      setIsDraft(Boolean(initialData?.metadata?.is_draft));
      setPrimaryFontIndex(initialData?.metadata?.primary_font_index || 0);
      setIsLayered(initialData?.metadata?.is_layered || false);
      setLayerFontIndices(
        initialData?.metadata?.layer_font_indices || 
        (initialData?.font_files ? initialData.font_files.map((_: any, i: number) => i) : [])
      );
    }
  }, [initialData]);

  const removeExistingFont = async (index: number) => {
    const fileToRemove = existingFontFiles[index];
    if (!fileToRemove) return;

    const deleted = await deleteFromR2(fileToRemove);
    if (!deleted) return;

    const nextFiles = existingFontFiles.filter((_, i) => i !== index);
    if (initialData?.id) {
      const { data: updatedRows, error: dbError } = await supabase
        .from('fonts')
        .update({ font_files: nextFiles })
        .eq('id', initialData.id)
        .select('id');
      if (dbError || !updatedRows || updatedRows.length === 0) {
        alert("File terhapus dari R2, tetapi gagal memperbarui database Supabase: " + (dbError?.message || "0 baris terpengaruh."));
      }
    }
    setExistingFontFiles(nextFiles);
  };

  const toggleLayerIndex = (idx: number) => {
    setLayerFontIndices(prev => {
      if (prev.includes(idx)) {
        return prev.filter(i => i !== idx);
      } else {
        return [...prev, idx].sort((a, b) => a - b);
      }
    });
  };

  const removeExistingPreview = (index: number) => {
    setExistingPreviewImages(prev => prev.filter((_, i) => i !== index));
  };
 
  const handleDropFiles = (e: React.DragEvent, type: 'fonts' | 'previews') => {
    e.preventDefault();
    e.stopPropagation();
    const files = Array.from(e.dataTransfer.files);
    
    if (type === 'fonts') {
      const filtered = files.filter(f => f.name.endsWith('.ttf') || f.name.endsWith('.otf') || f.name.endsWith('.woff2'));
      setFontFiles(prev => [...prev, ...filtered]);
    } else {
      const filtered = files.filter(f => 
        f.type.startsWith('image/') || f.name.toLowerCase().endsWith('.gif')
      );
      if (previewImages.length + filtered.length > 20) return alert("Maksimal 20 gambar!");
      setPreviewImages(prev => [...prev, ...filtered]);
    }
  };

  // Fungsi upload file ke Cloudflare R2
  const uploadToR2 = async (files: File[]) => {
    const uploadedUrls = [];
    const { data: { session } } = await supabase.auth.getSession();
    if (!session) throw new Error("Akses ditolak. Silakan login kembali.");

    for (const file of files) {
      try {
        const timestamp = Date.now();
        const cleanFileName = file.name.replace(/\s+/g, '_');
        const uniqueFileName = `${timestamp}-${cleanFileName}`;

        const res = await fetch(`/api/admin/upload/${uniqueFileName}`, { 
          method: 'PUT', 
          headers: {
            'Authorization': `Bearer ${session.access_token}`,
            'Content-Type': file.type
          },
          body: file 
        });

        if (!res.ok) {
          const errorData = (await res.json()) as { error?: string };
          throw new Error(errorData.error || `Server Error: ${res.status}`);
        }

        const data = (await res.json()) as UploadResponse;
        if (data.success && data.fileName) {
          uploadedUrls.push(data.fileName);
        } else {
          throw new Error('Upload gagal tanpa alasan');
        }

      } catch (err: any) {
        console.error("Upload error detail:", err);
        throw new Error(`Gagal mengunggah ${file.name}: ${err.message}`);
      }
    }
    return uploadedUrls;
  };

  // Handler Submit & Simpan Data
  const handleSaveProduct = async (e: React.FormEvent, draftOverride?: boolean) => {
    e.preventDefault();
    const targetDraft = typeof draftOverride === 'boolean' ? draftOverride : isDraft;
    if (!initialData && fontFiles.length === 0 && existingFontFiles.length === 0) {
      return alert("Upload file font dulu (Local atau Drive)!");
    }
    if (!fontName || !price) return alert("Lengkapi data!");

    dispatchUpload({ type: 'START_SAVE' });
    try {
      const uploadedFontUrls = await uploadToR2(fontFiles);
      const uploadedPreviewUrls = await uploadToR2(previewImages);

      let uploadedTrialUrls: string[] = [];
      if (trialFiles.length > 0) {
        uploadedTrialUrls = await uploadToR2(trialFiles);
      }
      const mergedTrialFiles = [...existingTrialFiles, ...uploadedTrialUrls];
      const uploadedTrialUrl = mergedTrialFiles[0] || '';

     const totalFontCount = existingFontFiles.length + uploadedFontUrls.length;

      const payload = {
        name: fontName,
        price: parseFloat(price),
        price_web: licensePrices.social_web.small_50k,
        price_app: licensePrices.app.solo,
        license_prices: licensePrices,
        description: description,
        tags: tags.split(',').map((t: string) => t.trim()).filter((t: string) => t !== ""),
        font_files: [...existingFontFiles, ...uploadedFontUrls],
        preview_images: [...existingPreviewImages, ...uploadedPreviewUrls],
        trial_file_url: uploadedTrialUrl,
        has_trial: mergedTrialFiles.length > 0 || Boolean(extractedTrialDriveZipId),
        metadata: {
          ...initialData?.metadata,
          seo_tagline: seoTagline.trim() || null,
          is_draft: targetDraft,
          preview_version: previewCacheBust || Number(initialData?.metadata?.preview_version) || 0,
          trial_drive_zip_id: extractedTrialDriveZipId || null,
          trial_files: mergedTrialFiles,
          single_style_prices: Object.fromEntries(
            Object.entries(singleStylePrices)
              .map(([k, v]) => [k, Math.round(Number(v))])
              .filter(([, n]) => Number.isFinite(n as number) && (n as number) > 0)
          ),
          primary_font_index: primaryFontIndex < totalFontCount ? primaryFontIndex : 0,
          is_layered: isLayered,
          layer_font_indices: isLayered 
            ? (layerFontIndices.length > 0 
                ? layerFontIndices.filter(idx => idx < totalFontCount)
                : Array.from({ length: totalFontCount }, (_, i) => i))
            : [],
          layered_config: isLayered && defaultLayerStack.length > 0
            ? {
                layers: defaultLayerStack
                  .filter((l) => l.fontIndex < totalFontCount)
                  .map((l) => ({
                    fontIndex: l.fontIndex,
                    color: l.color || '#2B2621',
                    visible: l.visible !== false,
                  })),
              }
            : null,
        }
      };

      let savedFont: any = null;
      if (initialData?.id) {
        const { data: updatedRows, error: dbError } = await supabase
          .from('fonts')
          .update(payload)
          .eq('id', initialData.id)
          .select('*');
        if (dbError) throw dbError;
        if (!updatedRows || updatedRows.length === 0) {
          throw new Error("Font tidak terupdate di Supabase (0 baris terpengaruh — cek sesi atau izin admin).");
        }
        savedFont = updatedRows[0];
        dispatchUpload({ type: 'SAVE_SUCCESS' });
        alert(targetDraft ? "Font saved as Draft (admin preview only)." : "Font berhasil diupdate!");
      } else {
        const { data: insertedRows, error: dbError } = await supabase.from('fonts').insert([payload]).select('*');
        if (dbError) throw dbError;
        savedFont = insertedRows?.[0] || null;
        dispatchUpload({ type: 'SAVE_SUCCESS' });
        alert(targetDraft ? "Font saved as Draft (hidden from public)." : "Gokil! Font berhasil dipublikasikan.");
      }
      
      onSuccess?.(savedFont);
    } catch (err: any) {
      dispatchUpload({ type: 'SAVE_ERROR', error: err.message });
      alert("Error: " + err.message);
    }
  };

  return (
    <form className="space-y-12 max-w-4xl mx-auto py-12" onSubmit={handleSaveProduct}>
      <div className="border-b border-vintage-ink/20 pb-8 mb-12">
        <h2 className="text-4xl font-display uppercase tracking-widest text-vintage-ink">
          {initialData ? "Update Typeface Archive" : "Register New Typeface"}
        </h2>
        <p className="text-sm italic opacity-60 font-serif mt-2">Meticulously documenting typographic history and provenance.</p>
      </div>

      <div className="space-y-10">
        <div className="space-y-4">
          <label className="block font-bold text-[10px] uppercase tracking-[0.3em] text-vintage-accent">Font Identity</label>
          <input 
            type="text" 
            value={fontName} 
            onChange={(e) => {
              const val = e.target.value;
              const titleCase = val.toLowerCase().replace(/\b\w/g, (char) => char.toUpperCase());
              setFontName(titleCase);
            }}
            className="w-full border-b border-vintage-ink/20 py-4 bg-transparent outline-none font-display text-4xl focus:border-vintage-ink transition-colors placeholder:opacity-20" 
            placeholder="Enter Font Name..."
            required
          />
          <button 
            type="button" 
            onClick={fetchFromDrive}
            disabled={isSearchingDrive}
            className="text-[9px] border border-vintage-ink/20 px-3 py-1 font-bold uppercase hover:bg-vintage-ink hover:text-vintage-paper transition-all disabled:opacity-50"
          >
            {isSearchingDrive ? "Searching..." : "⚡ Sync Archive (Drive)"}
          </button>
        </div>

        <div className="space-y-4">
          <div className="flex items-center justify-between gap-2">
            <label className="block font-bold text-[10px] uppercase tracking-[0.3em] text-vintage-accent">SEO Tagline / Subtitle (Optional)</label>
            <span className="text-[10px] font-mono text-vintage-ink/50">
              {seoTagline.length}/70 · URL stays /font/{previewSlug || 'font-name'}
            </span>
          </div>
          <input
            type="text"
            maxLength={70}
            value={seoTagline}
            onChange={(e) => setSeoTagline(e.target.value)}
            className="w-full border-b border-vintage-ink/20 py-3 bg-transparent outline-none font-serif text-lg focus:border-vintage-ink transition-colors placeholder:opacity-30"
            placeholder="e.g. Victorian Layered Display Font for Labels & Posters"
          />
          <GeminiSeoAssistant
            fontName={fontName}
            tags={tags}
            styleCount={existingFontFiles.length + fontFiles.length}
            styleNames={[...existingFontFiles, ...fontFiles.map((f: File) => f.name)]}
            localFontFiles={fontFiles}
            existingFontFiles={existingFontFiles}
            previewSource={previewImages[0] || existingPreviewImages[0] || null}
            onApply={({ tagline, description: nextDesc, tags: nextTags }) => {
              if (tagline) setSeoTagline(tagline);
              if (nextDesc) setDescription(nextDesc);
              if (nextTags) setTags(nextTags);
            }}
          />
        </div>

        <div className="space-y-4">
          <label className="block font-bold text-[10px] uppercase tracking-[0.3em] text-vintage-accent">Base Valuation ($)</label>
          <input 
            type="number" 
            required
            value={price}
            onChange={(e) => {
              const val = e.target.value;
              setPrice(val);
              const base = parseFloat(val) || 0;
              const calc = (m: number) => m > 0 ? (m === 1 ? base : Math.floor(base * m)) : 0;
              
              setLicensePrices({
                desktop: { solo: calc(1), team: calc(3), studio: calc(7), enterprise: calc(12) },
                social_web: { small_50k: calc(1), medium_500k: calc(3), large_5m: calc(7), enterprise_unlimited: calc(12) },
                logo_branding: { personal: calc(2.5), solo: calc(5), team: calc(10), studio: calc(18), enterprise: calc(30) },
                app: { solo: calc(5), team: calc(10), studio: calc(22), enterprise: calc(42) },
                server: { solo: calc(5), team: 0, studio: calc(20), enterprise: calc(38) },
                broadcast: { solo: calc(5), team: 0, studio: calc(20), enterprise: calc(38) },
                corporate_full_suite: base > 0 ? Math.round((base * 114.3) / 50) * 50 : 0
              });
            }}
            className="w-full border-b border-vintage-ink/20 py-4 bg-transparent outline-none font-display text-2xl focus:border-vintage-ink transition-colors [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none" 
            placeholder="25" 
            onWheel={(e) => e.currentTarget.blur()}
          />
        </div>

        <div className="p-6 bg-vintage-ink/2 border border-vintage-ink/10 text-[11px] space-y-3 font-serif italic">
          <p className="font-bold uppercase not-italic border-b border-vintage-ink/10 pb-2 mb-2 text-vintage-ink tracking-widest text-[9px]">License Matrix Preview (Solo/Base)</p>
          <div className="flex flex-wrap gap-x-8 gap-y-2 text-vintage-ink/60">
            <div className="flex items-center gap-2"><span>Desktop:</span> <span className="font-bold not-italic">${licensePrices.desktop.solo}</span></div>
            <div className="flex items-center gap-2"><span>Social/Web:</span> <span className="font-bold not-italic">${licensePrices.social_web.small_50k}</span></div>
            <div className="flex items-center gap-2"><span>Logo:</span> <span className="font-bold not-italic">${licensePrices.logo_branding.solo}</span></div>
            <div className="flex items-center gap-2"><span>App:</span> <span className="font-bold not-italic">${licensePrices.app.solo}</span></div>
            <div className="flex items-center gap-2"><span>Broadcast:</span> <span className="font-bold not-italic">${licensePrices.broadcast.solo}</span></div>
            <div className="flex items-center gap-2"><span>Server:</span> <span className="font-bold not-italic">${licensePrices.server.solo}</span></div>
            <div className="flex items-center gap-2 border-l border-vintage-ink/10 pl-8"><span>Corporate:</span> <span className="font-bold not-italic">${licensePrices.corporate_full_suite}</span></div>
          </div>
        </div>

        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <label className="block font-bold text-[10px] uppercase tracking-[0.3em] text-vintage-accent">
                Classification Tags
              </label>
              <p className="text-[11px] font-serif italic text-vintage-ink/60">
                Type individual tags with auto-suggest, or click a Theme Preset below to auto-generate tag bundles.
              </p>
            </div>
            {activeSuggestion && (
              <span className="text-[10px] uppercase tracking-widest font-mono text-vintage-accent opacity-80 animate-pulse">
                [TAB] or [ENTER] to complete: "{activeSuggestion}"
              </span>
            )}
          </div>

          {/* Quick Theme Presets Bar (1-Click Tag Generator) */}
          <div className="p-3.5 border border-vintage-ink/15 bg-vintage-paper/80">
            <span className="block text-[9px] font-mono uppercase tracking-widest text-vintage-ink/60 mb-2 font-bold">
              ⚡ 1-Click Theme Preset Bundles:
            </span>
            <div className="flex flex-wrap gap-1.5">
              {THEME_TAG_PRESETS.map(preset => {
                const isFullyApplied = preset.tags.every(t => activeTagList.some(at => at.toLowerCase() === t.toLowerCase()));
                return (
                  <button
                    key={preset.key}
                    type="button"
                    onClick={() => handleApplyThemePreset(preset.tags)}
                    className={`text-[10px] font-mono uppercase tracking-wider px-2.5 py-1 border transition-all cursor-pointer flex items-center gap-1 ${
                      isFullyApplied
                        ? 'border-emerald-600/40 bg-emerald-500/10 text-emerald-800'
                        : 'border-vintage-ink/20 hover:border-vintage-accent hover:bg-vintage-accent/10 text-vintage-ink/80 bg-vintage-background/40'
                    }`}
                    title={`Click to add tags: ${preset.tags.join(', ')}`}
                  >
                    <span>{isFullyApplied ? '✓' : '+'}</span>
                    <span>{preset.name}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Active Tag Chips (Removable with 1-click) */}
          {activeTagList.length > 0 && (
            <div className="flex flex-wrap gap-1.5 pt-1">
              {activeTagList.map(tag => (
                <span
                  key={tag}
                  className="inline-flex items-center gap-1 text-[10px] font-mono uppercase tracking-wider px-2.5 py-1 border border-vintage-ink/25 bg-vintage-background/60 text-vintage-ink"
                >
                  <span>#{tag}</span>
                  <button
                    type="button"
                    onClick={() => handleRemoveTag(tag)}
                    className="hover:text-red-600 transition-colors cursor-pointer ml-1 font-bold text-xs"
                    title={`Remove #${tag}`}
                  >
                    ×
                  </button>
                </span>
              ))}
              <button
                type="button"
                onClick={() => setTags('')}
                className="text-[9px] font-mono uppercase tracking-widest text-red-600/70 hover:text-red-700 underline px-1 py-1 cursor-pointer"
              >
                Clear All
              </button>
            </div>
          )}

          <div className="relative w-full border-b border-vintage-ink/20 focus-within:border-vintage-ink transition-colors">
            {/* Ghost text background overlay */}
            <div 
              className="absolute inset-0 py-4 bg-transparent font-serif text-lg pointer-events-none select-none overflow-hidden whitespace-pre flex"
              aria-hidden="true"
            >
              <span className="opacity-0">{tags}</span>
              <span className="opacity-30 italic">{ghostSuffix}</span>
            </div>

            {/* Main Interactive Input */}
            <input 
              type="text" 
              value={tags}
              onChange={(e) => setTags(e.target.value)}
              onKeyDown={handleTagKeyDown}
              className="relative z-10 w-full py-4 bg-transparent outline-none font-serif text-lg placeholder:opacity-20 text-vintage-ink" 
              placeholder="Type tag (e.g. Victorian, Horror, Display, Holiday)..." 
            />
          </div>

          {/* Interactive Suggestions Matching Currently Typed Query */}
          {matchingSuggestions.length > 0 && currentTagQuery.length >= 1 && (
            <div className="flex items-center gap-1.5 flex-wrap pt-1">
              <span className="text-[9px] font-mono uppercase tracking-widest text-vintage-ink/50">Suggestions:</span>
              {matchingSuggestions.map(s => (
                <button
                  key={s}
                  type="button"
                  onClick={() => handleAddSingleTag(s)}
                  className="text-[10px] font-mono px-2 py-0.5 border border-vintage-accent/30 bg-vintage-accent/5 hover:bg-vintage-accent/15 text-vintage-accent cursor-pointer transition-colors"
                >
                  +{s}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* KONFIGURASI LAYERED FONT SYSTEM */}
      <div className="p-6 border border-vintage-ink/20 bg-vintage-ink/2 flex items-center justify-between">
        <div>
          <label className="font-bold text-[11px] uppercase tracking-[0.2em] text-vintage-ink block cursor-pointer" htmlFor="isLayeredCheckbox">
            Layered Font System
          </label>
          <p className="text-[10px] italic font-serif opacity-60 mt-0.5">
            Enable if this typeface includes chromatic or multi-layer artifact files intended for composite stacking in TypeTester.
          </p>
        </div>
        <input 
          id="isLayeredCheckbox"
          type="checkbox" 
          checked={isLayered} 
          onChange={(e) => setIsLayered(e.target.checked)} 
          className="w-5 h-5 accent-vintage-ink cursor-pointer"
        />
      </div>

      {/* DEFAULT LAYERED STACKING & COLOR PRESET (Single Vintage Theme) */}
      {isLayered && (existingFontFiles.length + fontFiles.length) >= 2 && (() => {
        const allStyleLabels = [
          ...existingFontFiles.map((f) => String(f).split('/').pop()?.replace(/^\d+-/, '').replace(/\.[^/.]+$/, '') || String(f)),
          ...fontFiles.map((f) => f.name.replace(/\.[^/.]+$/, '')),
        ];
        const PALETTE_DEFAULTS = ['#2B2621', '#8C4A32', '#396B1D', '#FDF6E4', '#C4A47C', '#5C4033'];

        const addLayerItem = () => {
          const usedSet = new Set(defaultLayerStack.map((l) => l.fontIndex));
          let nextIdx = 0;
          for (let i = 0; i < allStyleLabels.length; i++) {
            if (!usedSet.has(i)) { nextIdx = i; break; }
          }
          setDefaultLayerStack((prev) => [
            ...prev,
            {
              fontIndex: nextIdx,
              color: PALETTE_DEFAULTS[prev.length % PALETTE_DEFAULTS.length],
              visible: true,
            },
          ]);
        };

        const moveLayer = (idx: number, dir: -1 | 1) => {
          const target = idx + dir;
          if (target < 0 || target >= defaultLayerStack.length) return;
          setDefaultLayerStack((prev) => {
            const copy = [...prev];
            [copy[idx], copy[target]] = [copy[target], copy[idx]];
            return copy;
          });
        };

        return (
          <div className="p-6 border border-vintage-ink/20 bg-white space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-vintage-ink/15 pb-4">
              <div>
                <span className="font-bold text-[11px] uppercase tracking-[0.2em] text-vintage-ink block">
                  Default Layered Stack &amp; Colors (Top → Bottom)
                </span>
                <p className="text-[10px] italic font-serif text-vintage-ink/65 mt-0.5">
                  Defines the exact default layer order &amp; colorway loaded automatically in TypeTester on Font Detail.
                </p>
              </div>
              <button
                type="button"
                onClick={addLayerItem}
                className="vintage-btn py-2 px-3.5 text-[10px] font-bold uppercase tracking-widest flex items-center gap-1.5"
              >
                <Plus size={12} /> Add Layer
              </button>
            </div>

            {/* LIVE STACKING PREVIEW (Vintage Cream Canvas) */}
            {defaultLayerStack.length > 0 && (
              <div className="border border-vintage-ink/20 bg-[#FDF6E3] p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <span className="font-mono text-[10px] font-bold uppercase tracking-widest text-vintage-ink/60">
                    Live Stacking Preview ({defaultLayerStack.filter((l) => l.visible).length} Active Layers)
                  </span>
                  <input
                    type="text"
                    value={previewSampleText}
                    onChange={(e) => setPreviewSampleText(e.target.value)}
                    placeholder="Preview text..."
                    className="px-2.5 py-1 bg-white border border-vintage-ink/20 text-xs font-serif text-vintage-ink outline-none w-48"
                  />
                </div>
                <div className="relative min-h-[110px] flex items-center justify-center overflow-hidden py-4">
                  {[...defaultLayerStack].reverse().map((layer, revIdx) => {
                    if (!layer.visible) return null;
                    const isBase = revIdx === 0;
                    const fam = previewFontsReady[layer.fontIndex]
                      ? `'BTAdminStackPrev_${layer.fontIndex}', serif`
                      : 'serif';
                    const rawText = previewSampleText || fontName || 'Sample';
                    const layerFile = existingFontFiles[layer.fontIndex] || '';
                    const projectedText = previewFontsReady[layer.fontIndex] && layerFile
                      ? Array.from(String(rawText)).map((ch) => projectGlyphChar(ch, layerFile)).join('')
                      : rawText;
                    return (
                      <div
                        key={`prev-${revIdx}-${layer.fontIndex}`}
                        style={{
                          fontFamily: fam,
                          color: layer.color,
                          fontSize: 'clamp(2.25rem, 5vw, 4.25rem)',
                          lineHeight: 1.15,
                        }}
                        className={isBase ? 'relative select-none text-center' : 'absolute inset-0 flex items-center justify-center pointer-events-none select-none text-center'}
                      >
                        {projectedText}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* LAYER STACK LIST */}
            {defaultLayerStack.length === 0 ? (
              <p className="text-xs font-serif italic text-vintage-ink/60 py-2">
                No custom layers configured yet. Click &ldquo;Add Layer&rdquo; to define the default stack &amp; colors.
              </p>
            ) : (
              <div className="space-y-2">
                {defaultLayerStack.map((layer, idx) => (
                  <div
                    key={`layer-cfg-${idx}`}
                    draggable
                    onDragStart={() => setDraggedStackIndex(idx)}
                    onDragOver={(e) => {
                      e.preventDefault();
                      if (draggedStackIndex === null || draggedStackIndex === idx) return;
                      setDefaultLayerStack((prev) => {
                        const copy = [...prev];
                        const [moved] = copy.splice(draggedStackIndex, 1);
                        copy.splice(idx, 0, moved);
                        return copy;
                      });
                      setDraggedStackIndex(idx);
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      setDraggedStackIndex(null);
                    }}
                    onDragEnd={() => setDraggedStackIndex(null)}
                    className={`flex flex-wrap items-center gap-3 p-3 border transition-colors ${
                      draggedStackIndex === idx
                        ? 'border-vintage-accent bg-vintage-accent/10 opacity-80'
                        : 'border-vintage-ink/15 bg-vintage-paper/40'
                    }`}
                  >
                    <span
                      className="text-vintage-ink/45 hover:text-vintage-ink cursor-grab active:cursor-grabbing shrink-0"
                      title="Drag to reorder layer"
                    >
                      <GripVertical size={14} />
                    </span>
                    <span className="font-mono text-[10px] font-bold text-vintage-ink/50 w-6">#{idx + 1}</span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => moveLayer(idx, -1)}
                        disabled={idx === 0}
                        className="p-1 border border-vintage-ink/20 hover:border-vintage-ink disabled:opacity-30 cursor-pointer"
                        title="Move Up"
                      >
                        <ChevronUp size={12} />
                      </button>
                      <button
                        type="button"
                        onClick={() => moveLayer(idx, 1)}
                        disabled={idx === defaultLayerStack.length - 1}
                        className="p-1 border border-vintage-ink/20 hover:border-vintage-ink disabled:opacity-30 cursor-pointer"
                        title="Move Down"
                      >
                        <ChevronDown size={12} />
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setDefaultLayerStack((prev) =>
                          prev.map((item, i) => (i === idx ? { ...item, visible: !item.visible } : item))
                        )
                      }
                      className="p-1.5 border border-vintage-ink/20 hover:border-vintage-ink text-vintage-ink cursor-pointer"
                      title={layer.visible ? 'Hide Layer' : 'Show Layer'}
                    >
                      {layer.visible ? <Eye size={13} /> : <EyeOff size={13} className="opacity-40" />}
                    </button>
                    <select
                      value={layer.fontIndex}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        setDefaultLayerStack((prev) =>
                          prev.map((item, i) => (i === idx ? { ...item, fontIndex: val } : item))
                        );
                      }}
                      className="flex-1 min-w-[160px] h-8 px-2.5 bg-white border border-vintage-ink/20 text-xs font-sans text-vintage-ink outline-none"
                    >
                      {allStyleLabels.map((lbl, sIdx) => (
                        <option key={sIdx} value={sIdx}>
                          [{sIdx}] {lbl}
                        </option>
                      ))}
                    </select>
                    <label className="flex items-center gap-2 border border-vintage-ink/20 bg-white px-2 py-1 cursor-pointer">
                      <input
                        type="color"
                        value={layer.color}
                        onChange={(e) => {
                          const val = e.target.value;
                          setDefaultLayerStack((prev) =>
                            prev.map((item, i) => (i === idx ? { ...item, color: val } : item))
                          );
                        }}
                        className="w-5 h-5 border-0 p-0 bg-transparent cursor-pointer"
                      />
                      <span className="font-mono text-[10px] uppercase text-vintage-ink">{layer.color}</span>
                    </label>
                    <button
                      type="button"
                      onClick={() => setDefaultLayerStack((prev) => prev.filter((_, i) => i !== idx))}
                      className="p-1.5 border border-red-800/25 text-red-800 hover:bg-red-50 cursor-pointer"
                      title="Remove Layer"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        );
      })()}

      {/* TYPOGRAPHIC ARTIFACTS / FONT FILES */}
      <div className="space-y-4">
        <label className="block font-bold text-[10px] uppercase tracking-[0.3em] text-vintage-accent">Typographic Artifacts (.otf, .ttf, .woff2)</label>
        <div 
          onDragOver={handleDragOver}
          onDrop={(e) => handleDropFiles(e, 'fonts')}
          className="border-2 border-dashed border-vintage-ink/20 p-12 text-center hover:bg-vintage-ink/2 transition-colors cursor-pointer group bg-transparent relative"
        >
          <input
            type="file" multiple accept=".ttf,.otf,.woff2" className="hidden" id="fontFiles" 
            onChange={(e) => setFontFiles(prev => [...prev, ...Array.from(e.target.files || [])])}
          />
          <label htmlFor="fontFiles" className="cursor-pointer">
            <Plus className="mx-auto mb-2" />
            <p className="text-[10px] font-bold uppercase tracking-widest text-gray-400">Drag & Drop or Click to Add Fonts</p>
          </label>

          {(existingFontFiles.length > 0 || fontFiles.length > 0) && (
            <div className="mt-4 flex flex-wrap gap-2 justify-center">
              {existingFontFiles.map((f, i) => {
                const isPartOfLayer = !isLayered || layerFontIndices.includes(i);
                return (
                  <span 
                    key={`ex-f-${i}`} 
                    className={`border text-[9px] px-2.5 py-1.5 uppercase flex items-center gap-2 transition-all select-none ${primaryFontIndex === i ? 'bg-black text-white border-black shadow-sm' : 'bg-gray-100 border-black'}`}
                  >
                    <button
                      type="button"
                      onClick={() => setPrimaryFontIndex(i)}
                      className="hover:scale-110 transition-transform"
                      title="Set as Primary Font"
                    >
                      {primaryFontIndex === i ? <span className="text-yellow-400">★</span> : <span className="opacity-30 hover:opacity-100">☆</span>}
                    </button>

                    <span>{f.includes('-') ? f.replace(/^\d{10,}-/, '') : f}</span>

                    {/* Tag Toggle Layer vs Pairing */}
                    {isLayered && (
                      <button
                        type="button"
                        onClick={(e) => { e.stopPropagation(); toggleLayerIndex(i); }}
                        className={`px-2 py-0.5 text-[8px] font-mono font-bold uppercase transition-all border ${
                          isPartOfLayer 
                            ? (primaryFontIndex === i ? 'bg-white text-black border-white' : 'bg-black text-white border-black')
                            : (primaryFontIndex === i ? 'bg-transparent text-white/70 border-white/40 hover:text-white' : 'bg-white text-gray-700 border-gray-400 hover:text-black hover:border-black')
                        }`}
                        title={isPartOfLayer ? "Click to set as Pairing (Exclude from stack)" : "Click to include in Layered Stack"}
                      >
                        {isPartOfLayer ? '● LAYER' : '○ PAIRING'}
                      </button>
                    )}

                    <button type="button" onClick={(e) => { e.stopPropagation(); removeExistingFont(i); }} className="text-red-500 font-bold hover:scale-125 transition-transform ml-1">×</button>
                  </span>
                );
              })}

              {fontFiles.map((f, i) => {
                const combinedIdx = existingFontFiles.length + i;
                const isPartOfLayer = !isLayered || layerFontIndices.includes(combinedIdx);
                return (
                  <span 
                    key={`new-f-${i}`} 
                    className={`text-[9px] px-2.5 py-1.5 uppercase flex items-center gap-2 transition-all select-none ${primaryFontIndex === combinedIdx ? 'bg-black text-white border border-black shadow-sm' : 'bg-gray-800 text-gray-300 border border-transparent'}`}
                  >
                    <button
                      type="button"
                      onClick={() => setPrimaryFontIndex(combinedIdx)}
                      className="hover:scale-110 transition-transform"
                      title="Set as Primary Font"
                    >
                      {primaryFontIndex === combinedIdx ? <span className="text-yellow-400">★</span> : <span className="opacity-30 hover:opacity-100">☆</span>}
                    </button>

                    <span>{f.name}</span>

                    {/* Tag Toggle Layer vs Pairing untuk file baru */}
                    {isLayered && (
                      <button
                        type="button"
                        onClick={(e) => { e.stopPropagation(); toggleLayerIndex(combinedIdx); }}
                        className={`px-2 py-0.5 text-[8px] font-mono font-bold uppercase transition-all border ${
                          isPartOfLayer 
                            ? 'bg-white text-black border-white' 
                            : 'bg-black text-gray-300 border-gray-600 hover:text-white hover:border-white'
                        }`}
                        title={isPartOfLayer ? "Click to set as Pairing (Exclude from stack)" : "Click to include in Layered Stack"}
                      >
                        {isPartOfLayer ? '● LAYER' : '○ PAIRING'}
                      </button>
                    )}

                    <button 
                      type="button" 
                      onClick={(e) => { e.stopPropagation(); setFontFiles(prev => prev.filter((_, idx) => idx !== i)); }} 
                      className="text-red-400 font-bold hover:text-red-200 transition-colors ml-1"
                    >
                      ×
                    </button>
                  </span>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* SINGLE-STYLE PRICING OVERRIDES (AUTO FORMULA + MANUAL EDIT) */}
      {existingFontFiles.length > 1 && (() => {
        const familyBase = Math.max(10, Number(price || 25));
        const calcAutoPrice = (file: string) => {
          const clean = String(file).split('/').pop()?.replace(/^\d{10,}-/, '').replace(/\.[^/.]+$/, '') || file;
          const stripped = name
            ? clean.replace(new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}[-_\\s]*`, 'i'), '').trim() || clean
            : clean;
          const raw = `${clean} ${stripped}`;
          if (/(\bvar\b|\bvariable\b|\bvf\b|-var\b|_var\b)/i.test(raw)) return familyBase;
          if (/(^|[-_\s])rough/i.test(stripped)) return Math.max(12, Math.round(familyBase * 0.74));
          if (/(shadow|extrude|outline|inline|bevel|shade|3d|inner|layer|deco|fill|engraved|drop|grain|paper|gradient|dual|wall|texture|noise|dust|speckle|distress|grunge|halftone|stamp|scratched|overlay)/i.test(stripped)) return Math.max(10, Math.round(familyBase * 0.48));
          if (/(thin|hairline|extralight|ultralight|light)/i.test(stripped)) return Math.max(10, Math.round(familyBase * 0.48));
          if (/(medium|semibold|demibold|demi)/i.test(stripped)) return Math.max(11, Math.round(familyBase * 0.62));
          if (/(regular|bold|black|heavy|ultra|book|roman|rough|base|solid|italic)/i.test(stripped)) return Math.max(12, Math.round(familyBase * 0.74));
          return Math.max(10, Math.round(familyBase * 0.55));
        };
        return (
          <div className="p-6 border border-vintage-ink/20 bg-white space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-vintage-ink/15 pb-3">
              <div>
                <span className="font-bold text-[11px] uppercase tracking-[0.2em] text-vintage-ink block">
                  Single-Style Pricing (Auto Formula + Manual Override)
                </span>
                <p className="text-xs font-sans text-vintage-ink/70 mt-0.5">
                  Leave blank to use automatic weight-tiered pricing, or enter a custom USD price per individual style.
                </p>
              </div>
              {Object.keys(singleStylePrices).length > 0 && (
                <button
                  type="button"
                  onClick={() => setSingleStylePrices({})}
                  className="text-[10px] font-mono uppercase px-2.5 py-1 border border-vintage-ink/25 text-vintage-ink/70 hover:text-vintage-ink cursor-pointer"
                >
                  Reset All to Auto
                </button>
              )}
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              {existingFontFiles.map((file, idx) => {
                const label = String(file).split('/').pop()?.replace(/^\d{10,}-/, '').replace(/\.[^/.]+$/, '') || file;
                const autoVal = calcAutoPrice(file);
                const manualVal = singleStylePrices[file] ?? '';
                return (
                  <div key={`ssp-${idx}`} className="flex items-center justify-between gap-3 p-3 border border-vintage-ink/15 bg-vintage-paper/45">
                    <div className="min-w-0">
                      <span className="block text-xs font-sans font-semibold text-vintage-ink truncate">{label}</span>
                      <span className="block text-[11px] font-mono text-vintage-ink/65">
                        Auto: ${autoVal} {manualVal ? `· Custom: $${manualVal}` : ''}
                      </span>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <span className="text-xs font-mono text-vintage-ink/60">$</span>
                      <input
                        type="number"
                        min="1"
                        step="1"
                        placeholder={String(autoVal)}
                        value={manualVal}
                        onChange={(e) => {
                          const v = e.target.value;
                          setSingleStylePrices((prev) => {
                            const next = { ...prev };
                            if (v.trim() === '') delete next[file];
                            else next[file] = v;
                            return next;
                          });
                        }}
                        className="w-20 h-8 px-2 bg-white border border-vintage-ink/25 focus:border-vintage-ink text-xs font-mono text-vintage-ink outline-none"
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        );
      })()}

      {/* TRIAL FILES (DRAG & DROP + MULTIPLE SUPPORT) */}
      <div className="space-y-2">
        <label className="block font-bold text-xs uppercase tracking-wider text-vintage-ink/70">
          Trial / Demo Files (.otf, .ttf, .woff2, .zip — Multiple Supported)
        </label>
        <div
          onDragOver={handleDragOver}
          onDrop={(e) => {
            e.preventDefault();
            e.stopPropagation();
            const dropped = Array.from(e.dataTransfer.files || []);
            if (dropped.length > 0) setTrialFiles((prev) => [...prev, ...dropped]);
          }}
          className="border-2 border-dashed border-vintage-ink/25 p-8 text-center hover:bg-vintage-ink/5 transition-colors bg-vintage-paper/50 relative space-y-3"
        >
          <input
            type="file"
            id="trialFilesInput"
            multiple
            accept=".zip,.ttf,.otf,.woff2"
            onChange={(e) => {
              const picked = Array.from(e.target.files || []);
              if (picked.length > 0) setTrialFiles((prev) => [...prev, ...picked]);
              e.target.value = '';
            }}
            className="hidden"
          />
          <label htmlFor="trialFilesInput" className="cursor-pointer block py-2">
            <Plus className="mx-auto mb-2 text-vintage-ink/60" />
            <p className="text-[10px] font-bold uppercase tracking-widest text-vintage-ink/65">
              Drag &amp; Drop or Click to Add Trial Fonts (Multiple Supported)
            </p>
          </label>
          {(existingTrialFiles.length > 0 || trialFiles.length > 0) && (
            <div className="space-y-1.5 pt-3 border-t border-vintage-ink/15 text-left">
              {existingTrialFiles.map((file, idx) => (
                <div key={`ex-trial-${idx}`} className="flex justify-between items-center gap-2 text-xs font-mono">
                  <span className="truncate text-vintage-ink">
                    EXISTING [{idx + 1}]: {String(file).split('/').pop()}
                  </span>
                  <button
                    type="button"
                    onClick={async () => {
                      await deleteFromR2(file);
                      setExistingTrialFiles((prev) => prev.filter((_, i) => i !== idx));
                    }}
                    className="text-red-700 font-bold hover:underline shrink-0 cursor-pointer"
                  >
                    REMOVE ×
                  </button>
                </div>
              ))}
              {trialFiles.map((file, idx) => (
                <div key={`new-trial-${idx}`} className="flex justify-between items-center gap-2 text-xs font-mono">
                  <span className="truncate text-vintage-accent font-semibold">
                    NEW [{idx + 1}]: {file.name}
                  </span>
                  <button
                    type="button"
                    onClick={() => setTrialFiles((prev) => prev.filter((_, i) => i !== idx))}
                    className="text-red-700 font-bold hover:underline shrink-0 cursor-pointer"
                  >
                    CANCEL ×
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Google Drive Pre-Zipped Trial Archive (Saves R2 storage & 0 GAS quota) */}
        <div className="p-4 border border-vintage-ink/20 bg-white space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label htmlFor="trialDriveZipInputBt" className="font-mono font-bold text-[10px] uppercase tracking-wider text-vintage-ink">
              Or Attach Pre-Zipped Trial from Google Drive (.zip — Saves R2, 0 GAS Quota)
            </label>
            {extractedTrialDriveZipId && (
              <span className="px-2 py-0.5 text-[9px] font-mono font-bold uppercase bg-emerald-50 text-emerald-700 border border-emerald-300">
                Ready · ID {extractedTrialDriveZipId.slice(0, 8)}…
              </span>
            )}
          </div>
          <input
            id="trialDriveZipInputBt"
            type="text"
            value={trialDriveZipInput}
            onChange={(e) => setTrialDriveZipInput(e.target.value)}
            placeholder="Paste Drive sharing link (Anyone with link) or File ID..."
            className="w-full border border-vintage-ink/25 bg-white text-vintage-ink px-3 py-2 text-xs font-mono outline-none focus:border-vintage-ink"
          />
          <p className="text-[11px] font-sans text-vintage-ink/65 leading-relaxed">
            Upload your ready-made trial <span className="font-mono">.zip</span> (including <span className="font-mono">LICENSE.txt</span>) to Drive with link sharing set to <strong>Anyone with the link</strong>. Downloads stream directly through the Worker without re-zipping, without using R2 storage, and without consuming GAS invocation quota.
          </p>
        </div>
      </div>

      {/* PREVIEW IMAGES */}
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label className="block font-bold text-xs uppercase tracking-wider text-gray-500">Preview Images (Max 20)</label>
          {driveSyncStatus && (
            <span className="text-[10px] font-mono text-emerald-700">{driveSyncStatus}</span>
          )}
        </div>
        <div 
          onDragOver={handleDragOver}
          onDrop={(e) => handleDropFiles(e, 'previews')}
          className="grid grid-cols-4 md:grid-cols-6 gap-2 border-2 border-black p-4 bg-gray-100"
        >
          {/* Header Select All untuk Images */}
          {Array.isArray(driveResults?.images) && driveResults.images.filter(img => !existingPreviewImages.includes(img.id)).length > 0 && (
             <div className="col-span-full flex justify-between items-center bg-blue-100 p-1 px-2 border border-blue-300">
               <span className="text-[8px] font-bold text-blue-700 uppercase">Drive Images</span>
               <button type="button" onClick={() => handleSelectAllDrive('previews')} className="text-[7px] bg-blue-600 text-white px-2 py-0.5 font-bold uppercase hover:bg-black transition-colors">Select All</button>
             </div>
          )}

          {/* Hasil dari Google Drive (Filtered & Ordered) */}
          {Array.isArray(driveResults?.images) && driveResults.images.filter(img => !existingPreviewImages.includes(img.id)).map((img, i) => (
            <div key={`dr-p-${i}`} className="aspect-square bg-blue-50 border border-blue-200 relative group overflow-hidden">
              <img src={img.url} className="w-full h-full object-cover" alt="drive" />
              <button
                type="button"
                onClick={() => setExistingPreviewImages(prev => [...prev, img.id])}
                className="absolute inset-0 bg-blue-600/90 text-white opacity-0 group-hover:opacity-100 flex items-center justify-center font-bold text-[8px]"
              >
                USE DRIVE FILE
              </button>
              <div className="absolute top-0 left-0 bg-blue-600 text-white text-[7px] px-1">DRIVE</div>
            </div>
          ))}

          {existingPreviewImages.map((url, i) => (
            <div 
              key={`ex-p-${i}`} 
              draggable
              onDragStart={() => handleDragStart(i)}
              onDragOver={handleDragOver}
              onDrop={() => handleDrop(i)}
              className={`aspect-square bg-white border border-black relative group overflow-hidden cursor-move transition-opacity ${draggedImgIndex === i ? 'opacity-30' : 'opacity-100'}`}
            >
              <img src={`/api/images/${url}${previewCacheBust ? `?v=${previewCacheBust}` : ''}`} className="w-full h-full object-cover" alt="preview" />
              <button 
                type="button" 
                onClick={() => removeExistingPreview(i)}
                className="absolute inset-0 bg-red-600/80 text-white opacity-0 group-hover:opacity-100 flex items-center justify-center font-bold"
              >
                DELETE
              </button>
            </div>
          ))}
          
          {previewImages.map((file, i) => (
            <div key={`new-p-${i}`} className="aspect-square bg-white border border-black relative group overflow-hidden">
              <img src={URL.createObjectURL(file)} className="w-full h-full object-cover" alt="preview" />
              <button 
                type="button" 
                onClick={() => setPreviewImages(prev => prev.filter((_, idx) => idx !== i))}
                className="absolute inset-0 bg-red-600/80 text-white opacity-0 group-hover:opacity-100 flex items-center justify-center font-bold"
              >
                REMOVE
              </button>
            </div>
          ))}

          {previewImages.length + existingPreviewImages.length < 20 && (
            <label className="aspect-square border border-dashed border-black flex items-center justify-center cursor-pointer hover:bg-white transition-colors">
              <input 
                type="file" multiple accept="image/*" className="hidden" 
                onChange={(e) => {
                  const files = Array.from(e.target.files || []);
                  if (previewImages.length + existingPreviewImages.length + files.length > 20) {
                    alert("Maksimal 20 gambar!");
                    return;
                  }
                  setPreviewImages(prev => [...prev, ...files]);
                }}
              />
              <Plus size={16} />
            </label>
          )}
        </div>
      </div>

      {/* HISTORICAL NARRATIVE */}
      <div className="space-y-4 pt-8">
        <label className="block font-bold text-[10px] uppercase tracking-[0.3em] text-vintage-accent">Historical Narrative</label>
        <textarea 
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          className="w-full border border-vintage-ink/20 p-6 bg-transparent outline-none h-48 font-serif text-lg focus:border-vintage-ink transition-colors placeholder:italic" 
          placeholder="Narrate the provenance and design philosophy of this typeface..."
        />
      </div>

      {/* SUBMIT BUTTONS */}
      <div className="pt-12 space-y-3 border-t border-vintage-ink/20">
        {previewSlug && (
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-vintage-ink/70">
            <span>
              Status: <strong className={isDraft ? 'text-amber-700' : 'text-emerald-700'}>{isDraft ? 'DRAFT (Admin Preview Only)' : 'LIVE (Public)'}</strong>
            </span>
            <a
              href={`/font/${previewSlug}`}
              target="_blank"
              rel="noreferrer"
              className="text-vintage-accent hover:underline"
            >
              /font/{previewSlug} ↗
            </a>
          </div>
        )}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <button
            type="button"
            disabled={isUploading}
            onClick={(e) => { setIsDraft(true); handleSaveProduct(e as any, true); }}
            className="w-full py-5 border border-vintage-ink/30 bg-white text-vintage-ink text-xs font-bold uppercase tracking-[0.25em] hover:border-amber-600 hover:text-amber-700 transition-colors flex justify-center items-center gap-3 cursor-pointer disabled:opacity-40"
          >
            {isUploading && isDraft ? <><Loader2 className="animate-spin" size={14} /> SAVING DRAFT...</> : "SAVE AS DRAFT"}
          </button>
          <button
            type="button"
            disabled={isUploading}
            onClick={(e) => { setIsDraft(false); handleSaveProduct(e as any, false); }}
            className="vintage-btn btn-reverse w-full py-5 text-xs tracking-[0.3em] flex justify-center items-center gap-3 group cursor-pointer disabled:opacity-40"
          >
            {isUploading && !isDraft ? <><Loader2 className="animate-spin" size={14} /> ARCHIVING...</> : (initialData ? (isDraft ? "PUBLISH LIVE" : "UPDATE LIVE RECORD") : "COMMISSION LIVE")}
          </button>
        </div>
      </div>
    </form>
  );
};

export default FontUploadForm;