import opentype from 'opentype.js';
import { BLOG_SEO_META } from './data/blogSeoMeta.js';

function subsetFontBuffer(fontBuffer, mode) {
  try {
    const bytes = new Uint8Array(fontBuffer);
    const ab = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
    const font = opentype.parse(ab);

    let allowedChars;
    if (mode === 'alphanumeric') {
      // BombasType Handpicked section: A-Z, a-z, 0-9
      allowedChars = new Set('ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789 ');
    } else if (mode === 'basic') {
      // Subqi /fonts preview: A-Z, a-z, 0-9 and basic keyboard symbols (ASCII 32 to 126)
      allowedChars = new Set();
      for (let i = 32; i <= 126; i++) {
        allowedChars.add(String.fromCharCode(i));
      }
    } else {
      return fontBuffer;
    }

    const allowedGlyphs = [font.glyphs.get(0)]; // .notdef
    for (let i = 1; i < font.glyphs.length; i++) {
      const g = font.glyphs.get(i);
      if (g.unicode && allowedChars.has(String.fromCharCode(g.unicode))) {
        allowedGlyphs.push(g);
      }
    }

    const subsetFont = new opentype.Font({
      familyName: font.names.fontFamily?.en || 'SubsetFont',
      styleName: font.names.fontSubfamily?.en || 'Regular',
      unitsPerEm: font.unitsPerEm,
      ascender: font.ascender,
      descender: font.descender,
      glyphs: allowedGlyphs
    });

    const subsetAb = subsetFont.toArrayBuffer();
    return subsetAb;
  } catch (err) {
    console.error("subsetFontBuffer error fallback:", err);
    return fontBuffer;
  }
}

async function getSupabaseUser(authHeader, env) {
  if (!authHeader) return null;
  const res = await fetch(`${env.VITE_SUPABASE_URL}/auth/v1/user`, {
    headers: {
      'Authorization': authHeader,
      'apikey': env.VITE_SUPABASE_ANON_KEY,
    }
  });
  if (res.ok) return await res.json();
  return null;
}

// In-memory cache for PayPal OAuth access tokens
let cachedPaypalTokens = {};

async function getPaypalSandboxMode(supabaseUrl, serviceRoleKey, env) {
  let isSandbox = env.PAYPAL_SANDBOX_MODE === 'true' || env.PAYPAL_SANDBOX_MODE === true;
  try {
    const sRes = await fetch(`${supabaseUrl}/rest/v1/site_settings?key=eq.paypal_sandbox_mode&select=value`, {
      headers: { 'apikey': serviceRoleKey, 'Authorization': `Bearer ${serviceRoleKey}` }
    });
    if (sRes.ok) {
      const sData = await sRes.json();
      if (sData && sData.length > 0) {
        const val = sData[0].value;
        isSandbox = val === true || val === 'true';
      }
    }
  } catch (_) {}
  return isSandbox;
}

async function getPaypalAccessToken(env, isSandbox) {
  const clientId = isSandbox 
    ? (env.PAYPAL_SANDBOX_CLIENT_ID || env.PAYPAL_CLIENT_ID) 
    : (env.PAYPAL_CLIENT_ID || env.PAYPAL_SANDBOX_CLIENT_ID);
  const clientSecret = isSandbox 
    ? (env.PAYPAL_SANDBOX_CLIENT_SECRET || env.PAYPAL_CLIENT_SECRET) 
    : (env.PAYPAL_CLIENT_SECRET || env.PAYPAL_SANDBOX_CLIENT_SECRET);

  if (!clientId || !clientSecret) return null;

  const cacheKey = `${clientId}:${isSandbox}`;
  const now = Date.now();
  if (cachedPaypalTokens[cacheKey] && cachedPaypalTokens[cacheKey].expiresAt > now + 60000) {
    return cachedPaypalTokens[cacheKey];
  }

  const paypalHost = isSandbox ? "https://api-m.sandbox.paypal.com" : "https://api-m.paypal.com";
  const basicAuth = btoa(`${clientId}:${clientSecret}`);
  const tokenRes = await fetch(`${paypalHost}/v1/oauth2/token`, {
    method: 'POST',
    headers: {
      'Authorization': `Basic ${basicAuth}`,
      'Content-Type': 'application/x-www-form-urlencoded'
    },
    body: 'grant_type=client_credentials'
  });

  if (!tokenRes.ok) return null;
  const tokenData = await tokenRes.json();
  if (!tokenData.access_token) return null;

  const expiresInSec = tokenData.expires_in || 3600;
  const authObj = {
    token: tokenData.access_token,
    host: paypalHost,
    expiresAt: now + (expiresInSec * 1000)
  };
  cachedPaypalTokens[cacheKey] = authObj;
  return authObj;
}

async function verifyPaypalOrderCapture(paypalOrderId, expectedTotal, env, isSandbox) {
  if (!paypalOrderId) return null;
  const auth = await getPaypalAccessToken(env, isSandbox);
  if (!auth) return null;

  const orderRes = await fetch(`${auth.host}/v2/checkout/orders/${encodeURIComponent(paypalOrderId)}`, {
    headers: { 'Authorization': `Bearer ${auth.token}` }
  });

  if (!orderRes.ok) return null;
  const orderData = await orderRes.json();
  const capture = orderData.purchase_units?.[0]?.payments?.captures?.[0];
  if (orderData.status !== 'COMPLETED' || capture?.status !== 'COMPLETED') return null;
  if (capture.amount?.currency_code && capture.amount.currency_code !== 'USD') {
    console.warn(`PayPal capture currency mismatch: ${capture.amount.currency_code}`);
    return null;
  }

  if (expectedTotal !== null && expectedTotal !== undefined && expectedTotal > 0) {
    const capturedVal = parseFloat(capture.amount?.value || '0');
    if (capturedVal + 0.50 < expectedTotal) {
      console.warn(`PayPal capture amount underpaid: captured=${capturedVal}, expected=${expectedTotal}`);
      return null;
    }
  }

  return capture;
}

// Fungsi ini membungkus file mentah menjadi kontainer ZIP yang valid secara manual
// Ultra-fast Slicing-by-8 CRC32 table (Intel algorithm, ~5x faster in Cloudflare V8)
const CRC_TABLE_8 = new Uint32Array(256 * 8);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let j = 0; j < 8; j++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
  CRC_TABLE_8[i] = c;
}
for (let i = 0; i < 256; i++) {
  for (let k = 1; k < 8; k++) {
    CRC_TABLE_8[k * 256 + i] = (CRC_TABLE_8[(k - 1) * 256 + i] >>> 8) ^ CRC_TABLE_8[CRC_TABLE_8[(k - 1) * 256 + i] & 0xFF];
  }
}

function calculateCRC32(data) {
  const len = data.length;
  let crc = 0xFFFFFFFF;
  let i = 0;
  const rem = len & 7;
  const end = len - rem;

  if (data.buffer && data.byteOffset !== undefined) {
    const dv = new DataView(data.buffer, data.byteOffset, len);
    while (i < end) {
      const one = dv.getUint32(i, true) ^ crc;
      const two = dv.getUint32(i + 4, true);
      crc = CRC_TABLE_8[7 * 256 + (one & 0xFF)] ^
            CRC_TABLE_8[6 * 256 + ((one >>> 8) & 0xFF)] ^
            CRC_TABLE_8[5 * 256 + ((one >>> 16) & 0xFF)] ^
            CRC_TABLE_8[4 * 256 + (one >>> 24)] ^
            CRC_TABLE_8[3 * 256 + (two & 0xFF)] ^
            CRC_TABLE_8[2 * 256 + ((two >>> 8) & 0xFF)] ^
            CRC_TABLE_8[1 * 256 + ((two >>> 16) & 0xFF)] ^
            CRC_TABLE_8[two >>> 24];
      i += 8;
    }
  }

  while (i < len) {
    crc = (crc >>> 8) ^ CRC_TABLE_8[(crc ^ data[i]) & 0xFF];
    i++;
  }
  return (crc ^ 0xFFFFFFFF) >>> 0;
}

// --- OPENTYPE METADATA STAMPING (Pure DataView, <2ms, 0 design/kerning modification) ---
function encodeUTF16BE(str) {
  const bytes = new Uint8Array(str.length * 2);
  for (let i = 0; i < str.length; i++) {
    const code = str.charCodeAt(i);
    bytes[i * 2] = (code >> 8) & 0xff;
    bytes[i * 2 + 1] = code & 0xff;
  }
  return bytes;
}

function encodeASCII(str) {
  const bytes = new Uint8Array(str.length);
  for (let i = 0; i < str.length; i++) {
    bytes[i] = str.charCodeAt(i) & 0x7f;
  }
  return bytes;
}

function calculateTableChecksum(u8Array, offset, length) {
  let sum = 0;
  const view = new DataView(u8Array.buffer, u8Array.byteOffset, u8Array.byteLength);
  const nWords = (length + 3) >>> 2;
  for (let i = 0; i < nWords; i++) {
    const pos = offset + i * 4;
    let word = 0;
    if (pos + 4 <= offset + length) {
      word = view.getUint32(pos);
    } else {
      for (let b = 0; b < 4; b++) {
        const byteVal = (pos + b < offset + length) ? u8Array[pos + b] : 0;
        word = (word << 8) | byteVal;
      }
    }
    sum = (sum + word) >>> 0;
  }
  return sum;
}

function stampFontMetadata(fontBuffer, stamps) {
  try {
    const bytes = new Uint8Array(fontBuffer);
    if (bytes.length < 64) return fontBuffer;
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

    const sfntVersion = view.getUint32(0);
    const isOTF = sfntVersion === 0x4F54544F; // 'OTTO'
    const isTTF = sfntVersion === 0x00010000 || sfntVersion === 0x74727565; // TrueType or 'true'
    if (!isOTF && !isTTF) {
      return fontBuffer;
    }

    const numTables = view.getUint16(4);
    let nameTableDirOffset = -1;
    let nameTableOffset = 0;
    let nameTableLength = 0;
    let headTableOffset = -1;

    for (let i = 0; i < numTables; i++) {
      const dirOffset = 12 + i * 16;
      const tag = view.getUint32(dirOffset);
      if (tag === 0x6E616D65) { // 'name'
        nameTableDirOffset = dirOffset;
        nameTableOffset = view.getUint32(dirOffset + 8);
        nameTableLength = view.getUint32(dirOffset + 12);
      } else if (tag === 0x68656164) { // 'head'
        headTableOffset = view.getUint32(dirOffset + 8);
      }
    }

    if (nameTableDirOffset === -1 || nameTableOffset === 0) {
      return fontBuffer;
    }

    const format = view.getUint16(nameTableOffset);
    if (format !== 0 && format !== 1) {
      return fontBuffer;
    }

    const existingCount = view.getUint16(nameTableOffset + 2);
    const existingStringOffset = view.getUint16(nameTableOffset + 4);
    const existingStringBase = nameTableOffset + existingStringOffset;

    const records = [];
    const stampedNameIds = new Set();
    if (stamps.uniqueId) stampedNameIds.add(3);
    if (stamps.licenseDescription) stampedNameIds.add(13);
    if (stamps.licenseUrl) stampedNameIds.add(14);
    if (stamps.vendorUrl) stampedNameIds.add(11);
    if (stamps.trademark) stampedNameIds.add(7);

    for (let i = 0; i < existingCount; i++) {
      const recOffset = nameTableOffset + 6 + i * 12;
      const platformID = view.getUint16(recOffset);
      const encodingID = view.getUint16(recOffset + 2);
      const languageID = view.getUint16(recOffset + 4);
      const nameID = view.getUint16(recOffset + 6);
      const length = view.getUint16(recOffset + 8);
      const strOffset = view.getUint16(recOffset + 10);

      if (stampedNameIds.has(nameID)) {
        continue;
      }

      const strBytes = bytes.slice(existingStringBase + strOffset, existingStringBase + strOffset + length);
      records.push({ platformID, encodingID, languageID, nameID, data: strBytes });
    }

    const stampEntries = [
      { nameID: 3, val: stamps.uniqueId },
      { nameID: 7, val: stamps.trademark },
      { nameID: 11, val: stamps.vendorUrl },
      { nameID: 13, val: stamps.licenseDescription },
      { nameID: 14, val: stamps.licenseUrl },
    ];

    for (const entry of stampEntries) {
      if (!entry.val) continue;
      // Windows Unicode BMP (UTF-16BE)
      records.push({
        platformID: 3,
        encodingID: 1,
        languageID: 0x0409,
        nameID: entry.nameID,
        data: encodeUTF16BE(entry.val)
      });
      // Mac Roman (ASCII)
      records.push({
        platformID: 1,
        encodingID: 0,
        languageID: 0,
        nameID: entry.nameID,
        data: encodeASCII(entry.val)
      });
    }

    records.sort((a, b) => {
      if (a.platformID !== b.platformID) return a.platformID - b.platformID;
      if (a.encodingID !== b.encodingID) return a.encodingID - b.encodingID;
      if (a.languageID !== b.languageID) return a.languageID - b.languageID;
      return a.nameID - b.nameID;
    });

    const headerSize = 6;
    const recordsSize = records.length * 12;
    const stringOffset = headerSize + recordsSize;
    let totalStringSize = 0;
    for (const r of records) {
      totalStringSize += r.data.length;
    }

    const newNameTableLength = stringOffset + totalStringSize;
    const newNameTable = new Uint8Array(newNameTableLength);
    const nameView = new DataView(newNameTable.buffer);

    nameView.setUint16(0, 0);
    nameView.setUint16(2, records.length);
    nameView.setUint16(4, stringOffset);

    let curStringOffset = 0;
    for (let i = 0; i < records.length; i++) {
      const r = records[i];
      const recOffset = 6 + i * 12;
      nameView.setUint16(recOffset, r.platformID);
      nameView.setUint16(recOffset + 2, r.encodingID);
      nameView.setUint16(recOffset + 4, r.languageID);
      nameView.setUint16(recOffset + 6, r.nameID);
      nameView.setUint16(recOffset + 8, r.data.length);
      nameView.setUint16(recOffset + 10, curStringOffset);

      newNameTable.set(r.data, stringOffset + curStringOffset);
      curStringOffset += r.data.length;
    }

    const paddedOldLength = (bytes.length + 3) & ~3;
    const newTotalLength = paddedOldLength + newNameTableLength;
    const resultBytes = new Uint8Array(newTotalLength);
    resultBytes.set(bytes, 0);
    resultBytes.set(newNameTable, paddedOldLength);

    const resultView = new DataView(resultBytes.buffer);
    resultView.setUint32(nameTableDirOffset + 8, paddedOldLength);
    resultView.setUint32(nameTableDirOffset + 12, newNameTableLength);

    const newChecksum = calculateTableChecksum(resultBytes, paddedOldLength, newNameTableLength);
    resultView.setUint32(nameTableDirOffset + 4, newChecksum);

    if (headTableOffset > 0 && headTableOffset + 12 <= resultBytes.length) {
      resultView.setUint32(headTableOffset + 8, 0);
      const wholeFileChecksum = calculateTableChecksum(resultBytes, 0, resultBytes.length);
      const adjustment = (0xB1B0AFBA - wholeFileChecksum) >>> 0;
      resultView.setUint32(headTableOffset + 8, adjustment);
    }

    return resultBytes.buffer;
  } catch (err) {
    console.error("stampFontMetadata error fallback:", err);
    return fontBuffer;
  }
}

// --- STAMP SLOT (per-visitor fingerprint on top of a shared edge cache) ---
// Panduan internal: edge cache menyimpan SATU biner per URL (stempel berisi placeholder STAMP_SLOT).
// Tiap request, 17 karakter placeholder ditimpa in-place dengan sidik jari pengunjung (waktu + hash IP),
// lalu checksum tabel 'name' & head.checkSumAdjustment diperbarui secara inkremental. O(ukuran tabel name), bukan O(ukuran font).
const STAMP_SLOT = 'ZZZZZZZZ-ZZZZZZZZ'; // 17 char, ASCII, dipakai di nameID 3 & 13
const STAMP_SLOT_LEN = STAMP_SLOT.length;

function findSfntTable(view, tagU32) {
  const numTables = view.getUint16(4);
  for (let i = 0; i < numTables; i++) {
    const d = 12 + i * 16;
    if (d + 16 > view.byteLength) break;
    if (view.getUint32(d) === tagU32) {
      return { dirOffset: d, offset: view.getUint32(d + 8), length: view.getUint32(d + 12) };
    }
  }
  return null;
}

// --- SFNT CMAP PUA PROJECTION (Pure DataView, <5ms, 100% GSUB/GPOS/fvar/gvar intact) ---
const CMAP_METRIC_START = 0x21;
const CMAP_METRIC_COUNT = 94;
const CMAP_PLANE_ORIGIN = 0xF100;
const CMAP_KEY_SALT = '::sqbt_m26';

function buildCmapPermutation(fontKey) {
  const key = `${fontKey}${CMAP_KEY_SALT}`;
  let h = 0x811c9dc5;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  let s = h || 0x12345678;
  const nextRand = () => {
    s = (s + 0x6D2B79F5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const perm = new Uint8Array(CMAP_METRIC_COUNT);
  for (let i = 0; i < CMAP_METRIC_COUNT; i++) perm[i] = i;
  for (let i = CMAP_METRIC_COUNT - 1; i > 0; i--) {
    const j = Math.floor(nextRand() * (i + 1));
    const tmp = perm[i];
    perm[i] = perm[j];
    perm[j] = tmp;
  }
  return perm;
}

function parseCmapSubtable(view, cmapOffset, subtableRelOffset) {
  const off = cmapOffset + subtableRelOffset;
  if (off + 4 > view.byteLength) return null;
  const format = view.getUint16(off);
  const map = new Map();

  if (format === 12) {
    if (off + 16 > view.byteLength) return null;
    const numGroups = view.getUint32(off + 12);
    for (let i = 0; i < numGroups; i++) {
      const gOff = off + 16 + i * 12;
      if (gOff + 12 > view.byteLength) break;
      const startCp = view.getUint32(gOff);
      const endCp = view.getUint32(gOff + 4);
      const startGid = view.getUint32(gOff + 8);
      const count = Math.min(endCp - startCp + 1, 65536);
      for (let k = 0; k < count; k++) {
        const gid = startGid + k;
        if (gid > 0 && gid < 65536) map.set(startCp + k, gid);
      }
    }
    return map;
  }

  if (format === 4) {
    if (off + 14 > view.byteLength) return null;
    const segCountX2 = view.getUint16(off + 6);
    const segCount = segCountX2 >>> 1;
    const endCodesOff = off + 14;
    const startCodesOff = endCodesOff + segCountX2 + 2;
    const idDeltasOff = startCodesOff + segCountX2;
    const idRangeOffsOff = idDeltasOff + segCountX2;
    if (idRangeOffsOff + segCountX2 > view.byteLength) return null;

    for (let i = 0; i < segCount; i++) {
      const endCode = view.getUint16(endCodesOff + i * 2);
      const startCode = view.getUint16(startCodesOff + i * 2);
      if (startCode === 0xFFFF && endCode === 0xFFFF) break;
      const idDelta = view.getInt16(idDeltasOff + i * 2);
      const idRangeOffset = view.getUint16(idRangeOffsOff + i * 2);
      const rangePos = idRangeOffsOff + i * 2;

      for (let cp = startCode; cp <= endCode; cp++) {
        let gid = 0;
        if (idRangeOffset === 0) {
          gid = (cp + idDelta) & 0xFFFF;
        } else {
          const gidPos = rangePos + idRangeOffset + (cp - startCode) * 2;
          if (gidPos + 2 <= view.byteLength) {
            const raw = view.getUint16(gidPos);
            gid = raw !== 0 ? ((raw + idDelta) & 0xFFFF) : 0;
          }
        }
        if (gid !== 0) map.set(cp, gid);
      }
    }
    return map;
  }
  return null;
}

function buildCmapFormat4(bmpEntries) {
  const segments = [];
  for (let i = 0; i < bmpEntries.length; i++) {
    const [cp, gid] = bmpEntries[i];
    if (cp >= 0xFFFF) continue;
    const last = segments[segments.length - 1];
    if (last && cp === last.end + 1 && gid === last.startGid + (cp - last.start)) {
      last.end = cp;
    } else {
      segments.push({ start: cp, end: cp, startGid: gid });
    }
  }
  segments.push({ start: 0xFFFF, end: 0xFFFF, startGid: 0, isSentinel: true });

  const segCount = segments.length;
  const segCountX2 = segCount * 2;
  const length = 16 + segCount * 8;
  if (length > 65535) return null;

  const entrySelector = Math.floor(Math.log2(segCount));
  const searchRange = 2 * (1 << entrySelector);
  const rangeShift = segCountX2 - searchRange;

  const buf = new Uint8Array(length);
  const dv = new DataView(buf.buffer);
  dv.setUint16(0, 4);
  dv.setUint16(2, length);
  dv.setUint16(4, 0);
  dv.setUint16(6, segCountX2);
  dv.setUint16(8, searchRange);
  dv.setUint16(10, entrySelector);
  dv.setUint16(12, rangeShift);

  const endOff = 14;
  const startOff = endOff + segCountX2 + 2;
  const deltaOff = startOff + segCountX2;
  const rangeOff = deltaOff + segCountX2;

  for (let i = 0; i < segCount; i++) {
    const seg = segments[i];
    dv.setUint16(endOff + i * 2, seg.end);
    dv.setUint16(startOff + i * 2, seg.start);
    const delta = seg.isSentinel ? 1 : ((seg.startGid - seg.start) & 0xFFFF);
    dv.setUint16(deltaOff + i * 2, delta);
    dv.setUint16(rangeOff + i * 2, 0);
  }
  return buf;
}

function buildCmapFormat12(allEntries) {
  const groups = [];
  for (let i = 0; i < allEntries.length; i++) {
    const [cp, gid] = allEntries[i];
    const last = groups[groups.length - 1];
    if (last && cp === last.end + 1 && gid === last.startGid + (cp - last.start)) {
      last.end = cp;
    } else {
      groups.push({ start: cp, end: cp, startGid: gid });
    }
  }
  const length = 16 + groups.length * 12;
  const buf = new Uint8Array(length);
  const dv = new DataView(buf.buffer);
  dv.setUint16(0, 12);
  dv.setUint16(2, 0);
  dv.setUint32(4, length);
  dv.setUint32(8, 0);
  dv.setUint32(12, groups.length);
  for (let i = 0; i < groups.length; i++) {
    const g = groups[i];
    const o = 16 + i * 12;
    dv.setUint32(o, g.start);
    dv.setUint32(o + 4, g.end);
    dv.setUint32(o + 8, g.startGid);
  }
  return buf;
}

function remapFontCmapBuffer(fontBuffer, fontKey) {
  try {
    const bytes = new Uint8Array(fontBuffer);
    if (bytes.length < 64) return fontBuffer;
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const sfntVersion = view.getUint32(0);
    const isOTF = sfntVersion === 0x4F54544F;
    const isTTF = sfntVersion === 0x00010000 || sfntVersion === 0x74727565;
    if (!isOTF && !isTTF) return fontBuffer;

    const numTables = view.getUint16(4);
    const tables = [];
    let cmapInfo = null;

    for (let i = 0; i < numTables; i++) {
      const dir = 12 + i * 16;
      const tag = view.getUint32(dir);
      const offset = view.getUint32(dir + 8);
      const length = view.getUint32(dir + 12);
      if (offset + length > bytes.length) return fontBuffer;
      const entry = { tag, data: bytes.subarray(offset, offset + length) };
      tables.push(entry);
      if (tag === 0x636D6170) cmapInfo = { offset, length, entry };
    }
    if (!cmapInfo) return fontBuffer;

    const cmapNumTables = view.getUint16(cmapInfo.offset + 2);
    let bestFormat12 = -1;
    let bestFormat4 = -1;
    for (let i = 0; i < cmapNumTables; i++) {
      const recOff = cmapInfo.offset + 4 + i * 8;
      if (recOff + 8 > bytes.length) break;
      const pid = view.getUint16(recOff);
      const eid = view.getUint16(recOff + 2);
      const subRel = view.getUint32(recOff + 4);
      if (cmapInfo.offset + subRel + 2 > bytes.length) continue;
      const fmt = view.getUint16(cmapInfo.offset + subRel);
      if (fmt === 12 && (pid === 3 || pid === 0)) bestFormat12 = subRel;
      if (fmt === 4 && ((pid === 3 && eid === 1) || (pid === 0 && eid === 3) || bestFormat4 === -1)) {
        bestFormat4 = subRel;
      }
    }

    const origMap = bestFormat12 !== -1
      ? parseCmapSubtable(view, cmapInfo.offset, bestFormat12)
      : (bestFormat4 !== -1 ? parseCmapSubtable(view, cmapInfo.offset, bestFormat4) : null);

    if (!origMap || origMap.size === 0) return fontBuffer;

    const perm = buildCmapPermutation(fontKey);
    const newMap = new Map();
    let hasNonBmp = false;

    for (const [cp, gid] of origMap.entries()) {
      if (cp >= CMAP_METRIC_START && cp < CMAP_METRIC_START + CMAP_METRIC_COUNT) {
        newMap.set(CMAP_PLANE_ORIGIN + perm[cp - CMAP_METRIC_START], gid);
      } else if (cp >= CMAP_PLANE_ORIGIN && cp < CMAP_PLANE_ORIGIN + CMAP_METRIC_COUNT) {
        continue;
      } else {
        newMap.set(cp, gid);
        if (cp > 0xFFFF) hasNonBmp = true;
      }
    }

    const allEntries = Array.from(newMap.entries()).sort((a, b) => a[0] - b[0]);
    const bmpEntries = allEntries.filter(([cp]) => cp <= 0xFFFF);

    const f4 = buildCmapFormat4(bmpEntries);
    if (!f4) return fontBuffer;
    const f12 = hasNonBmp ? buildCmapFormat12(allEntries) : null;

    const records = f12
      ? [
          { pid: 0, eid: 3, target: 'f4' },
          { pid: 0, eid: 4, target: 'f12' },
          { pid: 3, eid: 1, target: 'f4' },
          { pid: 3, eid: 10, target: 'f12' }
        ]
      : [
          { pid: 0, eid: 3, target: 'f4' },
          { pid: 3, eid: 1, target: 'f4' }
        ];

    const headerSize = 4 + records.length * 8;
    const f4Offset = headerSize;
    const f12Offset = f12 ? ((f4Offset + f4.length + 3) & ~3) : 0;
    const newCmapLen = f12 ? (f12Offset + f12.length) : (f4Offset + f4.length);
    const newCmap = new Uint8Array(newCmapLen);
    const cdv = new DataView(newCmap.buffer);
    cdv.setUint16(0, 0);
    cdv.setUint16(2, records.length);
    for (let i = 0; i < records.length; i++) {
      const r = records[i];
      const o = 4 + i * 8;
      cdv.setUint16(o, r.pid);
      cdv.setUint16(o + 2, r.eid);
      cdv.setUint32(o + 4, r.target === 'f4' ? f4Offset : f12Offset);
    }
    newCmap.set(f4, f4Offset);
    if (f12) newCmap.set(f12, f12Offset);

    cmapInfo.entry.data = newCmap;

    // Strip 'post' table to Format 3.0 (32-byte header, zero PostScript glyph name strings)
    for (let i = 0; i < tables.length; i++) {
      if (tables[i].tag === 0x706F7374 && tables[i].data.length >= 32) { // 'post'
        const postV3 = new Uint8Array(32);
        postV3.set(tables[i].data.subarray(0, 32), 0);
        const pdv = new DataView(postV3.buffer);
        pdv.setUint32(0, 0x00030000); // Format 3.0
        tables[i].data = postV3;
        break;
      }
    }

    const dirSize = 12 + tables.length * 16;
    let totalSize = (dirSize + 3) & ~3;
    for (const t of tables) totalSize += (t.data.length + 3) & ~3;

    const out = new Uint8Array(totalSize);
    const odv = new DataView(out.buffer);
    out.set(bytes.subarray(0, 12), 0);

    let writeOffset = (dirSize + 3) & ~3;
    let headWriteOffset = -1;

    for (let i = 0; i < tables.length; i++) {
      const t = tables[i];
      const dir = 12 + i * 16;
      out.set(t.data, writeOffset);
      if (t.tag === 0x68656164) {
        headWriteOffset = writeOffset;
        odv.setUint32(headWriteOffset + 8, 0);
      }
      const cs = calculateTableChecksum(out, writeOffset, t.data.length);
      odv.setUint32(dir, t.tag);
      odv.setUint32(dir + 4, cs);
      odv.setUint32(dir + 8, writeOffset);
      odv.setUint32(dir + 12, t.data.length);
      writeOffset += (t.data.length + 3) & ~3;
    }

    if (headWriteOffset !== -1) {
      const totalCs = calculateTableChecksum(out, 0, out.length);
      odv.setUint32(headWriteOffset + 8, (0xB1B0AFBA - totalCs) >>> 0);
    }

    return out.buffer;
  } catch (err) {
    console.error('remapFontCmapBuffer fallback:', err);
    return fontBuffer;
  }
}

// Cari posisi placeholder di tabel 'name' (UTF-16BE untuk platform 3, ASCII untuk platform 1).
// Hasil: string "pos:wide,pos:wide" untuk disimpan di header cache. String kosong = tidak ada slot.
function locateStampSlots(buffer) {
  try {
    const bytes = new Uint8Array(buffer);
    if (bytes.length < 64) return '';
    const view = new DataView(buffer);
    const nm = findSfntTable(view, 0x6E616D65); // 'name'
    if (!nm || nm.offset + nm.length > bytes.length) return '';
    const end = nm.offset + nm.length;
    const slots = [];
    const first = STAMP_SLOT.charCodeAt(0);
    for (let p = nm.offset; p + STAMP_SLOT_LEN <= end; p++) {
      if (bytes[p] !== first) continue;
      let ok = true;
      for (let k = 1; k < STAMP_SLOT_LEN; k++) {
        if (bytes[p + k] !== STAMP_SLOT.charCodeAt(k)) { ok = false; break; }
      }
      if (ok) { slots.push(`${p}:0`); p += STAMP_SLOT_LEN - 1; }
    }
    for (let p = nm.offset; p + STAMP_SLOT_LEN * 2 <= end; p++) {
      if (bytes[p] !== 0 || bytes[p + 1] !== first) continue;
      let ok = true;
      for (let k = 1; k < STAMP_SLOT_LEN; k++) {
        if (bytes[p + k * 2] !== 0 || bytes[p + k * 2 + 1] !== STAMP_SLOT.charCodeAt(k)) { ok = false; break; }
      }
      if (ok) { slots.push(`${p}:1`); p += STAMP_SLOT_LEN * 2 - 1; }
    }
    return slots.join(',');
  } catch (e) {
    return '';
  }
}

// Sidik jari 17 char: 8 char waktu (base36) + '-' + 8 char hash IP (HMAC, tidak bisa dibalik tanpa secret).
async function buildVisitorStamp(secret, ip) {
  const t = Date.now().toString(36).toUpperCase().padStart(8, '0').slice(-8);
  const h = (await signHMAC(secret, ip)).slice(0, 8).toUpperCase();
  return `${t}-${h}`;
}

// maskedBuffer = biner dari cache (sudah di-mask). toggleInPlace(u8) = XOR 512 byte pertama langsung di array (simetris).
// Hanya SATU salinan buffer dibuat per request (murah untuk CPU limit Workers).
function personalizeStamp(maskedBuffer, slotsHeader, stampValue, toggleInPlace) {
  try {
    if (!slotsHeader || stampValue.length !== STAMP_SLOT_LEN) return maskedBuffer;
    const slots = slotsHeader.split(',').map(s => {
      const [p, w] = s.split(':');
      return { pos: parseInt(p, 10), wide: w === '1' };
    });

    const buffer = maskedBuffer.slice(0); // satu-satunya salinan; cache tidak tersentuh
    const bytes = new Uint8Array(buffer);
    const view = new DataView(buffer);
    toggleInPlace(bytes); // unmask 512 byte pertama (direktori tabel & mungkin head)

    const nm = findSfntTable(view, 0x6E616D65);
    const hd = findSfntTable(view, 0x68656164);
    if (!nm || nm.offset + nm.length > bytes.length) return maskedBuffer;

    // Validasi: semua slot harus ada di dalam tabel name dan masih berisi placeholder
    for (const s of slots) {
      const span = s.wide ? STAMP_SLOT_LEN * 2 : STAMP_SLOT_LEN;
      if (!(s.pos >= nm.offset && s.pos + span <= nm.offset + nm.length)) return maskedBuffer;
    }

    const oldSum = calculateTableChecksum(bytes, nm.offset, nm.length);
    for (const s of slots) {
      for (let k = 0; k < STAMP_SLOT_LEN; k++) {
        const c = stampValue.charCodeAt(k) & 0x7f;
        if (s.wide) { bytes[s.pos + k * 2] = 0; bytes[s.pos + k * 2 + 1] = c; }
        else { bytes[s.pos + k] = c; }
      }
    }
    const newSum = calculateTableChecksum(bytes, nm.offset, nm.length);
    const delta = (newSum - oldSum) >>> 0;

    // checksum tabel name di direktori
    view.setUint32(nm.dirOffset + 4, newSum);
    // Checksum seluruh file ikut berubah 2*delta (isi tabel + kolom checksum di direktori)
    if (hd && hd.offset > 0 && hd.offset + 12 <= bytes.length) {
      const adj = view.getUint32(hd.offset + 8);
      view.setUint32(hd.offset + 8, (adj - 2 * delta) >>> 0);
    }
    toggleInPlace(bytes); // mask ulang sebelum dikirim
    return buffer;
  } catch (e) {
    return maskedBuffer;
  }
}

// In-memory rate limiter for sensitive authentication & recovery endpoints
const resetRateLimitMap = new Map();
function checkResetRateLimit(ip, limit = 5, windowMs = 900000) {
  const now = Date.now();
  if (resetRateLimitMap.size > 5000) {
    for (const [key, val] of resetRateLimitMap.entries()) {
      if (now > val.resetTime) resetRateLimitMap.delete(key);
    }
    if (resetRateLimitMap.size > 5000) resetRateLimitMap.clear();
  }
  const record = resetRateLimitMap.get(ip) || { count: 0, resetTime: now + windowMs };
  if (now > record.resetTime) {
    record.count = 1;
    record.resetTime = now + windowMs;
    resetRateLimitMap.set(ip, record);
    return true;
  }
  if (record.count >= limit) {
    return false;
  }
  record.count++;
  resetRateLimitMap.set(ip, record);
  return true;
}

// Catat log forensik ke Supabase di background (asinkron tanpa menghalangi respon font)
function logForensicAccess(env, ctx, { fontName, stamp, clientIp, country, userAgent, referer }) {
  if (!ctx || !ctx.waitUntil || !stamp) return;
  
  // Anti-spam throttling: maks 1 log per IP per font per 1 jam agar kuota database Supabase tetap hemat
  const throttleKey = `fnlog_${clientIp}_${fontName}`;
  if (!checkResetRateLimit(throttleKey, 1, 3600000)) {
    return;
  }

  const supabaseUrl = env.SUPABASE_URL || env.VITE_SUPABASE_URL;
  const serviceRoleKey = env.SUPABASE_SERVICE_ROLE_KEY || env.VITE_SUPABASE_ANON_KEY;
  if (!supabaseUrl || !serviceRoleKey) return;

  const [stampTime, ipHash] = stamp.split('-');

  ctx.waitUntil(
    fetch(`${supabaseUrl}/rest/v1/font_access_logs`, {
      method: 'POST',
      headers: {
        'apikey': serviceRoleKey,
        'Authorization': `Bearer ${serviceRoleKey}`,
        'Content-Type': 'application/json',
        'Prefer': 'return=minimal'
      },
      body: JSON.stringify({
        font_name: fontName,
        stamp_time: stampTime || '',
        ip_hash: ipHash || '',
        client_ip: clientIp,
        country: country || null,
        user_agent: (userAgent || '').slice(0, 255),
        referer: (referer || '').slice(0, 255)
      })
    }).catch(() => {})
  );
}

function isAllowedSource(val) {
  if (!val) return false;
  try {
    const parsed = val.startsWith('http://') || val.startsWith('https://')
      ? new URL(val)
      : new URL(`https://${val}`);
    const hostname = parsed.hostname.toLowerCase();
    return (
      hostname === 'bombastype.com' ||
      hostname.endsWith('.bombastype.com') ||
      hostname === 'bombastype.workers.dev' ||
      hostname.endsWith('.bombastype.workers.dev') ||
      hostname === 'subqi.com' ||
      hostname.endsWith('.subqi.com') ||
      hostname === 'subqi.workers.dev' ||
      hostname.endsWith('.subqi.workers.dev') ||
      hostname === 'fontcanvas.pages.dev' ||
      hostname.endsWith('.fontcanvas.pages.dev') ||
      (hostname.endsWith('.workers.dev') && hostname.includes('fontcanvas')) ||
      hostname === 'localhost' ||
      hostname === '127.0.0.1'
    );
  } catch (_) {
    return false;
  }
}

async function fetchFileBuffer(fileName, env, options = {}) {
  if (fileName.includes('..') || fileName.includes('\\')) return null;

  // 1. Ambil dari R2 (cek folder tester/ jika preferTester aktif, selain itu ambil dari root)
  let object = null;
  if (options.preferTester) {
    object = await env.R2_BUCKET.get('tester/' + fileName);
  }
  if (!object && !options.onlyTester) {
    object = await env.R2_BUCKET.get(fileName);
  }
  if (object) return { body: await object.arrayBuffer(), contentType: object.httpMetadata?.contentType };

  // 2. Proteksi Anti-Open-Proxy: Jika fileName memiliki ekstensi font (.otf, .ttf, .woff, .woff2),
  // jangan teruskan ke Google Drive karena file R2 yang hilang tidak boleh menjadi request Drive liar.
  const isFontExtension = /\.(otf|ttf|woff2?)$/i.test(fileName);
  if (isFontExtension) {
    return null;
  }

  // 3. Fallback Google Drive ID (Hanya untuk legacy alphanumeric Drive ID)
  const isValidDriveId = /^[a-zA-Z0-9_-]{25,45}$/.test(fileName);
  if (!isValidDriveId) {
    return null;
  }

  const driveUrl = `https://lh3.googleusercontent.com/d/${fileName}`;
  let res = await fetch(driveUrl);

  // Fallback ke uc?export=download jika lh3 gagal atau dibatasi
  if (!res.ok || (res.headers.get('content-type') || '').includes('text/html')) {
    const fallbackUrl = `https://drive.google.com/uc?export=download&id=${fileName}&confirm=t`;
    const fallbackRes = await fetch(fallbackUrl);
    if (fallbackRes.ok) {
      res = fallbackRes;
    }
  }
  
  if (res.ok) {
    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    const contentLength = parseInt(res.headers.get('content-length') || '0', 10);
    
    // Proteksi: Maksimal ukuran file 15MB (mencegah proxy download film/file besar)
    if (contentLength > 15 * 1024 * 1024) {
      console.error(`DRIVE_REJECTED_OVERSIZED: ${fileName} (${contentLength} bytes)`);
      return null;
    }

    // Proteksi: Tolak jika HTML, video, audio
    if (
      contentType.includes('text/html') || 
      contentType.includes('video/') || 
      contentType.includes('audio/')
    ) {
      return null;
    }

    return { body: await res.arrayBuffer(), contentType: contentType };
  }

  return null;
}

function createMultiZip(files) {
  const date = new Date();
  const time = ((date.getHours() << 11) | (date.getMinutes() << 5) | (date.getSeconds() >> 1));
  const dte = (((date.getFullYear() - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate());
  
  let offset = 0;
  let centralDirectory = [];
  let zipParts = [];

  files.forEach(file => {
    const fileContent = new Uint8Array(file.content);
    const crc = calculateCRC32(fileContent); // FIXED: Hitung CRC32 asli
    const utf8 = new TextEncoder().encode(file.name);
    
    // 1. Local File Header (30 bytes + filename)
    const header = new Uint8Array(30 + utf8.length);
    const view = new DataView(header.buffer);
    view.setUint32(0, 0x04034b50, true); 
    view.setUint16(4, 20, true);         // Version needed: 2.0
    view.setUint16(8, 0, true);          // Method: 0 (Stored)
    view.setUint16(10, time, true); 
    view.setUint16(12, dte, true);
    view.setUint32(14, crc, true);       // FIXED: Masukkan CRC32
    view.setUint32(18, fileContent.byteLength, true); 
    view.setUint32(22, fileContent.byteLength, true);
    view.setUint16(26, utf8.length, true); 
    header.set(utf8, 30);
    
    zipParts.push(header, fileContent);

    // 2. Central Directory Header (46 bytes + filename)
    const cd = new Uint8Array(46 + utf8.length);
    const cdView = new DataView(cd.buffer);
    cdView.setUint32(0, 0x02014b50, true); 
    cdView.setUint16(4, 20, true);         // Version made by
    cdView.setUint16(6, 20, true);         // Version needed
    cdView.setUint16(10, 0, true);         // Method: 0 (Stored)
    cdView.setUint16(12, time, true); 
    cdView.setUint16(14, dte, true);
    cdView.setUint32(16, crc, true);       // FIXED: Masukkan CRC32
    cdView.setUint32(20, fileContent.byteLength, true); 
    cdView.setUint32(24, fileContent.byteLength, true);
    cdView.setUint16(28, utf8.length, true); 
    cdView.setUint32(42, offset, true); 
    cd.set(utf8, 46);
    centralDirectory.push(cd);

    offset += header.byteLength + fileContent.byteLength;
  });

  const cdTotalLen = centralDirectory.reduce((acc, curr) => acc + curr.length, 0);
  const result = new Uint8Array(offset + cdTotalLen + 22);
  let curPos = 0;
  [...zipParts, ...centralDirectory].forEach(part => { result.set(part, curPos); curPos += part.length; });

  const eocdView = new DataView(result.buffer, offset + cdTotalLen);
  eocdView.setUint32(0, 0x06054b50, true); 
  eocdView.setUint16(8, files.length, true); 
  eocdView.setUint16(10, files.length, true); 
  eocdView.setUint32(12, cdTotalLen, true); 
  eocdView.setUint32(16, offset, true);

  return result;
}

// FUNGSI BARU: Cek apakah user ada di tabel fontadmin
async function isUserAdmin(userId, env) {
  try {
    const authKey = env.SUPABASE_SERVICE_ROLE_KEY || env.VITE_SUPABASE_ANON_KEY;
    const res = await fetch(
      `${env.VITE_SUPABASE_URL}/rest/v1/fontadmin?id=eq.${userId}&select=id`,
      { 
        headers: { 
          'apikey': authKey, 
          'Authorization': `Bearer ${authKey}`,
          'Accept': 'application/json',
          'Content-Type': 'application/json'
        } 
      }
    );
    if (!res.ok) return false;
    const data = await res.json();
    return data && data.length > 0; // Jika ID ada di tabel fontadmin, return true
  } catch (e) { return false; }
}

const DEFAULT_EMAIL_TEMPLATE = {
  subject: "Your Font License Order #[ORDER_ID] is Ready — BombasType",
  heading: "Thank you for your purchase, [BUYER_NAME]",
  intro_text: "Your commercial font packages and license certificates are prepared below. Please keep your Order ID safe as archival proof of your licensed usage rights.",
  warning_title: "Security & Direct Download Notice",
  warning_text: "Direct download packages are active for 7 days or up to 7 downloads to safeguard intellectual property against link sharing. You may also access your typography library permanently anytime inside your User Vault.",
  vault_url: "https://bombastype.com/user/auth",
  canvas_vip_enabled: true,
  canvas_url: "https://canvas.bombastype.com",
  canvas_heading: "Font Canvas VIP Access Unlocked!",
  canvas_text: "As our verified commercial font licensee, you receive complimentary VIP access to Font Canvas — our web-based typography creator app:",
  footer_text: "Questions or special inquiries? Reply directly to this letter.<br>© BombasType Studio. All rights reserved."
};

const DEFAULT_COUPON_EMAIL_TEMPLATE = {
  subject: "Exclusive [DISCOUNT] Off Voucher — BombasType",
  heading: "Exclusive VIP Voucher For You",
  intro_text: "Hello [BUYER_NAME], here is an exclusive discount code for your next commercial font license acquisition from our foundry catalog.",
  discount_label: "YOUR PRIVILEGED DISCOUNT",
  button_text: "Claim Voucher & Browse Catalog →",
  footer_text: "Questions or special inquiries? Reply directly to this letter.<br>© BombasType Studio. All rights reserved."
};

const GAS_ACCOUNT_MAP = {
  "AKfycbyy": "bombastype@gmail.com",
  "AKfycbzH": "bombastypetwo@gmail.com",
  "AKfycbyv": "bombastypebot@gmail.com"
};

function resolveGasSender(resSender, url) {
  if (resSender && resSender.includes('@')) return resSender;
  const target = (url || "") + " " + (resSender || "");
  for (const [key, email] of Object.entries(GAS_ACCOUNT_MAP)) {
    if (target.includes(key)) return email;
  }
  if (url && url.includes('=')) {
    const parts = url.split('=');
    if (parts[0].includes('@')) return parts[0].trim();
  }
  if (url && url.includes('#')) {
    const parts = url.split('#');
    if (parts[1] && parts[1].includes('@')) return parts[1].trim();
  }
  return resSender || null;
}

function parseGasEntry(rawEntry, fallbackIndex = 0) {
  if (!rawEntry) return { url: "", email: `Account #${fallbackIndex + 1}` };
  const str = rawEntry.trim();
  let email = null;
  let url = str;

  // Format 1: email@domain.com=https://script.google.com/...
  if (str.includes('=')) {
    const parts = str.split('=');
    if (parts[0].includes('@')) {
      email = parts[0].trim();
      url = parts.slice(1).join('=').trim();
    }
  }
  // Format 2: https://script.google.com/...#email@domain.com
  else if (str.includes('#')) {
    const parts = str.split('#');
    url = parts[0].trim();
    if (parts[1] && parts[1].includes('@')) {
      email = parts[1].trim();
    }
  }

  // Format 3: Static Map Fallback
  if (!email) {
    email = resolveGasSender(null, url);
  }

  return {
    url,
    email: email || `Account #${fallbackIndex + 1}`
  };
}

async function getSmartPrioritizedGasAccounts(gasUrls, recipientEmail, env) {
  const cleanRecipient = (recipientEmail || "").trim().toLowerCase();
  const accounts = gasUrls.map((entry, idx) => parseGasEntry(entry, idx));
  const filtered = accounts.filter(acc => acc.email.toLowerCase() !== cleanRecipient);
  const candidates = filtered.length > 0 ? filtered : accounts;

  // Use cached quota if env is provided to avoid latency
  let cachedData = null;
  if (env) {
    try {
      cachedData = await getCachedGasQuota(gasUrls, env, false);
    } catch (_) {}
  }

  const withQuotas = candidates.map(acc => {
    let quota = 100;
    if (cachedData?.accounts) {
      const match = cachedData.accounts.find(c => c.url === acc.url || c.email === acc.email);
      if (match && typeof match.remaining === 'number') {
        quota = match.remaining;
      }
    }
    return { ...acc, quota };
  });

  return withQuotas
    .sort(() => Math.random() - 0.5)
    .sort((a, b) => b.quota - a.quota);
}

async function fetchAndSaveGasQuotaCache(gasUrls, env) {
  const supabaseUrl = env.SUPABASE_URL || env.VITE_SUPABASE_URL;
  const serviceRoleKey = env.SUPABASE_SERVICE_ROLE_KEY;

  const accounts = await Promise.all(gasUrls.map(async (rawEntry, idx) => {
    const parsed = parseGasEntry(rawEntry, idx);
    let email = parsed.email;
    const targetUrl = parsed.url;
    let quota = 100;
    let limit = 100;
    let isOnline = false;
    let needsAuth = false;

    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 4000);
      const qRes = await fetch(targetUrl, { method: "GET", signal: controller.signal });
      clearTimeout(timeoutId);
      if (qRes.ok) {
        const qText = await qRes.text();
        try {
          const qJson = JSON.parse(qText);
          if (qJson?.status === "SUCCESS") {
            isOnline = true;
            if (typeof qJson?.quota === 'number') quota = qJson.quota;
            else if (typeof qJson?.remainingDailyQuota === 'number') quota = qJson.remainingDailyQuota;
            limit = typeof qJson?.limit === 'number' ? qJson.limit : (quota > 100 ? 1500 : 100);
            if (qJson?.email && qJson.email.includes('@')) {
              email = qJson.email.trim();
            }
          } else if (qText.includes("permission") || qText.includes("authorization")) {
            needsAuth = true;
          }
        } catch (_) {
          if (qText.includes("permission") || qText.includes("authorization")) {
            needsAuth = true;
          }
        }
      }
    } catch (e) {
      console.warn("GAS live quota fetch failed for account:", email, e.message);
    }

    let accountStatus = "READY";
    if (isOnline) accountStatus = "ONLINE";
    else if (needsAuth) accountStatus = "NEEDS_AUTH";

    return {
      email,
      url: targetUrl,
      remaining: quota,
      limit,
      status: accountStatus,
      isOnline
    };
  }));

  const totalRemaining = accounts.reduce((sum, acc) => sum + (acc.remaining || 0), 0);
  const totalLimit = accounts.reduce((sum, acc) => sum + (acc.limit || 100), 0);
  const safetyReserve = 15;
  const allowedToday = Math.max(0, totalRemaining - safetyReserve);

  const cachePayload = {
    accounts,
    totalRemaining,
    totalLimit,
    safetyReserve,
    allowedToday,
    cached_date: new Date().toISOString().split('T')[0],
    updated_at: new Date().toISOString()
  };

  if (supabaseUrl && serviceRoleKey) {
    try {
      await fetch(`${supabaseUrl}/rest/v1/site_settings`, {
        method: 'POST',
        headers: {
          'apikey': serviceRoleKey,
          'Authorization': `Bearer ${serviceRoleKey}`,
          'Content-Type': 'application/json',
          'Prefer': 'resolution=merge-duplicates'
        },
        body: JSON.stringify({
          key: 'gas_quota_cache',
          value: JSON.stringify(cachePayload),
          updated_at: new Date().toISOString()
        })
      });
    } catch (dbErr) {
      console.warn("Failed saving gas_quota_cache to site_settings:", dbErr.message);
    }
  }

  return cachePayload;
}

async function getCachedGasQuota(gasUrls, env, forceRefresh = false) {
  const supabaseUrl = env.SUPABASE_URL || env.VITE_SUPABASE_URL;
  const serviceRoleKey = env.SUPABASE_SERVICE_ROLE_KEY;
  const today = new Date().toISOString().split('T')[0];

  if (!forceRefresh && supabaseUrl && serviceRoleKey) {
    try {
      const res = await fetch(`${supabaseUrl}/rest/v1/site_settings?key=eq.gas_quota_cache&select=value`, {
        headers: { 'apikey': serviceRoleKey, 'Authorization': `Bearer ${serviceRoleKey}` }
      });
      if (res.ok) {
        const rows = await res.json();
        if (rows?.[0]?.value) {
          const cached = typeof rows[0].value === 'string' ? JSON.parse(rows[0].value) : rows[0].value;
          // Valid cache if from today and contains accounts
          if (cached && cached.cached_date === today && Array.isArray(cached.accounts) && cached.accounts.length > 0) {
            return cached;
          }
        }
      }
    } catch (e) {
      console.warn("Failed reading gas_quota_cache from site_settings:", e.message);
    }
  }

  return await fetchAndSaveGasQuotaCache(gasUrls, env);
}

async function decrementGasQuotaCache(senderAccount, env, count = 1) {
  const supabaseUrl = env.SUPABASE_URL || env.VITE_SUPABASE_URL;
  const serviceRoleKey = env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceRoleKey) return;

  try {
    const res = await fetch(`${supabaseUrl}/rest/v1/site_settings?key=eq.gas_quota_cache&select=value`, {
      headers: { 'apikey': serviceRoleKey, 'Authorization': `Bearer ${serviceRoleKey}` }
    });
    if (!res.ok) return;
    const rows = await res.json();
    if (!rows?.[0]?.value) return;

    const cached = typeof rows[0].value === 'string' ? JSON.parse(rows[0].value) : rows[0].value;
    if (!cached || !Array.isArray(cached.accounts)) return;

    let modified = false;
    cached.accounts = cached.accounts.map(acc => {
      if (!senderAccount || acc.email === senderAccount || (acc.url && senderAccount.includes(acc.email))) {
        acc.remaining = Math.max(0, (acc.remaining || 0) - count);
        modified = true;
      }
      return acc;
    });

    if (modified) {
      cached.totalRemaining = cached.accounts.reduce((sum, acc) => sum + (acc.remaining || 0), 0);
      cached.allowedToday = Math.max(0, cached.totalRemaining - (cached.safetyReserve || 15));
      cached.updated_at = new Date().toISOString();

      await fetch(`${supabaseUrl}/rest/v1/site_settings`, {
        method: 'POST',
        headers: {
          'apikey': serviceRoleKey,
          'Authorization': `Bearer ${serviceRoleKey}`,
          'Content-Type': 'application/json',
          'Prefer': 'resolution=merge-duplicates'
        },
        body: JSON.stringify({
          key: 'gas_quota_cache',
          value: JSON.stringify(cached),
          updated_at: new Date().toISOString()
        })
      });
    }
  } catch (e) {
    console.warn("Failed decrementing gas_quota_cache:", e.message);
  }
}

function generateOrderEmailHtml({ buyerEmail, buyerName, orderId, items, templateConfig, baseUrl }) {
  const cfg = { ...DEFAULT_EMAIL_TEMPLATE, ...(templateConfig || {}) };
  const safeName = buyerName || "Creator";
  const heading = (cfg.heading || DEFAULT_EMAIL_TEMPLATE.heading).replace(/\[BUYER_NAME\]/g, safeName).replace(/\[ORDER_ID\]/g, orderId);
  const introText = (cfg.intro_text || DEFAULT_EMAIL_TEMPLATE.intro_text).replace(/\[BUYER_NAME\]/g, safeName).replace(/\[ORDER_ID\]/g, orderId);
  const warningText = (cfg.warning_text || DEFAULT_EMAIL_TEMPLATE.warning_text).replace(/\[BUYER_NAME\]/g, safeName).replace(/\[ORDER_ID\]/g, orderId);
  const warningTitle = cfg.warning_title || DEFAULT_EMAIL_TEMPLATE.warning_title;
  const vaultUrl = cfg.vault_url || DEFAULT_EMAIL_TEMPLATE.vault_url;
  const siteUrl = baseUrl || "https://bombastype.com";

  let itemsHtml = "";
  (items || []).forEach(item => {
    const isTrial = item.price === 0;
    const fontName = item.name || "Commercial Font";
    const licenseTier = item.tier || (isTrial ? "Personal Trial" : "Commercial License");
    const isSingleStyle = !isTrial && Boolean(item.metadata?.is_single_style && item.metadata?.selected_style_file);
    const styleLabel = isSingleStyle ? (item.metadata?.selected_style_label || item.metadata?.package_label || 'Single Style') : '';
    const fileParam = isSingleStyle
      ? item.metadata.selected_style_file
      : (item.file || item.font_files?.[0] || item.trialFileUrl || fontName);
    const downloadUrl = `${siteUrl}/api/download-zip?file=${encodeURIComponent(fileParam)}&order=${encodeURIComponent(orderId)}&email=${encodeURIComponent(buyerEmail)}`;

    itemsHtml += `
      <div style="background-color: #ffffff; border: 1px solid #2c241a; padding: 20px; margin-bottom: 14px;">
        <div style="font-family: 'Playfair Display', Georgia, serif; font-size: 19px; font-weight: 700; color: #2c241a; text-transform: uppercase; letter-spacing: 0.04em; margin-bottom: 6px;">${fontName}${styleLabel ? ` — ${styleLabel}` : ''}</div>
        <div style="font-size: 12px; color: #6b5c4d; margin-bottom: 16px;">
          LICENSE TIER: <strong style="background-color: #fdf6e3; color: #2c241a; border: 1px solid #2c241a; padding: 3px 8px; font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.08em; display: inline-block;">${licenseTier}</strong>
        </div>
        <a href="${downloadUrl}" style="display: inline-block; background-color: #2c241a; color: #fdf6e3; font-family: 'Playfair Display', Georgia, serif; font-weight: 700; font-size: 11px; text-decoration: none; padding: 12px 24px; border: 1px solid #2c241a; text-transform: uppercase; letter-spacing: 0.12em;">Download Font & License (.ZIP)</a>
      </div>
    `;
  });

  const canvasHtml = cfg.canvas_vip_enabled ? `
    <tr>
      <td style="padding: 0 32px 24px 32px;">
        <div style="background-color: #fffdf5; border: 1px solid #8b6b4a; padding: 22px;">
          <div style="margin-bottom: 12px;">
            <span style="background-color: #8b6b4a; color: #fffdf5; font-size: 9px; font-weight: 700; padding: 3px 8px; text-transform: uppercase; letter-spacing: 0.15em; display: inline-block;">VIP BONUS</span>
            <span style="font-family: 'Playfair Display', Georgia, serif; color: #2c241a; font-size: 16px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.04em; margin-left: 8px; display: inline-block; vertical-align: middle;">${cfg.canvas_heading}</span>
          </div>
          <p style="font-family: 'EB Garamond', Georgia, serif; font-size: 14px; color: #4a3c2c; margin: 8px 0 16px 0; line-height: 1.5;">
            ${cfg.canvas_text}
          </p>

          <div style="background-color: #ffffff; border: 1px solid #2c241a; padding: 14px 18px; margin-bottom: 16px; font-size: 13px; line-height: 2;">
            <div style="margin-bottom: 4px;">
              <span style="display: inline-block; background-color: #2c241a; color: #fdf6e3; font-family: monospace; font-size: 9px; font-weight: 700; padding: 2px 6px; margin-right: 8px; vertical-align: middle; border: 1px solid #2c241a;">URL</span>
              <strong style="color: #2c241a;">APP URL:</strong> <a href="${cfg.canvas_url}" style="color: #8b6b4a; font-weight: 700; text-decoration: underline;">${cfg.canvas_url}</a>
            </div>
            <div style="margin-bottom: 4px;">
              <span style="display: inline-block; background-color: #fdf6e3; color: #2c241a; font-family: monospace; font-size: 9px; font-weight: 700; padding: 2px 6px; margin-right: 8px; vertical-align: middle; border: 1px solid #4a3c2c;">USER</span>
              <strong style="color: #2c241a;">USERNAME:</strong> <span style="font-family: monospace; font-weight: 700; color: #2c241a; background-color: #fdf6e3; padding: 2px 6px; border: 1px solid #2c241a;">${buyerEmail}</span>
            </div>
            <div>
              <span style="display: inline-block; background-color: #8b6b4a; color: #fffdf5; font-family: monospace; font-size: 9px; font-weight: 700; padding: 2px 6px; margin-right: 8px; vertical-align: middle; border: 1px solid #8b6b4a;">PASS</span>
              <strong style="color: #2c241a;">INITIAL PASSWORD:</strong> <span style="font-family: monospace; font-weight: 700; color: #2c241a; background-color: #fdf6e3; padding: 2px 6px; border: 1px solid #2c241a;">${orderId}</span>
              <span style="display: block; font-size: 11px; color: #6b5e4c; margin-top: 4px;">(First-time buyers only — returning buyers keep their existing password or can reset it on the Sign In page.)</span>
            </div>
          </div>

          <div style="font-family: 'EB Garamond', Georgia, serif; font-size: 13px; color: #4a3c2c; line-height: 1.6;">
            <strong style="font-family: 'Playfair Display', Georgia, serif; color: #2c241a; text-transform: uppercase; letter-spacing: 0.05em; font-weight: 700;">Your VIP Privileges:</strong>
            <ul style="margin: 6px 0 0 0; padding-left: 18px; color: #4a3c2c;">
              <li><strong style="color: #2c241a;">Purchased Fonts Unlocked:</strong> All fonts in this order are automatically activated in your Canvas suite.</li>
              <li><strong style="color: #2c241a;">Bonus Extras & Dingbats:</strong> Free access to exclusive ornaments and dingbats catalog-wide.</li>
              <li><strong style="color: #2c241a;">Full Pro Tools:</strong> High-res export, canvas saving, and SVG generation completely unlocked.</li>
            </ul>
          </div>
        </div>
      </td>
    </tr>
  ` : '';

  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${heading}</title>
</head>
<body style="margin: 0; padding: 32px 16px; background-color: #fffdf5; font-family: 'EB Garamond', Georgia, 'Times New Roman', serif; color: #2c241a; line-height: 1.5;">
  <table role="presentation" width="100%" border="0" cellspacing="0" cellpadding="0">
    <tr>
      <td align="center">
        <table role="presentation" style="max-width: 600px; width: 100%; background-color: #fdf6e3; border: 2px solid #2c241a; text-align: left;" border="0" cellspacing="0" cellpadding="0">
          <tr>
            <td style="padding: 32px 32px 24px 32px; border-bottom: 1px solid #2c241a; background-color: #fdf6e3; text-align: center;">
              <div style="font-family: 'Playfair Display', Georgia, serif; font-size: 24px; font-weight: 900; letter-spacing: 0.25em; text-transform: uppercase; color: #2c241a; margin-bottom: 4px;">— BOMBASTYPE —</div>
              <div style="font-size: 10px; font-weight: bold; letter-spacing: 0.15em; color: #8b6b4a; text-transform: uppercase; margin-bottom: 14px;">ACQUISITION RECEIPT & LICENSE PROVISIONS</div>
              <div style="font-family: monospace; color: #2c241a; font-size: 11px; font-weight: bold; letter-spacing: 0.08em; text-transform: uppercase; margin-bottom: 8px;">ORDER #${orderId}</div>
              <h1 style="margin: 0; font-family: 'Playfair Display', Georgia, serif; color: #2c241a; font-size: 22px; font-weight: 700; letter-spacing: -0.01em; line-height: 1.3;">${heading}</h1>
              <p style="margin: 10px auto 0 auto; color: #4a3c2c; font-size: 14px; line-height: 1.6; max-width: 480px;">${introText}</p>
            </td>
          </tr>

          <tr>
            <td style="padding: 24px 32px 12px 32px;">
              <div style="font-family: 'Playfair Display', Georgia, serif; font-size: 11px; font-weight: 700; color: #8b6b4a; text-transform: uppercase; letter-spacing: 0.12em; margin-bottom: 12px;">PURCHASED FONT ASSETS</div>
              ${itemsHtml}
            </td>
          </tr>

          <tr>
            <td style="padding: 0 32px 20px 32px;">
              <div style="background-color: #ffffff; border: 1px solid #2c241a; padding: 18px 20px;">
                <div style="margin-bottom: 6px;">
                  <strong style="color: #8C4A32; font-family: 'Playfair Display', Georgia, serif; font-size: 12px; text-transform: uppercase; letter-spacing: 0.08em; font-weight: 700;">⚠️ ${warningTitle}</strong>
                </div>
                <p style="margin: 0; color: #4a3c2c; font-size: 13px; line-height: 1.6;">
                  ${warningText}
                </p>
                <div style="margin-top: 12px;">
                  <a href="${vaultUrl}" style="display: inline-block; background-color: #fdf6e3; color: #2c241a; border: 1px solid #2c241a; padding: 6px 14px; font-family: 'Playfair Display', Georgia, serif; font-size: 10px; font-weight: 700; text-decoration: none; text-transform: uppercase; letter-spacing: 0.1em;">Open User Vault (Permanent Access) →</a>
                </div>
              </div>
            </td>
          </tr>

          ${canvasHtml}

          <tr>
            <td style="padding: 22px 32px; border-top: 1px solid #2c241a; background-color: #fdf6e3; text-align: center; font-size: 12px; font-style: italic; color: #6b5c4d; line-height: 1.6;">
              ${cfg.footer_text || DEFAULT_EMAIL_TEMPLATE.footer_text}
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

function generateCouponEmailHtml({ buyerEmail, buyerName, couponCode, discountText, validUntil, usageLimit, templateConfig, baseUrl }) {
  const cfg = { ...DEFAULT_COUPON_EMAIL_TEMPLATE, ...(templateConfig || {}) };
  const safeName = buyerName || "Creator";
  const siteUrl = baseUrl || "https://bombastype.com";
  const heading = (cfg.heading || DEFAULT_COUPON_EMAIL_TEMPLATE.heading)
    .replace(/\[BUYER_NAME\]/g, safeName)
    .replace(/\[DISCOUNT\]/g, discountText || "");
  const introText = (cfg.intro_text || DEFAULT_COUPON_EMAIL_TEMPLATE.intro_text)
    .replace(/\[BUYER_NAME\]/g, safeName)
    .replace(/\[DISCOUNT\]/g, discountText || "");

  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Exclusive ${discountText} Off Voucher — BombasType</title>
</head>
<body style="margin: 0; padding: 32px 16px; background-color: #fffdf5; font-family: 'EB Garamond', Georgia, 'Times New Roman', serif; color: #2c241a; line-height: 1.5;">
  <table role="presentation" width="100%" border="0" cellspacing="0" cellpadding="0">
    <tr>
      <td align="center">
        <table role="presentation" style="max-width: 600px; width: 100%; background-color: #fdf6e3; border: 2px solid #2c241a; text-align: left;" border="0" cellspacing="0" cellpadding="0">
          <tr>
            <td style="padding: 32px 32px 20px 32px; border-bottom: 1px solid #2c241a; background-color: #fdf6e3; text-align: center;">
              <div style="font-family: 'Playfair Display', Georgia, serif; font-size: 24px; font-weight: 900; letter-spacing: 0.25em; text-transform: uppercase; color: #2c241a; margin-bottom: 4px;">— BOMBASTYPE —</div>
              <div style="font-size: 10px; font-weight: bold; letter-spacing: 0.15em; color: #8b6b4a; text-transform: uppercase; margin-bottom: 12px;">PATRON EXCLUSIVE PROVISION</div>
              <h1 style="margin: 0; font-family: 'Playfair Display', Georgia, serif; color: #2c241a; font-size: 22px; font-weight: 700; letter-spacing: -0.01em; line-height: 1.3;">${heading}</h1>
              <p style="margin: 8px auto 0 auto; color: #4a3c2c; font-size: 14px; line-height: 1.6; max-width: 480px;">${introText}</p>
            </td>
          </tr>

          <tr>
            <td style="padding: 24px 32px 12px 32px;">
              <div style="background-color: #ffffff; border: 2px dashed #2c241a; padding: 24px 20px; text-align: center;">
                <div style="color: #8b6b4a; font-family: 'Playfair Display', Georgia, serif; font-size: 10px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.15em; margin-bottom: 6px;">${cfg.discount_label || DEFAULT_COUPON_EMAIL_TEMPLATE.discount_label}</div>
                <div style="font-family: 'Playfair Display', Georgia, serif; color: #2c241a; font-size: 44px; font-weight: 900; letter-spacing: -0.02em; line-height: 1;">${discountText}</div>
                <div style="margin-top: 16px;">
                  <span style="display: inline-block; background-color: #fdf6e3; color: #2c241a; border: 1px solid #2c241a; padding: 10px 24px; font-family: monospace; font-size: 20px; font-weight: 700; letter-spacing: 0.2em;">${couponCode}</span>
                </div>
              </div>
            </td>
          </tr>

          <tr>
            <td style="padding: 10px 32px 20px 32px;">
              <div style="background-color: #ffffff; border: 1px solid #2c241a; padding: 16px 20px; font-size: 13px; line-height: 2;">
                <div style="margin-bottom: 4px;"><span style="display: inline-block; background-color: #2c241a; color: #fdf6e3; font-family: monospace; font-size: 9px; font-weight: 700; padding: 2px 6px; margin-right: 8px; vertical-align: middle; border: 1px solid #2c241a;">EXPIRY</span> <strong style="color: #2c241a;">VALID UNTIL:</strong> <span style="font-weight: 700; color: #4a3c2c;">${validUntil}</span></div>
                <div style="margin-bottom: 4px;"><span style="display: inline-block; background-color: #fdf6e3; color: #2c241a; font-family: monospace; font-size: 9px; font-weight: 700; padding: 2px 6px; margin-right: 8px; vertical-align: middle; border: 1px solid #2c241a;">LIMIT</span> <strong style="color: #2c241a;">USAGE LIMIT:</strong> <span style="font-weight: 700; color: #4a3c2c;">${usageLimit}</span></div>
                <div><span style="display: inline-block; background-color: #8b6b4a; color: #fffdf5; font-family: monospace; font-size: 9px; font-weight: 700; padding: 2px 6px; margin-right: 8px; vertical-align: middle; border: 1px solid #8b6b4a;">TIER</span> <strong style="color: #2c241a;">APPLIES TO:</strong> <span style="font-weight: 700; color: #8b6b4a;">All Commercial Font Licenses & Bundles</span></div>
              </div>
            </td>
          </tr>

          <tr>
            <td style="padding: 0 32px 28px 32px; text-align: center;">
              <a href="${siteUrl}" style="display: inline-block; background-color: #2c241a; color: #fdf6e3; font-family: 'Playfair Display', Georgia, serif; font-weight: 700; font-size: 11px; text-decoration: none; padding: 14px 28px; border: 1px solid #2c241a; text-transform: uppercase; letter-spacing: 0.15em;">${cfg.button_text || DEFAULT_COUPON_EMAIL_TEMPLATE.button_text}</a>
            </td>
          </tr>

          <tr>
            <td style="padding: 20px 32px; border-top: 1px solid #2c241a; background-color: #fdf6e3; text-align: center; font-size: 12px; font-style: italic; color: #6b5c4d; line-height: 1.6;">
              ${cfg.footer_text || DEFAULT_COUPON_EMAIL_TEMPLATE.footer_text}
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

// --- UNSUBSCRIBE / RESUBSCRIBE HMAC HELPERS (0 GAS Quota, Zero SQL Migration) ---
async function signEmailAction(email, action, env) {
  const secret = String(env.SUPABASE_SERVICE_ROLE_KEY || env.HMAC_SECRET || 'bt-unsub-key');
  const norm = String(email || '').trim().toLowerCase();
  const data = new TextEncoder().encode(`${action}:${norm}`);
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sigBuf = await crypto.subtle.sign('HMAC', key, data);
  return Array.from(new Uint8Array(sigBuf)).map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 32);
}

async function isValidEmailActionSig(email, action, sig, env) {
  if (!email || !sig) return false;
  const expected = await signEmailAction(email, action, env);
  if (expected.length !== sig.length) return false;
  let diff = 0;
  for (let i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ sig.charCodeAt(i);
  return diff === 0;
}

async function isEmailUnsubscribed(email, env) {
  const norm = String(email || '').trim().toLowerCase();
  const supabaseUrl = env.SUPABASE_URL || env.VITE_SUPABASE_URL;
  const serviceRoleKey = env.SUPABASE_SERVICE_ROLE_KEY;
  if (!norm || !supabaseUrl || !serviceRoleKey) return false;
  try {
    const res = await fetch(
      `${supabaseUrl}/rest/v1/fontsubscribers?email=eq.${encodeURIComponent(norm)}&status=eq.unsubscribed&select=email`,
      { headers: { apikey: serviceRoleKey, Authorization: `Bearer ${serviceRoleKey}` } }
    );
    if (!res.ok) return false;
    const rows = await res.json();
    return Array.isArray(rows) && rows.length > 0;
  } catch (_) {
    return false;
  }
}

async function getUnsubscribedEmailSet(env) {
  const supabaseUrl = env.SUPABASE_URL || env.VITE_SUPABASE_URL;
  const serviceRoleKey = env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceRoleKey) return new Set();
  try {
    const res = await fetch(
      `${supabaseUrl}/rest/v1/fontsubscribers?status=eq.unsubscribed&select=email`,
      { headers: { apikey: serviceRoleKey, Authorization: `Bearer ${serviceRoleKey}` } }
    );
    if (!res.ok) return new Set();
    const rows = await res.json();
    return new Set((rows || []).map((r) => String(r.email || '').trim().toLowerCase()).filter(Boolean));
  } catch (_) {
    return new Set();
  }
}

async function buildEmailActionUrl(baseUrl, action, email, env) {
  const norm = String(email || '').trim().toLowerCase();
  const sig = await signEmailAction(norm, action, env);
  const cleanBase = String(baseUrl || 'https://bombastype.com').replace(/\/+$/, '');
  return `${cleanBase}/api/${action}?e=${encodeURIComponent(norm)}&sig=${sig}`;
}

function renderSubscriptionHtmlPage({ title, heading, body, ctaLabel, ctaHref }) {
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title} | BombasType</title></head>
<body style="margin:0;padding:40px 20px;background:#f7eed8;color:#2c241a;font-family:Georgia,serif;">
  <div style="max-width:520px;margin:0 auto;background:#fff;border:1px solid #2c241a;padding:36px 32px;text-align:center;">
    <div style="font-size:11px;font-weight:700;letter-spacing:0.18em;text-transform:uppercase;color:#8b261d;margin-bottom:10px;">BombasType Foundry</div>
    <h1 style="font-size:22px;margin:0 0 12px 0;font-weight:700;">${heading}</h1>
    <p style="font-size:14px;line-height:1.65;color:#4a3f33;margin:0 0 24px 0;">${body}</p>
    ${ctaHref && ctaLabel ? `<a href="${ctaHref}" style="display:inline-block;padding:12px 24px;background:#2c241a;color:#f7eed8;text-decoration:none;font-size:12px;font-weight:700;letter-spacing:0.1em;text-transform:uppercase;font-family:sans-serif;">${ctaLabel}</a>` : ''}
    <div style="margin-top:24px;font-size:11px;color:#6b5c4d;font-family:sans-serif;">
      <a href="https://bombastype.com" style="color:#2c241a;text-decoration:underline;">Back to bombastype.com</a>
    </div>
  </div>
</body></html>`;
}

function generateBroadcastEmailHtml({ preset, title, subtitle, bodyText, bannerUrl, buttonText, buttonUrl, couponCode, blocks = [], baseUrl }) {
  const siteUrl = baseUrl || "https://bombastype.com";
  const mainTitle = title || "Studio Dispatch";
  const formattedBody = (bodyText || "").replace(/\n/g, '<br/>');

  const bannerHtml = bannerUrl ? `
    <tr>
      <td style="padding: 0 0 24px 0;">
        <img src="${bannerUrl}" alt="${mainTitle}" style="width: 100%; max-width: 600px; height: auto; display: block; border-bottom: 1px solid #2c241a;" />
      </td>
    </tr>
  ` : '';

  const couponHtml = couponCode ? `
    <div style="background-color: #ffffff; border: 2px dashed #8b6b4a; padding: 18px 24px; margin: 24px 0; text-align: center;">
      <div style="font-size: 11px; text-transform: uppercase; letter-spacing: 0.15em; color: #8b6b4a; font-weight: 700; margin-bottom: 6px;">EXCLUSIVE VIP PRIVILEGE</div>
      <div style="font-family: monospace; font-size: 22px; font-weight: 700; color: #2c241a; letter-spacing: 0.15em; background-color: #fdf6e3; display: inline-block; padding: 6px 16px; border: 1px solid #2c241a;">${couponCode}</div>
      <div style="font-size: 12px; font-style: italic; color: #6b5c4d; margin-top: 8px;">Apply this token at checkout to claim your archival discount.</div>
    </div>
  ` : '';

  const buttonHtml = (buttonText && buttonUrl) ? `
    <div style="text-align: center; margin: 28px 0 10px 0;">
      <a href="${buttonUrl}" style="display: inline-block; background-color: #2c241a; color: #fdf6e3; font-family: 'Playfair Display', Georgia, serif; font-weight: 700; font-size: 12px; text-decoration: none; padding: 14px 32px; border: 1px solid #2c241a; text-transform: uppercase; letter-spacing: 0.15em;">${buttonText}</a>
    </div>
  ` : '';

  const isModular = Array.isArray(blocks) && blocks.length > 0;

  const blocksHtml = (isModular ? blocks : []).map(block => {
    if (!block) return '';
    if (block.type === 'heading') {
      const hTitle = block.title || '';
      const hSub = block.subtitle || '';
      return `
        <div style="margin: 28px 0 16px 0; text-align: center;">
          <h2 style="font-family: 'Playfair Display', Georgia, serif; font-size: 22px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.04em; color: #2c241a; margin: 0 0 6px 0; line-height: 1.3;">
            ${hTitle}
          </h2>
          ${hSub ? `<div style="font-size: 13px; font-style: italic; color: #8b6b4a; letter-spacing: 0.05em; margin-top: 4px;">${hSub}</div>` : ''}
        </div>
      `;
    }
    if (block.type === 'text') {
      const formattedTxt = (block.text || '').replace(/\n/g, '<br/>');
      return `
        <div style="font-size: 15px; color: #3a2e22; line-height: 1.7; margin: 18px 0;">
          ${formattedTxt}
        </div>
      `;
    }
    if (block.type === 'button') {
      if (!block.buttonText || !block.buttonUrl) return '';
      return `
        <div style="text-align: center; margin: 26px 0 16px 0;">
          <a href="${block.buttonUrl}" style="display: inline-block; background-color: #2c241a; color: #fdf6e3; font-family: 'Playfair Display', Georgia, serif; font-weight: 700; font-size: 12px; text-decoration: none; padding: 14px 32px; border: 1px solid #2c241a; text-transform: uppercase; letter-spacing: 0.15em;">
            ${block.buttonText}
          </a>
        </div>
      `;
    }
    if (block.type === 'image') {
      if (!block.imageUrl) return '';
      return `
        <div style="margin: 24px 0; text-align: center;">
          <img src="${block.imageUrl}" alt="${block.imageCaption || 'Studio Image'}" style="max-width: 100%; height: auto; display: block; margin: 0 auto; border: 1px solid #2c241a;" />
          ${block.imageCaption ? `<div style="font-size: 11px; font-style: italic; color: #6b5c4d; margin-top: 6px;">${block.imageCaption}</div>` : ''}
        </div>
      `;
    }
    if (block.type === 'coupon') {
      if (block.dealKind === 'promotion') {
        const promoName = block.promoName || 'SPECIAL STORE PROMOTION';
        const promoDiscount = block.promoDiscount ? `${block.promoDiscount}% OFF` : 'SPECIAL DISCOUNT';
        const promoScope = block.promoTarget === 'global' ? 'STORE-WIDE ON ALL TYPEFACES' : 'ON SELECTED TYPEFACES';
        const promoUrgency = block.promoEndDate ? `Valid until ${new Date(block.promoEndDate).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })}` : '';
        return `
          <div style="background-color: #ffffff; border: 2px solid #8b6b4a; padding: 24px 20px; margin: 24px 0; text-align: center;">
            <div style="font-size: 11px; text-transform: uppercase; letter-spacing: 0.2em; color: #8b6b4a; font-weight: 700; margin-bottom: 12px; font-family: 'Playfair Display', Georgia, serif;">${promoName}</div>
            <div style="margin: 8px 0 12px 0;">
              <div style="display: inline-block; background-color: #2c241a; color: #fdf6e3; border: 2px solid #2c241a; box-shadow: 3px 3px 0px #8b6b4a; padding: 8px 28px; font-family: 'Playfair Display', Georgia, serif; font-size: 36px; font-weight: 900; line-height: 1;">${promoDiscount}</div>
            </div>
            <div style="font-size: 12px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.12em; color: #2c241a; margin: 12px 0 4px 0; font-family: 'Playfair Display', Georgia, serif;">${promoScope}</div>
            <div style="font-size: 11px; font-family: monospace; font-weight: 700; color: #8b6b4a; text-transform: uppercase; letter-spacing: 0.05em; margin-top: 6px;">NO COUPON CODE REQUIRED.</div>
            ${promoUrgency ? `<div style="margin-top: 12px; font-size: 11px; font-weight: 700; color: #2c241a; background-color: #f5ede0; display: inline-block; padding: 4px 12px; border: 1px solid #8b6b4a;">⏳ ${promoUrgency}</div>` : ''}
          </div>
        `;
      }
      const cCode = block.couponCode || couponCode || '';
      const cDiscount = block.couponDiscount ? `${block.couponDiscount}% OFF` : '';
      const cUrgency = block.couponUrgencyText || '';
      if (!cCode) return '';
      return `
        <div style="background-color: #ffffff; border: 2px dashed #8b6b4a; padding: 22px 24px; margin: 24px 0; text-align: center;">
          <div style="font-size: 11px; text-transform: uppercase; letter-spacing: 0.15em; color: #8b6b4a; font-weight: 700; margin-bottom: 6px;">EXCLUSIVE PRIVILEGE VOUCHER</div>
          ${cDiscount ? `<div style="font-family: 'Playfair Display', Georgia, serif; font-size: 32px; font-weight: 900; color: #2c241a; margin-bottom: 8px;">${cDiscount}</div>` : ''}
          <div style="font-family: monospace; font-size: 22px; font-weight: 700; color: #2c241a; letter-spacing: 0.15em; background-color: #fdf6e3; display: inline-block; padding: 6px 18px; border: 1px solid #2c241a;">${cCode}</div>
          <div style="font-size: 12px; font-style: italic; color: #6b5c4d; margin-top: 8px;">Apply this token at checkout to claim your archival discount.</div>
          ${cUrgency ? `<div style="margin-top: 10px; font-size: 11px; font-weight: 700; color: #8b6b4a; background-color: #fffdf5; display: inline-block; padding: 4px 10px; border: 1px solid #d1c7b7;">${cUrgency}</div>` : ''}
        </div>
      `;
    }
    return '';
  }).join('');

  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${mainTitle} — BombasType</title>
</head>
<body style="margin: 0; padding: 32px 16px; background-color: #fffdf5; font-family: 'EB Garamond', Georgia, 'Times New Roman', serif; color: #2c241a; line-height: 1.6;">
  <table role="presentation" width="100%" border="0" cellspacing="0" cellpadding="0">
    <tr>
      <td align="center">
        <table role="presentation" style="max-width: 600px; width: 100%; background-color: #fdf6e3; border: 2px solid #2c241a; text-align: left;" border="0" cellspacing="0" cellpadding="0">
          
          <!-- Header Branding -->
          <tr>
            <td style="padding: 24px 32px; border-bottom: 2px solid #2c241a; background-color: #fdf6e3; text-align: center;">
              <div style="font-size: 10px; font-family: 'Playfair Display', Georgia, serif; letter-spacing: 0.25em; text-transform: uppercase; color: #8b6b4a; font-weight: 700; margin-bottom: 4px;">ARCHIVAL TYPOGRAPHY DISPATCH</div>
              <div style="font-family: 'Playfair Display', Georgia, serif; font-size: 26px; font-weight: 900; letter-spacing: 0.08em; text-transform: uppercase; color: #2c241a;">BOMBASTYPE</div>
              <div style="font-size: 9px; font-family: monospace; letter-spacing: 0.15em; text-transform: uppercase; color: #6b5c4d; margin-top: 4px;">FOUNDRY &amp; TYPE LAB &bull; EST. MMXXVI</div>
            </td>
          </tr>

          ${!isModular ? bannerHtml : ''}

          <!-- Content Body -->
          <tr>
            <td style="padding: 32px;">
              ${isModular ? blocksHtml : `
                <h1 style="font-family: 'Playfair Display', Georgia, serif; font-size: 24px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.04em; color: #2c241a; margin: 0 0 8px 0; text-align: center; line-height: 1.3;">
                  ${mainTitle}
                </h1>

                ${subtitle ? `
                <div style="font-size: 13px; font-style: italic; text-align: center; color: #8b6b4a; margin-bottom: 24px; letter-spacing: 0.05em;">
                  ${subtitle}
                </div>` : '<div style="margin-bottom: 20px;"></div>'}

                <div style="font-size: 15px; color: #3a2e22; line-height: 1.7; margin-bottom: 16px;">
                  ${formattedBody}
                </div>

                ${buttonHtml}
              `}
            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td style="padding: 24px 32px; border-top: 1px solid #2c241a; background-color: #f7eed8; text-align: center; font-size: 11px; color: #6b5c4d; line-height: 1.7;">
              <div style="font-weight: 700; text-transform: uppercase; letter-spacing: 0.1em; color: #2c241a; margin-bottom: 4px;">BombasType Typography Studio</div>
              <div>You are receiving this communication as an esteemed patron or subscriber.</div>
              <div style="margin-top: 8px;">
                <a href="${siteUrl}" style="color: #2c241a; font-weight: 700; text-decoration: underline;">Visit Website</a> &bull; 
                <a href="${siteUrl}/license" style="color: #2c241a; font-weight: 700; text-decoration: underline;">License Policy</a> &bull;
                <a href="${siteUrl}/canvas" style="color: #2c241a; font-weight: 700; text-decoration: underline;">FontCanvas</a> &bull;
                <a href="{{UNSUBSCRIBE_URL}}" style="color: #6b5c4d; font-weight: 700; text-decoration: underline;">Unsubscribe</a>
              </div>
              <div style="margin-top: 6px; font-size: 10px; color: #7c6d5c;">
                Free trial downloads &amp; re-downloads require an active subscription. Commercial licenses are never affected.
              </div>
            </td>
          </tr>

        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

async function triggerGasEmail(buyerEmail, buyerName, orderId, items, env) {
  const gasUrls = (env.GAS_WEBAPP_URL || "").split(',').map(u => u.trim()).filter(u => u);
  if (gasUrls.length === 0) return { success: false, error: "GAS_URL_NOT_CONFIGURED" };

  const hasPaidItem = items.some(item => item.price > 0);
  if (!hasPaidItem) return { success: false, error: "TRIAL_ONLY_NO_EMAIL" };

  const supabaseUrl = env.SUPABASE_URL || env.VITE_SUPABASE_URL;
  const serviceRoleKey = env.SUPABASE_SERVICE_ROLE_KEY;

  // 1. Ambil template dinamis dari site_settings
  let templateConfig = null;
  if (supabaseUrl && serviceRoleKey) {
    try {
      const sRes = await fetch(`${supabaseUrl}/rest/v1/site_settings?key=eq.email_template_order&select=value`, {
        headers: { 'apikey': serviceRoleKey, 'Authorization': `Bearer ${serviceRoleKey}` }
      });
      if (sRes.ok) {
        const sData = await sRes.json();
        if (sData?.[0]?.value) {
          templateConfig = typeof sData[0].value === 'string' ? JSON.parse(sData[0].value) : sData[0].value;
        }
      }
    } catch (e) {
      console.warn("Failed to fetch template from site_settings, using defaults:", e.message);
    }
  }

  const baseUrl = "https://bombastype.com";
  const renderedHtml = generateOrderEmailHtml({
    buyerEmail,
    buyerName,
    orderId,
    items,
    templateConfig,
    baseUrl
  });

  const subjectTemplate = (templateConfig?.subject || DEFAULT_EMAIL_TEMPLATE.subject);
  const finalSubject = subjectTemplate.replace(/\[ORDER_ID\]/g, orderId).replace(/\[BUYER_NAME\]/g, buyerName || "Creator");

  const payload = {
    token: "$emogaAm4n_",
    action: "order",
    email: buyerEmail,
    name: buyerName,
    order_id: orderId,
    subject: finalSubject,
    htmlBody: renderedHtml,
    sender_name: "BombasType"
  };

  // Smart prioritize accounts: exclude buyer email, highest quota first, random on ties
  const prioritizedAccounts = await getSmartPrioritizedGasAccounts(gasUrls, buyerEmail, env);

  for (const acc of prioritizedAccounts) {
    const url = acc.url;
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        redirect: "follow"
      });

      const resText = await res.text();
      let resJson = null;
      try { resJson = JSON.parse(resText); } catch (_) {}

      const isExplicitFailure = (resJson && (resJson.status === "UNAUTHORIZED" || (resJson.status === "ERROR" && !resText.includes("MailApp")))) ||
                                resText === "Unauthorized" ||
                                (resText.startsWith("Error:") && !resText.includes("MailApp"));

      const isSuccess = !isExplicitFailure && (
        (resJson && resJson.status === "SUCCESS") || 
        resText === "SUCCESS" || 
        resText.includes("Order Email Sent") ||
        resText.includes("Coupon Email Sent") ||
        resText.includes("MailApp.getRemainingDailyQuota") ||
        resText.includes("Moved Temporarily") ||
        resText.includes("googleusercontent.com") ||
        res.status === 200 ||
        res.status === 302
      );

      if (isSuccess) {
        const senderAccount = resolveGasSender(resJson?.sender, url);
        console.log(`GAS_DELIVERY_SUCCESS: Account ${senderAccount}`);

        // Update cached quota in site_settings
        await decrementGasQuotaCache(senderAccount, env, 1);

        // Update font_history in Supabase
        if (supabaseUrl && serviceRoleKey) {
          try {
            const hRes = await fetch(`${supabaseUrl}/rest/v1/font_history?transaction_id=eq.${encodeURIComponent(orderId)}&select=id,metadata`, {
              headers: { 'apikey': serviceRoleKey, 'Authorization': `Bearer ${serviceRoleKey}` }
            });
            const hRows = await hRes.json();
            if (hRows && hRows.length > 0) {
              for (const row of hRows) {
                const updatedMeta = {
                  ...(row.metadata || {}),
                  email_sent: true,
                  email_sent_at: new Date().toISOString(),
                  email_sent_by: senderAccount
                };
                await fetch(`${supabaseUrl}/rest/v1/font_history?id=eq.${row.id}`, {
                  method: 'PATCH',
                  headers: {
                    'apikey': serviceRoleKey,
                    'Authorization': `Bearer ${serviceRoleKey}`,
                    'Content-Type': 'application/json',
                    'Prefer': 'return=minimal'
                  },
                  body: JSON.stringify({ metadata: updatedMeta })
                });
              }
            }
          } catch (dbErr) {
            console.error("Failed to record email_sent in font_history:", dbErr);
          }
        }

        return { success: true, sender: senderAccount };
      }
      console.warn(`GAS_LIMIT_REACHED: ${url.substring(0, 45)} returned: ${resText}`);
    } catch (e) {
      console.error(`GAS_FETCH_FAILED: ${e.message}`);
    }
  }

  return { success: false, error: "ALL_GAS_ACCOUNTS_FAILED" };
}

// Web Crypto HMAC helpers for ephemeral token verification
const textEncoder = new TextEncoder();
function safeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

async function signHMAC(secret, message) {
  const key = await crypto.subtle.importKey(
    'raw',
    textEncoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const signature = await crypto.subtle.sign('HMAC', key, textEncoder.encode(message));
  return Array.from(new Uint8Array(signature)).map(b => b.toString(16).padStart(2, '0')).join('');
}

async function verifyHMAC(secret, message, expectedHex) {
  try {
    const actual = await signHMAC(secret, message);
    return safeEqual(actual, expectedHex);
  } catch {
    return false;
  }
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);

    // 1. Handling CORS (Preflight)
    if (request.method === 'OPTIONS') {
      const origin = request.headers.get('Origin') || '';
      const allowedOrigin = origin && isAllowedSource(origin) ? origin : '*';
      return new Response(null, {
        headers: {
          'Access-Control-Allow-Origin': allowedOrigin,
          'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
          'Access-Control-Allow-Headers': 'Authorization, apikey, Content-Type, X-Order-ID, X-FT, X-Requested-With',
          'Access-Control-Max-Age': '86400',
        }
      });
    }

    // --- 1.1. CANONICAL REDIRECT: ENFORCE NON-WWW (Only for page/document navigation) ---
    if (url.hostname.toLowerCase().startsWith('www.')) {
      // Do NOT redirect API routes or static assets so that browser fetch calls never strip custom headers (CORS/X-FT/X-Requested-With)
      if (!url.pathname.startsWith('/api/') && !url.pathname.startsWith('/assets/')) {
        const canonicalHostname = url.hostname.replace(/^www\./i, '');
        const redirectUrl = new URL(url.pathname + url.search, `https://${canonicalHostname}`);
        return new Response(null, {
          status: 301,
          headers: {
            'Location': redirectUrl.toString(),
            'Cache-Control': 'public, max-age=86400'
          }
        });
      }
    }

    // --- 1.2. SEO: 301 PERMANENT REDIRECT FOR LEGACY /product/ & /products/ URLS ---
    // Googlebot or external backlinks often hold legacy /product/:slug (e.g. from WooCommerce/DaFont/Behance)
    if (url.pathname.startsWith('/product/') || url.pathname.startsWith('/products/') || url.pathname === '/product' || url.pathname === '/products') {
      const slug = url.pathname
        .replace(/^\/(product|products)\/?/i, '')
        .replace(/\/+$/, '');
      const redirectUrl = slug 
        ? new URL(`/font/${slug}${url.search}`, url.origin)
        : new URL(`/fonts${url.search}`, url.origin);
      return new Response(null, {
        status: 301,
        headers: {
          'Location': redirectUrl.toString(),
          'Cache-Control': 'public, max-age=86400, s-maxage=604800'
        }
      });
    }

    // --- 2. DIAGNOSTIC CHECK ---
    if (!env.ASSETS) {
      const availableBindings = JSON.stringify(Object.keys(env), null, 2);
      return new Response(
        `CRITICAL ERROR: env.ASSETS is missing!\n\nAvailable Bindings:\n${availableBindings}`,
        { status: 500 }
      );
    }

    // --- 2.1. SEO: ROBOTS.TXT ---
    if (url.pathname === '/robots.txt') {
      const robotsTxt = `User-agent: *
Allow: /
Allow: /fonts
Allow: /font/*
Allow: /blog
Allow: /blog/*
Allow: /canvas
Allow: /sale
Allow: /license
Allow: /faq
Allow: /policy
Allow: /contact

# Protect private application & admin routes from burning crawl budget
Disallow: /backstage
Disallow: /backstage/*
Disallow: /admin
Disallow: /admin/*
Disallow: /user/*
Disallow: /api/*

Sitemap: ${url.origin}/sitemap.xml
`;
      return new Response(robotsTxt, {
        headers: {
          'Content-Type': 'text/plain; charset=utf-8',
          'Cache-Control': 'public, max-age=86400, s-maxage=86400'
        }
      });
    }

    // --- 2.1.1. SEO: DYNAMIC SITEMAP.XML ---
    if (url.pathname === '/sitemap.xml') {
      try {
        let fontUrls = '';
        if (env.VITE_SUPABASE_URL && env.VITE_SUPABASE_ANON_KEY) {
          const res = await fetch(`${env.VITE_SUPABASE_URL}/rest/v1/fonts?select=id,name,created_at,metadata`, {
            headers: {
              'apikey': env.VITE_SUPABASE_ANON_KEY,
              'Authorization': `Bearer ${env.VITE_SUPABASE_ANON_KEY}`
            }
          });
          if (res.ok) {
            const fonts = await res.json();
            if (Array.isArray(fonts)) {
              fontUrls = fonts
                .filter(f => !f?.metadata?.is_draft)
                .map(f => {
                  const slug = f.name 
                    ? f.name.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') 
                    : f.id;
                  const rawDate = f.created_at;
                  const date = rawDate ? rawDate.split('T')[0] : '2026-10-20';
                  return `  <url>
    <loc>${url.origin}/font/${slug}</loc>
    <lastmod>${date}</lastmod>
    <changefreq>weekly</changefreq>
    <priority>0.8</priority>
  </url>`;
                }).join('\n');
            }
          }
        }

        const sitemapXml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url>
    <loc>${url.origin}/</loc>
    <changefreq>daily</changefreq>
    <priority>1.0</priority>
  </url>
  <url>
    <loc>${url.origin}/fonts</loc>
    <changefreq>daily</changefreq>
    <priority>0.9</priority>
  </url>
  <url>
    <loc>${url.origin}/canvas</loc>
    <changefreq>weekly</changefreq>
    <priority>0.8</priority>
  </url>
  <url>
    <loc>${url.origin}/sale</loc>
    <changefreq>daily</changefreq>
    <priority>0.8</priority>
  </url>
  <url>
    <loc>${url.origin}/blog</loc>
    <changefreq>weekly</changefreq>
    <priority>0.85</priority>
  </url>
${BLOG_SEO_META.map(p => `  <url>
    <loc>${url.origin}/blog/${p.slug}</loc>
    <lastmod>${p.updatedAt}</lastmod>
    <changefreq>monthly</changefreq>
    <priority>0.8</priority>
  </url>`).join('\n')}
  <url>
    <loc>${url.origin}/about</loc>
    <changefreq>monthly</changefreq>
    <priority>0.6</priority>
  </url>
  <url>
    <loc>${url.origin}/affiliate</loc>
    <changefreq>monthly</changefreq>
    <priority>0.6</priority>
  </url>
  <url>
    <loc>${url.origin}/contact</loc>
    <changefreq>monthly</changefreq>
    <priority>0.5</priority>
  </url>
  <url>
    <loc>${url.origin}/license</loc>
    <changefreq>monthly</changefreq>
    <priority>0.5</priority>
  </url>
  <url>
    <loc>${url.origin}/faq</loc>
    <changefreq>monthly</changefreq>
    <priority>0.5</priority>
  </url>
  <url>
    <loc>${url.origin}/policy</loc>
    <changefreq>yearly</changefreq>
    <priority>0.3</priority>
  </url>
${fontUrls}
</urlset>`;

        return new Response(sitemapXml, {
          headers: {
            'Content-Type': 'application/xml; charset=utf-8',
            'Cache-Control': 'public, max-age=3600, s-maxage=14400'
          }
        });
      } catch (err) {
        return new Response('<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>' + url.origin + '/</loc></url></urlset>', {
          headers: { 'Content-Type': 'application/xml; charset=utf-8' }
        });
      }
    }

    // --- 2.2. STEALTH AFFILIATE VANITY ROUTING (/c/:code or /c/:code/:fontId) ---
    if (url.pathname.startsWith('/c/')) {
      const parts = url.pathname.slice(3).split('/').filter(Boolean);
      const affCode = parts[0] ? parts[0].trim().toUpperCase() : '';
      const fontTarget = parts[1] ? parts[1].trim() : '';

      const targetPath = fontTarget ? `/font/${fontTarget}` : '/';
      const rootHost = url.hostname.replace(/^www\./i, '');
      const domainAttr = (rootHost === 'bombastype.com' || rootHost === 'subqi.com') ? `; Domain=.${rootHost}` : '';
      const cookieHeader = `__ctx_ref=${encodeURIComponent(affCode)}; Max-Age=2592000; Path=/; SameSite=Lax; HttpOnly; Secure${domainAttr}`;

      const redirectUrl = new URL(targetPath, url.origin);
      return new Response(null, {
        status: 302,
        headers: {
          'Location': redirectUrl.toString(),
          'Set-Cookie': cookieHeader,
          'Cache-Control': 'no-store, no-cache, max-age=0'
        }
      });
    }

    // --- 2.5. API Ephemeral Font Token Issuance (/api/ft) ---
    if (url.pathname === '/api/ft' && request.method === 'GET') {
      const origin = request.headers.get('Origin') || '';
      const referer = request.headers.get('Referer') || '';
      const secFetchMode = request.headers.get('Sec-Fetch-Mode') || '';
      const secFetchDest = request.headers.get('Sec-Fetch-Dest') || '';
      const requestedWith = request.headers.get('X-Requested-With') || '';

      // 1. Direct browser navigation / address bar open blocked
      if (secFetchMode === 'navigate' || secFetchDest === 'document' || secFetchDest === 'iframe') {
        return new Response(null, { status: 404 });
      }

      // 2. Mandatory Origin or Referer (Strict block against naked curl / automation scripts)
      if (!origin && !referer) {
        return new Response(JSON.stringify({ error: "FORBIDDEN" }), {
          status: 403,
          headers: { 'Content-Type': 'application/json' }
        });
      }

      // 3. Strict Allowed Origin / Referer check
      if ((origin && !isAllowedSource(origin)) || (referer && !isAllowedSource(referer))) {
        return new Response(JSON.stringify({ error: "FORBIDDEN" }), {
          status: 403,
          headers: { 'Content-Type': 'application/json' }
        });
      }

      // 4. Mandatory client fingerprint header
      if (requestedWith !== 'FontMetricsClient') {
        return new Response(JSON.stringify({ error: "FORBIDDEN" }), {
          status: 403,
          headers: { 'Content-Type': 'application/json' }
        });
      }

      const clientIp = request.headers.get('CF-Connecting-IP') || '127.0.0.1';
      if (!checkResetRateLimit(`ft_${clientIp}`, 40, 300000)) {
        return new Response(JSON.stringify({ error: "TOO_MANY_REQUESTS" }), {
          status: 429,
          headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': origin && isAllowedSource(origin) ? origin : '*' }
        });
      }

      const fontTokenSecret = env.FONT_TOKEN_SECRET || env.SUPABASE_SERVICE_ROLE_KEY || env.GAS_TOKEN;
      if (!fontTokenSecret) {
        return new Response(JSON.stringify({ error: "SERVER_MISCONFIGURED" }), {
          status: 500,
          headers: { 'Content-Type': 'application/json' }
        });
      }

      const exp = Math.floor(Date.now() / 1000) + 600; // 10 minutes
      // Bind token directly to Client IP address to prevent cross-network URL sharing
      const sig = await signHMAC(fontTokenSecret, `${exp}:${clientIp}`);

      return new Response(JSON.stringify({ t: `${exp}.${sig}`, ttl: 600 }), {
        status: 200,
        headers: {
          'Content-Type': 'application/json',
          'Cache-Control': 'no-store, no-cache, max-age=0',
          'Access-Control-Allow-Origin': origin && isAllowedSource(origin) ? origin : '*'
        }
      });
    }

    // --- 3. API Fonts (Protected Read: Allowed Origins Only With Cache API & Masking Shield) ---
    if (url.pathname.startsWith('/api/fonts/') || url.pathname.startsWith('/api/fonts-preview/')) {
      const origin = request.headers.get('Origin') || '';
      const referer = request.headers.get('Referer') || '';
      const secFetchMode = request.headers.get('Sec-Fetch-Mode') || '';
      const secFetchDest = request.headers.get('Sec-Fetch-Dest') || '';
      const rawUserAgent = request.headers.get('User-Agent') || '';
      const userAgent = rawUserAgent.toLowerCase();
      const country = request.headers.get('CF-IPCountry') || '';
      const acceptHeader = request.headers.get('Accept') || '';

      // 1. DETECT DIRECT BROWSER NAVIGATION (Address Bar, Open in New Tab, DevTools Open)
      const isDirectNavigation = 
        secFetchMode === 'navigate' || 
        secFetchDest === 'document' || 
        secFetchDest === 'iframe' ||
        acceptHeader.includes('text/html') ||
        (!origin && !referer && secFetchMode !== 'cors');

      if (isDirectNavigation) {
        return new Response(
          '<!DOCTYPE html><html><head><meta charset="utf-8"><title>Vault</title><meta http-equiv="refresh" content="0;url=/"><script>try{window.close();}catch(e){}window.location.replace("/");</script></head><body></body></html>',
          {
            status: 200,
            headers: {
              'Content-Type': 'text/html; charset=utf-8',
              'Cache-Control': 'private, no-store, no-cache, must-revalidate',
              'Pragma': 'no-cache',
              'Expires': '0',
              'X-Robots-Tag': 'noindex, nofollow, noarchive'
            }
          }
        );
      }

      // 2. BLOCK EXTERNAL DOWNLOAD MANAGERS & CLIPBOARD CAPTURES (IDM, curl, wget, aria2)
      const isKnownDownloader = 
        userAgent.includes('idm') || 
        userAgent.includes('downloadaction') ||
        userAgent.includes('curl') || 
        userAgent.includes('wget') || 
        userAgent.includes('aria2') ||
        userAgent.includes('postman');

      if (isKnownDownloader) {
        return new Response('Access Denied: Direct font binary downloads are restricted.', {
          status: 403,
          headers: {
            'Content-Type': 'text/plain',
            'X-Robots-Tag': 'noindex, nofollow, noarchive'
          }
        });
      }

      // 2.1 VERIFY EPHEMERAL HMAC TOKEN (X-FT) BOUND TO CLIENT IP
      const fontTokenSecret = env.FONT_TOKEN_SECRET || env.SUPABASE_SERVICE_ROLE_KEY || env.GAS_TOKEN;
      if (!fontTokenSecret) {
        return new Response('Server misconfigured: Token secret missing.', { status: 500 });
      }

      const clientIp = request.headers.get('CF-Connecting-IP') || '127.0.0.1';
      const requestedWith = request.headers.get('X-Requested-With') || '';
      const ftHeader = request.headers.get('X-FT') || '';
      let isTokenValid = false;
      if (ftHeader && ftHeader.includes('.')) {
        const [expStr, sig] = ftHeader.split('.');
        const exp = parseInt(expStr, 10);
        if (exp && sig && (Math.floor(Date.now() / 1000) < exp)) {
          isTokenValid = await verifyHMAC(fontTokenSecret, `${expStr}:${clientIp}`, sig);
        }
      }

      // STRICT GATE: Must have valid ephemeral token, valid origin/referer, and X-Requested-With header
      if (!isTokenValid || (!origin && !referer) || requestedWith !== 'FontMetricsClient') {
        return new Response('Access Denied: Direct font binary downloads are restricted.', {
          status: 403,
          headers: {
            'Content-Type': 'text/plain',
            'X-Robots-Tag': 'noindex, nofollow, noarchive'
          }
        });
      }

      // 1. Hotlink security check ALWAYS runs first (even before cache lookup)
      if ((origin && !isAllowedSource(origin)) || (referer && !isAllowedSource(referer))) {
        return new Response('Access Denied: Hotlinking is not permitted.', {
          status: 403,
          headers: {
            'Content-Type': 'text/plain',
            'X-Robots-Tag': 'noindex, nofollow, noarchive'
          }
        });
      }

      const fontName = decodeURIComponent(url.pathname.split('/').pop());
      // Prevent directory traversal
      if (fontName.includes('/') || fontName.includes('..') || fontName.includes('\\')) {
        return new Response('Access Denied: Invalid font identifier.', { status: 403 });
      }
      const lowerFontName = fontName.toLowerCase();
      const allowedFontExtensions = ['.ttf', '.otf', '.woff2', '.woff'];
      const hasAllowedExtension = allowedFontExtensions.some(ext => lowerFontName.endsWith(ext));
      const isDriveId = !fontName.includes('.') && /^[a-zA-Z0-9_-]{25,45}$/.test(fontName);

      if (!hasAllowedExtension && !isDriveId) {
        return new Response('Access Denied: Only font web preview files are permitted.', {
          status: 403,
          headers: {
            'Content-Type': 'text/plain',
            'X-Robots-Tag': 'noindex, nofollow, noarchive'
          }
        });
      }

      const allowedOrigin = origin && isAllowedSource(origin) ? origin : '*';

      // --- MASKING CIPHER KEY (Subqi Shield v1) ---
      const FONT_CIPHER_KEY = [0x53, 0x75, 0x62, 0x71, 0x69, 0x46, 0x6F, 0x6E, 0x74, 0x56, 0x61, 0x75, 0x6C, 0x74, 0x32, 0x36];
      const FONT_MASK_LENGTH = 512;

      const maskFontBuffer = (buffer) => {
        const bytes = new Uint8Array(buffer);
        const limit = Math.min(bytes.length, FONT_MASK_LENGTH);
        const keyLen = FONT_CIPHER_KEY.length;
        const masked = new Uint8Array(bytes);
        for (let i = 0; i < limit; i++) {
          masked[i] ^= FONT_CIPHER_KEY[i % keyLen];
        }
        return masked.buffer;
      };

      // Versi in-place (tanpa salinan) untuk personalizeStamp
      const toggleMaskInPlace = (u8) => {
        const limit = Math.min(u8.length, FONT_MASK_LENGTH);
        const keyLen = FONT_CIPHER_KEY.length;
        for (let i = 0; i < limit; i++) {
          u8[i] ^= FONT_CIPHER_KEY[i % keyLen];
        }
      };

      try {
        const cache = caches.default;
        const cacheKey = new Request(url.toString(), { method: 'GET' });
        let cachedResponse = await cache.match(cacheKey);

        // 2. Cache Hit: Return cached binary with dynamic CORS & Vary: Origin
        // Cache-Control for client browser MUST be private no-store so browser disk cache NEVER stores the binary
        if (cachedResponse && cachedResponse.headers.get('X-Font-Protection') === 'subqi-shield-v3') {
          const headers = new Headers(cachedResponse.headers);
          headers.set('Access-Control-Allow-Origin', allowedOrigin);
          headers.set('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');
          headers.set('Access-Control-Expose-Headers', '*');
          headers.set('Vary', 'Origin');
          headers.set('Cache-Control', 'private, no-cache, no-store, must-revalidate, max-age=0');
          headers.set('Pragma', 'no-cache');
          headers.set('Expires', '0');
          const hitSlots = headers.get('X-Stamp-Slots') || '';
          // header internal tidak perlu terlihat di Network tab pengunjung
          headers.delete('X-Stamp-Slots');
          headers.delete('X-Font-Protection');
          let hitBody = cachedResponse.body;
          if (hitSlots) {
            const hitStamp = await buildVisitorStamp(fontTokenSecret, clientIp);
            hitBody = personalizeStamp(await cachedResponse.arrayBuffer(), hitSlots, hitStamp, toggleMaskInPlace);
            logForensicAccess(env, ctx, {
              fontName,
              stamp: hitStamp,
              clientIp,
              country,
              userAgent: rawUserAgent,
              referer
            });
          }
          return new Response(hitBody, {
            status: cachedResponse.status,
            headers
          });
        }

        // 3. Cache Miss: Fetch from R2 / Google Drive (Prioritizing tester/ folder for web preview)
        const fileData = await fetchFileBuffer(fontName, env, { preferTester: true });
        if (!fileData) return new Response(`Font not found`, { status: 404 });

        // Raw bypass only allowed via dedicated RAW_BYPASS_KEY in Authorization header (never via query params or fallback secrets)
        const authHeader = request.headers.get('Authorization') || '';
        const isRawRequested = Boolean(
          env.RAW_BYPASS_KEY && 
          authHeader.startsWith('Bearer ') && 
          safeEqual(authHeader.slice(7), env.RAW_BYPASS_KEY)
        );
        
        let processedBody = fileData.body;
        let stampSlots = '';
        if (!isRawRequested && (lowerFontName.endsWith('.otf') || lowerFontName.endsWith('.ttf'))) {
          const isPreviewRoute = url.pathname.startsWith('/api/fonts-preview/');
          const subsetParam = url.searchParams.get('subset') || (isPreviewRoute ? 'alphanumeric' : null);
          if (subsetParam === 'alphanumeric') {
            processedBody = subsetFontBuffer(processedBody, 'alphanumeric');
          } else if (subsetParam === 'basic') {
            processedBody = subsetFontBuffer(processedBody, 'basic');
          }

          const cleanBase = fontName.replace(/\.[^/.]+$/, "");
          // Biner yang masuk edge cache hanya membawa placeholder; sidik jari asli ditimpa per request (lihat personalizeStamp)
          const dynamicStamp = `BT-TESTER-${STAMP_SLOT}`;
          processedBody = stampFontMetadata(processedBody, {
            uniqueId: `1.000;BT;${cleanBase};${dynamicStamp}`,
            licenseDescription: `Evaluation Typeface Software. Ref: ${dynamicStamp}. Strictly Non-Commercial Preview for BombasType Foundry.`,
            trademark: `BombasType is a trademark of BombasType Foundry.`,
            vendorUrl: `https://bombastype.com`,
            licenseUrl: `https://bombastype.com/licenses`
          });
          processedBody = remapFontCmapBuffer(processedBody, fontName);
          stampSlots = locateStampSlots(processedBody);
        }
        const finalBody = isRawRequested ? processedBody : maskFontBuffer(processedBody);

        // Base headers stored in Cloudflare Worker cache (WITHOUT origin-locked CORS)
        const baseHeaders = new Headers();
        baseHeaders.set('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');
        baseHeaders.set('Access-Control-Expose-Headers', '*');
        baseHeaders.set('Content-Type', isRawRequested ? (fileData.contentType || 'font/otf') : 'application/octet-stream');
        baseHeaders.set('Content-Disposition', 'inline');
        baseHeaders.set('X-Content-Type-Options', 'nosniff');
        baseHeaders.set('X-Robots-Tag', 'noindex, nofollow, noarchive');
        baseHeaders.set('X-Font-Protection', isRawRequested ? 'none' : 'subqi-shield-v3');
        if (stampSlots) baseHeaders.set('X-Stamp-Slots', stampSlots);
        baseHeaders.set('Cache-Control', 'public, s-maxage=31536000');

        const responseToCache = new Response(finalBody, { headers: baseHeaders });
        ctx.waitUntil(cache.put(cacheKey, responseToCache.clone()));

        // Response sent to current requester has specific dynamic CORS & client-side no-store
        const responseHeaders = new Headers(baseHeaders);
        responseHeaders.set('Access-Control-Allow-Origin', allowedOrigin);
        responseHeaders.set('Access-Control-Expose-Headers', '*');
        responseHeaders.set('Vary', 'Origin');
        responseHeaders.set('Cache-Control', 'private, no-cache, no-store, must-revalidate, max-age=0');
        responseHeaders.set('Pragma', 'no-cache');
        responseHeaders.set('Expires', '0');
        responseHeaders.delete('X-Stamp-Slots');
        responseHeaders.delete('X-Font-Protection');

        let missBody = finalBody;
        if (stampSlots) {
          const missStamp = await buildVisitorStamp(fontTokenSecret, clientIp);
          missBody = personalizeStamp(finalBody, stampSlots, missStamp, toggleMaskInPlace);
          logForensicAccess(env, ctx, {
            fontName,
            stamp: missStamp,
            clientIp,
            country,
            userAgent: rawUserAgent,
            referer
          });
        }
        return new Response(missBody, { headers: responseHeaders });
      } catch (e) { return new Response('Error fetching font', { status: 500 }); }
    }

    // --- 4. API Images (Public Read With Cache) ---
    if (url.pathname.startsWith('/api/images/')) {
      try {
        const cache = caches.default;
        const cacheKey = new Request(url.toString(), { method: 'GET' });
        let response = await cache.match(cacheKey);
        if (response) return response;

        const imageName = decodeURIComponent(url.pathname.split('/').pop());
        const fileData = await fetchFileBuffer(imageName, env);
        if (!fileData) return new Response(`Image not found`, { status: 404 });

        const headers = new Headers();
        headers.set('Access-Control-Allow-Origin', '*');
        headers.set('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');
        headers.set('X-Content-Type-Options', 'nosniff');
        headers.set('Cache-Control', 'public, max-age=31536000, s-maxage=31536000, immutable');
        
        // Tentukan Content-Type: prioritaskan hasil fetch atau fallback ke ekstensi
        let contentType = fileData.contentType || 'image/jpeg';
        const lowerName = imageName.toLowerCase();
        if (lowerName.endsWith('.png')) contentType = 'image/png';
        else if (lowerName.endsWith('.webp')) contentType = 'image/webp';
        else if (lowerName.endsWith('.svg')) contentType = 'image/svg+xml';
        
        headers.set('Content-Type', contentType);
        
        response = new Response(fileData.body, { headers });
        ctx.waitUntil(cache.put(cacheKey, response.clone()));
        return response;
      } catch (e) { return new Response('Error fetching image', { status: 500 }); }
    }

    // --- 5. API Admin Upload (Proteksi via Tabel fontadmin) ---
    if (url.pathname.startsWith('/api/admin/upload/') && request.method === 'PUT') {
      try {
        const authHeader = request.headers.get('Authorization');
        const user = await getSupabaseUser(authHeader, env);
        
        // Proteksi: Hanya user yang terdaftar di tabel fontadmin yang bisa upload
        if (!user || !(await isUserAdmin(user.id, env))) {
          return new Response(JSON.stringify({ error: "ADMIN_ONLY_ACCESS" }), { status: 403 });
        }

        const fileName = decodeURIComponent(url.pathname.split('/').pop());
        await env.R2_BUCKET.put(fileName, request.body, {
          httpMetadata: { contentType: request.headers.get('Content-Type') || 'application/octet-stream' }
        });

        // FIXED: Gunakan kunci "fileName" agar cocok dengan FontUploadForm.tsx
        return new Response(JSON.stringify({ success: true, fileName: fileName }), {
          headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }
        });
      } catch (e) { return new Response(JSON.stringify({ error: e.message }), { status: 500 }); }
    }

    if (url.pathname.startsWith('/api/admin/delete/') && request.method === 'DELETE') {
      try {
        const authHeader = request.headers.get('Authorization');
        const user = await getSupabaseUser(authHeader, env);
        if (!user || !(await isUserAdmin(user.id, env))) {
          return new Response(JSON.stringify({ error: "ADMIN_ONLY_ACCESS" }), { status: 403 });
        }

        const fileName = decodeURIComponent(url.pathname.split('/').pop());
        if (fileName && !/^[a-zA-Z0-9_-]{25,}$/.test(fileName)) {
          await env.R2_BUCKET.delete(fileName);
        }

        return new Response(JSON.stringify({ success: true, deleted: fileName }), {
          headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }
        });
      } catch (e) { return new Response(JSON.stringify({ error: e.message }), { status: 500 }); }
    }

    if (url.pathname === '/api/admin/delete-batch' && request.method === 'POST') {
      try {
        const authHeader = request.headers.get('Authorization');
        const user = await getSupabaseUser(authHeader, env);
        if (!user || !(await isUserAdmin(user.id, env))) {
          return new Response(JSON.stringify({ error: "ADMIN_ONLY_ACCESS" }), { status: 403 });
        }

        const { fileNames } = await request.json();
        if (Array.isArray(fileNames) && fileNames.length > 0) {
          const deletePromises = fileNames
            .filter(f => f && !/^[a-zA-Z0-9_-]{25,}$/.test(f))
            .map(f => env.R2_BUCKET.delete(f));
          await Promise.all(deletePromises);
        }

        return new Response(JSON.stringify({ success: true }), {
          headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }
        });
      } catch (e) { return new Response(JSON.stringify({ error: e.message }), { status: 500 }); }
    }


    if (url.pathname.startsWith('/api/admin/drive-search') && request.method === 'GET') {
      try {
        const authHeader = request.headers.get('Authorization');
        const user = await getSupabaseUser(authHeader, env);
        if (!user || !(await isUserAdmin(user.id, env))) {
          return new Response("UNAUTHORIZED", { status: 403 });
        }

        const q = url.searchParams.get('q') || "";
        const gasUrl = env.GAS_DRIVE_SEARCH_URL; 
        const token = env.GAS_TOKEN || "$uperAm4n"; 

        if (!gasUrl) throw new Error("GAS_URL_NOT_CONFIGURED");

        // Membersihkan q dari spasi berlebih di ujung dan memastikan encoding karakter khusus
        const searchParams = new URLSearchParams();
        searchParams.set('q', q.trim());
        searchParams.set('token', token);

        const finalGasUrl = `${gasUrl}${gasUrl.includes('?') ? '&' : '?'}${searchParams.toString()}`;

        const res = await fetch(finalGasUrl);
        const contentType = res.headers.get('content-type') || '';

        // Validasi respon: Jika Google mengirimkan HTML (Error Page), jangan paksa parse JSON
        if (!res.ok || !contentType.includes('application/json')) {
          const rawError = await res.text();
          console.error("GAS_RAW_ERROR:", rawError);
          return new Response(JSON.stringify({ 
            error: "GOOGLE_API_ERROR", 
            detail: rawError.substring(0, 150) 
          }), { 
            status: 502, 
            headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' } 
          });
        }

        const data = await res.json();
        return new Response(JSON.stringify(data), {
          headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }
        });
      } catch (e) { 
        return new Response(JSON.stringify({ error: e.message, images: [], fonts: [] }), { 
          status: 500, headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' } 
        }); 
      }
    }

    // --- 5A-2. API Admin Purge Image Cache (Dipanggil saat Sync Drive untuk update preview langsung) ---
    if (url.pathname === '/api/admin/purge-image-cache' && request.method === 'POST') {
      try {
        const authHeader = request.headers.get('Authorization');
        const user = await getSupabaseUser(authHeader, env);
        if (!user || !(await isUserAdmin(user.id, env))) {
          return new Response(JSON.stringify({ error: 'UNAUTHORIZED' }), {
            status: 403,
            headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }
          });
        }
        const body = await request.json().catch(() => ({}));
        const rawIds = Array.isArray(body?.ids) ? body.ids : [];
        const safeIds = Array.from(new Set(
          rawIds
            .map((id) => String(id || '').trim())
            .filter((id) => id && !id.includes('..') && !id.includes('/') && !id.includes('\\'))
        )).slice(0, 50);

        const cache = caches.default;
        let purged = 0;
        await Promise.all(safeIds.map(async (id) => {
          try {
            const key = new Request(`${url.origin}/api/images/${encodeURIComponent(id)}`, { method: 'GET' });
            const deleted = await cache.delete(key);
            if (deleted) purged++;
          } catch (_) {}
        }));

        return new Response(JSON.stringify({ success: true, checked: safeIds.length, purged }), {
          headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }
        });
      } catch (e) {
        return new Response(JSON.stringify({ error: e.message }), {
          status: 500,
          headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }
        });
      }
    }

    // --- 5B. API SVG Assets (Proxy & CDN Cache with Shield & Masking for FontCanvas Ornaments) ---
    if (url.pathname.startsWith('/api/svg-assets')) {
      const origin = request.headers.get('Origin') || '';
      const referer = request.headers.get('Referer') || '';
      const secFetchMode = request.headers.get('Sec-Fetch-Mode') || '';
      const secFetchDest = request.headers.get('Sec-Fetch-Dest') || '';
      const acceptHeader = request.headers.get('Accept') || '';

      // Direct navigation prevention (tab bar, new tab, direct navigation)
      const isDirectNavigation = 
        secFetchMode === 'navigate' || 
        secFetchDest === 'document' || 
        secFetchDest === 'iframe' ||
        acceptHeader.includes('text/html') ||
        (!origin && !referer);

      if (isDirectNavigation) {
        return Response.redirect(`${url.origin}/`, 302);
      }

      const isAllowedSource = (val) => {
        if (!val) return false;
        try {
          const parsed = val.startsWith('http://') || val.startsWith('https://')
            ? new URL(val)
            : new URL(`https://${val}`);
          const hostname = parsed.hostname.toLowerCase();
          return (
            hostname === 'bombastype.com' ||
            hostname.endsWith('.bombastype.com') ||
            hostname === 'bombastype.workers.dev' ||
            hostname.endsWith('.bombastype.workers.dev') ||
            hostname === 'subqi.com' ||
            hostname.endsWith('.subqi.com') ||
            hostname === 'subqi.workers.dev' ||
            hostname.endsWith('.subqi.workers.dev') ||
            hostname === 'fontcanvas.pages.dev' ||
            hostname.endsWith('.fontcanvas.pages.dev') ||
            (hostname.endsWith('.workers.dev') && hostname.includes('fontcanvas')) ||
            hostname === 'localhost' ||
            hostname === '127.0.0.1'
          );
        } catch (_) {
          return false;
        }
      };

      if ((origin && !isAllowedSource(origin)) || (referer && !isAllowedSource(referer))) {
        return new Response('Access Denied: Hotlinking is not permitted.', {
          status: 403,
          headers: {
            'Content-Type': 'text/plain',
            'X-Robots-Tag': 'noindex, nofollow, noarchive'
          }
        });
      }

      const allowedOrigin = origin && isAllowedSource(origin) ? origin : '*';

      // --- MASKING CIPHER KEY (Subqi Shield v1 for SVG & Vector Assets) ---
      const FONT_CIPHER_KEY = [0x53, 0x75, 0x62, 0x71, 0x69, 0x46, 0x6F, 0x6E, 0x74, 0x56, 0x61, 0x75, 0x6C, 0x74, 0x32, 0x36];
      const FONT_MASK_LENGTH = 512;

      const maskBuffer = (buffer) => {
        const bytes = new Uint8Array(buffer);
        const limit = Math.min(bytes.length, FONT_MASK_LENGTH);
        const keyLen = FONT_CIPHER_KEY.length;
        const masked = new Uint8Array(bytes);
        for (let i = 0; i < limit; i++) {
          masked[i] ^= FONT_CIPHER_KEY[i % keyLen];
        }
        return masked.buffer;
      };

      try {
        const gasUrl = env.GAS_SVG_URL;
        const token = env.GAS_TOKEN || "$uperAm4n";
        if (!gasUrl) {
          return new Response(JSON.stringify({ error: "GAS_SVG_URL_NOT_CONFIGURED" }), {
            status: 500,
            headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': allowedOrigin }
          });
        }

        const action = (url.searchParams.get('action') || 'list').toLowerCase();
        const fileId = url.searchParams.get('id') || '';
        const refresh = url.searchParams.get('refresh') === 'true';
        const limit = parseInt(url.searchParams.get('limit') || '0', 10);
        const offset = parseInt(url.searchParams.get('offset') || '0', 10);
        const isRawSvgAction = action === 'get' || url.searchParams.get('raw') === 'true';
        const isRawBypass = url.searchParams.get('raw') === 'true' && url.searchParams.get('key') === '$uperAm4n';
        const cache = caches.default;
        
        // Cache key based on url without 'refresh' and auth params
        const cacheUrl = new URL(url.toString());
        cacheUrl.searchParams.delete('refresh');
        cacheUrl.searchParams.delete('key');
        const cacheKey = new Request(cacheUrl.toString(), { method: 'GET' });

        if (!refresh) {
          const cached = await cache.match(cacheKey);
          if (cached) {
            if (isRawSvgAction) {
              const cachedBuf = await cached.clone().arrayBuffer();
              const checkBytes = new Uint8Array(cachedBuf.slice(0, 5));
              // If previously cached as raw text (<svg...), mask it on-the-fly
              const isRawSvgText = checkBytes[0] === 0x3C; // '<'
              const bodyToReturn = isRawBypass 
                ? (isRawSvgText ? cachedBuf : maskBuffer(cachedBuf))
                : (isRawSvgText ? maskBuffer(cachedBuf) : cachedBuf);

              const h = new Headers(cached.headers);
              h.set('Access-Control-Allow-Origin', allowedOrigin);
              h.set('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');
              h.set('Content-Type', isRawBypass ? 'image/svg+xml; charset=utf-8' : 'application/octet-stream');
              h.set('X-Content-Type-Options', 'nosniff');
              return new Response(bodyToReturn, { status: cached.status, headers: h });
            } else {
              const h = new Headers(cached.headers);
              h.set('Access-Control-Allow-Origin', allowedOrigin);
              return new Response(cached.body, { status: cached.status, headers: h });
            }
          }
        }

        // High-Speed WebP Thumbnail action for secure raster previews
        if (action === 'thumb') {
          if (!fileId) {
            return new Response(JSON.stringify({ error: 'FILE_ID_REQUIRED' }), {
              status: 400,
              headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': allowedOrigin }
            });
          }

          const gasParams = new URLSearchParams();
          gasParams.set('action', 'thumb');
          gasParams.set('token', token);
          gasParams.set('id', fileId);
          const targetGasUrl = `${gasUrl}${gasUrl.includes('?') ? '&' : '?'}${gasParams.toString()}`;

          let gasRes = null;
          let gasBase64 = '';
          for (let attempt = 0; attempt < 2; attempt++) {
            if (attempt > 0) await new Promise((r) => setTimeout(r, 400));
            try {
              gasRes = await fetch(targetGasUrl);
              if (gasRes.ok) {
                gasBase64 = (await gasRes.text()).trim();
                if (gasBase64.length > 20) break;
              }
            } catch (_) {}
          }

          if (!gasRes || !gasRes.ok || gasBase64.length < 20) {
            return new Response(JSON.stringify({ error: 'THUMBNAIL_NOT_FOUND', id: fileId }), {
              status: 404,
              headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': allowedOrigin }
            });
          }

          // Decode base64 to binary WebP buffer
          const binaryString = atob(gasBase64);
          const bytes = new Uint8Array(binaryString.length);
          for (let i = 0; i < binaryString.length; i++) {
            bytes[i] = binaryString.charCodeAt(i);
          }

          const resHeaders = new Headers();
          resHeaders.set('Access-Control-Allow-Origin', allowedOrigin);
          resHeaders.set('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');
          resHeaders.set('Content-Type', 'image/webp');
          resHeaders.set('X-Content-Type-Options', 'nosniff');
          resHeaders.set('Cache-Control', 'public, max-age=31536000, s-maxage=31536000, stale-while-revalidate=86400');

          ctx.waitUntil(cache.put(cacheKey, new Response(bytes.buffer, { headers: resHeaders })));
          return new Response(bytes.buffer, { headers: resHeaders });
        }

        // Fast paginated list support from full list cache
        if (action === 'list' && limit > 0) {
          const fullListKey = new Request(`${url.origin}/api/svg-assets?action=list`, { method: 'GET' });
          let fullListRes = !refresh ? await cache.match(fullListKey) : null;
          let allData = null;

          if (fullListRes) {
            try {
              allData = await fullListRes.json();
            } catch (_) {}
          }

          if (!allData || !Array.isArray(allData.items)) {
            const gasParams = new URLSearchParams();
            gasParams.set('action', 'list');
            gasParams.set('token', token);
            const targetGasUrl = `${gasUrl}${gasUrl.includes('?') ? '&' : '?'}${gasParams.toString()}`;
            const gasRes = await fetch(targetGasUrl);
            if (gasRes.ok) {
              const fullText = await gasRes.text();
              const fullHeaders = new Headers();
              fullHeaders.set('Content-Type', 'application/json; charset=utf-8');
              fullHeaders.set('Access-Control-Allow-Origin', allowedOrigin);
              fullHeaders.set('Cache-Control', 'public, max-age=604800, s-maxage=604800');
              ctx.waitUntil(cache.put(fullListKey, new Response(fullText, { headers: fullHeaders })));
              try {
                allData = JSON.parse(fullText);
              } catch (_) {}
            }
          }

          if (allData && Array.isArray(allData.items)) {
            const total = allData.items.length;
            const items = allData.items.slice(offset, offset + limit);
            const resBody = JSON.stringify({
              success: true,
              total,
              limit,
              offset,
              items
            });
            const resHeaders = new Headers();
            resHeaders.set('Access-Control-Allow-Origin', allowedOrigin);
            resHeaders.set('Content-Type', 'application/json; charset=utf-8');
            resHeaders.set('Cache-Control', 'public, max-age=604800, s-maxage=604800');
            ctx.waitUntil(cache.put(cacheKey, new Response(resBody, { headers: resHeaders })));
            return new Response(resBody, { headers: resHeaders });
          }
        }

        // Fetch from GAS with retry logic
        const gasParams = new URLSearchParams();
        gasParams.set('action', action);
        gasParams.set('token', token);
        if (fileId) gasParams.set('id', fileId);
        if (url.searchParams.get('q')) gasParams.set('q', url.searchParams.get('q'));
        if (url.searchParams.get('raw')) gasParams.set('raw', url.searchParams.get('raw'));

        const targetGasUrl = `${gasUrl}${gasUrl.includes('?') ? '&' : '?'}${gasParams.toString()}`;
        
        let gasRes = null;
        let gasBody = '';
        let isRealSvg = false;

        // Try up to 2 times for reliability against transient GAS concurrency throttling
        for (let attempt = 0; attempt < 2; attempt++) {
          if (attempt > 0) {
            await new Promise((resolve) => setTimeout(resolve, 500));
          }
          try {
            gasRes = await fetch(targetGasUrl);
            if (gasRes.ok) {
              gasBody = await gasRes.text();
              if (isRawSvgAction) {
                isRealSvg = gasBody.includes('<svg') && (gasBody.includes('</svg>') || gasBody.includes('/>'));
                if (isRealSvg) break;
              } else {
                break;
              }
            }
          } catch (_) {}
        }

        if (!gasRes || !gasRes.ok) {
          return new Response(JSON.stringify({ error: 'GAS_REQUEST_FAILED', id: fileId }), {
            status: gasRes ? gasRes.status : 502,
            headers: {
              'Content-Type': 'application/json',
              'Access-Control-Allow-Origin': allowedOrigin,
              'Cache-Control': 'no-cache, no-store, must-revalidate'
            }
          });
        }

        // Strict guard: For SVG actions, NEVER cache or serve HTML errors as image/svg+xml
        if (isRawSvgAction && !isRealSvg) {
          return new Response(JSON.stringify({ error: 'INVALID_SVG_CONTENT', id: fileId }), {
            status: 502,
            headers: {
              'Content-Type': 'application/json',
              'Access-Control-Allow-Origin': allowedOrigin,
              'Cache-Control': 'no-cache, no-store, must-revalidate'
            }
          });
        }

        const resHeaders = new Headers();
        resHeaders.set('Access-Control-Allow-Origin', allowedOrigin);
        resHeaders.set('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');
        resHeaders.set('X-Content-Type-Options', 'nosniff');
        
        // Cache list for 7 days, verified authentic SVG content for 1 year
        const maxAge = action === 'get' ? 31536000 : 604800;
        resHeaders.set('Cache-Control', `public, max-age=${maxAge}, s-maxage=${maxAge}, stale-while-revalidate=86400`);

        let finalBody = gasBody;
        if (isRawSvgAction) {
          const rawBytes = new TextEncoder().encode(gasBody);
          const maskedBuffer = maskBuffer(rawBytes.buffer);
          
          // Store masked buffer in cache
          const cacheHeaders = new Headers(resHeaders);
          cacheHeaders.set('Content-Type', 'application/octet-stream');
          ctx.waitUntil(cache.put(cacheKey, new Response(maskedBuffer, { headers: cacheHeaders })));

          if (isRawBypass) {
            resHeaders.set('Content-Type', 'image/svg+xml; charset=utf-8');
            finalBody = gasBody;
          } else {
            resHeaders.set('Content-Type', 'application/octet-stream');
            finalBody = maskedBuffer;
          }
        } else {
          resHeaders.set('Content-Type', gasRes.headers.get('content-type') || 'application/json');
          ctx.waitUntil(cache.put(cacheKey, new Response(gasBody, { headers: resHeaders })));
        }

        return new Response(finalBody, { headers: resHeaders });
      } catch (err) {
        return new Response(JSON.stringify({ error: err.message }), {
          status: 500,
          headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': allowedOrigin }
        });
      }
    }

    // --- PUBLIC UNSUBSCRIBE / RESUBSCRIBE ENDPOINTS (0 GAS Quota) ---
    if ((url.pathname === '/api/unsubscribe' || url.pathname === '/api/resubscribe') && (request.method === 'GET' || request.method === 'POST')) {
      const action = url.pathname === '/api/unsubscribe' ? 'unsubscribe' : 'resubscribe';
      const email = (url.searchParams.get('e') || '').trim().toLowerCase();
      const sig = (url.searchParams.get('sig') || '').trim().toLowerCase();
      if (!(await isValidEmailActionSig(email, action, sig, env))) {
        return new Response(renderSubscriptionHtmlPage({
          title: 'Invalid Link',
          heading: 'Invalid or Expired Link',
          body: 'This link could not be verified. Please use the link from your latest email.',
          ctaLabel: 'Visit Store',
          ctaHref: 'https://bombastype.com'
        }), { status: 403, headers: { 'Content-Type': 'text/html; charset=utf-8' } });
      }
      const supabaseUrl = env.SUPABASE_URL || env.VITE_SUPABASE_URL;
      const serviceRoleKey = env.SUPABASE_SERVICE_ROLE_KEY;
      const nextStatus = action === 'unsubscribe' ? 'unsubscribed' : 'active';
      // Never delete subscriber records — preserve full audience history and flip status only
      const patchRes = await fetch(`${supabaseUrl}/rest/v1/fontsubscribers?email=eq.${encodeURIComponent(email)}`, {
        method: 'PATCH',
        headers: { apikey: serviceRoleKey, Authorization: `Bearer ${serviceRoleKey}`, 'Content-Type': 'application/json', Prefer: 'return=representation' },
        body: JSON.stringify({ status: nextStatus })
      });
      const updatedRows = patchRes.ok ? await patchRes.json().catch(() => []) : [];
      if (!Array.isArray(updatedRows) || updatedRows.length === 0) {
        await fetch(`${supabaseUrl}/rest/v1/fontsubscribers`, {
          method: 'POST',
          headers: { apikey: serviceRoleKey, Authorization: `Bearer ${serviceRoleKey}`, 'Content-Type': 'application/json', Prefer: 'resolution=merge-duplicates' },
          body: JSON.stringify({ email, status: nextStatus })
        });
      }
      const baseUrl = env.BASE_URL || 'https://bombastype.com';
      if (action === 'unsubscribe') {
        const resubUrl = await buildEmailActionUrl(baseUrl, 'resubscribe', email, env);
        return new Response(renderSubscriptionHtmlPage({
          title: 'Unsubscribed',
          heading: 'You Are Unsubscribed',
          body: `<strong>${email}</strong> will no longer receive release announcements or promotional emails from BombasType.<br><br>Note: Paid commercial font downloads remain available forever. Free trial downloads and re-downloads require an active mailing list subscription.`,
          ctaLabel: 'Re-subscribe Anytime',
          ctaHref: resubUrl
        }), { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8' } });
      }
      return new Response(renderSubscriptionHtmlPage({
        title: 'Re-subscribed',
        heading: 'Welcome Back!',
        body: `<strong>${email}</strong> is now re-subscribed to BombasType updates. You can now claim new free trial fonts and re-download your trial files from your vault.`,
        ctaLabel: 'Browse Fonts',
        ctaHref: `${baseUrl}/fonts`
      }), { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8' } });
    }

    // --- 6. API Checkout & Trial (The Resetter Logic) ---
    if ((url.pathname.startsWith('/api/checkout') || url.pathname.startsWith('/api/claim-trial')) && request.method === 'POST') {
      try {
        const body = await request.json();
        // FIXED: Masukkan tier, usages, amount, fontName, dan fontId agar tidak undefined saat digunakan di mapping
        const { email, name, address, metadata, type, tier, usages, amount, fontName, fontId } = body;
        const supabaseUrl = env.SUPABASE_URL || env.VITE_SUPABASE_URL;
        const serviceRoleKey = env.SUPABASE_SERVICE_ROLE_KEY;

        const items = Array.isArray(metadata?.cart_items) ? metadata.cart_items : [];
        // STRICT TRIAL CHECK: never infer trial from client-supplied price strings
        const isTrialOrder = url.pathname.startsWith('/api/claim-trial') || type === 'trial';

        // Server-Side Pricing & PayPal Capture Verification for Paid Orders (Fail-Closed)
        let verifiedCapture = null;
        let isSandboxOrder = false;
        if (!isTrialOrder) {
          const paypalOrderId = metadata?.paypal_order_id;
          const isSandbox = await getPaypalSandboxMode(supabaseUrl, serviceRoleKey, env);
          isSandboxOrder = !!isSandbox;

          // 1. Recompute minimum authoritative server-side price from Supabase fonts table
          let expectedServerTotal = 0;
          const itemIds = [...new Set((items.length > 0 ? items.map(i => i.id) : [fontId || metadata?.font_id]).filter(Boolean))];
          if (itemIds.length > 0 && serviceRoleKey) {
            const fRes = await fetch(
              `${supabaseUrl}/rest/v1/fonts?id=in.(${itemIds.join(',')})&select=id,price,license_prices,font_files,metadata`,
              { headers: { 'apikey': serviceRoleKey, 'Authorization': `Bearer ${serviceRoleKey}` } }
            );
            const dbFonts = fRes.ok ? await fRes.json() : [];
            const fontMap = Object.fromEntries((dbFonts || []).map(f => [String(f.id), f]));

            const SERVER_SCALE_MULTS = {
              desktop: { solo: 1, ws3: 2.5, ws10: 5, team: 9, studio: 15, enterprise: 24 },
              web: { small_10k: 1, small_50k: 2.5, medium_250k: 5, medium_500k: 8, large_2m: 15, enterprise_unlimited: 24 },
              social: { soc_10k: 1, soc_50k: 3, soc_250k: 6, soc_1m: 11, soc_5m: 16, soc_10m: 22, soc_50m: 32, soc_unlimited: 45 },
              logo_branding: { personal: 4, solo: 8, team: 15, studio: 28, enterprise: 48 },
              app: { app_10k: 5, app_50k: 10, app_250k: 20, app_1m: 32, enterprise: 48 },
              broadcast: { bc_100k: 6, bc_1m: 12, bc_5m: 24, enterprise: 48 },
            };
            const LAYER_EFF_RE = /(shadow|extrude|outline|inline|bevel|shade|3d|inner|layer|deco|fill|engraved|drop)/i;
            const VAR_STYLE_RE = /(\bvar\b|\bvariable\b|\bvf\b|-var\b|_var\b)/i;
            const LIGHT_THIN_RE = /(thin|hairline|extralight|ultralight|light)/i;
            const MID_WEIGHT_RE = /(medium|semibold|demibold|demi)/i;
            const HIGH_WEIGHT_RE = /(regular|bold|black|heavy|ultra|book|roman|rough|base|solid|italic)/i;

            for (const item of (items.length > 0 ? items : [{ id: itemIds[0], tier, usages, metadata }])) {
              const dbFont = fontMap[String(item.id)];
              if (!dbFont) continue;
              const fullBase = Number(dbFont.license_prices?.desktop?.solo || dbFont.price || 22);
              const isSingle = Boolean(item.metadata?.is_single_style);
              let effBase = fullBase;
              if (isSingle) {
                const selFile = item.metadata?.selected_style_file || '';
                const manualOverride = Number(dbFont.metadata?.single_style_prices?.[selFile]);
                if (Number.isFinite(manualOverride) && manualOverride > 0) {
                  effBase = Math.round(manualOverride);
                } else {
                  const styleLabelHint = String(item.metadata?.selected_style_label || selFile || item.name || '');
                  const styleHint = `${selFile} ${styleLabelHint}`;
                  if (VAR_STYLE_RE.test(styleHint)) {
                    effBase = fullBase;
                  } else if (LAYER_EFF_RE.test(styleLabelHint) || LIGHT_THIN_RE.test(styleLabelHint)) {
                    effBase = Math.max(10, Math.round(fullBase * 0.48));
                  } else if (MID_WEIGHT_RE.test(styleLabelHint)) {
                    effBase = Math.max(11, Math.round(fullBase * 0.62));
                  } else if (HIGH_WEIGHT_RE.test(styleLabelHint)) {
                    effBase = Math.max(12, Math.round(fullBase * 0.74));
                  } else {
                    effBase = Math.max(10, Math.round(fullBase * 0.55));
                  }
                }
              }
              const isCorp = Boolean(item.metadata?.is_corporate) || String(item.tier || '').toUpperCase() === 'CORPORATE' || (Array.isArray(item.usages) && item.usages.includes('ALL-IN-ONE'));

              const SERVER_DEVICE_MULTS = { dev_1: 0, dev_3: 1.5, dev_10: 4, dev_30: 8, dev_100: 14, dev_unlimited: 22 };
              const corpCap = Math.max(Number(dbFont.license_prices?.corporate_full_suite || 0), fullBase * 90);
              if (isCorp) {
                expectedServerTotal += corpCap;
              } else if (item.metadata?.selected_scales && typeof item.metadata.selected_scales === 'object') {
                let rowSum = 0;
                let qualifying = 0;
                for (const [cat, scaleKey] of Object.entries(item.metadata.selected_scales)) {
                  if (!scaleKey || !SERVER_SCALE_MULTS[cat]) continue;
                  const mult = SERVER_SCALE_MULTS[cat][scaleKey] || 1;
                  const rowPrice = Math.round(effBase * mult);
                  rowSum += rowPrice;
                  if (rowPrice >= 250) qualifying++;
                }
                const devMult = SERVER_DEVICE_MULTS[item.metadata?.device_tier] || 0;
                if (rowSum > 0 && devMult > 0) rowSum += Math.round(effBase * devMult);
                const bundleRate = qualifying === 3 ? 0.15 : qualifying === 4 ? 0.2 : qualifying >= 5 ? 0.25 : 0;
                expectedServerTotal += Math.min(Math.round(rowSum * (1 - bundleRate)), corpCap);
              } else {
                expectedServerTotal += effBase;
              }
            }
          }

          // 2. Validate coupon discount cap server-side
          let maxAllowedDiscountPct = 25;
          const rawCoupon = (metadata?.coupon_code || '').trim().toUpperCase();
          if (rawCoupon && serviceRoleKey) {
            const cRes = await fetch(
              `${supabaseUrl}/rest/v1/coupons?code=eq.${encodeURIComponent(rawCoupon)}&is_active=eq.true&select=discount_percent,max_uses,used_count,expires_at`,
              { headers: { 'apikey': serviceRoleKey, 'Authorization': `Bearer ${serviceRoleKey}` } }
            );
            const cRows = cRes.ok ? await cRes.json() : [];
            if (cRows?.[0]) {
              const c = cRows[0];
              const notExpired = !c.expires_at || new Date(c.expires_at).getTime() > Date.now();
              const hasQuota = !c.max_uses || (c.used_count || 0) < c.max_uses;
              if (notExpired && hasQuota) {
                maxAllowedDiscountPct = Math.max(maxAllowedDiscountPct, Math.min(80, Number(c.discount_percent || 0)));
              }
            }
          }

          const minRequiredUsd = expectedServerTotal > 0
            ? Math.max(1, Number((expectedServerTotal * (1 - maxAllowedDiscountPct / 100)).toFixed(2)))
            : null;

          if (paypalOrderId) {
            verifiedCapture = await verifyPaypalOrderCapture(paypalOrderId, minRequiredUsd, env, isSandbox);
          }

          // FAIL-CLOSED: Paid orders MUST have a verified PayPal capture
          if (!verifiedCapture) {
            return new Response(JSON.stringify({ 
              error: "PAYMENT_NOT_VERIFIED", 
              message: "PayPal payment transaction could not be verified on the server. If your payment was captured, please contact support." 
            }), { 
              status: 400, 
              headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' } 
            });
          }

          // ANTI-REPLAY: Reject if this PayPal capture ID was already recorded
          const replayRes = await fetch(
            `${supabaseUrl}/rest/v1/font_history?transaction_id=eq.${encodeURIComponent(verifiedCapture.id)}&select=id&limit=1`,
            { headers: { 'apikey': serviceRoleKey, 'Authorization': `Bearer ${serviceRoleKey}` } }
          );
          const replayRows = replayRes.ok ? await replayRes.json() : [];
          if (Array.isArray(replayRows) && replayRows.length > 0) {
            return new Response(JSON.stringify({
              error: "PAYPAL_ORDER_ALREADY_USED",
              message: "This PayPal transaction has already been processed."
            }), {
              status: 409,
              headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }
            });
          }
        }

        // Server-generated transaction ID only (never trust client metadata.order_id for paid orders)
        const transactionId = !isTrialOrder && verifiedCapture?.id
          ? verifiedCapture.id
          : `TRIAL-${crypto.randomUUID().slice(0, 10).toUpperCase()}`;

        // 1. Cari/Update User (Normalized + URL-encoded agar email dengan '+' atau huruf besar aman)
        const normalizedEmail = String(email || '').trim().toLowerCase();
        if (!normalizedEmail || !normalizedEmail.includes('@')) {
          return new Response(JSON.stringify({ error: "INVALID_EMAIL" }), {
            status: 400, headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }
          });
        }
        const userCheckRes = await fetch(`${supabaseUrl}/rest/v1/fontbuyer?email=ilike.${encodeURIComponent(normalizedEmail)}&select=id`, {
          headers: { 'apikey': env.SUPABASE_SERVICE_ROLE_KEY, 'Authorization': `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}` }
        });
        const userCheckData = userCheckRes.ok ? await userCheckRes.json() : [];
        let targetUserId;

        if (userCheckData && userCheckData.length > 0) {
          targetUserId = userCheckData[0].id;
          
          // A. Update Profil Fontbuyer
          await fetch(`${supabaseUrl}/rest/v1/fontbuyer?id=eq.${targetUserId}`, {
            method: 'PATCH',
            headers: { 
              'apikey': env.SUPABASE_SERVICE_ROLE_KEY, 
              'Authorization': `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`, 
              'Content-Type': 'application/json' 
            },
            body: JSON.stringify({ 
              full_name: name || null, 
              address: address || null 
            })
          });

          // Password of existing user is NEVER overwritten (fixes Account Takeover vulnerability)
        } else {
          // Hanya user BARU yang dibuatkan password otomatis menggunakan Order ID
          const createRes = await fetch(`${supabaseUrl}/auth/v1/admin/users`, {
            method: 'POST',
            headers: { 'apikey': env.SUPABASE_SERVICE_ROLE_KEY, 'Authorization': `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`, 'Content-Type': 'application/json' },
            body: JSON.stringify({ email: normalizedEmail, password: transactionId, email_confirm: true })
          });
          const createData = await createRes.json();
          targetUserId = createData?.id;

          // Fallback jika akun sudah ada di auth.users namun belum ada di tabel fontbuyer
          if (!targetUserId) {
            const listRes = await fetch(`${supabaseUrl}/auth/v1/admin/users?page=1&per_page=50&filter=${encodeURIComponent(normalizedEmail)}`, {
              headers: { 'apikey': env.SUPABASE_SERVICE_ROLE_KEY, 'Authorization': `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}` }
            });
            if (listRes.ok) {
              const listData = await listRes.json();
              const matchedAuthUser = (listData?.users || []).find(
                (u) => String(u.email || '').trim().toLowerCase() === normalizedEmail
              );
              if (matchedAuthUser?.id) targetUserId = matchedAuthUser.id;
            }
          }

          if (targetUserId) {
            await fetch(`${supabaseUrl}/rest/v1/fontbuyer`, {
              method: 'POST',
              headers: { 
                'apikey': env.SUPABASE_SERVICE_ROLE_KEY, 
                'Authorization': `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`, 
                'Content-Type': 'application/json',
                'Prefer': 'resolution=merge-duplicates'
              },
              body: JSON.stringify({ 
                id: targetUserId, 
                email: normalizedEmail, 
                full_name: name || null, 
                address: address || null 
              })
            });
          } else {
            throw new Error("USER_PROVISIONING_FAILED");
          }
        }

        // 2. Masukkan ke font_history (Sinkronisasi Granular Tier)
        let historyEntries = [];

        const checkIds = items.length > 0 
          ? items.map(i => i.id) 
          : [fontId || metadata?.font_id || metadata?.cart_items?.[0]?.id];
        
        if (type === 'trial' || (items.length > 0 && items.some(i => i.price === 0))) {
          if (await isEmailUnsubscribed(normalizedEmail, env)) {
            const resubUrl = await buildEmailActionUrl(env.BASE_URL || 'https://bombastype.com', 'resubscribe', normalizedEmail, env);
            return new Response(JSON.stringify({
              error: "TRIAL_REQUIRES_SUBSCRIPTION",
              message: "Your email is currently unsubscribed. Please re-subscribe to claim free trial fonts.",
              resubscribeUrl: resubUrl
            }), { status: 403, headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' } });
          }
          const trialCheckRes = await fetch(
            `${supabaseUrl}/rest/v1/font_history?user_id=eq.${targetUserId}&download_type=eq.trial&font_id=in.(${checkIds.filter(id => !!id).join(',')})&select=id`,
            { headers: { 'apikey': serviceRoleKey, 'Authorization': `Bearer ${serviceRoleKey}` } }
          );
          const trialCheckData = await trialCheckRes.json();
          
          if (trialCheckData && trialCheckData.length > 0) {
            return new Response(JSON.stringify({ error: "TRIAL_ALREADY_CLAIMED" }), { 
              status: 400, headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }
            });
          }
        }
        
        const orderCouponCode = metadata?.coupon_code || null;
        const orderAffiliateRef = metadata?.affiliate_ref || null;
        const orderTrafficSource = metadata?.traffic_source || null;
        const orderAttributionType = orderCouponCode ? 'coupon' : (orderAffiliateRef ? 'referral_link' : null);

        if (items.length > 0) {
          historyEntries = items.map(item => ({
            user_id: targetUserId,
            font_id: item.id, 
            download_type: isTrialOrder ? 'trial' : 'full',
            transaction_id: transactionId,
            tier: (item.tier || 'SOLO').toUpperCase(), // Menyimpan key: SOLO, SMALL_50K, PERSONAL, dsb.
            usages: item.usages || ['desktop'],
            metadata: { 
              ...item.metadata, 
              price_at_purchase: item.price,
              coupon_code: orderCouponCode,
              affiliate_ref: orderAffiliateRef,
              traffic_source: orderTrafficSource,
              is_sandbox: isSandboxOrder,
              attribution_type: orderAttributionType
            } 
          }));
        } else {
          // FIXED: Ambil font_id dari body, metadata, atau item pertama di cart agar tidak default ke zeros (penyebab FK Violation)
          const finalFontId = fontId || metadata?.font_id || metadata?.cart_items?.[0]?.id;
          
          if (!finalFontId) {
             throw new Error("REQUIRED_FONT_ID_MISSING");
          }

          historyEntries = [{
            user_id: targetUserId,
            font_id: finalFontId,
            download_type: type === 'trial' ? 'trial' : 'full',
            transaction_id: transactionId,
            tier: (tier || 'SOLO').toUpperCase(),
            usages: usages || (type === 'trial' ? ['trial'] : ['desktop']),
            metadata: { 
              ...metadata, 
              price_at_purchase: amount || 0,
              coupon_code: orderCouponCode,
              affiliate_ref: orderAffiliateRef,
              traffic_source: orderTrafficSource,
              is_sandbox: isSandboxOrder,
              attribution_type: orderAttributionType
            }
          }];
        }

        const historyRes = await fetch(`${supabaseUrl}/rest/v1/font_history`, {
          method: 'POST',
          headers: { 
            'apikey': serviceRoleKey, 
            'Authorization': `Bearer ${serviceRoleKey}`, 
            'Content-Type': 'application/json',
            'Prefer': 'resolution=ignore-duplicates'
          },
          body: JSON.stringify(historyEntries)
        });

        if (!historyRes.ok) throw new Error(`DB_INSERT_FAILED: ${await historyRes.text()}`);

        if (type !== 'trial' && items.length > 0) {
          ctx.waitUntil(triggerGasEmail(email, name, transactionId, items, env));

          // 3. Process Affiliate Commission Attribution (Fail-Safe, Background Protected)
          ctx.waitUntil((async () => {
            try {
              let affCode = metadata?.affiliate_ref || '';
              if (!affCode) {
                const cookieStr = request.headers.get('Cookie') || '';
                const match = cookieStr.match(/(?:^|;\s*)__ctx_ref=([^;]+)/);
                if (match) affCode = decodeURIComponent(match[1]).trim().toUpperCase();
              }

              let aff = null;
              let commissionAttributionType = affCode ? 'referral_link' : 'direct';
              let commissionCouponCode = null;

              if (affCode && supabaseUrl && serviceRoleKey) {
                const affRes = await fetch(`${supabaseUrl}/rest/v1/affiliates?affiliate_code=ilike.${encodeURIComponent(affCode)}&status=eq.active&select=id,user_id,paypal_email,commission_rate`, {
                  headers: { 'apikey': serviceRoleKey, 'Authorization': `Bearer ${serviceRoleKey}` }
                });
                if (affRes.ok) {
                  const affData = await affRes.json();
                  if (affData && affData.length > 0) {
                    aff = affData[0];
                    commissionAttributionType = 'referral_link';
                  }
                }
              }

              // Fallback: If no link was clicked, but an affiliate-linked coupon was redeemed
              if (!aff && metadata?.coupon_code && supabaseUrl && serviceRoleKey) {
                const couponRes = await fetch(`${supabaseUrl}/rest/v1/coupons?code=eq.${encodeURIComponent(metadata.coupon_code)}&select=code,affiliate_id,is_active`, {
                  headers: { 'apikey': serviceRoleKey, 'Authorization': `Bearer ${serviceRoleKey}` }
                });
                if (couponRes.ok) {
                  const couponData = await couponRes.json();
                  if (couponData && couponData.length > 0 && couponData[0].affiliate_id) {
                    const affId = couponData[0].affiliate_id;
                    const affByIdRes = await fetch(`${supabaseUrl}/rest/v1/affiliates?id=eq.${affId}&status=eq.active&select=id,user_id,paypal_email,commission_rate`, {
                      headers: { 'apikey': serviceRoleKey, 'Authorization': `Bearer ${serviceRoleKey}` }
                    });
                    if (affByIdRes.ok) {
                      const affByIdData = await affByIdRes.json();
                      if (affByIdData && affByIdData.length > 0) {
                        aff = affByIdData[0];
                        commissionAttributionType = 'coupon';
                        commissionCouponCode = couponData[0].code || metadata.coupon_code;
                      }
                    }
                  }
                }
              }

              // If aff was found and coupon was also passed, record coupon details
              if (aff && metadata?.coupon_code && !commissionCouponCode) {
                commissionCouponCode = metadata.coupon_code;
                commissionAttributionType = 'coupon';
              }

              if (aff) {
                    const isSelfReferral = aff.user_id === targetUserId || (aff.paypal_email && aff.paypal_email.toLowerCase() === email.toLowerCase());
                    if (!isSelfReferral) {
                      const breakdown = verifiedCapture?.seller_receivable_breakdown || metadata?.paypal_breakdown;
                      let gross = 0;
                      let inboundFee = 0;
                      let netStore = 0;

                      if (breakdown?.gross_amount?.value && breakdown?.paypal_fee?.value) {
                        gross = parseFloat(breakdown.gross_amount.value);
                        inboundFee = parseFloat(breakdown.paypal_fee.value);
                        netStore = breakdown.net_amount?.value ? parseFloat(breakdown.net_amount.value) : (gross - inboundFee);
                      } else if (verifiedCapture?.amount?.value) {
                        gross = parseFloat(verifiedCapture.amount.value);
                        inboundFee = (gross * 0.044) + 0.30;
                        netStore = Math.max(0, gross - inboundFee);
                      } else {
                        gross = items.reduce((sum, it) => sum + (Number(it.price) || 0), 0);
                        inboundFee = (gross * 0.044) + 0.30;
                        netStore = Math.max(0, gross - inboundFee);
                      }

                      const rate = Number(aff.commission_rate) || 0.20;
                      const commissionAmount = parseFloat((netStore * rate).toFixed(2));

                      if (commissionAmount > 0) {
                        const holdDays = 14;
                        const clearedAtDate = new Date(Date.now() + holdDays * 24 * 60 * 60 * 1000).toISOString();
                        const commStatus = 'pending_clearance';

                        const commRecord = {
                          affiliate_id: aff.id,
                          order_id: transactionId,
                          font_name: fontName || items.map(i => i.name).join(', '),
                          buyer_email: email,
                          gross_amount: gross,
                          paypal_inbound_fee: inboundFee,
                          net_store_amount: netStore,
                          commission_rate: rate,
                          commission_amount: commissionAmount,
                          status: commStatus,
                          cleared_at: clearedAtDate
                        };

                        if (commissionAttributionType) commRecord.attribution_type = commissionAttributionType;
                        if (commissionCouponCode) commRecord.coupon_code = commissionCouponCode;

                        let commInsertRes = await fetch(`${supabaseUrl}/rest/v1/affiliate_commissions`, {
                          method: 'POST',
                          headers: {
                            'apikey': serviceRoleKey,
                            'Authorization': `Bearer ${serviceRoleKey}`,
                            'Content-Type': 'application/json',
                            'Prefer': 'resolution=ignore-duplicates'
                          },
                          body: JSON.stringify(commRecord)
                        });

                        // Fallback if table does not yet have attribution_type or coupon_code columns
                        if (!commInsertRes.ok) {
                          delete commRecord.attribution_type;
                          delete commRecord.coupon_code;
                          await fetch(`${supabaseUrl}/rest/v1/affiliate_commissions`, {
                            method: 'POST',
                            headers: {
                              'apikey': serviceRoleKey,
                              'Authorization': `Bearer ${serviceRoleKey}`,
                              'Content-Type': 'application/json',
                              'Prefer': 'resolution=ignore-duplicates'
                            },
                            body: JSON.stringify(commRecord)
                          });
                        }
                      }
                    }
                  }
            } catch (affErr) {
              console.error("Affiliate attribution error (silent fallback):", affErr);
            }
          })());
        }

        return new Response(JSON.stringify({ success: true, transactionId, userId: targetUserId }), {
          headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }
        });
      } catch (e) {
        return new Response(JSON.stringify({ error: e.message }), { 
          status: 500, headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }
        });
      }
    }


    // --- 6B. API Send Manual Coupon to Buyer (Admin Only) ---
    if (url.pathname === '/api/admin/send-coupon' && request.method === 'POST') {
      try {
        const authHeader = request.headers.get('Authorization');
        const user = await getSupabaseUser(authHeader, env);
        if (!user || !(await isUserAdmin(user.id, env))) {
          return new Response(JSON.stringify({ error: "ADMIN_ONLY_ACCESS" }), { status: 403 });
        }

        const body = await request.json();
        const { email, name, couponCode, discountText, validUntil, usageLimit } = body;
        if (!email || !couponCode) {
          return new Response(JSON.stringify({ error: "EMAIL_AND_COUPON_REQUIRED" }), { status: 400 });
        }

        const gasUrls = (env.GAS_WEBAPP_URL || "").split(',').map(u => u.trim()).filter(u => u);
        if (gasUrls.length === 0) throw new Error("GAS_URL_NOT_CONFIGURED");

        const supabaseUrl = env.SUPABASE_URL || env.VITE_SUPABASE_URL;
        const serviceRoleKey = env.SUPABASE_SERVICE_ROLE_KEY;

        let couponTemplateConfig = null;
        if (supabaseUrl && serviceRoleKey) {
          try {
            const sRes = await fetch(`${supabaseUrl}/rest/v1/site_settings?key=eq.email_template_coupon&select=value`, {
              headers: { 'apikey': serviceRoleKey, 'Authorization': `Bearer ${serviceRoleKey}` }
            });
            if (sRes.ok) {
              const sData = await sRes.json();
              if (sData?.[0]?.value) {
                couponTemplateConfig = typeof sData[0].value === 'string' ? JSON.parse(sData[0].value) : sData[0].value;
              }
            }
          } catch (_) {}
        }

        const renderedHtml = generateCouponEmailHtml({
          buyerEmail: email,
          buyerName: name,
          couponCode,
          discountText: discountText || "VIP Special",
          validUntil: validUntil || "Limited Time",
          usageLimit: usageLimit || "1 Use per Customer",
          templateConfig: couponTemplateConfig,
          baseUrl: "https://bombastype.com"
        });

        const subjectTpl = couponTemplateConfig?.subject || DEFAULT_COUPON_EMAIL_TEMPLATE.subject;
        const finalSubject = subjectTpl
          .replace(/\[DISCOUNT\]/g, discountText || "VIP Special")
          .replace(/\[BUYER_NAME\]/g, name || "Customer")
          .replace(/\[COUPON_CODE\]/g, couponCode);

        const payload = {
          token: "$emogaAm4n_",
          action: "coupon",
          email,
          name: name || "Customer",
          subject: finalSubject,
          htmlBody: renderedHtml,
          sender_name: "BombasType"
        };

        const prioritizedAccounts = await getSmartPrioritizedGasAccounts(gasUrls, email);
        let senderAccount = null;

        for (const acc of prioritizedAccounts) {
          const targetUrl = acc.url;
          try {
            const gasRes = await fetch(targetUrl, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(payload),
              redirect: "follow"
            });
            const resText = await gasRes.text();
            let resJson = null;
            try { resJson = JSON.parse(resText); } catch (_) {}

            const isExplicitFailure = (resJson && (resJson.status === "UNAUTHORIZED" || (resJson.status === "ERROR" && !resText.includes("MailApp")))) ||
                                      resText === "Unauthorized" ||
                                      (resText.startsWith("Error:") && !resText.includes("MailApp"));

            const isSuccess = !isExplicitFailure && (
              (resJson && resJson.status === "SUCCESS") ||
              resText === "SUCCESS" ||
              resText.includes("Coupon Email Sent") ||
              resText.includes("Order Email Sent") ||
              resText.includes("MailApp.getRemainingDailyQuota") ||
              resText.includes("Moved Temporarily") ||
              resText.includes("googleusercontent.com") ||
              gasRes.status === 200 ||
              gasRes.status === 302
            );

            if (isSuccess) {
              senderAccount = resolveGasSender(resJson?.sender, targetUrl);
              break;
            }
          } catch (err) {
            console.error("GAS_SEND_COUPON_FAILED:", err.message);
          }
        }

        if (!senderAccount) throw new Error("FAILED_TO_DISPATCH_VIA_GAS");

        return new Response(JSON.stringify({ success: true, sender: senderAccount }), {
          headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }
        });
      } catch (e) {
        return new Response(JSON.stringify({ error: e.message }), {
          status: 500,
          headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }
        });
      }
    }

    // --- 6C. API Admin Email Template Settings (Load & Save for Order & Coupon) ---
    if (url.pathname === '/api/admin/email-template') {
      try {
        const authHeader = request.headers.get('Authorization');
        const user = await getSupabaseUser(authHeader, env);
        if (!user || !(await isUserAdmin(user.id, env))) {
          return new Response(JSON.stringify({ error: "ADMIN_ONLY_ACCESS" }), {
            status: 403,
            headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }
          });
        }

        const supabaseUrl = env.SUPABASE_URL || env.VITE_SUPABASE_URL;
        const serviceRoleKey = env.SUPABASE_SERVICE_ROLE_KEY;
        const tType = url.searchParams.get('type') === 'coupon' ? 'coupon' : 'order';
        const settingKey = tType === 'coupon' ? 'email_template_coupon' : 'email_template_order';
        const defaultTpl = tType === 'coupon' ? DEFAULT_COUPON_EMAIL_TEMPLATE : DEFAULT_EMAIL_TEMPLATE;

        if (request.method === 'GET') {
          let currentConfig = null;
          if (supabaseUrl && serviceRoleKey) {
            const sRes = await fetch(`${supabaseUrl}/rest/v1/site_settings?key=eq.${settingKey}&select=value`, {
              headers: { 'apikey': serviceRoleKey, 'Authorization': `Bearer ${serviceRoleKey}` }
            });
            if (sRes.ok) {
              const sData = await sRes.json();
              if (sData?.[0]?.value) {
                currentConfig = typeof sData[0].value === 'string' ? JSON.parse(sData[0].value) : sData[0].value;
              }
            }
          }
          return new Response(JSON.stringify({
            template: { ...defaultTpl, ...(currentConfig || {}) },
            defaultTemplate: defaultTpl
          }), {
            headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }
          });
        }

        if (request.method === 'POST') {
          const body = await request.json();
          const templateData = body.template || body;
          const targetKey = body.type === 'coupon' || tType === 'coupon' ? 'email_template_coupon' : 'email_template_order';

          const upsertRes = await fetch(`${supabaseUrl}/rest/v1/site_settings`, {
            method: 'POST',
            headers: {
              'apikey': serviceRoleKey,
              'Authorization': `Bearer ${serviceRoleKey}`,
              'Content-Type': 'application/json',
              'Prefer': 'resolution=merge-duplicates'
            },
            body: JSON.stringify({
              key: targetKey,
              value: templateData,
              updated_at: new Date().toISOString()
            })
          });

          if (!upsertRes.ok) throw new Error(await upsertRes.text());

          return new Response(JSON.stringify({ success: true }), {
            headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }
          });
        }
      } catch (err) {
        return new Response(JSON.stringify({ error: err.message }), {
          status: 500,
          headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }
        });
      }
    }

    // --- 6D. API Admin Send Test Email (Order or Coupon) ---
    if (url.pathname === '/api/admin/send-test-email' && request.method === 'POST') {
      try {
        const authHeader = request.headers.get('Authorization');
        const user = await getSupabaseUser(authHeader, env);
        if (!user || !(await isUserAdmin(user.id, env))) {
          return new Response(JSON.stringify({ error: "ADMIN_ONLY_ACCESS" }), {
            status: 403,
            headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }
          });
        }

        const body = await request.json();
        const targetEmail = body.targetEmail;
        if (!targetEmail) {
          return new Response(JSON.stringify({ error: "TARGET_EMAIL_REQUIRED" }), {
            status: 400,
            headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }
          });
        }

        const gasUrls = (env.GAS_WEBAPP_URL || "").split(',').map(u => u.trim()).filter(u => u);
        if (gasUrls.length === 0) throw new Error("GAS_URL_NOT_CONFIGURED");

        const isCoupon = body.templateType === 'coupon';
        let renderedHtml = "";
        let finalSubject = "";
        let action = "order";
        let orderId = "";

        if (isCoupon) {
          action = "coupon";
          const dummyCouponCode = `TESTVIP${Math.floor(10 + Math.random() * 90)}`;
          const dummyDiscount = "30% OFF";
          const templateConfig = body.templateConfig || DEFAULT_COUPON_EMAIL_TEMPLATE;
          renderedHtml = generateCouponEmailHtml({
            buyerEmail: targetEmail,
            buyerName: "Admin Tester",
            couponCode: dummyCouponCode,
            discountText: dummyDiscount,
            validUntil: "December 31, 2026",
            usageLimit: "1 Use only",
            templateConfig,
            baseUrl: "https://bombastype.com"
          });
          const subjectTpl = templateConfig.subject || DEFAULT_COUPON_EMAIL_TEMPLATE.subject;
          finalSubject = `[TEST VOUCHER] ` + subjectTpl
            .replace(/\[DISCOUNT\]/g, dummyDiscount)
            .replace(/\[BUYER_NAME\]/g, "Admin Tester")
            .replace(/\[COUPON_CODE\]/g, dummyCouponCode);
        } else {
          action = "order";
          orderId = `BT-TEST-${Math.random().toString(36).substring(2, 8).toUpperCase()}`;
          const dummyItems = [
            {
              name: "Briswood Vintage Regular (Commercial Test)",
              file: "Briswood-Regular.otf",
              price: 35,
              tier: "SOLO (1 USER ONLY)"
            }
          ];
          const templateConfig = body.templateConfig || DEFAULT_EMAIL_TEMPLATE;
          renderedHtml = generateOrderEmailHtml({
            buyerEmail: targetEmail,
            buyerName: "Admin Tester",
            orderId,
            items: dummyItems,
            templateConfig,
            baseUrl: "https://bombastype.com"
          });
          const subjectTemplate = templateConfig.subject || DEFAULT_EMAIL_TEMPLATE.subject;
          finalSubject = `[TEST EMAIL] ` + subjectTemplate.replace(/\[ORDER_ID\]/g, orderId).replace(/\[BUYER_NAME\]/g, "Admin Tester");
        }

        const payload = {
          token: "$emogaAm4n_",
          action,
          email: targetEmail,
          name: "Admin Tester",
          order_id: orderId,
          subject: finalSubject,
          htmlBody: renderedHtml,
          sender_name: "BombasType"
        };

        const prioritizedAccounts = await getSmartPrioritizedGasAccounts(gasUrls, targetEmail, env);
        let senderAccount = null;

        for (const acc of prioritizedAccounts) {
          const targetUrl = acc.url;
          try {
            const res = await fetch(targetUrl, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(payload),
              redirect: "follow"
            });
            const resText = await res.text();
            let resJson = null;
            try { resJson = JSON.parse(resText); } catch (_) {}

            const isExplicitFailure = (resJson && (resJson.status === "UNAUTHORIZED" || (resJson.status === "ERROR" && !resText.includes("MailApp")))) ||
                                      resText === "Unauthorized" ||
                                      (resText.startsWith("Error:") && !resText.includes("MailApp"));

            const isSuccess = !isExplicitFailure && (
              (resJson && resJson.status === "SUCCESS") ||
              resText === "SUCCESS" ||
              resText.includes("Order Email Sent") ||
              resText.includes("Coupon Email Sent") ||
              resText.includes("MailApp.getRemainingDailyQuota") ||
              resText.includes("Moved Temporarily") ||
              resText.includes("googleusercontent.com") ||
              res.status === 200 ||
              res.status === 302
            );

            if (isSuccess) {
              senderAccount = resolveGasSender(resJson?.sender, targetUrl);
              await decrementGasQuotaCache(senderAccount, env, 1);
              break;
            }
          } catch (e) {
            console.error("Test email send failed for account:", e.message);
          }
        }

        if (!senderAccount) throw new Error("FAILED_TO_SEND_VIA_ALL_GAS_ACCOUNTS");

        return new Response(JSON.stringify({ success: true, sender: senderAccount }), {
          headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }
        });
      } catch (err) {
        return new Response(JSON.stringify({ error: err.message }), {
          status: 500,
          headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }
        });
      }
    }

    // --- 6E. API Admin Resend Order Email ---
    if (url.pathname === '/api/admin/resend-order-email' && request.method === 'POST') {
      try {
        const authHeader = request.headers.get('Authorization');
        const user = await getSupabaseUser(authHeader, env);
        if (!user || !(await isUserAdmin(user.id, env))) {
          return new Response(JSON.stringify({ error: "ADMIN_ONLY_ACCESS" }), {
            status: 403,
            headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }
          });
        }

        const body = await request.json();
        const orderId = body.orderId;
        if (!orderId) {
          return new Response(JSON.stringify({ error: "ORDER_ID_REQUIRED" }), {
            status: 400,
            headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }
          });
        }

        const supabaseUrl = env.SUPABASE_URL || env.VITE_SUPABASE_URL;
        const serviceRoleKey = env.SUPABASE_SERVICE_ROLE_KEY;

        const hRes = await fetch(
          `${supabaseUrl}/rest/v1/font_history?transaction_id=eq.${encodeURIComponent(orderId)}&select=id,user_id,font_id,download_type,tier,metadata`,
          { headers: { 'apikey': serviceRoleKey, 'Authorization': `Bearer ${serviceRoleKey}` } }
        );
        const orderRows = await hRes.json();
        if (!orderRows || orderRows.length === 0) {
          return new Response(JSON.stringify({ error: "ORDER_NOT_FOUND" }), {
            status: 404,
            headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }
          });
        }

        const firstRow = orderRows[0];
        const bRes = await fetch(
          `${supabaseUrl}/rest/v1/fontbuyer?id=eq.${firstRow.user_id}&select=email,full_name`,
          { headers: { 'apikey': serviceRoleKey, 'Authorization': `Bearer ${serviceRoleKey}` } }
        );
        const buyerRows = await bRes.json();
        const buyer = buyerRows?.[0];
        if (!buyer?.email) throw new Error("BUYER_EMAIL_NOT_FOUND");

        // Fetch font names and files
        const fontIds = orderRows.map(r => r.font_id).filter(Boolean);
        const fRes = await fetch(
          `${supabaseUrl}/rest/v1/fonts?id=in.(${fontIds.join(',')})&select=id,name,font_files,trial_file_url`,
          { headers: { 'apikey': serviceRoleKey, 'Authorization': `Bearer ${serviceRoleKey}` } }
        );
        const fontRows = fRes.ok ? await fRes.json() : [];
        const fontMap = {};
        fontRows.forEach(f => { fontMap[f.id] = f; });

        const items = orderRows.map(r => {
          const f = fontMap[r.font_id];
          const files = Array.isArray(f?.font_files) && f.font_files.length > 0 ? f.font_files : [f?.trial_file_url || f?.name];
          return {
            name: f?.name || "Font",
            file: files[0],
            price: r.metadata?.price_at_purchase || 25,
            tier: r.tier || "SOLO"
          };
        });

        const result = await triggerGasEmail(buyer.email, buyer.full_name || "Creator", orderId, items, env);
        if (!result.success) throw new Error(result.error || "GAS_DISPATCH_FAILED");

        return new Response(JSON.stringify({ success: true, sender: result.sender }), {
          headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }
        });
      } catch (err) {
        return new Response(JSON.stringify({ error: err.message }), {
          status: 500,
          headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }
        });
      }
    }

    // --- 6F. API Admin GAS Status & Remaining Daily Quota (Cached & Zero-Cost Check) ---
    if (url.pathname === '/api/admin/gas-status' && request.method === 'GET') {
      try {
        const authHeader = request.headers.get('Authorization');
        const user = await getSupabaseUser(authHeader, env);
        if (!user || !(await isUserAdmin(user.id, env))) {
          return new Response(JSON.stringify({ error: "ADMIN_ONLY_ACCESS" }), {
            status: 403,
            headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }
          });
        }

        const forceRefresh = url.searchParams.get('refresh') === 'true';
        const gasUrls = (env.GAS_WEBAPP_URL || "").split(',').map(u => u.trim()).filter(u => u);
        const quotaData = await getCachedGasQuota(gasUrls, env, forceRefresh);

        return new Response(JSON.stringify(quotaData), {
          headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }
        });
      } catch (err) {
        return new Response(JSON.stringify({ error: err.message }), {
          status: 500,
          headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }
        });
      }
    }

    // --- 6F2. API Admin Affiliate User Mapping (Look up registered account emails) ---
    if (url.pathname === '/api/admin/affiliate-users' && request.method === 'GET') {
      try {
        const authHeader = request.headers.get('Authorization');
        const user = await getSupabaseUser(authHeader, env);
        if (!user || !(await isUserAdmin(user.id, env))) {
          return new Response(JSON.stringify({ error: "ADMIN_ONLY_ACCESS" }), {
            status: 403,
            headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }
          });
        }

        const supabaseUrl = env.SUPABASE_URL || env.VITE_SUPABASE_URL;
        const serviceRoleKey = env.SUPABASE_SERVICE_ROLE_KEY;
        const userMap = {};

        if (supabaseUrl && serviceRoleKey) {
          const authRes = await fetch(`${supabaseUrl}/auth/v1/admin/users?per_page=1000`, {
            headers: { 'apikey': serviceRoleKey, 'Authorization': `Bearer ${serviceRoleKey}` }
          });
          if (authRes.ok) {
            const authData = await authRes.json();
            const userList = authData?.users || [];
            userList.forEach(u => {
              if (u.id && u.email) {
                userMap[u.id] = u.email;
              }
            });
          }
        }

        return new Response(JSON.stringify({ success: true, users: userMap }), {
          headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }
        });
      } catch (err) {
        return new Response(JSON.stringify({ error: err.message }), {
          status: 500,
          headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }
        });
      }
    }

    // --- 6G. API Admin Broadcast Data (Audience, Quota & Campaign State) ---
    if (url.pathname === '/api/admin/broadcast-data' && request.method === 'GET') {
      try {
        const authHeader = request.headers.get('Authorization');
        const user = await getSupabaseUser(authHeader, env);
        if (!user || !(await isUserAdmin(user.id, env))) {
          return new Response(JSON.stringify({ error: "ADMIN_ONLY_ACCESS" }), {
            status: 403,
            headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }
          });
        }

        const supabaseUrl = env.SUPABASE_URL || env.VITE_SUPABASE_URL;
        const serviceRoleKey = env.SUPABASE_SERVICE_ROLE_KEY;
        const forceRefresh = url.searchParams.get('refresh') === 'true';

        // 1. Fetch GAS accounts quota via Smart Cache
        const rawGasEntries = (env.GAS_WEBAPP_URL || "").split(',').map(u => u.trim()).filter(u => u);
        const quotaData = await getCachedGasQuota(rawGasEntries, env, forceRefresh);

        const accounts = quotaData.accounts || [];
        const totalRemaining = quotaData.totalRemaining || 0;
        const safetyReserve = quotaData.safetyReserve || 15;
        const allowedToday = quotaData.allowedToday ?? Math.max(0, totalRemaining - safetyReserve);

        // 2. Fetch audience numbers from fontbuyer, fontsubscribers, and affiliates
        let buyers = [];
        let subscribers = [];
        let affiliates = [];
        let authUsers = [];
        let campaigns = [];
        let autoPromoLog = {};
        let autoPromoStatus = null;

        if (supabaseUrl && serviceRoleKey) {
          const [bRes, sRes, affRes, authRes, cRes, apRes, apsRes] = await Promise.all([
            fetch(`${supabaseUrl}/rest/v1/fontbuyer?select=id,email,full_name`, {
              headers: { 'apikey': serviceRoleKey, 'Authorization': `Bearer ${serviceRoleKey}` }
            }),
            fetch(`${supabaseUrl}/rest/v1/fontsubscribers?status=eq.active&select=email`, {
              headers: { 'apikey': serviceRoleKey, 'Authorization': `Bearer ${serviceRoleKey}` }
            }),
            fetch(`${supabaseUrl}/rest/v1/affiliates?status=eq.active&select=user_id,paypal_email`, {
              headers: { 'apikey': serviceRoleKey, 'Authorization': `Bearer ${serviceRoleKey}` }
            }),
            fetch(`${supabaseUrl}/auth/v1/admin/users?per_page=1000`, {
              headers: { 'apikey': serviceRoleKey, 'Authorization': `Bearer ${serviceRoleKey}` }
            }),
            fetch(`${supabaseUrl}/rest/v1/site_settings?key=eq.broadcast_campaigns&select=value`, {
              headers: { 'apikey': serviceRoleKey, 'Authorization': `Bearer ${serviceRoleKey}` }
            }),
            fetch(`${supabaseUrl}/rest/v1/site_settings?key=eq.promo_auto_dispatch_log&select=value`, {
              headers: { 'apikey': serviceRoleKey, 'Authorization': `Bearer ${serviceRoleKey}` }
            }),
            fetch(`${supabaseUrl}/rest/v1/site_settings?key=eq.promo_auto_cron_status&select=value`, {
              headers: { 'apikey': serviceRoleKey, 'Authorization': `Bearer ${serviceRoleKey}` }
            })
          ]);

          if (bRes.ok) buyers = await bRes.json();
          if (sRes.ok) subscribers = await sRes.json();
          if (affRes.ok) affiliates = await affRes.json();
          if (authRes.ok) {
            const aData = await authRes.json();
            authUsers = aData?.users || [];
          }
          if (cRes.ok) {
            const cData = await cRes.json();
            if (cData?.[0]?.value) {
              campaigns = typeof cData[0].value === 'string' ? JSON.parse(cData[0].value) : cData[0].value;
            }
          }
          if (apRes.ok) {
            const apData = await apRes.json();
            if (apData?.[0]?.value) {
              autoPromoLog = typeof apData[0].value === 'string' ? JSON.parse(apData[0].value) : apData[0].value;
            }
          }
          if (apsRes.ok) {
            const apsData = await apsRes.json();
            if (apsData?.[0]?.value) {
              autoPromoStatus = typeof apsData[0].value === 'string' ? JSON.parse(apsData[0].value) : apsData[0].value;
            }
          }
        }

        const authUserEmailMap = new Map((authUsers || []).map(u => [u.id, (u.email || '').trim().toLowerCase()]));
        const buyerIdEmailMap = new Map((buyers || []).map(b => [b.id, (b.email || '').trim().toLowerCase()]));
        const uniqueBuyers = Array.from(new Set((buyers || []).map(b => (b.email || '').trim().toLowerCase()).filter(e => e)));
        const uniqueSubscribers = Array.from(new Set((subscribers || []).map(s => (s.email || '').trim().toLowerCase()).filter(e => e)));
        const buyerSet = new Set(uniqueBuyers);

        // Collect pure payment emails (paypal_email distinct from affiliator account email) to strictly exclude them
        const paymentEmailsSet = new Set();
        (affiliates || []).forEach(a => {
          const pEmail = (a.paypal_email || '').trim().toLowerCase();
          const accEmail = (a.user_id && (authUserEmailMap.get(a.user_id) || buyerIdEmailMap.get(a.user_id))) || null;
          if (pEmail && (!accEmail || pEmail !== accEmail)) {
            paymentEmailsSet.add(pEmail);
          }
        });

        // Affiliate audience: strictly target the affiliator's login/account email, NEVER pure payment email (paypal_email)!
        const rawAffiliateEmails = new Set();
        (affiliates || []).forEach(a => {
          const affiliatorEmail = a.user_id ? (authUserEmailMap.get(a.user_id) || buyerIdEmailMap.get(a.user_id)) : null;
          if (affiliatorEmail && !paymentEmailsSet.has(affiliatorEmail)) {
            rawAffiliateEmails.add(affiliatorEmail);
          }
        });
        const uniqueAffiliates = Array.from(rawAffiliateEmails).filter(e => e && !buyerSet.has(e));

        const allUniqueAudience = Array.from(new Set([...uniqueBuyers, ...uniqueSubscribers, ...uniqueAffiliates])).filter(e => e && !paymentEmailsSet.has(e));

        return new Response(JSON.stringify({
          success: true,
          gas: {
            accounts,
            totalRemaining,
            safetyReserve,
            allowedToday
          },
          audience: {
            buyersCount: uniqueBuyers.length,
            subscribersCount: uniqueSubscribers.length,
            affiliatesCount: uniqueAffiliates.length,
            totalUniqueCount: allUniqueAudience.length
          },
          campaigns: Array.isArray(campaigns) ? campaigns : [],
          autoPromoLog: autoPromoLog && typeof autoPromoLog === 'object' ? autoPromoLog : {},
          autoPromoStatus: autoPromoStatus && typeof autoPromoStatus === 'object' ? autoPromoStatus : null
        }), {
          headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }
        });
      } catch (err) {
        return new Response(JSON.stringify({ error: err.message }), {
          status: 500,
          headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }
        });
      }
    }

    // --- 6H. API Admin Broadcast Send (Deduplication, Queue & Load Balancing) ---
    if (url.pathname === '/api/admin/broadcast-send' && request.method === 'POST') {
      try {
        const authHeader = request.headers.get('Authorization');
        const user = await getSupabaseUser(authHeader, env);
        if (!user || !(await isUserAdmin(user.id, env))) {
          return new Response(JSON.stringify({ error: "ADMIN_ONLY_ACCESS" }), {
            status: 403,
            headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }
          });
        }

        const body = await request.json();
        const {
          campaignId,
          campaignTitle,
          audience = 'all',
          recipientEmail,
          recipientName,
          subject,
          preset = 'custom',
          templateData = {},
          maxBatchSize
        } = body;

        if (!campaignId || !subject) {
          return new Response(JSON.stringify({ error: "MISSING_REQUIRED_FIELDS" }), {
            status: 400,
            headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }
          });
        }

        const supabaseUrl = env.SUPABASE_URL || env.VITE_SUPABASE_URL;
        const serviceRoleKey = env.SUPABASE_SERVICE_ROLE_KEY;

        // 1. Fetch Target Audience
        let targetEmails = [];
        if (audience === 'single' && recipientEmail) {
          targetEmails = [recipientEmail.trim().toLowerCase()];
        } else if (supabaseUrl && serviceRoleKey) {
          const promises = [];
          if (audience === 'all' || audience === 'buyers') {
            promises.push(
              fetch(`${supabaseUrl}/rest/v1/fontbuyer?select=email`, {
                headers: { 'apikey': serviceRoleKey, 'Authorization': `Bearer ${serviceRoleKey}` }
              }).then(r => r.ok ? r.json() : [])
            );
          } else {
            promises.push(Promise.resolve([]));
          }

          if (audience === 'all' || audience === 'subscribers') {
            promises.push(
              fetch(`${supabaseUrl}/rest/v1/fontsubscribers?status=eq.active&select=email`, {
                headers: { 'apikey': serviceRoleKey, 'Authorization': `Bearer ${serviceRoleKey}` }
              }).then(r => r.ok ? r.json() : [])
            );
          } else {
            promises.push(Promise.resolve([]));
          }

          if (audience === 'all' || audience === 'affiliates') {
            promises.push(
              Promise.all([
                fetch(`${supabaseUrl}/rest/v1/affiliates?status=eq.active&select=user_id,paypal_email`, {
                  headers: { 'apikey': serviceRoleKey, 'Authorization': `Bearer ${serviceRoleKey}` }
                }).then(r => r.ok ? r.json() : []),
                fetch(`${supabaseUrl}/auth/v1/admin/users?per_page=1000`, {
                  headers: { 'apikey': serviceRoleKey, 'Authorization': `Bearer ${serviceRoleKey}` }
                }).then(r => r.ok ? r.json() : { users: [] }),
                fetch(`${supabaseUrl}/rest/v1/fontbuyer?select=id,email`, {
                  headers: { 'apikey': serviceRoleKey, 'Authorization': `Bearer ${serviceRoleKey}` }
                }).then(r => r.ok ? r.json() : [])
              ]).then(([affRows, authRes, buyerCheckRows]) => {
                const buyerEmailsSet = new Set((buyerCheckRows || []).map(b => (b.email || '').trim().toLowerCase()));
                const authUserMap = new Map((authRes?.users || []).map(u => [u.id, (u.email || '').trim().toLowerCase()]));
                const buyerIdMap = new Map((buyerCheckRows || []).map(b => [b.id, (b.email || '').trim().toLowerCase()]));

                // Collect separate payment emails to strictly exclude them from broadcasts
                const paymentEmailsToExclude = new Set();
                (affRows || []).forEach(a => {
                  const pEmail = (a.paypal_email || '').trim().toLowerCase();
                  const accEmail = (a.user_id && (authUserMap.get(a.user_id) || buyerIdMap.get(a.user_id))) || null;
                  if (pEmail && (!accEmail || pEmail !== accEmail)) {
                    paymentEmailsToExclude.add(pEmail);
                  }
                });

                const affEmails = [];
                (affRows || []).forEach(a => {
                  // Only pick the affiliator's registered account email, NEVER pure payment email (paypal_email)
                  const affiliatorEmail = a.user_id ? (authUserMap.get(a.user_id) || buyerIdMap.get(a.user_id)) : null;
                  if (affiliatorEmail && !buyerEmailsSet.has(affiliatorEmail) && !paymentEmailsToExclude.has(affiliatorEmail) && !affEmails.includes(affiliatorEmail)) {
                    affEmails.push(affiliatorEmail);
                  }
                });
                return { affEmails, paymentEmailsToExclude };
              })
            );
          } else {
            promises.push(Promise.resolve([]));
          }

          const [buyerRows, subRows, affData] = await Promise.all(promises);
          const affEmailsList = affData?.affEmails || (Array.isArray(affData) ? affData : []);
          const paymentEmailsToExclude = affData?.paymentEmailsToExclude || new Set();

          const emailSet = new Set();
          (buyerRows || []).forEach(b => { 
            const e = (b.email || '').trim().toLowerCase();
            if (e && !paymentEmailsToExclude.has(e)) emailSet.add(e); 
          });
          (subRows || []).forEach(s => { 
            const e = (s.email || '').trim().toLowerCase();
            if (e && !paymentEmailsToExclude.has(e)) emailSet.add(e); 
          });
          (affEmailsList || []).forEach(e => { 
            const clean = (e || '').trim().toLowerCase();
            if (clean && !paymentEmailsToExclude.has(clean)) emailSet.add(clean); 
          });
          targetEmails = Array.from(emailSet);
        }

        // 2. Fetch existing campaigns from site_settings
        let campaigns = [];
        if (supabaseUrl && serviceRoleKey) {
          const cRes = await fetch(`${supabaseUrl}/rest/v1/site_settings?key=eq.broadcast_campaigns&select=value`, {
            headers: { 'apikey': serviceRoleKey, 'Authorization': `Bearer ${serviceRoleKey}` }
          });
          if (cRes.ok) {
            const cData = await cRes.json();
            if (cData?.[0]?.value) {
              campaigns = typeof cData[0].value === 'string' ? JSON.parse(cData[0].value) : cData[0].value;
            }
          }
        }
        if (!Array.isArray(campaigns)) campaigns = [];

        // Find or create this campaign
        let campaign = campaigns.find(c => c.id === campaignId);
        if (!campaign) {
          campaign = {
            id: campaignId,
            title: campaignTitle || subject,
            subject,
            preset,
            audience,
            templateData,
            totalTarget: targetEmails.length,
            sentEmails: [],
            sentLogs: [],
            status: 'in_progress',
            created_at: new Date().toISOString()
          };
          campaigns.unshift(campaign);
        }

        const alreadySentSet = new Set(campaign.sentEmails || []);
        const pendingEmails = targetEmails.filter(e => !alreadySentSet.has(e));

        if (pendingEmails.length === 0) {
          campaign.status = 'completed';
          await fetch(`${supabaseUrl}/rest/v1/site_settings`, {
            method: 'POST',
            headers: {
              'apikey': serviceRoleKey,
              'Authorization': `Bearer ${serviceRoleKey}`,
              'Content-Type': 'application/json',
              'Prefer': 'resolution=merge-duplicates'
            },
            body: JSON.stringify({ key: 'broadcast_campaigns', value: JSON.stringify(campaigns), updated_at: new Date().toISOString() })
          });

          return new Response(JSON.stringify({
            success: true,
            message: "CAMPAIGN_ALREADY_COMPLETED",
            sentCount: 0,
            remainingCount: 0,
            campaign
          }), {
            headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }
          });
        }

        // 3. Query GAS accounts quota (Smart Cache)
        const rawGasEntries = (env.GAS_WEBAPP_URL || "").split(',').map(u => u.trim()).filter(u => u);
        const quotaData = await getCachedGasQuota(rawGasEntries, env, false);
        const accounts = (quotaData.accounts || []).map(a => ({
          email: a.email,
          url: a.url,
          quota: a.remaining ?? 100
        }));

        const totalRemaining = quotaData.totalRemaining ?? accounts.reduce((sum, a) => sum + (a.quota || 0), 0);
        const safetyReserve = quotaData.safetyReserve ?? 15;
        const allowedToday = Math.max(0, totalRemaining - safetyReserve);

        if (allowedToday <= 0) {
          return new Response(JSON.stringify({
            error: "DAILY_QUOTA_REACHED",
            message: "Daily quota limit reached (15 emails reserved for customer orders). Please continue tomorrow.",
            totalRemaining,
            pendingCount: pendingEmails.length
          }), {
            status: 429,
            headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }
          });
        }

        // Determine how many to send in this batch
        const countToSend = Math.min(pendingEmails.length, allowedToday, maxBatchSize || allowedToday);
        const batchEmails = pendingEmails.slice(0, countToSend);

        // Generate rendered HTML
        const htmlBody = generateBroadcastEmailHtml({
          preset,
          title: templateData.title || subject,
          subtitle: templateData.subtitle || "",
          bodyText: templateData.bodyText || "",
          bannerUrl: templateData.bannerUrl || "",
          buttonText: templateData.buttonText || "",
          buttonUrl: templateData.buttonUrl || "",
          couponCode: templateData.couponCode || "",
          blocks: templateData.blocks || [],
          baseUrl: env.BASE_URL || "https://bombastype.com"
        });

        // 4. Send emails via GAS with round-robin / load-balancing (skip unsubscribed for non-single sends)
        const unsubscribedSet = audience === 'single' ? new Set() : await getUnsubscribedEmailSet(env);
        const filteredBatchEmails = batchEmails.filter((em) => !unsubscribedSet.has(String(em || '').trim().toLowerCase()));
        const activeAccounts = accounts.filter(a => a.quota > 0);
        const newlySentLogs = [];
        let accountIdx = 0;

        for (const recipient of filteredBatchEmails) {
          const currentAcc = activeAccounts[accountIdx % activeAccounts.length];
          accountIdx++;
          const unsubUrl = await buildEmailActionUrl(env.BASE_URL || "https://bombastype.com", "unsubscribe", recipient, env);
          const personalizedHtmlBody = htmlBody.replace(/\{\{UNSUBSCRIBE_URL\}\}/g, unsubUrl);

          const payload = {
            token: "$emogaAm4n_",
            action: "broadcast",
            email: recipient,
            name: recipientName || "Creator",
            subject,
            htmlBody: personalizedHtmlBody,
            sender_name: "BombasType"
          };

          try {
            const sendRes = await fetch(currentAcc.url, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(payload),
              redirect: "follow"
            });
            const sendText = await sendRes.text();
            let isOk = sendRes.ok;
            try {
              const sendJson = JSON.parse(sendText);
              if (sendJson.status === "ERROR") isOk = false;
            } catch (_) {}

            if (isOk) {
              campaign.sentEmails.push(recipient);
              const logEntry = {
                email: recipient,
                gas: currentAcc.email,
                sent_at: new Date().toISOString(),
                status: 'delivered'
              };
              campaign.sentLogs.unshift(logEntry);
              newlySentLogs.push(logEntry);
              // Decrement cached quota per sent email
              await decrementGasQuotaCache(currentAcc.email, env, 1);
            }
          } catch (e) {
            console.error("Failed sending broadcast to:", recipient, e.message);
          }
        }

        if (campaign.sentLogs.length > 500) {
          campaign.sentLogs = campaign.sentLogs.slice(0, 500);
        }

        campaign.totalTarget = targetEmails.length;
        campaign.remainingCount = targetEmails.length - campaign.sentEmails.length;
        campaign.status = campaign.remainingCount <= 0 ? 'completed' : 'in_progress';
        campaign.last_batch_at = new Date().toISOString();

        // 5. Save updated campaigns to site_settings
        await fetch(`${supabaseUrl}/rest/v1/site_settings`, {
          method: 'POST',
          headers: {
            'apikey': serviceRoleKey,
            'Authorization': `Bearer ${serviceRoleKey}`,
            'Content-Type': 'application/json',
            'Prefer': 'resolution=merge-duplicates'
          },
          body: JSON.stringify({ key: 'broadcast_campaigns', value: JSON.stringify(campaigns), updated_at: new Date().toISOString() })
        });

        return new Response(JSON.stringify({
          success: true,
          sentInBatch: newlySentLogs.length,
          remainingForCampaign: campaign.remainingCount,
          totalTarget: campaign.totalTarget,
          status: campaign.status,
          campaign
        }), {
          headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }
        });
      } catch (err) {
        return new Response(JSON.stringify({ error: err.message }), {
          status: 500,
          headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }
        });
      }
    }


    // --- 6C. API Cloudflare Web Analytics (Admin Only) ---
    // --- 6C-0. Lightweight First-Party Visitor Source Tracker (1x/session, stored in site_settings 'visitor_sources_v1') ---
    if (url.pathname === '/api/track-visit' && request.method === 'POST') {
      try {
        const ua = (request.headers.get('User-Agent') || '').toLowerCase();
        if (/bot|crawl|spider|headless|curl|wget|python|lighthouse|pagespeed/i.test(ua)) {
          return new Response(null, { status: 204 });
        }
        const body = await request.json().catch(() => ({}));
        const rawSource = String(body?.source || 'direct').trim().toLowerCase().replace(/[^a-z0-9._:-]/g, '').slice(0, 48) || 'direct';
        const supabaseUrl = env.VITE_SUPABASE_URL;
        const serviceRoleKey = env.SUPABASE_SERVICE_ROLE_KEY;
        if (supabaseUrl && serviceRoleKey) {
          ctx.waitUntil((async () => {
            try {
              const today = new Date().toISOString().split('T')[0];
              const getRes = await fetch(`${supabaseUrl}/rest/v1/site_settings?key=eq.visitor_sources_v1&select=value`, {
                headers: { 'apikey': serviceRoleKey, 'Authorization': `Bearer ${serviceRoleKey}` }
              });
              let store = {};
              if (getRes.ok) {
                const rows = await getRes.json();
                if (Array.isArray(rows) && rows[0]?.value && typeof rows[0].value === 'object') {
                  store = rows[0].value;
                }
              }
              if (!store[today] || typeof store[today] !== 'object') store[today] = {};
              store[today][rawSource] = (Number(store[today][rawSource]) || 0) + 1;

              // Prune entries older than 90 days to keep row lightweight
              const cutoff = new Date(Date.now() - 90 * 86400000).toISOString().split('T')[0];
              Object.keys(store).forEach(d => { if (d < cutoff) delete store[d]; });

              await fetch(`${supabaseUrl}/rest/v1/site_settings`, {
                method: 'POST',
                headers: {
                  'apikey': serviceRoleKey,
                  'Authorization': `Bearer ${serviceRoleKey}`,
                  'Content-Type': 'application/json',
                  'Prefer': 'resolution=merge-duplicates'
                },
                body: JSON.stringify({ key: 'visitor_sources_v1', value: store })
              });
            } catch (_) {}
          })());
        }
        return new Response(null, { status: 204, headers: { 'Access-Control-Allow-Origin': '*' } });
      } catch (_) {
        return new Response(null, { status: 204 });
      }
    }

    if (url.pathname === '/api/admin/analytics' && request.method === 'GET') {
      try {
        const authHeader = request.headers.get('Authorization');
        const user = await getSupabaseUser(authHeader, env);
        if (!user || !(await isUserAdmin(user.id, env))) {
          return new Response(JSON.stringify({ error: "ADMIN_ONLY_ACCESS" }), { 
            status: 403, 
            headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' } 
          });
        }

        const apiToken = env.CF_API_TOKEN;
        const zoneId = env.CF_ZONE_ID || "d3925ef8973fcf257e187601cfb72373";
        const accountId = env.CF_ACCOUNT_ID || "346e497de742c671b7effa8e76f51832";

        if (!apiToken) {
          return new Response(JSON.stringify({ 
            error: "CF_API_TOKEN_MISSING", 
            message: "Harap set CF_API_TOKEN di Cloudflare Worker secrets atau wrangler.toml" 
          }), { 
            status: 500, 
            headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' } 
          });
        }

        const days = parseInt(url.searchParams.get('days') || '7', 10);
        const dateSince = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString().split('T')[0];
        const dateUntil = new Date().toISOString().split('T')[0];

        // Query GraphQL Cloudflare Analytics (Zone + Worker Invocations)
        const datetimeSince = `${dateSince}T00:00:00Z`;

        const graphqlQuery = {
          query: `
            query GetAnalytics($zoneId: String!, $dateSince: String!, $dateUntil: String!, $accountTag: String!, $datetimeSince: String!) {
              viewer {
                zones(filter: { zoneTag: $zoneId }) {
                  httpRequests1dGroups(limit: 30, filter: { date_geq: $dateSince, date_leq: $dateUntil }, orderBy: [date_DESC]) {
                    dimensions {
                      date
                    }
                    sum {
                      requests
                      bytes
                      pageViews
                      countryMap {
                        clientCountryName
                        requests
                      }
                    }
                    uniq {
                      uniques
                    }
                  }
                }
                accounts(filter: { accountTag: $accountTag }) {
                  workersInvocationsAdaptive(limit: 100, filter: { scriptName: "font", datetime_geq: $datetimeSince }) {
                    sum {
                      subrequests
                      requests
                      errors
                    }
                  }
                }
              }
            }
          `,
          variables: {
            zoneId: zoneId,
            accountTag: accountId,
            dateSince: dateSince,
            dateUntil: dateUntil,
            datetimeSince: datetimeSince
          }
        };

        const [cfRes, srcRes] = await Promise.all([
          fetch('https://api.cloudflare.com/client/v4/graphql', {
            method: 'POST',
            headers: {
              'Authorization': `Bearer ${apiToken}`,
              'Content-Type': 'application/json'
            },
            body: JSON.stringify(graphqlQuery)
          }),
          env.VITE_SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY
            ? fetch(`${env.VITE_SUPABASE_URL}/rest/v1/site_settings?key=eq.visitor_sources_v1&select=value`, {
                headers: { 'apikey': env.SUPABASE_SERVICE_ROLE_KEY, 'Authorization': `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}` }
              }).catch(() => null)
            : Promise.resolve(null)
        ]);

        const cfData = await cfRes.json();

        // Aggregate first-party visitor sources for [dateSince..dateUntil]
        const sourceTotals = {};
        try {
          if (srcRes && srcRes.ok) {
            const rows = await srcRes.json();
            const store = rows?.[0]?.value;
            if (store && typeof store === 'object') {
              Object.entries(store).forEach(([dayKey, map]) => {
                if (dayKey >= dateSince && dayKey <= dateUntil && map && typeof map === 'object') {
                  Object.entries(map).forEach(([src, cnt]) => {
                    sourceTotals[src] = (sourceTotals[src] || 0) + (Number(cnt) || 0);
                  });
                }
              });
            }
          }
        } catch (_) {}

        cfData.visitorSources = Object.entries(sourceTotals)
          .map(([source, visits]) => ({ source, visits }))
          .sort((a, b) => b.visits - a.visits)
          .slice(0, 15);

        return new Response(JSON.stringify(cfData), {
          headers: { 
            'Content-Type': 'application/json', 
            'Access-Control-Allow-Origin': '*' 
          }
        });
      } catch (err) {
        return new Response(JSON.stringify({ error: err.message }), {
          status: 500,
          headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }
        });
      }
    }

    
    // --- 6D. API Admin Font ZIP Download (Inspect Buyer Package without license.txt) ---
    if (url.pathname.startsWith('/api/admin/download-font-zip')) {
      try {
        const authHeader = request.headers.get('Authorization');
        const user = await getSupabaseUser(authHeader, env);
        if (!user || !(await isUserAdmin(user.id, env))) {
          return new Response(JSON.stringify({ error: "ADMIN_ONLY_ACCESS" }), {
            status: 403,
            headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }
          });
        }

        const fontId = url.searchParams.get('id');
        if (!fontId) {
          return new Response(JSON.stringify({ error: "FONT_ID_REQUIRED" }), {
            status: 400,
            headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }
          });
        }

        const supabaseUrl = env.SUPABASE_URL || env.VITE_SUPABASE_URL;
        const serviceRoleKey = env.SUPABASE_SERVICE_ROLE_KEY;

        const fontRes = await fetch(
          `${supabaseUrl}/rest/v1/fonts?id=eq.${encodeURIComponent(fontId)}&select=id,name,font_files,trial_file_url,metadata`,
          { headers: { 'apikey': serviceRoleKey, 'Authorization': `Bearer ${serviceRoleKey}` } }
        );
        const fonts = fontRes.ok ? await fontRes.json() : [];
        const font = fonts[0];
        if (!font) {
          return new Response(JSON.stringify({ error: "FONT_NOT_FOUND" }), {
            status: 404,
            headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }
          });
        }

        const mode = (url.searchParams.get('mode') || 'paid').toLowerCase();
        const isTrialTest = mode === 'trial';
        const safeBaseName = String(font.name || 'Font').trim().replace(/\s+/g, '_').replace(/[^a-zA-Z0-9_-]/g, '');

        if (isTrialTest) {
          const driveZipId = typeof font.metadata?.trial_drive_zip_id === 'string' ? font.metadata.trial_drive_zip_id.trim() : '';
          if (/^[a-zA-Z0-9_-]{20,60}$/.test(driveZipId)) {
            const primaryDriveUrl = `https://drive.usercontent.google.com/download?id=${encodeURIComponent(driveZipId)}&export=download&confirm=t`;
            const fallbackDriveUrl = `https://drive.google.com/uc?export=download&id=${encodeURIComponent(driveZipId)}&confirm=t`;
            let driveRes = await fetch(primaryDriveUrl, { redirect: 'follow' });
            let driveCT = (driveRes.headers.get('content-type') || '').toLowerCase();
            if (!driveRes.ok || driveCT.includes('text/html')) {
              driveRes = await fetch(fallbackDriveUrl, { redirect: 'follow' });
              driveCT = (driveRes.headers.get('content-type') || '').toLowerCase();
            }
            if (!driveRes.ok || !driveRes.body || driveCT.includes('text/html')) {
              return new Response(JSON.stringify({
                error: "TRIAL_DRIVE_UNAVAILABLE",
                message: `Drive stream failed (HTTP ${driveRes.status}, type: ${driveCT || 'unknown'}). Make sure sharing is set to Anyone with the link.`
              }), { status: 502, headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' } });
            }
            const headers = new Headers({
              'Content-Type': 'application/zip',
              'Content-Disposition': `attachment; filename="BT_${safeBaseName}_Trial_TEST.zip"`,
              'Cache-Control': 'private, no-store',
              'X-Test-Source': 'drive-stream',
              'Access-Control-Allow-Origin': '*',
            });
            const len = driveRes.headers.get('content-length');
            if (len) headers.set('Content-Length', len);
            return new Response(driveRes.body, { status: 200, headers });
          }
        }

        const fontFilesToFetch = isTrialTest
          ? (Array.isArray(font.metadata?.trial_files) && font.metadata.trial_files.length > 0
              ? font.metadata.trial_files.filter(Boolean)
              : (font.trial_file_url ? [font.trial_file_url] : []))
          : (Array.isArray(font.font_files) && font.font_files.length > 0
              ? font.font_files
              : (font.trial_file_url ? [font.trial_file_url] : []));

        if (fontFilesToFetch.length === 0) {
          return new Response(JSON.stringify({
            error: isTrialTest ? "TRIAL_FILE_NOT_FOUND" : "NO_FONT_FILES_IN_FONT",
            message: isTrialTest ? "No trial files or Google Drive ZIP configured for this font." : "No font files found."
          }), {
            status: 404,
            headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }
          });
        }

        const zipFiles = await Promise.all(fontFilesToFetch.map(async (fName, index) => {
          const fileData = await fetchFileBuffer(fName, env);
          if (!fileData) return null;

          const isR2File = /^\d{10,}-/.test(fName);
          let finalFileName = "";

          if (isR2File) {
            finalFileName = fName.replace(/^\d+-/, '');
          } else {
            const ext = fileData.contentType?.includes('ttf') ? 'ttf' : 'otf';
            const cleanBase = (font.name || "Font").replace(/\s+/g, '_');
            finalFileName = fontFilesToFetch.length > 1
              ? `${cleanBase}_${index + 1}.${ext}`
              : `${cleanBase}.${ext}`;
          }

          return {
            name: finalFileName,
            content: fileData.body
          };
        }));

        const validFiles = zipFiles.filter(Boolean);
        if (validFiles.length === 0) {
          return new Response(JSON.stringify({ error: "FAILED_TO_FETCH_FONT_FILES" }), {
            status: 500,
            headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }
          });
        }

        const zipBuffer = createMultiZip(validFiles);

        const baseName = (font.name || 'Font')
          .replace(/(demo|regular|bold|italic|medium|light|thin|black|extrabold|semibold)/gi, '')
          .trim()
          .replace(/\s+/g, '_')
          .replace(/_+/g, '_')
          .replace(/^_|_$/g, '');
        const zipName = `BT_${baseName}.zip`;

        return new Response(zipBuffer, {
          status: 200,
          headers: {
            'Content-Type': 'application/zip',
            'Content-Disposition': `attachment; filename="${zipName}"`,
            'Access-Control-Allow-Origin': '*',
            'Access-Control-Expose-Headers': 'Content-Disposition'
          }
        });
      } catch (err) {
        return new Response(JSON.stringify({ error: err.message }), {
          status: 500,
          headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }
        });
      }
    }

    // --- 6E. API Automated PayPal Payout to Affiliates (Bombastype Admin Only) ---
    if (url.pathname === '/api/admin/paypal-payout' && request.method === 'POST') {
      try {
        const authHeader = request.headers.get('Authorization');
        const user = await getSupabaseUser(authHeader, env);
        if (!user || !(await isUserAdmin(user.id, env))) {
          return new Response(JSON.stringify({ error: "ADMIN_ONLY_ACCESS" }), {
            status: 403,
            headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }
          });
        }

        const body = await request.json();
        const { payouts, notes = "Monthly affiliate payout" } = body;

        if (!Array.isArray(payouts) || payouts.length === 0) {
          return new Response(JSON.stringify({ error: "NO_PAYOUTS_SPECIFIED" }), {
            status: 400,
            headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }
          });
        }

        const supabaseUrl = env.SUPABASE_URL || env.VITE_SUPABASE_URL;
        const serviceRoleKey = env.SUPABASE_SERVICE_ROLE_KEY;

        // Determine Sandbox vs Live mode
        let isSandbox = true;
        try {
          const sRes = await fetch(`${supabaseUrl}/rest/v1/site_settings?key=eq.paypal_sandbox_mode&select=value`, {
            headers: { 'apikey': serviceRoleKey, 'Authorization': `Bearer ${serviceRoleKey}` }
          });
          if (sRes.ok) {
            const sRows = await sRes.json();
            if (Array.isArray(sRows) && sRows.length > 0) {
              const val = sRows[0].value;
              isSandbox = val === true || val === 'true';
            }
          }
        } catch (_) {}

        const clientId = isSandbox 
          ? (env.PAYPAL_SANDBOX_CLIENT_ID || env.PAYPAL_CLIENT_ID) 
          : (env.PAYPAL_CLIENT_ID || env.PAYPAL_SANDBOX_CLIENT_ID);
        const clientSecret = isSandbox 
          ? (env.PAYPAL_SANDBOX_CLIENT_SECRET || env.PAYPAL_CLIENT_SECRET) 
          : (env.PAYPAL_CLIENT_SECRET || env.PAYPAL_SANDBOX_CLIENT_SECRET);

        if (!clientId || !clientSecret) {
          return new Response(JSON.stringify({ 
            error: "PAYPAL_CREDENTIALS_MISSING", 
            message: "PAYPAL_CLIENT_ID or PAYPAL_CLIENT_SECRET is not configured on the server." 
          }), {
            status: 500,
            headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }
          });
        }

        const paypalHost = isSandbox ? "https://api-m.sandbox.paypal.com" : "https://api-m.paypal.com";

        // 1. Request OAuth2 Access Token from PayPal
        const basicAuth = btoa(`${clientId}:${clientSecret}`);
        const tokenRes = await fetch(`${paypalHost}/v1/oauth2/token`, {
          method: 'POST',
          headers: {
            'Authorization': `Basic ${basicAuth}`,
            'Content-Type': 'application/x-www-form-urlencoded'
          },
          body: 'grant_type=client_credentials'
        });

        const tokenData = await tokenRes.json();
        if (!tokenRes.ok || !tokenData.access_token) {
          throw new Error(`PayPal OAuth Failed (${tokenRes.status}): ${tokenData.error_description || tokenData.error || 'Invalid credentials'}`);
        }
        const accessToken = tokenData.access_token;

        // 2. Prepare Batch Payout Items
        const batchTimestamp = new Date().toISOString().substring(0, 10).replace(/-/g, '');
        const senderBatchId = `BT-PAYOUT-${batchTimestamp}-${Date.now().toString(36).toUpperCase()}`;

        const items = payouts.map((p, idx) => {
          const cleanEmail = (p.paypal_email || '').trim().toLowerCase();
          const grossVal = Number(p.amount || 0);
          const feeVal = Math.min(20.00, Math.round(grossVal * 0.02 * 100) / 100);
          const netVal = Math.max(0.01, Math.round((grossVal - feeVal) * 100) / 100);
          const amountVal = netVal.toFixed(2);
          return {
            recipient_type: 'EMAIL',
            amount: {
              value: amountVal,
              currency: p.currency || 'USD'
            },
            note: notes || `BombasType Affiliate Commission Payout (${p.affiliate_code}) - Net $${amountVal} (Fee $${feeVal.toFixed(2)})`,
            sender_item_id: `COMM-${p.affiliate_code || idx}-${Date.now().toString(36)}-${idx}`,
            receiver: cleanEmail
          };
        });

        // 2b. Lock targeted commissions atomically to 'processing' before PayPal dispatch
        const allTargetCommIds = payouts.flatMap(p => Array.isArray(p.commission_ids) ? p.commission_ids : []).filter(Boolean);
        if (allTargetCommIds.length > 0) {
          await fetch(`${supabaseUrl}/rest/v1/affiliate_commissions?id=in.(${allTargetCommIds.join(',')})&status=in.(approved,pending_clearance)`, {
            method: 'PATCH',
            headers: {
              'apikey': serviceRoleKey,
              'Authorization': `Bearer ${serviceRoleKey}`,
              'Content-Type': 'application/json'
            },
            body: JSON.stringify({
              status: 'processing',
              payout_batch_id: senderBatchId
            })
          });
        }

        // 3. Send Payouts Batch to PayPal REST API
        let payoutResult;
        try {
          const payoutRes = await fetch(`${paypalHost}/v1/payments/payouts`, {
            method: 'POST',
            headers: {
              'Authorization': `Bearer ${accessToken}`,
              'Content-Type': 'application/json'
            },
            body: JSON.stringify({
              sender_batch_header: {
                sender_batch_id: senderBatchId,
                email_subject: "You have an affiliate commission payout from BombasType!",
                email_message: "Here is your affiliate commission payout from BombasType. Thank you for your partnership!"
              },
              items
            })
          });

          payoutResult = await payoutRes.json();
          if (!payoutRes.ok) {
            throw new Error(`PayPal Payouts Rejected (${payoutRes.status}): ${payoutResult.message || JSON.stringify(payoutResult)}`);
          }
        } catch (paypalErr) {
          if (allTargetCommIds.length > 0) {
            await fetch(`${supabaseUrl}/rest/v1/affiliate_commissions?payout_batch_id=eq.${senderBatchId}&status=eq.processing`, {
              method: 'PATCH',
              headers: { 'apikey': serviceRoleKey, 'Authorization': `Bearer ${serviceRoleKey}`, 'Content-Type': 'application/json' },
              body: JSON.stringify({ status: 'approved', payout_batch_id: null })
            });
          }
          throw paypalErr;
        }

        const paypalBatchId = payoutResult.batch_header?.payout_batch_id || senderBatchId;
        const nowIso = new Date().toISOString();

        // 4. Update Supabase Database
        for (const p of payouts) {
          const commIds = Array.isArray(p.commission_ids) ? p.commission_ids : [];
          if (commIds.length > 0) {
            await fetch(`${supabaseUrl}/rest/v1/affiliate_commissions?id=in.(${commIds.join(',')})`, {
              method: 'PATCH',
              headers: {
                'apikey': serviceRoleKey,
                'Authorization': `Bearer ${serviceRoleKey}`,
                'Content-Type': 'application/json'
              },
              body: JSON.stringify({
                status: 'paid',
                paid_at: nowIso,
                payout_batch_id: paypalBatchId
              })
            });
          }

          // Record payout entry
          try {
            const grossAmt = Number(p.amount || 0);
            const feeAmt = Math.min(20.00, Math.round(grossAmt * 0.02 * 100) / 100);
            const netAmt = Math.max(0.01, Math.round((grossAmt - feeAmt) * 100) / 100);
            await fetch(`${supabaseUrl}/rest/v1/affiliate_payouts`, {
              method: 'POST',
              headers: {
                'apikey': serviceRoleKey,
                'Authorization': `Bearer ${serviceRoleKey}`,
                'Content-Type': 'application/json'
              },
              body: JSON.stringify({
                affiliate_id: p.affiliate_id,
                payout_batch_id: paypalBatchId,
                amount: grossAmt,
                currency: p.currency || 'USD',
                paypal_email: p.paypal_email,
                status: 'completed',
                commission_ids: commIds,
                paid_at: nowIso,
                notes: `${notes || 'Admin Payout'} (Gross: $${grossAmt.toFixed(2)}, Gateway Fee: $${feeAmt.toFixed(2)}, Net Sent: $${netAmt.toFixed(2)})`
              })
            });
          } catch (insertErr) {
            console.warn("affiliate_payouts table record notice:", insertErr);
          }
        }

        // Deduct disbursed amount from cached balance in Supabase site_settings
        if (supabaseUrl && serviceRoleKey) {
          try {
            const cacheRes = await fetch(`${supabaseUrl}/rest/v1/site_settings?key=eq.paypal_balance_cache&select=value`, {
              headers: { 'apikey': serviceRoleKey, 'Authorization': `Bearer ${serviceRoleKey}` }
            });
            if (cacheRes.ok) {
              const cacheRows = await cacheRes.json();
              if (cacheRows?.[0]?.value) {
                const cached = typeof cacheRows[0].value === 'string' ? JSON.parse(cacheRows[0].value) : cacheRows[0].value;
                const totalDisbursed = payouts.reduce((sum, p) => sum + Number(p.amount || 0), 0);
                if (cached && typeof cached.available_balance === 'number') {
                  cached.available_balance = Math.max(0, Math.round((cached.available_balance - totalDisbursed) * 100) / 100);
                  cached.total_balance = Math.max(0, Math.round((cached.total_balance - totalDisbursed) * 100) / 100);
                  cached.cached_at = nowIso;
                  await fetch(`${supabaseUrl}/rest/v1/site_settings`, {
                    method: 'POST',
                    headers: {
                      'apikey': serviceRoleKey,
                      'Authorization': `Bearer ${serviceRoleKey}`,
                      'Content-Type': 'application/json',
                      'Prefer': 'resolution=merge-duplicates'
                    },
                    body: JSON.stringify({ key: 'paypal_balance_cache', value: cached })
                  });
                }
              }
            }
          } catch (deductErr) {
            console.warn("Notice: could not deduct paypal_balance_cache:", deductErr.message);
          }
        }

        return new Response(JSON.stringify({
          success: true,
          payoutBatchId: paypalBatchId,
          batchStatus: payoutResult.batch_header?.batch_status || 'PENDING',
          itemCount: items.length,
          totalAmount: payouts.reduce((sum, p) => sum + Number(p.amount || 0), 0)
        }), {
          headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }
        });
      } catch (err) {
        return new Response(JSON.stringify({ 
          error: "PAYOUT_EXECUTION_FAILED", 
          message: err.message 
        }), {
          status: 500,
          headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }
        });
      }
    }

    // --- 6F. API Self-Service Instant Affiliate Withdrawal (Affiliate User Only) ---
    if (url.pathname === '/api/affiliate/request-withdraw' && request.method === 'POST') {
      try {
        const authHeader = request.headers.get('Authorization');
        const user = await getSupabaseUser(authHeader, env);
        if (!user) {
          return new Response(JSON.stringify({ error: "UNAUTHORIZED", message: "User authentication required." }), {
            status: 401,
            headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }
          });
        }

        const supabaseUrl = env.SUPABASE_URL || env.VITE_SUPABASE_URL;
        const serviceRoleKey = env.SUPABASE_SERVICE_ROLE_KEY;

        // Determine Sandbox vs Live mode
        let isSandbox = true;
        try {
          const sRes = await fetch(`${supabaseUrl}/rest/v1/site_settings?key=eq.paypal_sandbox_mode&select=value`, {
            headers: { 'apikey': serviceRoleKey, 'Authorization': `Bearer ${serviceRoleKey}` }
          });
          if (sRes.ok) {
            const sRows = await sRes.json();
            if (Array.isArray(sRows) && sRows.length > 0) {
              const val = sRows[0].value;
              isSandbox = val === true || val === 'true';
            }
          }
        } catch (_) {}

        const clientId = isSandbox 
          ? (env.PAYPAL_SANDBOX_CLIENT_ID || env.PAYPAL_CLIENT_ID) 
          : (env.PAYPAL_CLIENT_ID || env.PAYPAL_SANDBOX_CLIENT_ID);
        const clientSecret = isSandbox 
          ? (env.PAYPAL_SANDBOX_CLIENT_SECRET || env.PAYPAL_CLIENT_SECRET) 
          : (env.PAYPAL_CLIENT_SECRET || env.PAYPAL_SANDBOX_CLIENT_SECRET);

        if (!clientId || !clientSecret) {
          return new Response(JSON.stringify({ 
            error: "PAYPAL_CREDENTIALS_MISSING", 
            message: "PayPal integration credentials are not configured on the server." 
          }), {
            status: 500,
            headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }
          });
        }

        // 1. Fetch Affiliate Record
        const affRes = await fetch(`${supabaseUrl}/rest/v1/affiliates?user_id=eq.${user.id}&select=*`, {
          headers: { 'apikey': serviceRoleKey, 'Authorization': `Bearer ${serviceRoleKey}` }
        });
        const affiliates = affRes.ok ? await affRes.json() : [];
        const affiliate = affiliates[0];

        if (!affiliate || affiliate.status !== 'active') {
          return new Response(JSON.stringify({ 
            error: "AFFILIATE_INACTIVE", 
            message: "Your affiliate account is not active or has been suspended. Please contact support." 
          }), {
            status: 403,
            headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }
          });
        }

        const paypalEmail = (affiliate.paypal_email || '').trim().toLowerCase();
        if (!paypalEmail || !paypalEmail.includes('@')) {
          return new Response(JSON.stringify({ 
            error: "PAYPAL_EMAIL_MISSING", 
            message: "No valid PayPal payout email registered. Please update your account settings." 
          }), {
            status: 400,
            headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }
          });
        }

        // 2. Atomically Claim Eligible Commissions to status='processing'
        const batchTimestamp = new Date().toISOString().substring(0, 10).replace(/-/g, '');
        const senderBatchId = `BT-WITHDRAW-${batchTimestamp}-${affiliate.id.substring(0, 8)}-${Date.now().toString(36).toUpperCase()}`;

        const claimRpcRes = await fetch(`${supabaseUrl}/rest/v1/rpc/claim_commissions`, {
          method: 'POST',
          headers: {
            'apikey': serviceRoleKey,
            'Authorization': `Bearer ${serviceRoleKey}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            p_aff_id: affiliate.id,
            p_batch_id: senderBatchId
          })
        });

        const claimedRows = claimRpcRes.ok ? await claimRpcRes.json() : [];
        if (!claimedRows || claimedRows.length === 0) {
          return new Response(JSON.stringify({ 
            error: "NO_COMMISSIONS_AVAILABLE", 
            message: "No cleared commissions are currently available for withdrawal, or a payout is already processing." 
          }), {
            status: 400,
            headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }
          });
        }

        const readyAmount = claimedRows.reduce((sum, c) => sum + Number(c.commission_amount || 0), 0);
        const MIN_WITHDRAW_THRESHOLD = 50.00;

        if (readyAmount < MIN_WITHDRAW_THRESHOLD) {
          // Rollback claimed commissions back to 'approved'
          await fetch(`${supabaseUrl}/rest/v1/affiliate_commissions?payout_batch_id=eq.${senderBatchId}&status=eq.processing`, {
            method: 'PATCH',
            headers: { 'apikey': serviceRoleKey, 'Authorization': `Bearer ${serviceRoleKey}`, 'Content-Type': 'application/json' },
            body: JSON.stringify({ status: 'approved', payout_batch_id: null })
          });
          return new Response(JSON.stringify({ 
            error: "THRESHOLD_NOT_MET", 
            message: `Minimum withdrawal threshold is $${MIN_WITHDRAW_THRESHOLD.toFixed(2)} USD. Your cleared balance is currently $${readyAmount.toFixed(2)} USD.` 
          }), {
            status: 400,
            headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }
          });
        }

        // Parse optional custom withdrawal amount requested by user
        let reqBody = {};
        try {
          reqBody = await request.json();
        } catch (_) {}

        let withdrawTarget = readyAmount;
        if (reqBody.amount !== undefined && reqBody.amount !== null && reqBody.amount !== '') {
          const parsed = Number(reqBody.amount);
          if (isNaN(parsed) || parsed < MIN_WITHDRAW_THRESHOLD) {
            await fetch(`${supabaseUrl}/rest/v1/affiliate_commissions?payout_batch_id=eq.${senderBatchId}&status=eq.processing`, {
              method: 'PATCH',
              headers: { 'apikey': serviceRoleKey, 'Authorization': `Bearer ${serviceRoleKey}`, 'Content-Type': 'application/json' },
              body: JSON.stringify({ status: 'approved', payout_batch_id: null })
            });
            return new Response(JSON.stringify({ 
              error: "INVALID_AMOUNT", 
              message: `Withdrawal amount must be at least $${MIN_WITHDRAW_THRESHOLD.toFixed(2)} USD.` 
            }), {
              status: 400,
              headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }
            });
          }
          if (parsed > readyAmount + 0.001) {
            await fetch(`${supabaseUrl}/rest/v1/affiliate_commissions?payout_batch_id=eq.${senderBatchId}&status=eq.processing`, {
              method: 'PATCH',
              headers: { 'apikey': serviceRoleKey, 'Authorization': `Bearer ${serviceRoleKey}`, 'Content-Type': 'application/json' },
              body: JSON.stringify({ status: 'approved', payout_batch_id: null })
            });
            return new Response(JSON.stringify({ 
              error: "EXCEEDS_BALANCE", 
              message: `Requested amount ($${parsed.toFixed(2)}) exceeds your cleared balance ($${readyAmount.toFixed(2)}).` 
            }), {
              status: 400,
              headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }
            });
          }
          withdrawTarget = parsed;
        }

        // 3. Determine Sandbox vs Live Mode Host
        const paypalHost = isSandbox ? "https://api-m.sandbox.paypal.com" : "https://api-m.paypal.com";

        // 4. Request OAuth2 Access Token
        const basicAuth = btoa(`${clientId}:${clientSecret}`);
        const tokenRes = await fetch(`${paypalHost}/v1/oauth2/token`, {
          method: 'POST',
          headers: {
            'Authorization': `Basic ${basicAuth}`,
            'Content-Type': 'application/x-www-form-urlencoded'
          },
          body: 'grant_type=client_credentials'
        });

        const tokenData = await tokenRes.json();
        if (!tokenRes.ok || !tokenData.access_token) {
          await fetch(`${supabaseUrl}/rest/v1/affiliate_commissions?payout_batch_id=eq.${senderBatchId}&status=eq.processing`, {
            method: 'PATCH',
            headers: { 'apikey': serviceRoleKey, 'Authorization': `Bearer ${serviceRoleKey}`, 'Content-Type': 'application/json' },
            body: JSON.stringify({ status: 'approved', payout_batch_id: null })
          });
          throw new Error(`PayPal OAuth Failed (${tokenRes.status}): ${tokenData.error_description || tokenData.error || 'Invalid credentials'}`);
        }
        const accessToken = tokenData.access_token;

        // 5. Execute PayPal REST API Payout with Outbound Gateway Fee Deduction
        const grossAmount = withdrawTarget;
        const payoutFee = Math.min(20.00, Math.round(grossAmount * 0.02 * 100) / 100);
        const netPayoutAmount = Math.max(0.01, Math.round((grossAmount - payoutFee) * 100) / 100);
        const netPayoutFormatted = netPayoutAmount.toFixed(2);

        let payoutResult;
        try {
          const payoutRes = await fetch(`${paypalHost}/v1/payments/payouts`, {
            method: 'POST',
            headers: {
              'Authorization': `Bearer ${accessToken}`,
              'Content-Type': 'application/json'
            },
            body: JSON.stringify({
              sender_batch_header: {
                sender_batch_id: senderBatchId,
                email_subject: "Instant Affiliate Commission Withdrawal from BombasType!",
                email_message: `Here is your affiliate withdrawal from BombasType: $${netPayoutFormatted} USD (Gross: $${grossAmount.toFixed(2)}, Gateway fee: $${payoutFee.toFixed(2)}). Thank you for partnering with us!`
              },
              items: [
                {
                  recipient_type: 'EMAIL',
                  amount: {
                    value: netPayoutFormatted,
                    currency: 'USD'
                  },
                  note: `BombasType Affiliate Withdrawal (${affiliate.affiliate_code}) - Net $${netPayoutFormatted} (Gateway Fee: $${payoutFee.toFixed(2)})`,
                  sender_item_id: `WITHDRAW-${affiliate.affiliate_code}-${Date.now().toString(36)}`,
                  receiver: paypalEmail
                }
              ]
            })
          });

          payoutResult = await payoutRes.json();
          if (!payoutRes.ok) {
            throw new Error(`PayPal Transfer Failed (${payoutRes.status}): ${payoutResult.message || JSON.stringify(payoutResult)}`);
          }
        } catch (paypalErr) {
          // Rollback claimed commissions back to 'approved' on PayPal failure
          await fetch(`${supabaseUrl}/rest/v1/affiliate_commissions?payout_batch_id=eq.${senderBatchId}&status=eq.processing`, {
            method: 'PATCH',
            headers: { 'apikey': serviceRoleKey, 'Authorization': `Bearer ${serviceRoleKey}`, 'Content-Type': 'application/json' },
            body: JSON.stringify({ status: 'approved', payout_batch_id: null })
          });
          throw paypalErr;
        }

        const paypalBatchId = payoutResult.batch_header?.payout_batch_id || senderBatchId;
        const nowIso = new Date().toISOString();

        // 6. Allocate commissions & Update Database Records
        let remainingToPay = Math.round(withdrawTarget * 100) / 100;
        const commissionsToMarkPaid = [];
        let splitCommissionToInsert = null;

        for (const comm of claimedRows) {
          if (remainingToPay <= 0) break;
          const commAmt = Math.round(Number(comm.commission_amount || 0) * 100) / 100;

          if (commAmt <= remainingToPay + 0.005) {
            commissionsToMarkPaid.push({ id: comm.id, fullAmount: commAmt });
            remainingToPay = Math.round((remainingToPay - commAmt) * 100) / 100;
          } else {
            // Partial split: commAmt > remainingToPay
            const paidPortion = remainingToPay;
            const remainingPortion = Math.round((commAmt - paidPortion) * 100) / 100;

            commissionsToMarkPaid.push({ id: comm.id, partialAmount: paidPortion });

            // Create remainder commission row with remainingPortion
            splitCommissionToInsert = {
              affiliate_id: comm.affiliate_id,
              order_id: comm.order_id,
              font_name: comm.font_name,
              buyer_email: comm.buyer_email,
              gross_amount: comm.gross_amount,
              paypal_inbound_fee: comm.paypal_inbound_fee,
              net_store_amount: comm.net_store_amount,
              commission_rate: comm.commission_rate,
              commission_amount: remainingPortion,
              status: 'approved',
              cleared_at: comm.cleared_at
            };

            remainingToPay = 0;
            break;
          }
        }

        // Execute updates
        for (const item of commissionsToMarkPaid) {
          const updateBody = {
            status: 'paid',
            paid_at: nowIso,
            payout_batch_id: paypalBatchId
          };
          if (item.partialAmount !== undefined) {
            updateBody.commission_amount = item.partialAmount;
          }
          await fetch(`${supabaseUrl}/rest/v1/affiliate_commissions?id=eq.${item.id}`, {
            method: 'PATCH',
            headers: {
              'apikey': serviceRoleKey,
              'Authorization': `Bearer ${serviceRoleKey}`,
              'Content-Type': 'application/json'
            },
            body: JSON.stringify(updateBody)
          });
        }

        if (splitCommissionToInsert) {
          await fetch(`${supabaseUrl}/rest/v1/affiliate_commissions`, {
            method: 'POST',
            headers: {
              'apikey': serviceRoleKey,
              'Authorization': `Bearer ${serviceRoleKey}`,
              'Content-Type': 'application/json'
            },
            body: JSON.stringify(splitCommissionToInsert)
          });
        }

        // Release any claimed commissions that were not needed for this payout back to 'approved'
        const usedIds = new Set(commissionsToMarkPaid.map(c => c.id));
        const unusedIds = claimedRows.filter(r => !usedIds.has(r.id)).map(r => r.id);
        if (unusedIds.length > 0) {
          await fetch(`${supabaseUrl}/rest/v1/affiliate_commissions?id=in.(${unusedIds.join(',')})&status=eq.processing`, {
            method: 'PATCH',
            headers: { 'apikey': serviceRoleKey, 'Authorization': `Bearer ${serviceRoleKey}`, 'Content-Type': 'application/json' },
            body: JSON.stringify({ status: 'approved', payout_batch_id: null })
          });
        }

        // Record payout in affiliate_payouts table
        try {
          await fetch(`${supabaseUrl}/rest/v1/affiliate_payouts`, {
            method: 'POST',
            headers: {
              'apikey': serviceRoleKey,
              'Authorization': `Bearer ${serviceRoleKey}`,
              'Content-Type': 'application/json'
            },
            body: JSON.stringify({
              affiliate_id: affiliate.id,
              payout_batch_id: paypalBatchId,
              amount: Number(grossAmount.toFixed(2)),
              currency: 'USD',
              paypal_email: paypalEmail,
              status: 'completed',
              commission_ids: commissionsToMarkPaid.map(c => c.id),
              notes: `Self-Service Instant Withdrawal (Gross: $${grossAmount.toFixed(2)}, Gateway Fee: $${payoutFee.toFixed(2)}, Net Sent: $${netPayoutFormatted})`
            })
          });
        } catch (_) {}

        return new Response(JSON.stringify({
          success: true,
          amount: Number(netPayoutFormatted),
          grossAmount: Number(grossAmount.toFixed(2)),
          feeAmount: payoutFee,
          netAmount: Number(netPayoutFormatted),
          payoutBatchId: paypalBatchId,
          batchStatus: payoutResult.batch_header?.batch_status || 'PENDING',
          receiver: paypalEmail,
          settledOrders: commissionsToMarkPaid.length
        }), {
          headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }
        });
      } catch (err) {
        return new Response(JSON.stringify({
          error: "WITHDRAW_FAILED",
          message: err.message
        }), {
          status: 500,
          headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }
        });
      }
    }

    // --- 6G. API Self-Service Affiliate Settings Update (Profile, Address, Coupon) ---
    if (url.pathname === '/api/affiliate/save-settings' && request.method === 'POST') {
      try {
        const authHeader = request.headers.get('Authorization');
        const user = await getSupabaseUser(authHeader, env);
        if (!user) {
          return new Response(JSON.stringify({ error: "UNAUTHORIZED", message: "User authentication required." }), {
            status: 401,
            headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }
          });
        }

        const supabaseUrl = env.SUPABASE_URL || env.VITE_SUPABASE_URL;
        const serviceRoleKey = env.SUPABASE_SERVICE_ROLE_KEY;

        const body = await request.json().catch(() => ({}));
        const {
          fullName,
          paypalEmail,
          affiliateCode,
          phoneCode,
          phoneNumber,
          country,
          stateProvince,
          city,
          postalCode,
          streetAddress,
          autoPayoutEnabled,
          customCouponCode,
          couponDiscount
        } = body;

        // 1. Fetch current affiliate record
        const affRes = await fetch(`${supabaseUrl}/rest/v1/affiliates?user_id=eq.${user.id}&select=*`, {
          headers: { 'apikey': serviceRoleKey, 'Authorization': `Bearer ${serviceRoleKey}` }
        });
        const affiliates = affRes.ok ? await affRes.json() : [];
        if (!affiliates || affiliates.length === 0) {
          return new Response(JSON.stringify({ error: "NOT_FOUND", message: "Affiliate record not found." }), {
            status: 404,
            headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }
          });
        }
        const currentAffiliate = affiliates[0];

        // 2. Validate clean code
        const cleanCode = (affiliateCode || currentAffiliate.affiliate_code || '').trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
        if (cleanCode.length < 3 || cleanCode.length > 24) {
          return new Response(JSON.stringify({ error: "INVALID_CODE", message: "Partner code must be between 3 and 24 characters." }), {
            status: 400,
            headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }
          });
        }

        const RESERVED_VANITY_CODES = new Set([
          'ADMIN', 'API', 'AUTH', 'LOGIN', 'REGISTER', 'CHECKOUT', 'CART', 'SHOP',
          'FONTS', 'USER', 'SETTINGS', 'DASHBOARD', 'TERMS', 'PRIVACY', 'SUPPORT',
          'AFFILIATE', 'AFFILIATES', 'PARTNER', 'PARTNERS', 'COMMISSION', 'WITHDRAW',
          'PAYPAL', 'PAYMENT', 'HELP', 'ABOUT', 'CONTACT', 'PRICING', 'BLOG', 'VAULT',
          'CANVAS', 'TESTER', 'TYPE', 'FOUNDRY', 'SUBQI', 'BOMBASTYPE', 'NULL', 'UNDEFINED'
        ]);

        if (RESERVED_VANITY_CODES.has(cleanCode)) {
          return new Response(JSON.stringify({ 
            error: "RESERVED_CODE", 
            message: `The partner code "${cleanCode}" is reserved by the system. Please pick another.` 
          }), {
            status: 400,
            headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }
          });
        }

        // Check if affiliate code is taken by another affiliate
        const codeCheckRes = await fetch(`${supabaseUrl}/rest/v1/affiliates?affiliate_code=eq.${encodeURIComponent(cleanCode)}&id=neq.${currentAffiliate.id}&select=id`, {
          headers: { 'apikey': serviceRoleKey, 'Authorization': `Bearer ${serviceRoleKey}` }
        });
        const existingAffCode = codeCheckRes.ok ? await codeCheckRes.json() : [];
        if (existingAffCode && existingAffCode.length > 0) {
          return new Response(JSON.stringify({ error: "CODE_TAKEN", message: "This affiliate code is already taken by another creator." }), {
            status: 400,
            headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }
          });
        }

        // 3. Update affiliates table
        const cleanEmail = (paypalEmail || currentAffiliate.paypal_email || user.email || '').trim().toLowerCase();
        const updateAffPayload = {
          paypal_email: cleanEmail,
          affiliate_code: cleanCode,
          phone_code: phoneCode || '+62',
          phone_number: (phoneNumber || '').trim(),
          country: (country || '').trim(),
          state_province: (stateProvince || '').trim(),
          city: (city || '').trim(),
          postal_code: (postalCode || '').trim(),
          street_address: (streetAddress || '').trim(),
          auto_payout_enabled: autoPayoutEnabled !== false,
          updated_at: new Date().toISOString()
        };

        let updateAffRes = await fetch(`${supabaseUrl}/rest/v1/affiliates?id=eq.${currentAffiliate.id}`, {
          method: 'PATCH',
          headers: {
            'apikey': serviceRoleKey,
            'Authorization': `Bearer ${serviceRoleKey}`,
            'Content-Type': 'application/json',
            'Prefer': 'return=representation'
          },
          body: JSON.stringify(updateAffPayload)
        });

        // Fallback to base fields if full address columns don't exist in affiliates table
        if (!updateAffRes.ok) {
          updateAffRes = await fetch(`${supabaseUrl}/rest/v1/affiliates?id=eq.${currentAffiliate.id}`, {
            method: 'PATCH',
            headers: {
              'apikey': serviceRoleKey,
              'Authorization': `Bearer ${serviceRoleKey}`,
              'Content-Type': 'application/json',
              'Prefer': 'return=representation'
            },
            body: JSON.stringify({
              paypal_email: cleanEmail,
              affiliate_code: cleanCode,
              auto_payout_enabled: autoPayoutEnabled !== false,
              updated_at: new Date().toISOString()
            })
          });
        }
        const updatedAffiliateData = updateAffRes.ok ? await updateAffRes.json() : [currentAffiliate];

        // 4. Upsert fontbuyer record (Primary buyer profile) & Supabase user metadata
        const trimmedFullName = (fullName || '').trim();
        const fullAddress = [
          (streetAddress || '').trim(),
          (city || '').trim(),
          [(stateProvince || '').trim(), (postalCode || '').trim()].filter(Boolean).join(' '),
          (country || '').trim()
        ].filter(Boolean).join(', ');

        if (trimmedFullName) {
          // Check if fontbuyer exists for this user
          const fbCheckRes = await fetch(`${supabaseUrl}/rest/v1/fontbuyer?id=eq.${user.id}&select=id`, {
            headers: { 'apikey': serviceRoleKey, 'Authorization': `Bearer ${serviceRoleKey}` }
          });
          const fbExisting = fbCheckRes.ok ? await fbCheckRes.json() : [];

          if (fbExisting && fbExisting.length > 0) {
            await fetch(`${supabaseUrl}/rest/v1/fontbuyer?id=eq.${user.id}`, {
              method: 'PATCH',
              headers: {
                'apikey': serviceRoleKey,
                'Authorization': `Bearer ${serviceRoleKey}`,
                'Content-Type': 'application/json'
              },
              body: JSON.stringify({
                full_name: trimmedFullName,
                address: fullAddress || null
              })
            });
          } else {
            await fetch(`${supabaseUrl}/rest/v1/fontbuyer`, {
              method: 'POST',
              headers: {
                'apikey': serviceRoleKey,
                'Authorization': `Bearer ${serviceRoleKey}`,
                'Content-Type': 'application/json'
              },
              body: JSON.stringify({
                id: user.id,
                email: user.email,
                full_name: trimmedFullName,
                address: fullAddress || null
              })
            });
          }

          // Also update Supabase Auth user metadata
          try {
            await fetch(`${supabaseUrl}/auth/v1/admin/users/${user.id}`, {
              method: 'PUT',
              headers: {
                'apikey': serviceRoleKey,
                'Authorization': `Bearer ${serviceRoleKey}`,
                'Content-Type': 'application/json'
              },
              body: JSON.stringify({
                user_metadata: {
                  ...(user.user_metadata || {}),
                  full_name: trimmedFullName
                }
              })
            });
          } catch (_) {}
        }

        // 5. Sync/Update Affiliate Coupon
        const clampedDiscount = Math.min(30, Math.max(10, Math.round(Number(couponDiscount) || 10)));
        const finalCouponCode = (customCouponCode || `${cleanCode}${clampedDiscount}`).trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');

        let savedCoupon = null;
        if (finalCouponCode.length >= 3) {
          // Check if coupon code is taken by another affiliate / campaign
          const couponCheckRes = await fetch(`${supabaseUrl}/rest/v1/coupons?code=eq.${encodeURIComponent(finalCouponCode)}&select=id,affiliate_id`, {
            headers: { 'apikey': serviceRoleKey, 'Authorization': `Bearer ${serviceRoleKey}` }
          });
          const existingCouponData = couponCheckRes.ok ? await couponCheckRes.json() : [];
          if (existingCouponData && existingCouponData.length > 0) {
            const coup = existingCouponData[0];
            if (coup.affiliate_id && coup.affiliate_id !== currentAffiliate.id) {
              return new Response(JSON.stringify({ error: "COUPON_TAKEN", message: `Coupon code "${finalCouponCode}" is already registered to another partner.` }), {
                status: 400,
                headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }
              });
            }
          }

          // Deactivate any old active coupons registered to this affiliate if they have a different code
          await fetch(`${supabaseUrl}/rest/v1/coupons?affiliate_id=eq.${currentAffiliate.id}&code=neq.${encodeURIComponent(finalCouponCode)}`, {
            method: 'PATCH',
            headers: {
              'apikey': serviceRoleKey,
              'Authorization': `Bearer ${serviceRoleKey}`,
              'Content-Type': 'application/json'
            },
            body: JSON.stringify({ is_active: false })
          });

          // Upsert the new coupon
          const today = new Date().toISOString().split('T')[0];
          const oneYearLater = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];

          if (existingCouponData && existingCouponData.length > 0) {
            const updateCoupRes = await fetch(`${supabaseUrl}/rest/v1/coupons?id=eq.${existingCouponData[0].id}`, {
              method: 'PATCH',
              headers: {
                'apikey': serviceRoleKey,
                'Authorization': `Bearer ${serviceRoleKey}`,
                'Content-Type': 'application/json',
                'Prefer': 'return=representation'
              },
              body: JSON.stringify({
                affiliate_id: currentAffiliate.id,
                discount_type: 'percentage',
                discount_value: clampedDiscount,
                start_date: today,
                end_date: oneYearLater,
                is_active: true
              })
            });
            if (!updateCoupRes.ok) {
              const errBody = await updateCoupRes.text();
              console.error('Error updating existing coupon:', errBody);
              throw new Error(`Failed to update coupon record: ${errBody}`);
            }
            const resData = await updateCoupRes.json();
            savedCoupon = resData[0];
          } else {
            const insertCoupRes = await fetch(`${supabaseUrl}/rest/v1/coupons`, {
              method: 'POST',
              headers: {
                'apikey': serviceRoleKey,
                'Authorization': `Bearer ${serviceRoleKey}`,
                'Content-Type': 'application/json',
                'Prefer': 'return=representation'
              },
              body: JSON.stringify({
                code: finalCouponCode,
                discount_type: 'percentage',
                discount_value: clampedDiscount,
                is_active: true,
                affiliate_id: currentAffiliate.id,
                start_date: today,
                end_date: oneYearLater,
                max_uses: null
              })
            });
            if (!insertCoupRes.ok) {
              const errBody = await insertCoupRes.text();
              console.error('Error inserting coupon:', errBody);
              throw new Error(`Failed to create coupon record: ${errBody}`);
            }
            const resData = await insertCoupRes.json();
            savedCoupon = resData[0];
          }
        }

        return new Response(JSON.stringify({
          success: true,
          affiliate: updatedAffiliateData[0] || currentAffiliate,
          coupon: savedCoupon || { code: finalCouponCode, discount_value: clampedDiscount, is_active: true },
          fullName: trimmedFullName
        }), {
          status: 200,
          headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }
        });
      } catch (err) {
        console.error('Error saving affiliate settings:', err);
        return new Response(JSON.stringify({ error: "INTERNAL_ERROR", message: err.message || "Failed to save settings." }), {
          status: 500,
          headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }
        });
      }
    }

    // --- 6H. API Live PayPal Account Balance (Bombastype Admin Only) ---
    if (url.pathname === '/api/admin/paypal-balance' && request.method === 'GET') {
      try {
        const authHeader = request.headers.get('Authorization');
        const user = await getSupabaseUser(authHeader, env);
        if (!user || !(await isUserAdmin(user.id, env))) {
          return new Response(JSON.stringify({ error: "ADMIN_ONLY_ACCESS" }), {
            status: 403,
            headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }
          });
        }

        const supabaseUrl = env.SUPABASE_URL || env.VITE_SUPABASE_URL;
        const serviceRoleKey = env.SUPABASE_SERVICE_ROLE_KEY || env.VITE_SUPABASE_ANON_KEY;

        // Determine Sandbox vs Live mode
        let isSandbox = true;
        try {
          const sRes = await fetch(`${supabaseUrl}/rest/v1/site_settings?key=eq.paypal_sandbox_mode&select=value`, {
            headers: { 'apikey': serviceRoleKey, 'Authorization': `Bearer ${serviceRoleKey}` }
          });
          if (sRes.ok) {
            const sRows = await sRes.json();
            if (Array.isArray(sRows) && sRows.length > 0) {
              const val = sRows[0].value;
              isSandbox = val === true || val === 'true';
            }
          }
        } catch (_) {}

        const forceRefresh = url.searchParams.get('refresh') === 'true';

        // --- CACHE CHECK (Supabase site_settings 'paypal_balance_cache') ---
        if (!forceRefresh && supabaseUrl && serviceRoleKey) {
          try {
            const cacheRes = await fetch(`${supabaseUrl}/rest/v1/site_settings?key=eq.paypal_balance_cache&select=value`, {
              headers: { 'apikey': serviceRoleKey, 'Authorization': `Bearer ${serviceRoleKey}` }
            });
            if (cacheRes.ok) {
              const cacheRows = await cacheRes.json();
              if (cacheRows?.[0]?.value) {
                const cached = typeof cacheRows[0].value === 'string' ? JSON.parse(cacheRows[0].value) : cacheRows[0].value;
                if (cached && typeof cached.available_balance === 'number' && cached.is_sandbox === isSandbox) {
                  return new Response(JSON.stringify({
                    success: true,
                    available_balance: cached.available_balance,
                    total_balance: cached.total_balance,
                    currency: cached.currency || 'USD',
                    account_id: cached.account_id || null,
                    as_of_time: cached.as_of_time || cached.cached_at,
                    cached_at: cached.cached_at,
                    is_cached: true,
                    is_sandbox: isSandbox
                  }), {
                    headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }
                  });
                }
              }
            }
          } catch (cErr) {
            console.warn("Failed reading paypal_balance_cache from site_settings:", cErr.message);
          }
        }

        const clientId = isSandbox 
          ? (env.PAYPAL_SANDBOX_CLIENT_ID || env.PAYPAL_CLIENT_ID) 
          : (env.PAYPAL_CLIENT_ID || env.PAYPAL_SANDBOX_CLIENT_ID);
        const clientSecret = isSandbox 
          ? (env.PAYPAL_SANDBOX_CLIENT_SECRET || env.PAYPAL_CLIENT_SECRET) 
          : (env.PAYPAL_CLIENT_SECRET || env.PAYPAL_SANDBOX_CLIENT_SECRET);

        if (!clientId || !clientSecret) {
          return new Response(JSON.stringify({ 
            success: false,
            error: "PAYPAL_CREDENTIALS_MISSING", 
            message: "PayPal integration credentials are not configured on the server.",
            is_sandbox: isSandbox
          }), {
            status: 200,
            headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }
          });
        }

        const paypalHost = isSandbox ? "https://api-m.sandbox.paypal.com" : "https://api-m.paypal.com";

        // 1. Request OAuth2 Access Token
        const basicAuth = btoa(`${clientId}:${clientSecret}`);
        const tokenRes = await fetch(`${paypalHost}/v1/oauth2/token`, {
          method: 'POST',
          headers: {
            'Authorization': `Basic ${basicAuth}`,
            'Content-Type': 'application/x-www-form-urlencoded'
          },
          body: 'grant_type=client_credentials'
        });

        const tokenData = await tokenRes.json();
        if (!tokenRes.ok || !tokenData.access_token) {
          return new Response(JSON.stringify({
            success: false,
            error: "PAYPAL_OAUTH_FAILED",
            message: `PayPal OAuth Failed (${tokenRes.status}): ${tokenData.error_description || tokenData.error || 'Invalid credentials'}`,
            is_sandbox: isSandbox
          }), {
            status: 200,
            headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }
          });
        }
        const accessToken = tokenData.access_token;

        // 2. Fetch Account Balances from PayPal REST API
        const balRes = await fetch(`${paypalHost}/v1/reporting/balances?currency_code=USD`, {
          headers: {
            'Authorization': `Bearer ${accessToken}`,
            'Content-Type': 'application/json'
          }
        });

        if (!balRes.ok) {
          const errText = await balRes.text();
          return new Response(JSON.stringify({
            success: false,
            error: "PAYPAL_BALANCE_API_ERROR",
            message: `PayPal Balance API (${balRes.status}): ${errText}`,
            is_sandbox: isSandbox
          }), {
            status: 200,
            headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }
          });
        }

        const balData = await balRes.json();
        const primaryBal = balData.balances?.find(b => b.currency === 'USD') || balData.balances?.[0];

        const nowIso = new Date().toISOString();
        const payloadToCache = {
          available_balance: primaryBal?.available_balance?.value ? parseFloat(primaryBal.available_balance.value) : 0,
          total_balance: primaryBal?.total_balance?.value ? parseFloat(primaryBal.total_balance.value) : 0,
          currency: primaryBal?.currency || 'USD',
          account_id: balData.account_id || null,
          as_of_time: balData.as_of_time || nowIso,
          cached_at: nowIso,
          cached_date: nowIso.split('T')[0],
          is_sandbox: isSandbox
        };

        // Cache into Supabase site_settings table
        if (supabaseUrl && serviceRoleKey) {
          try {
            await fetch(`${supabaseUrl}/rest/v1/site_settings`, {
              method: 'POST',
              headers: {
                'apikey': serviceRoleKey,
                'Authorization': `Bearer ${serviceRoleKey}`,
                'Content-Type': 'application/json',
                'Prefer': 'resolution=merge-duplicates'
              },
              body: JSON.stringify({
                key: 'paypal_balance_cache',
                value: payloadToCache
              })
            });
          } catch (saveErr) {
            console.warn("Failed saving paypal_balance_cache to site_settings:", saveErr.message);
          }
        }

        return new Response(JSON.stringify({
          success: true,
          ...payloadToCache,
          is_cached: false
        }), {
          headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }
        });
      } catch (err) {
        return new Response(JSON.stringify({ 
          success: false, 
          error: "PAYPAL_BALANCE_SYNC_FAILED",
          message: err.message,
          is_sandbox: isSandbox
        }), {
          status: 200,
          headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }
        });
      }
    }

    // --- 6G. API Geo Location Detection (Cloudflare Edge Geolocation) ---
    if (url.pathname === '/api/geo' && request.method === 'GET') {
      const cf = request.cf || {};
      const countryCode = cf.country || request.headers.get('cf-ipcountry') || null;
      return new Response(JSON.stringify({
        success: true,
        country_code: countryCode,
        city: cf.city || null,
        region: cf.region || null,
        region_code: cf.regionCode || null,
        postal_code: cf.postalCode || null,
        timezone: cf.timezone || null
      }), {
        headers: {
          'Content-Type': 'application/json',
          'Cache-Control': 'private, no-cache',
          'Access-Control-Allow-Origin': '*'
        }
      });
    }

    // --- 7. API Secure ZIP Download (For Buyers) ---
    if (url.pathname.startsWith('/api/download-zip')) {
      const rawFile = url.searchParams.get('file') || ''; // AMBIL PARAM MENTAH
      const transactionId = url.searchParams.get('order'); 
      const injectedType = url.searchParams.get('type') || '';

      try {
        const authHeader = request.headers.get('Authorization');
        
        // FIXED: Ambil email dari parameter untuk verifikasi guest/existing user yang tidak login
        const email = url.searchParams.get('email');
        let isAuthorized = false;
        let buyerEmail = '';

        const supabaseUrl = env.SUPABASE_URL || env.VITE_SUPABASE_URL;
        const supabaseKey = env.SUPABASE_ANON_KEY || env.VITE_SUPABASE_ANON_KEY;
        const serviceRoleKey = env.SUPABASE_SERVICE_ROLE_KEY;

        let buyerName = 'N/A';
        let buyerAddress = 'N/A';

        let isAdminUser = false;
        let authorizedFontIds = null;

        // 1a. VERIFIKASI VIA TOKEN (Untuk User yang sedang Login - Wajib Cek Kepemilikan Order!)
        if (authHeader) {
          const userRes = await fetch(`${supabaseUrl}/auth/v1/user`, {
            headers: { 'Authorization': authHeader, 'apikey': supabaseKey }
          });
          const userData = userRes.ok ? await userRes.json() : null;
          if (userData) {
            isAdminUser = await isUserAdmin(userData.id, env);
            buyerEmail = userData.email;

            if (isAdminUser) {
              isAuthorized = true;
              // Admin dapat mengunduh order pembeli asli untuk dukungan pelanggan
              if (transactionId && serviceRoleKey) {
                const hRes = await fetch(
                  `${supabaseUrl}/rest/v1/font_history?transaction_id=eq.${encodeURIComponent(transactionId)}&select=user_id`,
                  { headers: { 'apikey': serviceRoleKey, 'Authorization': `Bearer ${serviceRoleKey}` } }
                );
                const hRows = hRes.ok ? await hRes.json() : [];
                if (hRows?.[0]?.user_id) {
                  const bRes = await fetch(
                    `${supabaseUrl}/rest/v1/fontbuyer?id=eq.${hRows[0].user_id}&select=email,full_name,address`,
                    { headers: { 'apikey': serviceRoleKey, 'Authorization': `Bearer ${serviceRoleKey}` } }
                  );
                  const bRows = bRes.ok ? await bRes.json() : [];
                  if (bRows?.[0]) {
                    buyerEmail = bRows[0].email || buyerEmail;
                    buyerName = bRows[0].full_name || buyerName;
                    buyerAddress = bRows[0].address || buyerAddress;
                  }
                }
              }
            } else if (transactionId && serviceRoleKey) {
              // Non-admin WAJIB memiliki order tersebut di font_history milik user_id sendiri
              const hRes = await fetch(
                `${supabaseUrl}/rest/v1/font_history?transaction_id=eq.${encodeURIComponent(transactionId)}&user_id=eq.${encodeURIComponent(userData.id)}&select=id,font_id,download_type`,
                { headers: { 'apikey': serviceRoleKey, 'Authorization': `Bearer ${serviceRoleKey}` } }
              );
              const hRows = hRes.ok ? await hRes.json() : [];
              if (Array.isArray(hRows) && hRows.length > 0) {
                isAuthorized = true;
                authorizedFontIds = new Set(hRows.map(r => String(r.font_id)));
                const profRes = await fetch(`${supabaseUrl}/rest/v1/fontbuyer?id=eq.${userData.id}&select=full_name,address`, {
                  headers: { 'apikey': serviceRoleKey, 'Authorization': `Bearer ${serviceRoleKey}` }
                });
                const profData = profRes.ok ? await profRes.json() : [];
                if (profData?.[0]) {
                  buyerName = profData[0].full_name || 'N/A';
                  buyerAddress = profData[0].address || 'N/A';
                }
              }
            }
          }
        }

        let emailHistoryRecordToUpdate = null;

        // 1b. FALLBACK: VERIFIKASI VIA EMAIL + ORDER ID (Khusus Quick-Access link dari Email GAS)
        if (!isAuthorized && email && transactionId && serviceRoleKey) {
          const checkRes = await fetch(
            `${supabaseUrl}/rest/v1/font_history?transaction_id=eq.${encodeURIComponent(transactionId)}&select=id,user_id,font_id,download_date,metadata`,
            { headers: { 'apikey': serviceRoleKey, 'Authorization': `Bearer ${serviceRoleKey}` } }
          );
          const historyRows = checkRes.ok ? await checkRes.json() : [];
          if (!checkRes.ok) {
            console.error("[download-zip] font_history lookup failed:", checkRes.status);
          }

          if (Array.isArray(historyRows) && historyRows.length > 0 && historyRows[0].user_id) {
            // Pilih baris font_history spesifik untuk item ini agar batas 7x klik berlaku PER ITEM (bukan per transaksi)
            const normReqForEmail = decodeURIComponent(rawFile || '').split('/').pop().toLowerCase();
            let hRow = historyRows[0];
            if (normReqForEmail && historyRows.length > 1) {
              const matchedByStyle = historyRows.find(r => {
                const sFile = r?.metadata?.selected_style_file;
                if (!sFile) return false;
                const sBase = decodeURIComponent(String(sFile)).split('/').pop().toLowerCase();
                return String(sFile).toLowerCase() === normReqForEmail || sBase === normReqForEmail;
              });
              if (matchedByStyle) {
                hRow = matchedByStyle;
              } else {
                const hFontIds = [...new Set(historyRows.map(r => r.font_id).filter(Boolean))];
                if (hFontIds.length > 0) {
                  const mfRes = await fetch(
                    `${supabaseUrl}/rest/v1/fonts?id=in.(${hFontIds.join(',')})&select=id,name,font_files,trial_file_url`,
                    { headers: { 'apikey': serviceRoleKey, 'Authorization': `Bearer ${serviceRoleKey}` } }
                  );
                  const mfRows = mfRes.ok ? await mfRes.json() : [];
                  const cleanReqName = normReqForEmail.replace(/^\d+-/, '').replace(/\.[^/.]+$/, '');
                  const matchedFont = (mfRows || []).find(f =>
                    (f.font_files && f.font_files.some(ff => String(ff).toLowerCase().includes(normReqForEmail))) ||
                    (f.trial_file_url && String(f.trial_file_url).toLowerCase().includes(normReqForEmail)) ||
                    (f.name && f.name.toLowerCase() === cleanReqName)
                  );
                  if (matchedFont) {
                    hRow =
                      historyRows.find(r => r.font_id === matchedFont.id && !r.metadata?.is_single_style) ||
                      historyRows.find(r => r.font_id === matchedFont.id) ||
                      hRow;
                  }
                }
              }
            }
            authorizedFontIds = new Set(historyRows.map(r => String(r.font_id)));
            const wantsHtml = (request.headers.get('Accept') || '').includes('text/html') || !authHeader;

            // Proteksi 1: Batas 7 hari untuk direct email link (null/invalid dianggap expired)
            const rawDate = hRow.download_date || hRow.created_at;
            const purchaseTime = rawDate ? new Date(rawDate).getTime() : NaN;
            const isExpired = isNaN(purchaseTime) || (Date.now() - purchaseTime > 7 * 24 * 60 * 60 * 1000);

            // Proteksi 2: Batas 7 kali unduhan untuk direct email link
            const currentMeta = (hRow.metadata && typeof hRow.metadata === 'object') ? hRow.metadata : {};
            const downloadCount = typeof currentMeta.email_download_count === 'number'
              ? currentMeta.email_download_count
              : (typeof currentMeta.download_count === 'number' ? currentMeta.download_count : 0);
            const isLimitReached = downloadCount >= 7;

            if (isExpired || isLimitReached) {
              const reasonText = isExpired
                ? "has expired (7-day validity window exceeded)"
                : "has reached the maximum download limit (7/7 downloads used)";

              if (wantsHtml) {
                return new Response(
                  `<!DOCTYPE html>
                  <html>
                  <head>
                    <meta charset="utf-8">
                    <title>Download Link Expired — BombasType</title>
                    <meta name="viewport" content="width=device-width, initial-scale=1">
                    <style>
                      body { font-family: Georgia, serif; background: #fffdf5; color: #2c241a; display: flex; align-items: center; justify-content: center; min-height: 100vh; margin: 0; padding: 24px; box-sizing: border-box; }
                      .card { background: #fdf6e3; border: 1px solid #2c241a; padding: 36px 28px; max-width: 480px; width: 100%; text-align: center; }
                      .badge { display: inline-block; background: #8b6b4a; color: #fffdf5; font-family: monospace; font-size: 10px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.15em; padding: 4px 10px; margin-bottom: 16px; }
                      h1 { font-size: 22px; text-transform: uppercase; letter-spacing: 0.05em; margin: 0 0 12px 0; }
                      p { font-size: 14px; line-height: 1.6; color: #4a3c2c; margin: 0 0 24px 0; }
                      .btn { display: inline-block; background: #2c241a; color: #fdf6e3; padding: 14px 28px; text-decoration: none; font-weight: 700; font-size: 11px; text-transform: uppercase; letter-spacing: 0.12em; }
                      .note { margin-top: 20px; font-size: 11px; font-family: monospace; color: #6b5c4d; }
                    </style>
                  </head>
                  <body>
                    <div class="card">
                      <span class="badge">Security Protection</span>
                      <h1>Direct Download Link Expired</h1>
                      <p>This quick-access email link ${reasonText} to protect your commercial license.<br><br>You can sign in to your <strong>User Vault</strong> anytime to download all your purchased fonts permanently without limits.</p>
                      <a href="https://bombastype.com/user/auth?email=${encodeURIComponent(email)}&key=${encodeURIComponent(transactionId)}" class="btn">Open User Vault</a>
                      <div class="note">Order ID: <strong>${transactionId}</strong></div>
                    </div>
                  </body>
                  </html>`,
                  { status: 410, headers: { 'Content-Type': 'text/html; charset=utf-8' } }
                );
              }
              return new Response(
                JSON.stringify({
                  error: isExpired ? "LINK_EXPIRED" : "DOWNLOAD_LIMIT_REACHED",
                  message: `This direct download link ${reasonText}. Please sign in to your User Vault at https://bombastype.com/user/auth for permanent access.`
                }),
                { status: isExpired ? 410 : 403, headers: { 'Content-Type': 'application/json' } }
              );
            }

            const targetUserId = hRow.user_id;
            const buyerRes = await fetch(
              `${supabaseUrl}/rest/v1/fontbuyer?id=eq.${targetUserId}&select=email,full_name,address`,
              { headers: { 'apikey': serviceRoleKey, 'Authorization': `Bearer ${serviceRoleKey}` } }
            );
            const buyerRows = buyerRes.ok ? await buyerRes.json() : [];
            const record = Array.isArray(buyerRows) ? buyerRows[0] : null;

            if (record && record.email?.toLowerCase().trim() === email.toLowerCase().trim()) {
              isAuthorized = true;
              buyerEmail = record.email;
              buyerName = record.full_name || 'N/A';
              buyerAddress = record.address || 'N/A';

              // Catat record untuk increment counter secara atomik bersama license_key setelah ZIP selesai dibuat
              emailHistoryRecordToUpdate = {
                id: hRow.id,
                currentCount: downloadCount,
                metadata: currentMeta
              };
            }
          }
        }
// --- END FIX ---

        if (!isAuthorized) {
          const wantsHtml = (request.headers.get('Accept') || '').includes('text/html') && !authHeader;
          if (wantsHtml) {
            return new Response(
              `<!DOCTYPE html>
              <html>
              <head>
                <meta charset="utf-8">
                <title>Sign In Required — BombasType</title>
                <meta name="viewport" content="width=device-width, initial-scale=1">
                <style>
                  body { font-family: Georgia, serif; background: #fffdf5; color: #2c241a; display: flex; align-items: center; justify-content: center; min-height: 100vh; margin: 0; padding: 24px; box-sizing: border-box; }
                  .card { background: #fdf6e3; border: 1px solid #2c241a; padding: 36px 28px; max-width: 480px; width: 100%; text-align: center; }
                  h1 { font-size: 22px; text-transform: uppercase; letter-spacing: 0.05em; margin: 0 0 12px 0; }
                  p { font-size: 14px; line-height: 1.6; color: #4a3c2c; margin: 0 0 24px 0; }
                  .btn { display: inline-block; background: #2c241a; color: #fdf6e3; padding: 14px 28px; text-decoration: none; font-weight: 700; font-size: 11px; text-transform: uppercase; letter-spacing: 0.12em; }
                </style>
              </head>
              <body>
                <div class="card">
                  <h1>Sign In to Download</h1>
                  <p>We could not verify this direct download link automatically. Please sign in to your <strong>User Vault</strong> with your purchase email and Order ID to access your files permanently.</p>
                  <a href="https://bombastype.com/user/auth${email && transactionId ? `?email=${encodeURIComponent(email)}&key=${encodeURIComponent(transactionId)}` : ''}" class="btn">Open User Vault</a>
                </div>
              </body>
              </html>`,
              { status: 401, headers: { 'Content-Type': 'text/html; charset=utf-8' } }
            );
          }
          return new Response("UNAUTHORIZED_ACCESS", { status: 401 });
        }

        // 2. Ekstrak dan Bersihkan Nama File (AGAR TIDAK REFERENCE ERROR)
        const fontFile = decodeURIComponent(rawFile).split('/').pop();
        const cleanFontName = fontFile.replace(/^\d+-/, ''); 
        let txData = {};
        let targetFont = null;

        try {
          // 1. Strategi Utama: Jika ada transactionId, prioritaskan font_history dari database
          if (transactionId) {
            const txRes = await fetch(
              `${supabaseUrl}/rest/v1/font_history?transaction_id=eq.${encodeURIComponent(transactionId)}&select=id,font_id,tier,usages,download_type,metadata`,
              { headers: { 'apikey': serviceRoleKey, 'Authorization': `Bearer ${serviceRoleKey}` } }
            );
            const txRows = txRes.ok ? await txRes.json() : [];
            if (txRows.length > 0) {
              let matchedTx = txRows[0];
              const fontIds = txRows.map(r => r.font_id).filter(Boolean);
              
              if (fontIds.length > 0) {
                const multiFontRes = await fetch(
                  `${supabaseUrl}/rest/v1/fonts?id=in.(${fontIds.join(',')})&select=id,name,font_files,trial_file_url,metadata`,
                  { headers: { 'apikey': serviceRoleKey, 'Authorization': `Bearer ${serviceRoleKey}` } }
                );
                const multiFonts = multiFontRes.ok ? await multiFontRes.json() : [];
                
                // Cari font yang paling cocok dengan fontFile (mendukung multi-item & multi-style dalam 1 order)
                if (fontFile) {
                  const normReq = fontFile.toLowerCase();
                  const styleMatchedTx = txRows.find(r => {
                    const sFile = r?.metadata?.selected_style_file;
                    if (!sFile) return false;
                    const sBase = decodeURIComponent(String(sFile)).split('/').pop().toLowerCase();
                    return String(sFile).toLowerCase() === normReq || sBase === normReq;
                  });
                  if (styleMatchedTx) {
                    matchedTx = styleMatchedTx;
                    targetFont = multiFonts.find(f => f.id === styleMatchedTx.font_id) || targetFont;
                  }
                  if (!targetFont) {
                    const found = multiFonts.find(f => 
                      (f.font_files && f.font_files.some(ff => ff.toLowerCase().includes(normReq))) ||
                      (f.trial_file_url && f.trial_file_url.toLowerCase().includes(normReq)) ||
                      (f.name && f.name.toLowerCase() === cleanFontName.toLowerCase().replace(/\.[^/.]+$/, ''))
                    );
                    if (found) {
                      targetFont = found;
                      matchedTx =
                        txRows.find(r => r.font_id === found.id && !r.metadata?.is_single_style) ||
                        txRows.find(r => r.font_id === found.id) ||
                        matchedTx;
                    }
                  }
                }
                if (!targetFont && multiFonts.length > 0) {
                  targetFont = multiFonts[0];
                }
              }
              txData = { ...(matchedTx || {}) };
              if (targetFont) txData.actual_name = targetFont.name;
            }
          }

          // 2. Strategi Cadangan: Hanya diizinkan untuk Admin atau Trial (mencegah unduh font lain via nama file)
          if (!targetFont && fontFile && (isAdminUser || (injectedType || '').toLowerCase() === 'trial')) {
            const fontLookupRes = await fetch(
              `${supabaseUrl}/rest/v1/fonts?or=(font_files.cs.{${fontFile}},trial_file_url.ilike.${fontFile},name.ilike.${cleanFontName.replace(/\.[^/.]+$/, '')})&select=id,name,font_files,trial_file_url`,
              { headers: { 'apikey': serviceRoleKey, 'Authorization': `Bearer ${serviceRoleKey}` } }
            );
            const foundFonts = fontLookupRes.ok ? await fontLookupRes.json() : [];
            targetFont = foundFonts?.[0] || null;
            if (targetFont) {
              txData.actual_name = targetFont.name;
              if (transactionId && !txData.id) {
                const txRes = await fetch(
                  `${supabaseUrl}/rest/v1/font_history?transaction_id=eq.${encodeURIComponent(transactionId)}&font_id=eq.${targetFont.id}&select=id,tier,usages,download_type,metadata`,
                  { headers: { 'apikey': serviceRoleKey, 'Authorization': `Bearer ${serviceRoleKey}` } }
                );
                const txRows = txRes.ok ? await txRes.json() : [];
                txData = { ...txData, ...(txRows[0] || {}) };
              }
            }
          }
        } catch (e) { console.log("DB_LOOKUP_ERROR", e.message); }

        // Enforce strict order-to-font ownership for non-admin commercial downloads
        if (!isAdminUser && authorizedFontIds && targetFont && !authorizedFontIds.has(String(targetFont.id))) {
          return new Response(JSON.stringify({
            error: "FORBIDDEN_FONT_ACCESS",
            message: "This font is not part of your verified order."
          }), { status: 403, headers: { 'Content-Type': 'application/json' } });
        }
        if (!isAdminUser && !targetFont) {
          return new Response(JSON.stringify({
            error: "ORDER_FONT_NOT_FOUND",
            message: "Requested font does not match this verified order."
          }), { status: 403, headers: { 'Content-Type': 'application/json' } });
        }

        // 3. TENTUKAN STATUS TRIAL SECARA KETAT & ANTI-TAMPER
        const typeStr = (injectedType || txData.download_type || '').toLowerCase();
        const tierStr = (txData.tier || '').toLowerCase();
        const isTrial = typeStr.includes('trial') || 
                        typeStr.includes('demo') || 
                        tierStr.includes('demo') ||
                        fontFile.toLowerCase().includes('trial') ||
                        fontFile.toLowerCase().includes('demo') ||
                        (targetFont?.trial_file_url && fontFile.toLowerCase() === targetFont.trial_file_url.toLowerCase());

        // Trial gate: unsubscribed emails cannot download/re-download FREE trials until re-subscribed.
        // Commercial PAID licenses are NEVER blocked.
        if (isTrial && buyerEmail && (await isEmailUnsubscribed(buyerEmail, env))) {
          const resubUrl = await buildEmailActionUrl(env.BASE_URL || 'https://bombastype.com', 'resubscribe', buyerEmail, env);
          const acceptHeader = (request.headers.get('Accept') || '').toLowerCase();
          if (acceptHeader.includes('text/html')) {
            return new Response(renderSubscriptionHtmlPage({
              title: 'Subscription Required',
              heading: 'Re-subscribe for Free Trials',
              body: `Free trial downloads and re-downloads require an active mailing list subscription for <strong>${buyerEmail}</strong>. Your paid commercial licenses are never affected.`,
              ctaLabel: 'Re-subscribe & Unlock Trials',
              ctaHref: resubUrl
            }), { status: 403, headers: { 'Content-Type': 'text/html; charset=utf-8' } });
          }
          return new Response(JSON.stringify({
            error: "TRIAL_REQUIRES_SUBSCRIPTION",
            message: "Free trial downloads require an active mailing list subscription. Please re-subscribe to download.",
            resubscribeUrl: resubUrl
          }), { status: 403, headers: { 'Content-Type': 'application/json' } });
        }

        // 4. SELEKSI FILE: PROTEKSI KETAT ANTI-LEAK FULL VERSION PADA TRIAL & SINGLE-STYLE
        const isSingleStyleOrder = !isTrial && Boolean(txData?.metadata?.is_single_style && txData?.metadata?.selected_style_file);
        const selectedStyleLabel = isSingleStyleOrder
          ? (txData?.metadata?.selected_style_label || txData?.metadata?.package_label || 'Single Style')
          : '';
        const driveTrialZipId = isTrial && typeof targetFont?.metadata?.trial_drive_zip_id === 'string'
          ? targetFont.metadata.trial_drive_zip_id.trim()
          : '';
        const hasValidDriveTrialZip = /^[a-zA-Z0-9_-]{20,60}$/.test(driveTrialZipId);

        let fontFilesToFetch = [];
        if (isTrial) {
          // WAJIB & MUTLAK: Trial HANYA boleh mengambil targetFont.metadata.trial_files / targetFont.trial_file_url!
          // DILARANG KERAS mengambil targetFont.font_files dalam kondisi apapun!
          let trialFilesList =
            Array.isArray(targetFont?.metadata?.trial_files) && targetFont.metadata.trial_files.length > 0
              ? targetFont.metadata.trial_files.filter(Boolean)
              : (targetFont?.trial_file_url ? [targetFont.trial_file_url] : []);

          if (trialFilesList.length === 0 && (fontFile.toLowerCase().includes('trial') || fontFile.toLowerCase().includes('demo'))) {
            trialFilesList = [fontFile];
          }

          if (!hasValidDriveTrialZip && trialFilesList.length === 0) {
            return new Response(JSON.stringify({
              error: "TRIAL_FILE_NOT_FOUND",
              message: "Dedicated trial font file is not configured for this typeface. Commercial files are protected."
            }), { status: 404, headers: { 'Content-Type': 'application/json' } });
          }

          fontFilesToFetch = trialFilesList;
        } else if (isSingleStyleOrder) {
          // Pembelian Eceran (Single Style): HANYA kemas 1 file style yang dibeli!
          const reqStyle = String(txData.metadata.selected_style_file);
          const reqStyleBase = decodeURIComponent(reqStyle).split('/').pop().toLowerCase();
          const matchedStyleFile = (targetFont?.font_files || []).find((f) => {
            const fBase = decodeURIComponent(String(f)).split('/').pop().toLowerCase();
            return String(f).toLowerCase() === reqStyle.toLowerCase() || fBase === reqStyleBase;
          });
          fontFilesToFetch = [matchedStyleFile || reqStyle];
        } else {
          // Lisensi Komersial Full Family: Ambil seluruh font_files family
          if (targetFont?.font_files && targetFont.font_files.length > 0) {
            fontFilesToFetch = targetFont.font_files;
          } else if (fontFile) {
            fontFilesToFetch = [fontFile];
          } else {
            return new Response(JSON.stringify({
              error: "FONT_FILES_NOT_FOUND",
              message: "Commercial font files not found for this license."
            }), { status: 404, headers: { 'Content-Type': 'application/json' } });
          }
        }

        // FIXED 3: Naming ZIP Murni - Pertahankan Huruf Besar/Kecil dari Database
        const rawSource = txData.actual_name || cleanFontName.split('.')[0];
        
        const baseName = rawSource
          .replace(/(demo|regular|bold|italic|medium|light|thin|black|extrabold|semibold)/gi, '')
          .trim()
          .replace(/\s+/g, '_')
          .replace(/_+/g, '_')
          .replace(/^_|_$/g, '');

        const styleSuffix = isSingleStyleOrder
          ? '_' + selectedStyleLabel.replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_|_$/g, '')
          : '';
        // Hapus .toLowerCase() agar Case Sensitive (Royal_Grande.zip / Royal_Grande_Regular.zip)
        const zipName = `BT_${baseName}${styleSuffix}${isTrial ? '_Trial' : ''}.zip`;

        // Pre-zipped Trial from Google Drive: stream directly without GAS invocation quota or R2 storage
        if (isTrial && hasValidDriveTrialZip) {
          const primaryDriveUrl = `https://drive.usercontent.google.com/download?id=${encodeURIComponent(driveTrialZipId)}&export=download&confirm=t`;
          const fallbackDriveUrl = `https://drive.google.com/uc?export=download&id=${encodeURIComponent(driveTrialZipId)}&confirm=t`;
          let driveRes = await fetch(primaryDriveUrl, { redirect: 'follow' });
          let driveCT = (driveRes.headers.get('content-type') || '').toLowerCase();
          if (!driveRes.ok || driveCT.includes('text/html')) {
            driveRes = await fetch(fallbackDriveUrl, { redirect: 'follow' });
            driveCT = (driveRes.headers.get('content-type') || '').toLowerCase();
          }
          if (!driveRes.ok || !driveRes.body || driveCT.includes('text/html')) {
            console.error('DRIVE_TRIAL_ZIP_FAILED', { driveTrialZipId, status: driveRes.status, driveCT });
            return new Response(JSON.stringify({
              error: "TRIAL_DRIVE_UNAVAILABLE",
              message: "Trial archive is temporarily unavailable. Please ensure Drive link sharing is set to Anyone with the link."
            }), { status: 502, headers: { 'Content-Type': 'application/json' } });
          }
          const targetMetaRowId = txData?.id || emailHistoryRecordToUpdate?.id;
          if (targetMetaRowId && serviceRoleKey) {
            ctx.waitUntil((async () => {
              try {
                const nextEmailCount = Number((emailHistoryRecordToUpdate?.metadata?.email_download_count ?? txData?.metadata?.email_download_count ?? 0)) + 1;
                const mergedMeta = {
                  ...(txData?.metadata || emailHistoryRecordToUpdate?.metadata || {}),
                  ...(token ? { email_download_count: nextEmailCount } : {}),
                };
                await fetch(`${supabaseUrl}/rest/v1/font_history?id=eq.${encodeURIComponent(targetMetaRowId)}`, {
                  method: 'PATCH',
                  headers: { 'apikey': serviceRoleKey, 'Authorization': `Bearer ${serviceRoleKey}`, 'Content-Type': 'application/json' },
                  body: JSON.stringify({ metadata: mergedMeta })
                });
              } catch (e) { console.error("DRIVE_TRIAL_META_UPDATE_ERR:", e); }
            })());
          }
          const headers = new Headers({
            'Content-Type': 'application/zip',
            'Content-Disposition': `attachment; filename="${zipName}"`,
            'Cache-Control': 'private, no-cache, no-store, must-revalidate, max-age=0',
            'Pragma': 'no-cache',
            'Expires': '0',
            'X-Content-Type-Options': 'nosniff',
          });
          const len = driveRes.headers.get('content-length');
          if (len) headers.set('Content-Length', len);
          return new Response(driveRes.body, { status: 200, headers });
        }
     

       // 3. MASTER TIER MAPPING (Sinkronisasi Frontend InlineLicenseConfigurator.tsx)
        const MASTER_TIER_LABELS = {
          desktop: {
            solo: 'UP TO 1,000 COPIES / UNITS',
            ws3: 'UP TO 10,000 COPIES / UNITS',
            ws10: 'UP TO 50,000 COPIES / UNITS',
            team: 'UP TO 250,000 COPIES / UNITS',
            studio: 'UP TO 1M COPIES / UNITS',
            enterprise: 'UNLIMITED PRINT & MERCH'
          },
          web: {
            small_10k: 'UP TO 10K PAGEVIEWS/MO',
            small_50k: 'UP TO 50K PAGEVIEWS/MO',
            medium_250k: 'UP TO 250K PAGEVIEWS/MO',
            medium_500k: 'UP TO 500K PAGEVIEWS/MO',
            large_2m: 'UP TO 2M PAGEVIEWS/MO',
            enterprise_unlimited: 'UNLIMITED PAGEVIEWS'
          },
          social_web: { small_50k: '50K VIEWS', medium_500k: '500K VIEWS', large_5m: '2M VIEWS', enterprise_unlimited: 'UNLIMITED VIEWS' },
          social: {
            soc_10k: 'UP TO 10K FOLLOWERS',
            soc_50k: 'UP TO 50K FOLLOWERS',
            soc_250k: 'UP TO 250K FOLLOWERS',
            soc_1m: 'UP TO 1M FOLLOWERS',
            soc_5m: 'UP TO 5M FOLLOWERS',
            soc_10m: 'UP TO 10M FOLLOWERS',
            soc_50m: 'UP TO 50M FOLLOWERS',
            soc_unlimited: 'UNLIMITED FOLLOWERS'
          },
          logo_branding: {
            personal: 'PERSONAL / SOLO BRAND',
            solo: '1-10 EMPLOYEES',
            team: '11-50 EMPLOYEES',
            studio: '51-250 EMPLOYEES',
            enterprise: '251+ EMPLOYEES'
          },
          app: {
            app_10k: 'UP TO 10K ACTIVE USERS/MO',
            app_50k: 'UP TO 50K ACTIVE USERS/MO',
            app_250k: 'UP TO 250K ACTIVE USERS/MO',
            app_1m: 'UP TO 1M ACTIVE USERS/MO',
            solo: '1 TITLE',
            team: 'UP TO 10 TITLES',
            studio: 'UP TO 50 TITLES',
            enterprise: 'UNLIMITED ACTIVE USERS'
          },
          server: { solo: 'SINGLE', studio: 'UP TO 50 SERVERS', enterprise: 'UNLIMITED' },
          broadcast: {
            bc_100k: 'UP TO 100K IMPRESSIONS',
            bc_1m: 'UP TO 1M IMPRESSIONS',
            bc_5m: 'UP TO 5M IMPRESSIONS',
            solo: 'REGIONAL',
            studio: 'NATIONAL',
            enterprise: 'WORLDWIDE BROADCAST'
          }
        };

        const rawTier = (txData.tier || 'solo').toLowerCase();
        const primaryUsage = isTrial ? 'trial' : (txData.usages?.[0] || 'desktop');
        
        let displayTier = '';
        if (isTrial) {
          displayTier = 'DEMO - PERSONAL USE ONLY';
        } else if (txData.tier === 'CORPORATE') {
          displayTier = 'CORPORATE - UNLIMITED ALL-IN-ONE';
        } else {
          // Ambil label spesifik dari kamus berdasarkan kategori lisensi utama
          const label = MASTER_TIER_LABELS[primaryUsage]?.[rawTier] || rawTier.toUpperCase();
          displayTier = `${rawTier.toUpperCase()} (${label})`;
        }

        const usages = isTrial ? ['trial'] : (txData.usages && txData.usages.length > 0 ? txData.usages : ['desktop']);

        const TEXT_DB = {
          trial: {
            title: "01. PERSONAL USE ONLY (DEMO)",
            grant: "Permitted exclusively for personal, non-commercial use (e.g. educational assignments, portfolio pieces, or non-profit testing).",
            charSet: "The Demo version is a trial asset and contains a limited glyph set.",
            restrictions: "Commercial utilization, business promotion, or revenue-generating activities are strictly prohibited."
          },
          desktop: "PRINT & MERCH LICENSE: Commercial print production, packaging, posters, stationery, and physical merchandise within the licensed copy/unit volume.",
          web: "WEB LICENSE: Embed font software on websites using @font-face (WOFF/WOFF2) within the licensed monthly pageview tier.",
          social: "SOCIAL MEDIA LICENSE: Use the font in organic and paid social media posts, thumbnails, stories, and video graphics within the licensed follower tier.",
          social_web: "DIGITAL MEDIA (SOCIAL/WEB): Specifically for digital platforms, including website embedding and social media advertising.",
          logo_branding: "LOGO & BRANDING: Utilize the font as a core element of a visual identity system (Logos, Wordmarks).",
          app: "APP / GAME / EBOOK: Embed font software into mobile applications, software, games, or electronic publications.",
          broadcast: "BROADCAST: For motion graphics, television, cinema, streaming, and video advertisements.",
          server: "SERVER: Install on a server to facilitate automated end-user customization (Web-to-Print).",
          corporate: "CORPORATE ALL-IN-ONE: A comprehensive license covering all categories for an entire organization with no limits on seats or impressions."
        };

        // 4. Susun isi LICENSE.txt
        const issueDate = new Date().toLocaleDateString();
        // Provenance watermark verification hash for tracking authenticity
        const watermarkSig = calculateCRC32(new TextEncoder().encode(`${transactionId}-${buyerEmail}-BOMBASTYPE-VAULT`)).toString(16).toUpperCase().padStart(8, '0');
        // Opaque non-reversible Public License Key (Separate from confidential Order ID)
        const licenseKey = `BT-LIC-${calculateCRC32(new TextEncoder().encode(`${transactionId}-${env.FONT_TOKEN_SECRET || 'BOMBASTYPE'}`)).toString(16).toUpperCase().padStart(8, '0')}`;

        let licenseBody = `BOMBASTYPE — OFFICIAL LICENSE CERTIFICATE\n`;
        licenseBody += `========================================================================\n`;
        licenseBody += `ORDER ID       : ${transactionId || 'N/A'}\n`;
        licenseBody += `LICENSE HOLDER : ${buyerEmail}\n`;
        licenseBody += `LICENSEE NAME  : ${buyerName}\n`;
        licenseBody += `ADDRESS        : ${buyerAddress}\n`;
        licenseBody += `ISSUE DATE     : ${issueDate}\n`;
        const DEVICE_TIER_LABELS = {
          dev_1: '1 DEVICE (PC / MAC — INCLUDED)',
          dev_3: 'UP TO 3 DEVICES (PC / MAC)',
          dev_10: 'UP TO 10 DEVICES (PC / MAC)',
          dev_30: 'UP TO 30 DEVICES (PC / MAC)',
          dev_100: 'UP TO 100 DEVICES (PC / MAC)',
          dev_unlimited: 'UNLIMITED DEVICES (PC / MAC)'
        };
        const displayFontName = txData.actual_name || cleanFontName.replace(/\.[^/.]+$/, '').replace(/[-_]/g, ' ');
        licenseBody += `ASSET NAME     : ${displayFontName}\n`;
        licenseBody += `PACKAGE SCOPE  : ${isTrial ? 'Demo / Personal Trial' : (isSingleStyleOrder ? `Single Style (${selectedStyleLabel})` : 'Full Family')}\n`;
        const resolvedDeviceLabel = isTrial
          ? '1 PERSONAL DEVICE (NON-COMMERCIAL)'
          : (txData.tier === 'CORPORATE' || txData.metadata?.is_corporate)
            ? DEVICE_TIER_LABELS.dev_unlimited
            : (DEVICE_TIER_LABELS[txData.metadata?.device_tier] || txData.metadata?.device_label || DEVICE_TIER_LABELS.dev_1);
        licenseBody += `DEVICES        : ${resolvedDeviceLabel}\n`;
        const selectedScalesMap = (txData.metadata?.selected_scales && typeof txData.metadata.selected_scales === 'object') ? txData.metadata.selected_scales : {};
        const tierSummaryParts = isTrial
          ? ['DEMO - PERSONAL USE ONLY']
          : (txData.tier === 'CORPORATE' || txData.metadata?.is_corporate)
            ? ['CORPORATE - UNLIMITED ALL-IN-ONE']
            : usages.map((u) => {
                const sKey = String(selectedScalesMap[u] || rawTier || 'solo').toLowerCase();
                const sLabel = MASTER_TIER_LABELS[u]?.[sKey] || sKey.toUpperCase();
                return `${u.replace('_', ' & ').toUpperCase()}: ${sLabel}`;
              });
        licenseBody += `LICENSE TIERS  : ${tierSummaryParts.join(' | ')}\n`;
        licenseBody += `------------------------------------------------------------------------\n\n`;

        licenseBody += `LICENSED USAGE TERMS:\n\n`;
        usages.forEach((u, i) => {
          if (isTrial) {
            licenseBody += `${i + 1}. ${TEXT_DB.trial.title}:\n`;
            licenseBody += `${TEXT_DB.trial.grant}\n\n`;
            licenseBody += `CHARACTER SET: ${TEXT_DB.trial.charSet}\n\n`;
            licenseBody += `RESTRICTIONS: ${TEXT_DB.trial.restrictions}\n\n`;
          } else {
            // Ambil label tier spesifik per kategori dari metadata.selected_scales (fallback rawTier untuk order lama)
            const scaleKeyForUsage = String(selectedScalesMap[u] || rawTier || 'solo').toLowerCase();
            const specificLabel = MASTER_TIER_LABELS[u]?.[scaleKeyForUsage] || scaleKeyForUsage.toUpperCase();
            const title = `${u.replace('_', ' & ').toUpperCase()} LICENSE: ( ${specificLabel} )`;
            licenseBody += `${i + 1}. ${title}\n`;
            licenseBody += `${TEXT_DB[u] || TEXT_DB.desktop}\n\n`;
          }
        });


        if (!isTrial) {
          licenseBody += `INSTALLATION DEVICES (WORKSTATION SEATS) TERMS:\n`;
          licenseBody += `Device seats strictly cover computers/workstations owned or directly controlled by the single named Licensee (one individual or one legal business entity). Upgrading Device Seats—including Unlimited Devices—does NOT increase, override, or expand the commercial scope or audience/unit caps of your selected Usage License(s) (e.g., a Personal Logo license with Unlimited Devices remains strictly limited to one personal/non-corporate brand, and a 10K Webviews license remains capped at 10,000 monthly pageviews). Font files may never be shared or installed on devices belonging to external clients, partner agencies, or third parties.\n\n`;
        }

        licenseBody += `GENERAL RULES & PROHIBITIONS:\n`;
        licenseBody += `1. One License = One Legal Entity / Brand. This license is non-transferable and belongs strictly to the named Licensee (or client entity entered at checkout). Agencies must purchase a separate license for each client.\n`;
        licenseBody += `2. You may not sell, rent, sublicense, or redistribute the font files to external clients or third parties.\n`;
        licenseBody += `3. SaaS / OEM / POD Restriction: Embedding font files in online design editors, web-to-print tools, Print-on-Demand customizers, or editable templates where end-users generate custom text is strictly prohibited without a Custom OEM/Enterprise License.\n`;
        licenseBody += `4. Trademark Notice: Logo & Branding licenses allow trademarking finished outlined/vectorized logo artwork (never exclusive ownership of the font software itself). Personal Logo is strictly limited to one individual/freelancer brand (non-corporate).\n`;
        licenseBody += `5. The font software remains the sole intellectual property of Bombastype.\n\n`;

        if (isTrial) {
          const trialSlugSource = targetFont?.name || displayFontName || '';
          const trialFontSlug = String(trialSlugSource).toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
          const upgradeUrl = trialFontSlug ? `https://bombastype.com/font/${trialFontSlug}` : `https://bombastype.com/fonts`;
          licenseBody += `UPGRADE TO FULL COMMERCIAL VERSION:\n`;
          licenseBody += `Ready to use ${displayFontName} for client work, logos, websites, or commercial products?\n`;
          licenseBody += `Unlock the complete character set, OpenType features, and flexible commercial licensing\n`;
          licenseBody += `directly on our official website — with direct foundry pricing and active store offers on site:\n`;
          licenseBody += `${upgradeUrl}\n`;
          licenseBody += `Explore full catalog: https://bombastype.com/fonts\n\n`;
        } else {
          licenseBody += `FONT CANVAS ACCESS (CREATOR PERKS):\n`;
          licenseBody += `Your verified commercial license unlocks VIP access to Font Canvas:\n`;
          licenseBody += `• Portal Link : https://canvas.bombastype.com\n`;
          licenseBody += `• Licensee    : ${buyerEmail}\n`;
          licenseBody += `• Order Ref   : ${transactionId || 'N/A'}\n`;
          licenseBody += `PERKS INCLUDED:\n`;
          licenseBody += `- Instant Unlock : All fonts you purchased are automatically unlocked in Canvas.\n`;
          licenseBody += `- Free Extras    : Enjoy free access to all font extras, ornaments & exclusive dingbats catalog-wide.\n`;
          licenseBody += `- Pro Features   : All creator features unlocked (Export, Save, Import & more).\n\n`;
        }

        licenseBody += `FULL DIGITAL RECEIPT:\nhttps://bombastype.com/user/receipt/${transactionId}\n`;

        const licenseData = new TextEncoder().encode(licenseBody.trim());

        // 5. Gabungkan Font + LICENSE.txt ke dalam ZIP
        const zipFiles = await Promise.all(fontFilesToFetch.map(async (fName, index) => {
          // Gunakan fungsi helper fetchFileBuffer agar bisa ambil dari R2 atau Drive
          const fileData = await fetchFileBuffer(fName, env);
          if (!fileData) return null;
          
          // DETEKSI R2: Harus diawali timestamp (10+ angka) diikuti tanda hubung
          const isR2File = /^\d{10,}-/.test(fName);
          const cleanBase = (txData.actual_name || cleanFontName.replace(/\.[^/.]+$/, '') || "Font").replace(/\s+/g, '_');
          let finalFileName = "";

          if (isR2File) {
            finalFileName = fName.replace(/^\d+-/, '');
          } else {
            // JIKA DRIVE ID: Gunakan nama Typeface asli + Indeks
            // Paksa extension .ttf jika tipe generic untuk mendukung Variable Font di OS
            const ext = fileData.contentType?.includes('ttf') ? 'ttf' : 'otf';
            
            finalFileName = fontFilesToFetch.length > 1 
              ? `${cleanBase}_${index + 1}.${ext}` 
              : `${cleanBase}.${ext}`;
          }

          let finalContent = fileData.body;
          if (finalFileName.endsWith('.otf') || finalFileName.endsWith('.ttf')) {
            finalContent = stampFontMetadata(fileData.body, {
              uniqueId: `1.000;BT;${cleanBase};${licenseKey}`,
              licenseDescription: isTrial 
                ? `Evaluation / Demo Font Software. Personal Non-Commercial Use Only. BombasType Foundry.`
                : `Commercial Typeface Software. Build Ref: ${licenseKey}. BombasType Foundry.`,
              trademark: `BombasType is a trademark of BombasType Foundry.`,
              vendorUrl: `https://bombastype.com`,
              licenseUrl: isTrial ? `https://bombastype.com/licenses` : `https://bombastype.com/licenses`
            });
          }

          return { name: finalFileName, content: finalContent };
        }));

        // Gabungkan seluruh font family + LICENSE.txt
        const validFiles = zipFiles.filter(f => f !== null);
        validFiles.push({ name: 'LICENSE.txt', content: licenseData });

        const zipData = createMultiZip(validFiles);

        // Simpan license_key + increment email_download_count dalam 1 PATCH atomik (anti race-condition)
        const targetMetaRowId = txData?.id || emailHistoryRecordToUpdate?.id;
        if (targetMetaRowId && serviceRoleKey) {
          ctx.waitUntil(
            (async () => {
              try {
                const getRow = await fetch(`${supabaseUrl}/rest/v1/font_history?id=eq.${encodeURIComponent(targetMetaRowId)}&select=id,metadata`, {
                  headers: { 'apikey': serviceRoleKey, 'Authorization': `Bearer ${serviceRoleKey}` }
                });
                const rows = getRow.ok ? await getRow.json() : [];
                const existingMeta = (rows?.[0]?.metadata && typeof rows[0].metadata === 'object') ? rows[0].metadata : {};
                const nextMeta = { ...existingMeta };
                let shouldPatch = false;

                if (!existingMeta.license_key || existingMeta.license_key !== licenseKey) {
                  nextMeta.license_key = licenseKey;
                  shouldPatch = true;
                }
                if (emailHistoryRecordToUpdate && String(emailHistoryRecordToUpdate.id) === String(targetMetaRowId)) {
                  const baseCount = typeof existingMeta.email_download_count === 'number'
                    ? existingMeta.email_download_count
                    : emailHistoryRecordToUpdate.currentCount;
                  nextMeta.email_download_count = baseCount + 1;
                  nextMeta.download_count = baseCount + 1;
                  nextMeta.last_downloaded_at = new Date().toISOString();
                  shouldPatch = true;
                }

                if (shouldPatch) {
                  await fetch(`${supabaseUrl}/rest/v1/font_history?id=eq.${encodeURIComponent(targetMetaRowId)}`, {
                    method: 'PATCH',
                    headers: {
                      'apikey': serviceRoleKey,
                      'Authorization': `Bearer ${serviceRoleKey}`,
                      'Content-Type': 'application/json',
                      'Prefer': 'return=minimal'
                    },
                    body: JSON.stringify({ metadata: nextMeta })
                  });
                }
              } catch (err) {
                console.error("[download-zip] Atomic metadata patch failed:", err);
              }
            })()
          );
        }

        const headers = new Headers();
        headers.set('Content-Type', 'application/zip');
        headers.set('Content-Disposition', `attachment; filename="${zipName}"`);
        // EXPOSE HEADERS: Agar frontend bisa membaca nama file asli
        headers.set('Access-Control-Expose-Headers', 'Content-Disposition');
        headers.set('Access-Control-Allow-Origin', '*');
        headers.set('X-License-Owner', buyerEmail);
        headers.set('X-Order-ID', transactionId || 'N/A');
        headers.set('X-License-Status', 'VALID_COMMERCIAL');
        headers.set('Access-Control-Allow-Headers', 'Authorization, apikey, X-Order-ID');
        return new Response(zipData, { headers });
      } catch (e) {
        console.error("DOWNLOAD_ZIP_ERROR:", e);
        return new Response("Download Failed: " + (e?.message || e), { status: 500 });
      }
    }

    // --- 9. API Backdoor Password Reset (DISABLED for Account Takeover Protection) ---
    if (url.pathname === '/api/auth/backdoor-reset' && request.method === 'POST') {
      return new Response(JSON.stringify({
        error: "PASSWORD_RESET_VIA_EMAIL_REQUIRED",
        message: "For account security, password resets must be completed via the Forgot Password flow on the login page."
      }), {
        status: 410,
        headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }
      });
    }

    // --- 9B. SECURE SELF-SERVICE PASSWORD RESET VIA GAS (Max 2/day per email, 0 Supabase SMTP quota) ---
    if (url.pathname === '/api/auth/request-reset' && request.method === 'POST') {
      const jsonHeaders = { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' };
      const clientIp = request.headers.get('CF-Connecting-IP') || 'unknown';
      if (!checkResetRateLimit(`req-reset:${clientIp}`, 6, 3600000)) {
        return new Response(JSON.stringify({
          error: "TOO_MANY_REQUESTS",
          message: "Too many reset requests from this network. Please try again later or email bombastype@gmail.com."
        }), { status: 429, headers: jsonHeaders });
      }

      try {
        const body = await request.json();
        const cleanEmail = (body?.email || '').toString().toLowerCase().trim();
        if (!cleanEmail || !cleanEmail.includes('@')) {
          return new Response(JSON.stringify({ error: "INVALID_EMAIL", message: "Please enter a valid email address." }), { status: 400, headers: jsonHeaders });
        }

        const supabaseUrl = env.SUPABASE_URL || env.VITE_SUPABASE_URL;
        const serviceRoleKey = env.SUPABASE_SERVICE_ROLE_KEY;
        if (!supabaseUrl || !serviceRoleKey) {
          return new Response(JSON.stringify({ error: "SERVER_MISCONFIGURED" }), { status: 500, headers: jsonHeaders });
        }

        const buyerRes = await fetch(
          `${supabaseUrl}/rest/v1/fontbuyer?email=ilike.${encodeURIComponent(cleanEmail)}&select=id,full_name,email`,
          { headers: { 'apikey': serviceRoleKey, 'Authorization': `Bearer ${serviceRoleKey}` } }
        );
        const buyerRows = buyerRes.ok ? await buyerRes.json() : [];
        const buyer = buyerRows?.[0];

        if (!buyer?.id) {
          return new Response(JSON.stringify({
            success: true,
            message: `If an account exists for ${cleanEmail}, a one-time reset code has been sent to your inbox.`
          }), { status: 200, headers: jsonHeaders });
        }

        const userRes = await fetch(`${supabaseUrl}/auth/v1/admin/users/${buyer.id}`, {
          headers: { 'apikey': serviceRoleKey, 'Authorization': `Bearer ${serviceRoleKey}` }
        });
        if (!userRes.ok) {
          return new Response(JSON.stringify({
            success: true,
            message: `If an account exists for ${cleanEmail}, a one-time reset code has been sent to your inbox.`
          }), { status: 200, headers: jsonHeaders });
        }
        const authUser = await userRes.json();
        const existingAppMeta = authUser?.app_metadata || {};
        const rec = existingAppMeta?.recovery || {};

        const now = Date.now();
        const todayUtc = new Date(now).toISOString().slice(0, 10);
        const sameDay = rec.day === todayUtc;
        const dailyCount = sameDay ? Number(rec.daily_count || 0) : 0;

        if (dailyCount >= 2) {
          return new Response(JSON.stringify({
            error: "DAILY_LIMIT_REACHED",
            message: "Daily reset limit (2 per day) reached for this account. Please email bombastype@gmail.com for manual assistance."
          }), { status: 429, headers: jsonHeaders });
        }

        if (rec.last_sent_at && (now - Number(rec.last_sent_at)) < 60000) {
          return new Response(JSON.stringify({
            error: "COOLDOWN",
            message: "Please wait 60 seconds before requesting another reset code."
          }), { status: 429, headers: jsonHeaders });
        }

        const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
        const rnd = new Uint8Array(8);
        crypto.getRandomValues(rnd);
        let raw8 = '';
        for (let i = 0; i < 8; i++) raw8 += alphabet[rnd[i] % alphabet.length];
        const resetCode = `BT-${raw8.slice(0, 4)}-${raw8.slice(4, 8)}`;

        const hashBuf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(resetCode));
        const codeHash = Array.from(new Uint8Array(hashBuf)).map(b => b.toString(16).padStart(2, '0')).join('');
        const expiresAt = now + 30 * 60 * 1000;

        const saveMetaRes = await fetch(`${supabaseUrl}/auth/v1/admin/users/${buyer.id}`, {
          method: 'PUT',
          headers: {
            'apikey': serviceRoleKey,
            'Authorization': `Bearer ${serviceRoleKey}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            app_metadata: {
              ...existingAppMeta,
              recovery: {
                code_hash: codeHash,
                expires_at: expiresAt,
                day: todayUtc,
                daily_count: dailyCount + 1,
                last_sent_at: now
              }
            }
          })
        });

        if (!saveMetaRes.ok) {
          return new Response(JSON.stringify({ error: "RECOVERY_SAVE_FAILED", message: "Unable to initialize password reset. Please try again." }), { status: 500, headers: jsonHeaders });
        }

        const gasUrls = (env.GAS_WEBAPP_URL || "").split(',').map(u => u.trim()).filter(Boolean);
        if (gasUrls.length === 0) {
          return new Response(JSON.stringify({ error: "MAIL_POOL_UNAVAILABLE", message: "Email service unavailable. Please contact bombastype@gmail.com." }), { status: 503, headers: jsonHeaders });
        }

        const resetLink = `https://bombastype.com/user/auth?mode=reset&email=${encodeURIComponent(cleanEmail)}&code=${encodeURIComponent(resetCode)}`;
        const buyerName = buyer.full_name || 'Creator';
        const resetHtml = `<!DOCTYPE html>
<html>
<body style="margin:0;padding:24px;background-color:#f6f1e7;font-family:Georgia,'Times New Roman',serif;color:#2c241a;">
  <table width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;margin:0 auto;background-color:#fffdf9;border:1px solid #d6cbb8;">
    <tr>
      <td style="padding:28px 32px;border-bottom:1px solid #e5dccb;">
        <div style="font-family:sans-serif;font-size:10px;letter-spacing:0.22em;text-transform:uppercase;color:#8c5a2b;margin-bottom:8px;">BOMBASTYPE • ACCOUNT SECURITY</div>
        <h1 style="margin:0;font-size:24px;font-weight:600;color:#2c241a;">Password Reset Request</h1>
      </td>
    </tr>
    <tr>
      <td style="padding:28px 32px;font-size:14px;line-height:1.65;color:#3d3326;">
        <p style="margin:0 0 16px 0;">Hello <strong>${buyerName}</strong>,</p>
        <p style="margin:0 0 20px 0;">Use the one-time recovery code below to set a new password for your BombasType Buyer Account. This code expires in <strong>30 minutes</strong>.</p>
        <div style="background-color:#fdf8ef;border:1px solid #2c241a;padding:18px;text-align:center;margin:0 0 24px 0;">
          <div style="font-family:sans-serif;font-size:10px;letter-spacing:0.18em;color:#8c5a2b;text-transform:uppercase;margin-bottom:6px;">ONE-TIME RESET CODE</div>
          <div style="font-family:monospace;font-size:24px;font-weight:700;letter-spacing:0.15em;color:#2c241a;">${resetCode}</div>
        </div>
        <div style="text-align:center;margin:0 0 24px 0;">
          <a href="${resetLink}" style="display:inline-block;background-color:#2c241a;color:#fffdf9;text-decoration:none;font-family:sans-serif;font-size:11px;font-weight:700;letter-spacing:0.16em;text-transform:uppercase;padding:14px 28px;">RESET MY PASSWORD →</a>
        </div>
        <p style="margin:0;font-size:12px;color:#6b5e4c;">If you did not request this reset, you can safely ignore this email — your password has not been changed. Need help? Email <a href="mailto:bombastype@gmail.com" style="color:#8c5a2b;">bombastype@gmail.com</a>.</p>
      </td>
    </tr>
  </table>
</body>
</html>`;

        const payload = {
          token: "$emogaAm4n_",
          action: "order",
          email: cleanEmail,
          name: buyerName,
          order_id: resetCode,
          subject: "Your BombasType Password Reset Code",
          htmlBody: resetHtml,
          sender_name: "BombasType"
        };

        const prioritizedAccounts = await getSmartPrioritizedGasAccounts(gasUrls, cleanEmail, env);
        let delivered = false;
        for (const acc of prioritizedAccounts) {
          try {
            const gRes = await fetch(acc.url, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(payload),
              redirect: "follow"
            });
            const gText = await gRes.text();
            let gJson = null;
            try { gJson = JSON.parse(gText); } catch (_) {}
            const isFail = (gJson && (gJson.status === "UNAUTHORIZED" || (gJson.status === "ERROR" && !gText.includes("MailApp")))) ||
                           gText === "Unauthorized" ||
                           (gText.startsWith("Error:") && !gText.includes("MailApp"));
            if (!isFail && (gRes.status === 200 || gRes.status === 302 || gJson?.status === "SUCCESS")) {
              delivered = true;
              break;
            }
          } catch (_) {}
        }

        if (!delivered) {
          return new Response(JSON.stringify({
            error: "MAIL_DELIVERY_FAILED",
            message: "Unable to dispatch reset email right now. Please contact bombastype@gmail.com."
          }), { status: 502, headers: jsonHeaders });
        }

        return new Response(JSON.stringify({
          success: true,
          remainingToday: Math.max(0, 2 - (dailyCount + 1)),
          message: `A one-time reset code has been sent to ${cleanEmail}. Check your inbox (and spam folder).`
        }), { status: 200, headers: jsonHeaders });
      } catch (e) {
        console.error("REQUEST_RESET_ERROR:", e);
        return new Response(JSON.stringify({ error: "SERVER_ERROR", message: "Could not process reset request." }), { status: 500, headers: jsonHeaders });
      }
    }

    // --- 9C. CONFIRM PASSWORD RESET USING ONE-TIME CODE ---
    if (url.pathname === '/api/auth/confirm-reset' && request.method === 'POST') {
      const jsonHeaders = { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' };
      const clientIp = request.headers.get('CF-Connecting-IP') || 'unknown';
      if (!checkResetRateLimit(`confirm-reset:${clientIp}`, 10, 900000)) {
        return new Response(JSON.stringify({
          error: "TOO_MANY_ATTEMPTS",
          message: "Too many verification attempts. Please wait 15 minutes."
        }), { status: 429, headers: jsonHeaders });
      }

      try {
        const body = await request.json();
        const cleanEmail = (body?.email || '').toString().toLowerCase().trim();
        const cleanCode = (body?.code || '').toString().toUpperCase().trim();
        const newPassword = (body?.newPassword || '').toString().trim();

        if (!cleanEmail || !cleanCode || newPassword.length < 6) {
          return new Response(JSON.stringify({
            error: "INVALID_INPUT",
            message: "Email, reset code, and a new password (min. 6 characters) are required."
          }), { status: 400, headers: jsonHeaders });
        }

        const supabaseUrl = env.SUPABASE_URL || env.VITE_SUPABASE_URL;
        const serviceRoleKey = env.SUPABASE_SERVICE_ROLE_KEY;

        const buyerRes = await fetch(
          `${supabaseUrl}/rest/v1/fontbuyer?email=ilike.${encodeURIComponent(cleanEmail)}&select=id`,
          { headers: { 'apikey': serviceRoleKey, 'Authorization': `Bearer ${serviceRoleKey}` } }
        );
        const buyerRows = buyerRes.ok ? await buyerRes.json() : [];
        const userId = buyerRows?.[0]?.id;
        if (!userId) {
          return new Response(JSON.stringify({ error: "INVALID_CODE", message: "Invalid or expired reset code." }), { status: 400, headers: jsonHeaders });
        }

        const userRes = await fetch(`${supabaseUrl}/auth/v1/admin/users/${userId}`, {
          headers: { 'apikey': serviceRoleKey, 'Authorization': `Bearer ${serviceRoleKey}` }
        });
        if (!userRes.ok) {
          return new Response(JSON.stringify({ error: "INVALID_CODE", message: "Invalid or expired reset code." }), { status: 400, headers: jsonHeaders });
        }
        const authUser = await userRes.json();
        const existingAppMeta = authUser?.app_metadata || {};
        const rec = existingAppMeta?.recovery || {};

        if (!rec.code_hash || !rec.expires_at || Date.now() > Number(rec.expires_at)) {
          return new Response(JSON.stringify({ error: "EXPIRED_CODE", message: "This reset code has expired. Please request a new one." }), { status: 400, headers: jsonHeaders });
        }

        const hashBuf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(cleanCode));
        const submittedHash = Array.from(new Uint8Array(hashBuf)).map(b => b.toString(16).padStart(2, '0')).join('');

        if (submittedHash !== rec.code_hash) {
          return new Response(JSON.stringify({ error: "INVALID_CODE", message: "Reset code does not match. Please check and try again." }), { status: 400, headers: jsonHeaders });
        }

        const updateRes = await fetch(`${supabaseUrl}/auth/v1/admin/users/${userId}`, {
          method: 'PUT',
          headers: {
            'apikey': serviceRoleKey,
            'Authorization': `Bearer ${serviceRoleKey}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            password: newPassword,
            app_metadata: {
              ...existingAppMeta,
              recovery: {
                day: rec.day || null,
                daily_count: rec.daily_count || 0,
                last_sent_at: rec.last_sent_at || null,
                code_hash: null,
                expires_at: null
              }
            }
          })
        });

        if (!updateRes.ok) {
          return new Response(JSON.stringify({ error: "UPDATE_FAILED", message: "Could not update password. Please try again." }), { status: 500, headers: jsonHeaders });
        }

        return new Response(JSON.stringify({ success: true, message: "Password updated successfully." }), { status: 200, headers: jsonHeaders });
      } catch (e) {
        console.error("CONFIRM_RESET_ERROR:", e);
        return new Response(JSON.stringify({ error: "SERVER_ERROR", message: "Could not confirm password reset." }), { status: 500, headers: jsonHeaders });
      }
    }

    // --- 9D. ADMIN AUDIENCE: GENERATE ONE-TIME RECOVERY CODE FOR A BUYER ---
    if (url.pathname === '/api/admin/generate-recovery-code' && request.method === 'POST') {
      const jsonHeaders = { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' };
      try {
        const user = await getSupabaseUser(request.headers.get('Authorization'), env);
        if (!user || !(await isUserAdmin(user.id, env))) {
          return new Response(JSON.stringify({ error: "UNAUTHORIZED", message: "Admin access required." }), { status: 403, headers: jsonHeaders });
        }

        const body = await request.json();
        const cleanEmail = (body?.email || '').toString().toLowerCase().trim();
        if (!cleanEmail) {
          return new Response(JSON.stringify({ error: "EMAIL_REQUIRED", message: "Buyer email is required." }), { status: 400, headers: jsonHeaders });
        }

        const supabaseUrl = env.SUPABASE_URL || env.VITE_SUPABASE_URL;
        const serviceRoleKey = env.SUPABASE_SERVICE_ROLE_KEY;

        const buyerRes = await fetch(
          `${supabaseUrl}/rest/v1/fontbuyer?email=ilike.${encodeURIComponent(cleanEmail)}&select=id,email`,
          { headers: { 'apikey': serviceRoleKey, 'Authorization': `Bearer ${serviceRoleKey}` } }
        );
        const buyerRows = buyerRes.ok ? await buyerRes.json() : [];
        const userId = buyerRows?.[0]?.id;

        if (!userId) {
          return new Response(JSON.stringify({
            error: "NO_BUYER_ACCOUNT",
            message: "This contact does not have a buyer account yet (e.g. newsletter subscriber only)."
          }), { status: 404, headers: jsonHeaders });
        }

        const userRes = await fetch(`${supabaseUrl}/auth/v1/admin/users/${userId}`, {
          headers: { 'apikey': serviceRoleKey, 'Authorization': `Bearer ${serviceRoleKey}` }
        });
        const authUser = userRes.ok ? await userRes.json() : {};
        const existingAppMeta = authUser?.app_metadata || {};
        const existingRec = existingAppMeta?.recovery || {};

        const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
        const rnd = new Uint8Array(6);
        crypto.getRandomValues(rnd);
        let raw6 = '';
        for (let i = 0; i < 6; i++) raw6 += alphabet[rnd[i] % alphabet.length];
        const recoveryCode = `BT-ADM-${raw6}`;

        const hashBuf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(recoveryCode));
        const codeHash = Array.from(new Uint8Array(hashBuf)).map(b => b.toString(16).padStart(2, '0')).join('');
        const expiresAt = Date.now() + 24 * 60 * 60 * 1000;

        const saveRes = await fetch(`${supabaseUrl}/auth/v1/admin/users/${userId}`, {
          method: 'PUT',
          headers: {
            'apikey': serviceRoleKey,
            'Authorization': `Bearer ${serviceRoleKey}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            app_metadata: {
              ...existingAppMeta,
              recovery: {
                ...existingRec,
                code_hash: codeHash,
                expires_at: expiresAt
              }
            }
          })
        });

        if (!saveRes.ok) {
          return new Response(JSON.stringify({ error: "SAVE_FAILED", message: "Failed to store recovery code." }), { status: 500, headers: jsonHeaders });
        }

        const resetUrl = `https://bombastype.com/user/auth?mode=reset&email=${encodeURIComponent(cleanEmail)}&code=${encodeURIComponent(recoveryCode)}`;
        return new Response(JSON.stringify({
          success: true,
          email: cleanEmail,
          code: recoveryCode,
          resetUrl,
          expiresAt
        }), { status: 200, headers: jsonHeaders });
      } catch (e) {
        console.error("ADMIN_RECOVERY_CODE_ERROR:", e);
        return new Response(JSON.stringify({ error: "SERVER_ERROR", message: "Could not generate recovery code." }), { status: 500, headers: jsonHeaders });
      }
    }
    if (false && url.pathname === '/api/auth/backdoor-reset-legacy') {
      const clientIp = request.headers.get('CF-Connecting-IP') || 'unknown';
      if (!checkResetRateLimit(clientIp, 5, 900000)) {
        return new Response(JSON.stringify({ error: "TOO_MANY_REQUESTS", message: "Too many reset attempts from this IP. Please try again after 15 minutes." }), {
          status: 429,
          headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }
        });
      }

      console.log("BACKDOOR_RESET_REQUEST_RECEIVED"); // Tambahkan log di dashboard Cloudflare
      try {
        const { email, transactionId } = await request.json();
        if (!email || !transactionId || typeof email !== 'string' || typeof transactionId !== 'string' || transactionId.length < 6) {
          return new Response(JSON.stringify({ error: "INVALID_PARAMETERS" }), {
            status: 400,
            headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }
          });
        }
        const supabaseUrl = env.SUPABASE_URL || env.VITE_SUPABASE_URL;
        const serviceRoleKey = env.SUPABASE_SERVICE_ROLE_KEY; 

        // CEK 1: Apakah kunci admin ada?
        if (!serviceRoleKey) {
          return new Response(JSON.stringify({ error: "SERVICE_KEY_MISSING" }), { 
            status: 500, 
            headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' } 
          });
        }

        // 1. Cari User ID berdasarkan Email (Case-Insensitive menggunakan ilike)
        const buyerRes = await fetch(
          `${supabaseUrl}/rest/v1/fontbuyer?email=ilike.${encodeURIComponent(email)}&select=id`,
          { headers: { 'apikey': serviceRoleKey, 'Authorization': `Bearer ${serviceRoleKey}` } }
        );
        const buyerData = await buyerRes.json();
        const foundUserId = buyerData?.[0]?.id;

        if (!foundUserId) {
          return new Response(JSON.stringify({ error: "INVALID_ORDER_OR_EMAIL" }), { 
            status: 403,
            headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }
          });
        }

        // 2. Verifikasi apakah Transaction ID yang diinput ada di sejarah transaksi User tersebut
        const checkRes = await fetch(
          `${supabaseUrl}/rest/v1/font_history?user_id=eq.${foundUserId}&transaction_id=eq.${encodeURIComponent(transactionId)}&select=user_id`,
          { headers: { 'apikey': serviceRoleKey, 'Authorization': `Bearer ${serviceRoleKey}` } }
        );
        const checkData = await checkRes.json();

        if (!checkData || checkData.length === 0) {
          return new Response(JSON.stringify({ error: "TRANSACTION_ID_NOT_FOUND" }), { 
            status: 403,
            headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }
          });
        }

        const userId = foundUserId;

        // CEK 3: Update Password via Admin API
        const resetRes = await fetch(`${supabaseUrl}/auth/v1/admin/users/${userId}`, {
          method: 'PUT',
          headers: { 
            'apikey': serviceRoleKey, 
            'Authorization': `Bearer ${serviceRoleKey}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({ password: transactionId })
        });

        if (resetRes.ok) {
          return new Response(JSON.stringify({ success: true }), { 
            headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' } 
          });
        }
        
        return new Response(JSON.stringify({ error: "AUTH_ADMIN_API_FAILED" }), { 
          status: 500,
          headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }
        });
      } catch (e) { 
        return new Response(JSON.stringify({ error: e.message }), { 
          status: 500,
          headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }
        }); 
      }
    }

    // --- 8. Serve Frontend (SPA Handler With Edge Cache Shield & Prerender SEO Injection) ---
    try {
      let response = await env.ASSETS.fetch(request);
      if (response.status === 404 && !url.pathname.startsWith('/api/')) {
        const indexUrl = new URL('/index.html', request.url);
        response = await env.ASSETS.fetch(new Request(indexUrl));
      }

      const contentType = response.headers.get('content-type') || '';
      if (contentType.includes('text/html') || url.pathname === '/' || !url.pathname.includes('.')) {
        // --- 8.1. Edge Dynamic Meta Injection for /font/:slug (Eliminates SPA indexing delay for Googlebot) ---
        if (url.pathname.startsWith('/font/')) {
          const fontSlug = url.pathname.slice(6).split('/')[0].trim();
          if (fontSlug && env.VITE_SUPABASE_URL && env.VITE_SUPABASE_ANON_KEY) {
            try {
              const cleanName = decodeURIComponent(fontSlug).replace(/-/g, ' ');
              const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(fontSlug);
              const filterQuery = isUuid ? `id=eq.${fontSlug}` : `name=ilike.${encodeURIComponent(cleanName)}`;
              
              const fontRes = await fetch(`${env.VITE_SUPABASE_URL}/rest/v1/fonts?${filterQuery}&select=id,name,description,preview_images,price,metadata&limit=1`, {
                headers: {
                  'apikey': env.VITE_SUPABASE_ANON_KEY,
                  'Authorization': `Bearer ${env.VITE_SUPABASE_ANON_KEY}`
                }
              });

              let font = null;
              if (fontRes.ok) {
                const fontDataList = await fontRes.json();
                if (Array.isArray(fontDataList) && fontDataList.length > 0) {
                  font = fontDataList[0];
                }
              }

              // Fallback normalized slug lookup for font names containing hyphens, punctuation, or ampersands
              if (!font && !isUuid) {
                const listRes = await fetch(`${env.VITE_SUPABASE_URL}/rest/v1/fonts?select=id,name`, {
                  headers: {
                    'apikey': env.VITE_SUPABASE_ANON_KEY,
                    'Authorization': `Bearer ${env.VITE_SUPABASE_ANON_KEY}`
                  }
                });
                if (listRes.ok) {
                  const allFonts = await listRes.json();
                  const targetSlug = fontSlug.toLowerCase();
                  const matched = Array.isArray(allFonts)
                    ? allFonts.find(f => f.name && f.name.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') === targetSlug)
                    : null;
                  if (matched) {
                    const detailRes = await fetch(`${env.VITE_SUPABASE_URL}/rest/v1/fonts?id=eq.${matched.id}&select=id,name,description,preview_images,price,metadata&limit=1`, {
                      headers: {
                        'apikey': env.VITE_SUPABASE_ANON_KEY,
                        'Authorization': `Bearer ${env.VITE_SUPABASE_ANON_KEY}`
                      }
                    });
                    if (detailRes.ok) {
                      const dList = await detailRes.json();
                      if (Array.isArray(dList) && dList.length > 0) font = dList[0];
                    }
                  }
                }
              }

              if (font) {
                  // 301 Permanent Redirect if accessed via raw UUID instead of clean SEO slug
                  if (isUuid && font.name) {
                    const properSlug = font.name.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
                    if (properSlug && properSlug !== fontSlug) {
                      return new Response(null, {
                        status: 301,
                        headers: {
                          'Location': `${url.origin}/font/${properSlug}${url.search}`,
                          'Cache-Control': 'public, max-age=86400, s-maxage=604800'
                        }
                      });
                    }
                  }

                  let html = await response.text();

                  const seoTagline = typeof font.metadata?.seo_tagline === 'string' ? font.metadata.seo_tagline.trim() : '';
                  const fontTitle = seoTagline
                    ? `${font.name} — ${seoTagline} | Bombastype`
                    : `${font.name} Font Family — Official Commercial Typeface | Bombastype`;
                  const fallbackDesc = seoTagline
                    ? `${font.name}: ${seoTagline}. Vintage display typeface by Amir Subqi Setiaji & Bangkit Tri Setiadi with precision OpenType features.`
                    : `${font.name} font family by Amir Subqi Setiaji & Bangkit Tri Setiadi. High-character vintage display typeface with precision OpenType features.`;
                  const fontDesc = (font.description || fallbackDesc).slice(0, 280);
                  const fontCanonical = `${url.origin}/font/${fontSlug}`;
                  const primaryImg = Array.isArray(font.preview_images) && font.preview_images[0] 
                    ? (font.preview_images[0].startsWith('http') ? font.preview_images[0] : `${url.origin}/api/images/${font.preview_images[0]}`)
                    : `${url.origin}/LogoBombastype.png`;

                  // Replace Title, Description, Canonical & strip default OG/Twitter tags to prevent duplicates
                  html = html.replace(/<title>.*?<\/title>/i, `<title>${fontTitle}</title>`);
                  html = html.replace(/<meta name="description" content=".*?" \/>/i, `<meta name="description" content="${fontDesc.replace(/"/g, '&quot;')}" />`);
                  html = html.replace(/<link rel="canonical" href=".*?" \/>/i, `<link rel="canonical" href="${fontCanonical}" />`);
                  html = html.replace(/<meta property="og:[^"]+" content=".*?" \/>\s*/gi, '');
                  html = html.replace(/<meta name="twitter:[^"]+" content=".*?" \/>\s*/gi, '');

                  const edgeProductSchema = JSON.stringify({
                    "@context": "https://schema.org",
                    "@type": "Product",
                    "name": `${font.name} Typeface`,
                    "description": fontDesc,
                    "image": primaryImg,
                    "brand": { "@type": "Brand", "name": "Bombastype" },
                    "offers": {
                      "@type": "Offer",
                      "price": font.price || 25,
                      "priceCurrency": "USD",
                      "availability": "https://schema.org/InStock",
                      "url": fontCanonical
                    }
                  });

                  // Inject Rich OpenGraph, Twitter Cards & Edge Product JSON-LD into Head
                  const openGraphTags = `
    <!-- Edge SEO Injected Tags for ${font.name} -->
    <meta property="og:type" content="product" />
    <meta property="og:site_name" content="Bombastype Type Foundry" />
    <meta property="og:title" content="${fontTitle.replace(/"/g, '&quot;')}" />
    <meta property="og:description" content="${fontDesc.replace(/"/g, '&quot;')}" />
    <meta property="og:url" content="${fontCanonical}" />
    <meta property="og:image" content="${primaryImg}" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${fontTitle.replace(/"/g, '&quot;')}" />
    <meta name="twitter:description" content="${fontDesc.replace(/"/g, '&quot;')}" />
    <meta name="twitter:image" content="${primaryImg}" />
    <script type="application/ld+json" id="edge-font-product-jsonld">${edgeProductSchema}</script>
  </head>`;
                  html = html.replace('</head>', openGraphTags);

                  const injectedHeaders = new Headers(response.headers);
                  injectedHeaders.set('Content-Type', 'text/html; charset=utf-8');
                  injectedHeaders.set('Cache-Control', 'public, max-age=60, s-maxage=3600, stale-while-revalidate=86400');
                  injectedHeaders.set('X-Edge-Prerender-SEO', 'Injected');

                  return new Response(html, {
                    status: 200,
                    headers: injectedHeaders
                  });
              }
            } catch (err) {
              // Fallback gracefully to default SPA HTML if database lookup fails
            }
          }
        }

        // Edge Dynamic Meta Injection for /blog/:slug (Instant SEO & AI Overview Crawlability)
        if (url.pathname.startsWith('/blog/')) {
          const blogSlug = url.pathname.slice(6).split('/')[0].trim().toLowerCase();
          const blogPost = BLOG_SEO_META.find(p => p.slug === blogSlug);
          if (blogPost) {
            let html = await response.text();
            const postUrl = `${url.origin}/blog/${blogPost.slug}`;
            const esc = (s) => String(s || '').replace(/"/g, '&quot;');
            html = html.replace(/<title>.*?<\/title>/i, `<title>${esc(blogPost.title)}</title>`);
            html = html.replace(/<meta name="description" content=".*?" \/>/i, `<meta name="description" content="${esc(blogPost.description)}" />`);
            html = html.replace(/<link rel="canonical" href=".*?" \/>/i, `<link rel="canonical" href="${postUrl}" />`);
            html = html.replace(/<meta property="og:[^"]+" content=".*?" \/>\s*/gi, '');
            html = html.replace(/<meta name="twitter:[^"]+" content=".*?" \/>\s*/gi, '');
            const blogSchema = JSON.stringify({
              "@context": "https://schema.org",
              "@graph": [
                {
                  "@type": "BlogPosting",
                  "headline": blogPost.headline,
                  "description": blogPost.description,
                  "image": `${url.origin}/blog-covers/${blogPost.slug}.jpg`,
                  "datePublished": blogPost.publishedAt,
                  "dateModified": blogPost.updatedAt,
                  "author": { "@type": "Organization", "name": "Bombastype Foundry", "url": url.origin },
                  "publisher": { "@type": "Organization", "name": "Bombastype Foundry", "url": url.origin },
                  "mainEntityOfPage": postUrl
                },
                {
                  "@type": "BreadcrumbList",
                  "itemListElement": [
                    { "@type": "ListItem", "position": 1, "name": "Home", "item": `${url.origin}/` },
                    { "@type": "ListItem", "position": 2, "name": "Blog", "item": `${url.origin}/blog` },
                    { "@type": "ListItem", "position": 3, "name": blogPost.headline, "item": postUrl }
                  ]
                }
              ]
            });
            html = html.replace('</head>', `
    <meta property="og:type" content="article" />
    <meta property="og:site_name" content="Bombastype Foundry" />
    <meta property="og:title" content="${esc(blogPost.title)}" />
    <meta property="og:description" content="${esc(blogPost.description)}" />
    <meta property="og:url" content="${postUrl}" />
    <meta property="og:image" content="${url.origin}/blog-covers/${blogPost.slug}.jpg" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${esc(blogPost.title)}" />
    <meta name="twitter:description" content="${esc(blogPost.description)}" />
    <meta name="twitter:image" content="${url.origin}/blog-covers/${blogPost.slug}.jpg" />
    <script type="application/ld+json" id="edge-blog-jsonld">${blogSchema}</script>
  </head>`);
            const injectedHeaders = new Headers(response.headers);
            injectedHeaders.set('Content-Type', 'text/html; charset=utf-8');
            injectedHeaders.set('Cache-Control', 'public, max-age=300, s-maxage=3600, stale-while-revalidate=86400');
            injectedHeaders.set('X-Edge-Prerender-SEO', 'Injected-Blog');
            return new Response(html, { status: 200, headers: injectedHeaders });
          }
        }

        // Layer 2: Edge CDN Cache Shield + Self-Referencing Canonical & Unique Meta Tags for Public Non-Font Routes
        const publicMetaMap = {
          '/blog': {
            title: 'Blog — Vintage Typography Guides & Tutorials | Bombastype',
            desc: 'Victorian layered font guides, sign-painting stacking tutorials, retro athletic scripts, and heritage packaging tips built around Bombastype typefaces.'
          },
          '/fonts': {
            title: 'Font Catalog — Vintage, Victorian & Layered Display Fonts | Bombastype',
            desc: 'Explore the Bombastype font catalog. High-character vintage serif, Victorian layered, and script typefaces by Amir Subqi Setiaji & Bangkit Tri Setiadi.'
          },
          '/canvas': {
            title: 'Canvas Studio — Browser Specimen & Poster Maker | Bombastype',
            desc: 'Design vintage posters, label mockups, and typographic specimens directly in your browser using Bombastype typefaces.'
          },
          '/sale': {
            title: 'Special Offers & Vintage Typeface Deals | Bombastype',
            desc: 'Limited-time discounts on Bombastype commercial font families for branding, packaging, labels, and editorial design.'
          },
          '/insights': {
            title: 'Insights — Type History & Typography Notes | Bombastype',
            desc: 'Stories, design notes, and heritage typography craft from Bombastype Type Foundry.'
          },
          '/about': {
            title: 'About Bombastype | Independent Digital Type Foundry',
            desc: 'Independent digital type foundry established by type designers Amir Subqi Setiaji & Bangkit Tri Setiadi.'
          },
          '/license': {
            title: 'Commercial Font Licensing & EULA | Bombastype',
            desc: 'Clear commercial licensing options for Desktop, Logo & Branding, Web & Social, App, Broadcast, Server, and Corporate Full Suite.'
          },
          '/faq': {
            title: 'Frequently Asked Questions | Bombastype',
            desc: 'Answers about free personal trials, commercial licensing, layered font usage, OpenType features, and instant downloads.'
          },
          '/affiliate': {
            title: 'Creator Affiliate Program | Bombastype',
            desc: 'Partner with Bombastype Type Foundry and earn commissions sharing vintage and display typefaces with your audience.'
          },
          '/contact': {
            title: 'Contact & Custom Type Inquiries | Bombastype',
            desc: 'Get in touch with Bombastype for licensing support, enterprise quotes, or custom typeface commissions.'
          },
          '/policy': {
            title: 'Privacy Policy & Terms | Bombastype',
            desc: 'Privacy policy, refund terms, and data handling practices for Bombastype Type Foundry.'
          }
        };
        if (publicMetaMap[url.pathname]) {
          let html = await response.text();
          const pageCanonical = `${url.origin}${url.pathname}`;
          const { title: pTitle, desc: pDesc } = publicMetaMap[url.pathname];
          const safeDesc = pDesc.replace(/"/g, '&quot;');
          const safeTitle = pTitle.replace(/"/g, '&quot;');
          html = html.replace(/<title>.*?<\/title>/i, `<title>${pTitle}</title>`);
          html = html.replace(/<meta name="description" content=".*?" \/>/i, `<meta name="description" content="${safeDesc}" />`);
          html = html.replace(/<link rel="canonical" href=".*?" \/>/i, `<link rel="canonical" href="${pageCanonical}" />`);
          html = html.replace(/<meta property="og:title" content=".*?" \/>/i, `<meta property="og:title" content="${safeTitle}" />`);
          html = html.replace(/<meta property="og:description" content=".*?" \/>/i, `<meta property="og:description" content="${safeDesc}" />`);
          html = html.replace(/<meta property="og:url" content=".*?" \/>/i, `<meta property="og:url" content="${pageCanonical}" />`);
          html = html.replace(/<meta name="twitter:title" content=".*?" \/>/i, `<meta name="twitter:title" content="${safeTitle}" />`);
          html = html.replace(/<meta name="twitter:description" content=".*?" \/>/i, `<meta name="twitter:description" content="${safeDesc}" />`);
          const newHeaders = new Headers(response.headers);
          newHeaders.set('Content-Type', 'text/html; charset=utf-8');
          newHeaders.set('Cache-Control', 'public, max-age=60, s-maxage=3600, stale-while-revalidate=86400');
          newHeaders.set('X-Edge-Cache-Shield', 'Active');
          return new Response(html, { status: 200, headers: newHeaders });
        }

        const newHeaders = new Headers(response.headers);
        newHeaders.set('Cache-Control', 'public, max-age=60, s-maxage=3600, stale-while-revalidate=86400');
        newHeaders.set('X-Edge-Cache-Shield', 'Active');
        return new Response(response.body, {
          status: response.status,
          statusText: response.statusText,
          headers: newHeaders
        });
      }

      return response;
    } catch (e) { return new Response(`System Error: ${e.message}`, { status: 500 }); }
  },

  // --- DAILY CRON: AUTO-DISPATCH EVENT PROMO EMAILS (Launch Day + H-3 Before End) ---
  async scheduled(_event, env, ctx) {
    ctx.waitUntil((async () => {
      try {
        const supabaseUrl = env.SUPABASE_URL || env.VITE_SUPABASE_URL;
        const serviceRoleKey = env.SUPABASE_SERVICE_ROLE_KEY;
        const gasUrls = (env.GAS_WEBAPP_URL || '').split(',').map(u => u.trim()).filter(Boolean);
        if (!supabaseUrl || !serviceRoleKey || gasUrls.length === 0) return;

        const DAY_MS = 86400000;
        const makeUtc = (y, m1, d, endOfDay = false) =>
          endOfDay ? new Date(Date.UTC(y, m1 - 1, d, 23, 59, 59, 999)) : new Date(Date.UTC(y, m1 - 1, d, 0, 0, 0, 0));
        const addUtcDays = (dt, days, endOfDay = false) =>
          makeUtc(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate() + days, endOfDay);
        const getBlackFriday = (y) => {
          const nov1 = new Date(Date.UTC(y, 10, 1));
          const dow = nov1.getUTCDay();
          const firstThu = (4 - dow + 7) % 7;
          return makeUtc(y, 11, 1 + firstThu + 21 + 1);
        };
        const findHijri = (y, hm, hd) => {
          try {
            const fmt = new Intl.DateTimeFormat('en-u-ca-islamic-umalqura', { month: 'numeric', day: 'numeric', timeZone: 'UTC' });
            let d = makeUtc(y, 1, 1);
            while (d.getUTCFullYear() === y) {
              const parts = fmt.formatToParts(d);
              const m = Number(parts.find(p => p.type === 'month')?.value || 0);
              const day = Number(parts.find(p => p.type === 'day')?.value || 0);
              if (m === hm && day === hd) return d;
              d = addUtcDays(d, 1);
            }
          } catch (_) {}
          return null;
        };
        const genYear = (y) => {
          const ev = [
            { id: `new-year-${y}`, name: 'New Year Foundry Sale', start: makeUtc(y - 1, 12, 29), end: makeUtc(y, 1, 5, true), discountPercent: 20, codeSuffix: 'NEWYEAR20' },
            { id: `valentine-${y}`, name: "Valentine's Design Sale", start: makeUtc(y, 2, 12), end: makeUtc(y, 2, 16, true), discountPercent: 20, codeSuffix: 'LOVE20' },
            { id: `st-patrick-${y}`, name: "St. Patrick's Day Sale", start: makeUtc(y, 3, 15), end: makeUtc(y, 3, 18, true), discountPercent: 20, codeSuffix: 'LUCKY20' },
            { id: `earth-day-${y}`, name: 'Earth Day Creative Sale', start: makeUtc(y, 4, 20), end: makeUtc(y, 4, 24, true), discountPercent: 20, codeSuffix: 'EARTH20' },
            { id: `mid-year-${y}`, name: 'Mid-Year Foundry Sale', start: makeUtc(y, 6, 15), end: makeUtc(y, 6, 24, true), discountPercent: 20, codeSuffix: 'MIDYEAR20' },
            { id: `back-to-studio-${y}`, name: 'Back to Studio Sale', start: makeUtc(y, 8, 25), end: makeUtc(y, 9, 3, true), discountPercent: 20, codeSuffix: 'STUDIO20' },
            { id: `halloween-${y}`, name: 'Halloween Type Event', start: makeUtc(y, 10, 25), end: makeUtc(y, 11, 1, true), discountPercent: 20, codeSuffix: 'SPOOKY20' },
          ];
          const ram = findHijri(y, 9, 1);
          if (ram) ev.push({ id: `ramadan-${y}`, name: 'Ramadan Creative Sale', start: ram, end: addUtcDays(ram, 9, true), discountPercent: 20, codeSuffix: 'RAMADAN20' });
          const eid = findHijri(y, 10, 1);
          if (eid) ev.push({ id: `eid-${y}`, name: 'Eid al-Fitr Celebration Sale', start: addUtcDays(eid, -2), end: addUtcDays(eid, 4, true), discountPercent: 25, codeSuffix: 'EID25' });
          const bf = getBlackFriday(y);
          ev.push({ id: `black-friday-${y}`, name: 'Black Friday & Cyber Monday Sale', start: addUtcDays(bf, -1), end: addUtcDays(bf, 4, true), discountPercent: 25, codeSuffix: 'BFCM25' });
          ev.push({ id: `christmas-${y}`, name: 'Christmas & Year-End Sale', start: makeUtc(y, 12, 20), end: makeUtc(y, 12, 31, true), discountPercent: 25, codeSuffix: 'XMAS25' });
          return ev;
        };

        const now = new Date();
        const todayStart = makeUtc(now.getUTCFullYear(), now.getUTCMonth() + 1, now.getUTCDate());
        const y = now.getUTCFullYear();
        const rawEvents = [...genYear(y - 1), ...genYear(y), ...genYear(y + 1)].sort((a, b) => a.start.getTime() - b.start.getTime());

        const clusters = [];
        for (const ev of rawEvents) {
          const last = clusters[clusters.length - 1];
          if (last && (ev.start.getTime() - last.end.getTime()) <= 3 * DAY_MS) {
            if (ev.end.getTime() > last.end.getTime()) last.end = ev.end;
            if (ev.discountPercent >= last.discountPercent) {
              last.discountPercent = ev.discountPercent;
              last.codeSuffix = ev.codeSuffix;
            }
            last.id = `${last.id}+${ev.id}`;
          } else {
            clusters.push({ ...ev });
          }
        }

        const active = clusters.find(c => todayStart.getTime() >= c.start.getTime() && todayStart.getTime() <= c.end.getTime());
        const saveCronStatus = async (statusObj) => {
          try {
            await fetch(`${supabaseUrl}/rest/v1/site_settings`, {
              method: 'POST',
              headers: {
                'apikey': serviceRoleKey,
                'Authorization': `Bearer ${serviceRoleKey}`,
                'Content-Type': 'application/json',
                'Prefer': 'resolution=merge-duplicates'
              },
              body: JSON.stringify({
                key: 'promo_auto_cron_status',
                value: statusObj,
                updated_at: new Date().toISOString()
              })
            });
          } catch (_) {}
        };
        if (!active) {
          await saveCronStatus({ checkedAt: new Date().toISOString(), status: 'idle_no_active_event' });
          return;
        }

        const daysSinceStart = Math.floor((todayStart.getTime() - active.start.getTime()) / DAY_MS);
        const endDayStart = makeUtc(active.end.getUTCFullYear(), active.end.getUTCMonth() + 1, active.end.getUTCDate());
        const daysLeft = Math.round((endDayStart.getTime() - todayStart.getTime()) / DAY_MS);
        const totalSpanDays = Math.round((endDayStart.getTime() - active.start.getTime()) / DAY_MS) + 1;
        const h3Date = addUtcDays(endDayStart, -3).toISOString().slice(0, 10);

        let phase = null;
        if (daysSinceStart === 0) phase = 'launch';
        else if (daysLeft === 3 && totalSpanDays >= 5) phase = 'h3';
        if (!phase) {
          await saveCronStatus({
            checkedAt: new Date().toISOString(),
            status: 'waiting_trigger',
            activeId: active.id,
            activeName: active.name,
            code: `BT${active.codeSuffix}`,
            daysLeft,
            nextH3Date: h3Date
          });
          return;
        }

        const logKey = `${active.id}:${phase}`;
        let dispatchLog = {};
        const logRes = await fetch(`${supabaseUrl}/rest/v1/site_settings?key=eq.promo_auto_dispatch_log&select=value`, {
          headers: { 'apikey': serviceRoleKey, 'Authorization': `Bearer ${serviceRoleKey}` }
        });
        if (logRes.ok) {
          const rows = await logRes.json();
          if (rows?.[0]?.value) {
            dispatchLog = typeof rows[0].value === 'string' ? JSON.parse(rows[0].value) : rows[0].value;
          }
        }
        if (dispatchLog[logKey]) return;

        const [buyersRes, subsRes] = await Promise.all([
          fetch(`${supabaseUrl}/rest/v1/fontbuyer?select=email,full_name`, {
            headers: { 'apikey': serviceRoleKey, 'Authorization': `Bearer ${serviceRoleKey}` }
          }),
          fetch(`${supabaseUrl}/rest/v1/fontsubscribers?status=eq.active&select=email`, {
            headers: { 'apikey': serviceRoleKey, 'Authorization': `Bearer ${serviceRoleKey}` }
          }),
        ]);
        const buyers = buyersRes.ok ? await buyersRes.json() : [];
        const subs = subsRes.ok ? await subsRes.json() : [];

        const recipientMap = new Map();
        for (const b of (buyers || [])) {
          const em = (b?.email || '').trim().toLowerCase();
          if (em && em.includes('@')) recipientMap.set(em, b.full_name || 'Creator');
        }
        for (const s of (subs || [])) {
          const em = (s?.email || '').trim().toLowerCase();
          if (em && em.includes('@') && !recipientMap.has(em)) recipientMap.set(em, 'Creator');
        }

        const promoCode = `BT${active.codeSuffix}`;
        const endFormatted = active.end.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
        const subject = phase === 'launch'
          ? `${active.discountPercent}% OFF — ${active.name} is Now Live! (BombasType)`
          : `Final 3 Days: ${active.discountPercent}% OFF ${active.name} Ends Soon — BombasType`;
        const headline = phase === 'launch'
          ? `${active.name} is Live`
          : `3 Days Left — ${active.name}`;
        const intro = phase === 'launch'
          ? `Enjoy <strong>${active.discountPercent}% OFF</strong> all commercial, brand, and corporate licenses across the BombasType catalog — stackable with multi-license bundle savings.`
          : `Just a quick reminder: our <strong>${active.discountPercent}% OFF ${active.name}</strong> closes in <strong>3 days</strong> (${endFormatted}). Lock in your perpetual commercial licenses before the event ends.`;

        const prioritized = await getSmartPrioritizedGasAccounts(gasUrls, '', env);
        let sentCount = 0;
        let errorCount = 0;
        let lastError = '';
        let accIdx = 0;
        const sentEmails = [];
        const sentLogs = [];
        const startedAt = new Date().toISOString();

        for (const [toEmail, recipientName] of recipientMap.entries()) {
          if (sentCount >= 220) break;
          const htmlBody = `<!DOCTYPE html>
<html>
<body style="margin:0;padding:24px;background-color:#f6f1e7;font-family:Georgia,'Times New Roman',serif;color:#2c241a;">
  <table width="100%" cellpadding="0" cellspacing="0" style="max-width:580px;margin:0 auto;background-color:#fffdf9;border:1px solid #d6cbb8;">
    <tr>
      <td style="padding:28px 32px;border-bottom:1px solid #e5dccb;">
        <div style="font-family:sans-serif;font-size:10px;letter-spacing:0.22em;text-transform:uppercase;color:#8c5a2b;margin-bottom:8px;">BOMBASTYPE FOUNDRY • ${phase === 'launch' ? 'NEW EVENT OFFER' : 'ENDING IN 3 DAYS'}</div>
        <h1 style="margin:0;font-size:26px;font-weight:600;color:#2c241a;">${headline}</h1>
      </td>
    </tr>
    <tr>
      <td style="padding:28px 32px;font-size:14px;line-height:1.65;color:#3d3326;">
        <p style="margin:0 0 16px 0;">Hello <strong>${recipientName}</strong>,</p>
        <p style="margin:0 0 22px 0;">${intro}</p>
        <div style="background-color:#fdf8ef;border:1px solid #2c241a;padding:20px;text-align:center;margin:0 0 24px 0;">
          <div style="font-family:sans-serif;font-size:10px;letter-spacing:0.2em;color:#8c5a2b;text-transform:uppercase;margin-bottom:6px;">USE PROMO CODE AT CHECKOUT</div>
          <div style="font-family:monospace;font-size:26px;font-weight:700;letter-spacing:0.16em;color:#2c241a;">${promoCode}</div>
          <div style="font-family:sans-serif;font-size:11px;color:#6b5e4c;margin-top:6px;">Valid until ${endFormatted}</div>
        </div>
        <div style="text-align:center;margin:0 0 24px 0;">
          <a href="https://bombastype.com/fonts" style="display:inline-block;background-color:#2c241a;color:#fffdf9;text-decoration:none;font-family:sans-serif;font-size:11px;font-weight:700;letter-spacing:0.18em;text-transform:uppercase;padding:14px 28px;">EXPLORE FONT CATALOG →</a>
        </div>
        <p style="margin:0;font-size:11px;color:#6b5e4c;">You received this because you are a registered BombasType buyer or newsletter subscriber. Questions? Reply to <a href="mailto:bombastype@gmail.com" style="color:#8c5a2b;">bombastype@gmail.com</a>.</p>
      </td>
    </tr>
  </table>
</body>
</html>`;

          const acc = prioritized[accIdx % prioritized.length];
          accIdx++;
          try {
            const gRes = await fetch(acc.url, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                token: "$emogaAm4n_",
                action: "order",
                email: toEmail,
                name: recipientName,
                order_id: promoCode,
                subject,
                htmlBody,
                sender_name: "BombasType"
              }),
              redirect: 'follow'
            });
            if (gRes.ok || gRes.status === 302) {
              sentCount++;
              sentEmails.push(toEmail);
              sentLogs.unshift({
                email: toEmail,
                gas: acc.email || acc.url,
                sent_at: new Date().toISOString(),
                status: 'delivered'
              });
              if (acc.email) await decrementGasQuotaCache(acc.email, env, 1);
            } else {
              errorCount++;
              lastError = `HTTP ${gRes.status}`;
            }
          } catch (sendErr) {
            errorCount++;
            lastError = sendErr?.message || 'FETCH_ERROR';
          }
        }

        const finishedAt = new Date().toISOString();
        const remainingCount = Math.max(0, recipientMap.size - sentEmails.length);

        // Record into Broadcast Studio campaigns ledger so admin sees it under Campaigns & Logs
        try {
          let existingCampaigns = [];
          const cRes = await fetch(`${supabaseUrl}/rest/v1/site_settings?key=eq.broadcast_campaigns&select=value`, {
            headers: { 'apikey': serviceRoleKey, 'Authorization': `Bearer ${serviceRoleKey}` }
          });
          if (cRes.ok) {
            const cRows = await cRes.json();
            if (cRows?.[0]?.value) {
              existingCampaigns = typeof cRows[0].value === 'string' ? JSON.parse(cRows[0].value) : cRows[0].value;
            }
          }
          if (!Array.isArray(existingCampaigns)) existingCampaigns = [];
          const autoCampaign = {
            id: `auto-promo-${logKey}`,
            title: `[AUTO ${phase === 'launch' ? 'LAUNCH' : 'H-3'}] ${active.name}`,
            subject,
            preset: 'auto_promo',
            audience: 'all',
            templateData: {
              title: headline,
              subtitle: phase === 'launch' ? 'NEW EVENT OFFER' : 'ENDING IN 3 DAYS',
              couponCode: promoCode,
              discountPercent: active.discountPercent,
              validUntil: endFormatted
            },
            totalTarget: recipientMap.size,
            remainingCount,
            sentEmails,
            sentLogs: sentLogs.slice(0, 500),
            status: remainingCount <= 0 ? 'completed' : 'in_progress',
            created_at: startedAt,
            last_batch_at: finishedAt
          };
          const filtered = existingCampaigns.filter(c => c.id !== autoCampaign.id);
          filtered.unshift(autoCampaign);
          await fetch(`${supabaseUrl}/rest/v1/site_settings`, {
            method: 'POST',
            headers: {
              'apikey': serviceRoleKey,
              'Authorization': `Bearer ${serviceRoleKey}`,
              'Content-Type': 'application/json',
              'Prefer': 'resolution=merge-duplicates'
            },
            body: JSON.stringify({ key: 'broadcast_campaigns', value: JSON.stringify(filtered), updated_at: finishedAt })
          });
        } catch (campErr) {
          console.error('AUTO_PROMO_CAMPAIGN_LOG_ERROR:', campErr);
        }

        dispatchLog[logKey] = {
          sentAt: finishedAt,
          count: sentCount,
          totalTarget: recipientMap.size,
          errorCount,
          ...(lastError ? { lastError } : {}),
          code: promoCode,
          phase
        };
        const saveLogRes = await fetch(`${supabaseUrl}/rest/v1/site_settings`, {
          method: 'POST',
          headers: {
            'apikey': serviceRoleKey,
            'Authorization': `Bearer ${serviceRoleKey}`,
            'Content-Type': 'application/json',
            'Prefer': 'resolution=merge-duplicates'
          },
          body: JSON.stringify({ key: 'promo_auto_dispatch_log', value: dispatchLog, updated_at: finishedAt })
        });
        if (!saveLogRes.ok) {
          console.error('AUTO_PROMO_LOG_SAVE_ERROR:', saveLogRes.status, await saveLogRes.text().catch(() => ''));
        }
        await saveCronStatus({
          checkedAt: finishedAt,
          status: 'dispatched',
          activeId: active.id,
          activeName: active.name,
          code: promoCode,
          phase,
          sentCount,
          errorCount,
          totalTarget: recipientMap.size,
          ...(lastError ? { lastError } : {}),
          nextH3Date: h3Date
        });
        console.log(`AUTO_PROMO_CRON_DONE: ${logKey} -> ${sentCount} emails sent`);
      } catch (cronErr) {
        console.error('AUTO_PROMO_CRON_ERROR:', cronErr);
        try {
          const supabaseUrl = env.SUPABASE_URL || env.VITE_SUPABASE_URL;
          const serviceRoleKey = env.SUPABASE_SERVICE_ROLE_KEY;
          if (supabaseUrl && serviceRoleKey) {
            await fetch(`${supabaseUrl}/rest/v1/site_settings`, {
              method: 'POST',
              headers: {
                'apikey': serviceRoleKey,
                'Authorization': `Bearer ${serviceRoleKey}`,
                'Content-Type': 'application/json',
                'Prefer': 'resolution=merge-duplicates'
              },
              body: JSON.stringify({
                key: 'promo_auto_cron_status',
                value: { checkedAt: new Date().toISOString(), status: 'error', error: cronErr?.message || String(cronErr) },
                updated_at: new Date().toISOString()
              })
            });
          }
        } catch (_) {}
      }
    })());
  },
};