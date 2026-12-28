/*!
 * wand-sdk v0.5.0 — local-first primitives, typed I/O, PNG-8 quantization, AES-GCM, Gzip,
 * JSONPath, Codegen (TS/Zod/Schema), SQL, X.509 DER, QR, YAML, HMAC, EXIF, PII Redactor, zero-trust sandbox & HTML export
 * Copyright (c) 2026 wandtools.com contributors
 * Licensed under the MIT License. See LICENSE-sdk.
 *
 * Zero-upload guarantee: all primitives execute locally in the browser.
 * The optional AI portrait segmentation block lazy-loads its model weights on
 * first use and caches them locally; your image data never leaves your device.
 */
(function (global) {
'use strict';

const esc = s => String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');

function bytesToBase64(bytes) {
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(bin);
}
function base64ToBytes(b64) {
  const bin = atob(String(b64).replace(/\s/g, ''));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
const b64enc = s => bytesToBase64(new TextEncoder().encode(String(s)));
const b64dec = s => new TextDecoder().decode(base64ToBytes(s));
const toBase64Url = b64 => b64.replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
const fromBase64Url = s => {
  const p = String(s).replace(/-/g,'+').replace(/_/g,'/');
  return p + '='.repeat((4 - (p.length % 4)) % 4);
};

/* ---------- 0a. Compact Zero-Dependency YAML <-> JSON ---------- */
function parseYamlScalar(raw) {
  const s = raw.trim();
  if (s === '' || s === 'null' || s === '~') return null;
  if (s === 'true') return true;
  if (s === 'false') return false;
  if (/^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?$/.test(s)) return Number(s);
  if ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))) {
    if (s.startsWith('"')) { try { return JSON.parse(s); } catch {} }
    return s.slice(1, -1).replace(/''/g, "'");
  }
  if ((s.startsWith('[') && s.endsWith(']')) || (s.startsWith('{') && s.endsWith('}'))) {
    try { return JSON.parse(s); } catch {}
    if (s.startsWith('[')) {
      const inner = s.slice(1, -1).trim();
      return inner ? inner.split(',').map(parseYamlScalar) : [];
    }
  }
  return s;
}

function stripYamlComment(line) {
  let inS = false, inD = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === "'" && !inD) inS = !inS;
    else if (ch === '"' && !inS && line[i - 1] !== '\\') inD = !inD;
    else if (ch === '#' && !inS && !inD && (i === 0 || /\s/.test(line[i - 1]))) {
      return line.slice(0, i);
    }
  }
  return line;
}

function yamlToJson(yamlStr) {
  const rawLines = String(yamlStr).replace(/\r\n/g, '\n').split('\n');
  const lines = [];
  for (const r of rawLines) {
    const clean = stripYamlComment(r);
    if (!clean.trim() || clean.trim() === '---' || clean.trim() === '...') continue;
    const indent = clean.match(/^ */)[0].length;
    lines.push({ indent, text: clean.trim() });
  }
  if (!lines.length) return null;
  let idx = 0;
  function parseBlock(minIndent) {
    if (idx >= lines.length) return null;
    const isSeq = lines[idx].text === '-' || lines[idx].text.startsWith('- ');
    if (isSeq) {
      const arr = [];
      const baseIndent = lines[idx].indent;
      while (idx < lines.length && lines[idx].indent === baseIndent && (lines[idx].text === '-' || lines[idx].text.startsWith('- '))) {
        const rest = lines[idx].text.slice(1).trim();
        idx++;
        if (!rest) {
          arr.push(idx < lines.length && lines[idx].indent > baseIndent ? parseBlock(baseIndent + 1) : null);
        } else {
          const kv = rest.match(/^([^:"'\s][^:]*?)\s*:\s*(.*)$/);
          if (kv) {
            const obj = {};
            const k = kv[1].trim().replace(/^["']|["']$/g, '');
            const v = kv[2].trim();
            obj[k] = v ? parseYamlScalar(v) : (idx < lines.length && lines[idx].indent > baseIndent + 2 ? parseBlock(baseIndent + 3) : null);
            while (idx < lines.length && lines[idx].indent > baseIndent) {
              const subIndent = lines[idx].indent;
              const subKv = lines[idx].text.match(/^([^:]+?)\s*:\s*(.*)$/);
              if (!subKv) break;
              const sk = subKv[1].trim().replace(/^["']|["']$/g, '');
              const sv = subKv[2].trim();
              idx++;
              obj[sk] = sv ? parseYamlScalar(sv) : (idx < lines.length && lines[idx].indent > subIndent ? parseBlock(subIndent + 1) : null);
            }
            arr.push(obj);
          } else {
            arr.push(parseYamlScalar(rest));
          }
        }
      }
      return arr;
    }
    const obj = {};
    const baseIndent = lines[idx].indent;
    if (baseIndent < minIndent) return null;
    while (idx < lines.length && lines[idx].indent === baseIndent) {
      const m = lines[idx].text.match(/^([^:]+?)\s*:\s*(.*)$/);
      if (!m) {
        if (Object.keys(obj).length === 0) { const val = parseYamlScalar(lines[idx].text); idx++; return val; }
        break;
      }
      const key = m[1].trim().replace(/^["']|["']$/g, '');
      const valStr = m[2].trim();
      idx++;
      if (valStr === '|' || valStr === '>') {
        const blockLines = [];
        const bIndent = idx < lines.length ? lines[idx].indent : baseIndent + 2;
        while (idx < lines.length && lines[idx].indent >= bIndent) {
          blockLines.push(lines[idx].text);
          idx++;
        }
        obj[key] = blockLines.join(valStr === '|' ? '\n' : ' ');
      } else if (valStr) {
        obj[key] = parseYamlScalar(valStr);
      } else if (idx < lines.length && lines[idx].indent > baseIndent) {
        obj[key] = parseBlock(baseIndent + 1);
      } else {
        obj[key] = null;
      }
    }
    return obj;
  }
  return parseBlock(0);
}

function jsonToYaml(val, indent = 0) {
  const pad = ' '.repeat(indent);
  if (val === null || val === undefined) return 'null';
  if (typeof val === 'boolean' || typeof val === 'number') return String(val);
  if (typeof val === 'string') {
    if (val === '' || /[:#\[\]{}&*!|>'"%@`\n]|^\s|\s$|^(?:true|false|null|~|-?\d)/.test(val)) {
      return JSON.stringify(val);
    }
    return val;
  }
  if (Array.isArray(val)) {
    if (!val.length) return '[]';
    return val.map(item => {
      if (item && typeof item === 'object') {
        const inner = jsonToYaml(item, indent + 2);
        const firstLine = inner.split('\n')[0].trimStart();
        const rest = inner.split('\n').slice(1).join('\n');
        return `${pad}- ${firstLine}${rest ? '\n' + rest : ''}`;
      }
      return `${pad}- ${jsonToYaml(item, indent + 2)}`;
    }).join('\n');
  }
  const entries = Object.entries(val);
  if (!entries.length) return '{}';
  return entries.map(([k, v]) => {
    const safeKey = /[:#\s"']/.test(k) ? JSON.stringify(k) : k;
    if (v && typeof v === 'object' && (!Array.isArray(v) ? Object.keys(v).length : v.length)) {
      return `${pad}${safeKey}:\n${jsonToYaml(v, indent + 2)}`;
    }
    return `${pad}${safeKey}: ${jsonToYaml(v, indent + 2)}`;
  }).join('\n');
}

/* ---------- 0b. Pure Local ISO/IEC 18004 QR Code Encoder (V1-V40, ECC-L, byte mode) ---------- */
// EC block table (ISO/IEC 18004): per version, groups of [numBlocks, totalCodewordsPerBlock, dataCodewordsPerBlock]
const QR_L = [null,
  [[1,26,19]],
  [[1,44,34]],
  [[1,70,55]],
  [[1,100,80]],
  [[1,134,108]],
  [[2,86,68]],
  [[2,98,78]],
  [[2,121,97]],
  [[2,146,116]],
  [[2,86,68],[2,87,69]],
  [[4,101,81]],
  [[2,116,92],[2,117,93]],
  [[4,133,107]],
  [[3,145,115],[1,146,116]],
  [[5,109,87],[1,110,88]],
  [[5,122,98],[1,123,99]],
  [[1,135,107],[5,136,108]],
  [[5,150,120],[1,151,121]],
  [[3,141,113],[4,142,114]],
  [[3,135,107],[5,136,108]],
  [[4,144,116],[4,145,117]],
  [[2,139,111],[7,140,112]],
  [[4,151,121],[5,152,122]],
  [[6,147,117],[4,148,118]],
  [[8,132,106],[4,133,107]],
  [[10,142,114],[2,143,115]],
  [[8,152,122],[4,153,123]],
  [[3,147,117],[10,148,118]],
  [[7,146,116],[7,147,117]],
  [[5,145,115],[10,146,116]],
  [[13,145,115],[3,146,116]],
  [[17,145,115]],
  [[17,145,115],[1,146,116]],
  [[13,145,115],[6,146,116]],
  [[12,151,121],[7,152,122]],
  [[6,151,121],[14,152,122]],
  [[17,152,122],[4,153,123]],
  [[4,152,122],[18,153,123]],
  [[20,147,117],[4,148,118]],
  [[19,148,118],[6,149,119]],
];
const QR_ALIGN = [null,[],
  [6,18],
  [6,22],
  [6,26],
  [6,30],
  [6,34],
  [6,22,38],
  [6,24,42],
  [6,26,46],
  [6,28,50],
  [6,30,54],
  [6,32,58],
  [6,34,62],
  [6,26,46,66],
  [6,26,48,70],
  [6,26,50,74],
  [6,30,54,78],
  [6,30,56,82],
  [6,30,58,86],
  [6,34,62,90],
  [6,28,50,72,94],
  [6,26,50,74,98],
  [6,30,54,78,102],
  [6,28,54,80,106],
  [6,32,58,84,110],
  [6,30,58,86,114],
  [6,34,62,90,118],
  [6,26,50,74,98,122],
  [6,30,54,78,102,126],
  [6,26,52,78,104,130],
  [6,30,56,82,108,134],
  [6,34,60,86,112,138],
  [6,30,58,86,114,142],
  [6,34,62,90,118,146],
  [6,30,54,78,102,126,150],
  [6,24,50,76,102,128,154],
  [6,28,54,80,106,132,158],
  [6,32,58,84,110,136,162],
  [6,26,54,82,110,138,166],
  [6,30,58,86,114,142,170],
];
const QR_VERSION_INFO = [null,null,null,null,null,null,null,
  31892,
  34236,
  39577,
  42195,
  48118,
  51042,
  55367,
  58893,
  63784,
  68472,
  70749,
  76311,
  79154,
  84390,
  87683,
  92361,
  96236,
  102084,
  102881,
  110507,
  110734,
  117786,
  119615,
  126325,
  127568,
  133589,
  136944,
  141498,
  145311,
  150283,
  152622,
  158308,
  161089,
  167017,
];
const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
(function initGF() {
  let x = 1;
  for (let i = 0; i < 255; i++) { GF_EXP[i] = x; GF_LOG[x] = i; x <<= 1; if (x & 0x100) x ^= 0x11d; }
  for (let i = 255; i < 512; i++) GF_EXP[i] = GF_EXP[i - 255];
})();
function gfMul(a, b) { return (a === 0 || b === 0) ? 0 : GF_EXP[GF_LOG[a] + GF_LOG[b]]; }
function rsGenerator(degree) {
  let poly = [1];
  for (let i = 0; i < degree; i++) {
    const next = new Array(poly.length + 1).fill(0);
    const factor = GF_EXP[i];
    for (let j = 0; j < poly.length; j++) { next[j] ^= poly[j]; next[j + 1] ^= gfMul(poly[j], factor); }
    poly = next;
  }
  return poly;
}
function rsRemainder(data, ecCount) {
  const gen = rsGenerator(ecCount);
  const rem = new Uint8Array(ecCount);
  for (const byte of data) {
    const factor = byte ^ rem[0];
    rem.copyWithin(0, 1);
    rem[ecCount - 1] = 0;
    for (let j = 0; j < ecCount; j++) rem[j] ^= gfMul(gen[j + 1], factor);
  }
  return rem;
}
function qrFormatBits(mask) {
  const data = (0b01 << 3) | mask;
  let rem = data << 10;
  for (let i = 14; i >= 10; i--) if ((rem >>> i) & 1) rem ^= 0x537 << (i - 10);
  return ((data << 10) | rem) ^ 0x5412;
}
function qrEncodeMatrix(text) {
  const bytes = new TextEncoder().encode(String(text));
  let ver = 0, totalData = 0;
  for (let v = 1; v <= 40; v++) {
    const cap = QR_L[v].reduce((s, [n, , d]) => s + n * d, 0);
    const countBits = v <= 9 ? 8 : 16;
    if (4 + countBits + bytes.length * 8 <= cap * 8) { ver = v; totalData = cap; break; }
  }
  if (!ver) throw new Error('QR payload too long (max 2,953 UTF-8 bytes at ECC-L)');
  const bits = [];
  const pushBits = (val, len) => { for (let i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1); };
  pushBits(0b0100, 4); pushBits(bytes.length, ver <= 9 ? 8 : 16);
  for (const b of bytes) pushBits(b, 8);
  for (let i = 0; i < 4 && bits.length < totalData * 8; i++) bits.push(0);
  while (bits.length % 8 !== 0) bits.push(0);
  const codewords = [];
  for (let i = 0; i < bits.length; i += 8) {
    let b = 0; for (let j = 0; j < 8; j++) b = (b << 1) | bits[i + j]; codewords.push(b);
  }
  let padIdx = 0;
  while (codewords.length < totalData) codewords.push(padIdx++ % 2 === 0 ? 0xec : 0x11);
  const dataBlocks = [], ecBlocks = [];
  let offset = 0;
  for (const [numBlocks, total, data] of QR_L[ver]) {
    for (let b = 0; b < numBlocks; b++) {
      const slice = codewords.slice(offset, offset + data); offset += data;
      dataBlocks.push(slice); ecBlocks.push(rsRemainder(slice, total - data));
    }
  }
  const stream = [];
  const maxData = Math.max(...dataBlocks.map(b => b.length));
  for (let i = 0; i < maxData; i++) for (const blk of dataBlocks) if (i < blk.length) stream.push(blk[i]);
  const ecLen = ecBlocks[0].length;
  for (let i = 0; i < ecLen; i++) for (const blk of ecBlocks) stream.push(blk[i]);
  const N = 17 + ver * 4;
  const mat = Array.from({ length: N }, () => new Int8Array(N));
  const isFn = Array.from({ length: N }, () => new Uint8Array(N));
  const setFn = (r, c, v) => { if (r >= 0 && r < N && c >= 0 && c < N) { mat[r][c] = v ? 1 : 0; isFn[r][c] = 1; } };
  const drawFinder = (r0, c0) => {
    for (let dr = -1; dr <= 7; dr++) for (let dc = -1; dc <= 7; dc++) {
      const dark = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6 &&
        (dr === 0 || dr === 6 || dc === 0 || dc === 6 || (dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4));
      setFn(r0 + dr, c0 + dc, dark);
    }
  };
  drawFinder(0, 0); drawFinder(0, N - 7); drawFinder(N - 7, 0);
  for (const r of QR_ALIGN[ver]) for (const c of QR_ALIGN[ver]) {
    if ((r <= 8 && c <= 8) || (r <= 8 && c >= N - 9) || (r >= N - 9 && c <= 8)) continue;
    for (let dr = -2; dr <= 2; dr++) for (let dc = -2; dc <= 2; dc++)
      setFn(r + dr, c + dc, Math.max(Math.abs(dr), Math.abs(dc)) !== 1);
  }
  for (let i = 8; i < N - 8; i++) {
    if (!isFn[6][i]) setFn(6, i, i % 2 === 0);
    if (!isFn[i][6]) setFn(i, 6, i % 2 === 0);
  }
  if (ver >= 7) {
    const vinfo = QR_VERSION_INFO[ver];
    for (let i = 0; i < 18; i++) {
      const bit = (vinfo >>> i) & 1;
      setFn(Math.floor(i / 3), N - 11 + (i % 3), bit);
      setFn(N - 11 + (i % 3), Math.floor(i / 3), bit);
    }
  }
  for (let i = 0; i <= 8; i++) if (i !== 6) { isFn[8][i] = 1; isFn[i][8] = 1; }
  for (let i = N - 8; i < N; i++) { isFn[8][i] = 1; isFn[i][8] = 1; }
  setFn(N - 8, 8, 1);
  let bitPos = 0, totalBits = stream.length * 8;
  for (let right = N - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    const upward = ((N - 1 - right) >> 1) % 2 === 0;
    for (let step = 0; step < N; step++) {
      const r = upward ? N - 1 - step : step;
      for (let j = 0; j < 2; j++) {
        const c = right - j;
        if (isFn[r][c]) continue;
        mat[r][c] = bitPos < totalBits ? (stream[bitPos >> 3] >>> (7 - (bitPos & 7))) & 1 : 0;
        bitPos++;
      }
    }
  }
  const maskFn = [
    (r, c) => (r + c) % 2 === 0, (r) => r % 2 === 0, (r, c) => c % 3 === 0, (r, c) => (r + c) % 3 === 0,
    (r, c) => ((r >> 1) + Math.floor(c / 3)) % 2 === 0, (r, c) => ((r * c) % 2) + ((r * c) % 3) === 0,
    (r, c) => (((r * c) % 2) + ((r * c) % 3)) % 2 === 0, (r, c) => (((r + c) % 2) + ((r * c) % 3)) % 2 === 0,
  ];
  const tlCoords = [[8,0],[8,1],[8,2],[8,3],[8,4],[8,5],[8,7],[8,8],[7,8],[5,8],[4,8],[3,8],[2,8],[1,8],[0,8]];
  const applyMask = (mIdx) => {
    const out = mat.map(row => Int8Array.from(row));
    for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) if (!isFn[r][c] && maskFn[mIdx](r, c)) out[r][c] ^= 1;
    const fmt = qrFormatBits(mIdx), fBit = i => (fmt >>> i) & 1;
    for (let i = 0; i < 15; i++) out[tlCoords[i][0]][tlCoords[i][1]] = fBit(14 - i);
    for (let i = 0; i < 7; i++) out[N - 1 - i][8] = fBit(14 - i);
    for (let i = 0; i < 8; i++) out[8][N - 8 + i] = fBit(7 - i);
    return out;
  };
  const penalty = (g) => {
    let score = 0;
    for (let r = 0; r < N; r++) {
      let run = 1;
      for (let c = 1; c < N; c++) { if (g[r][c] === g[r][c - 1]) { run++; if (run === 5) score += 3; else if (run > 5) score++; } else run = 1; }
    }
    for (let c = 0; c < N; c++) {
      let run = 1;
      for (let r = 1; r < N; r++) { if (g[r][c] === g[r - 1][c]) { run++; if (run === 5) score += 3; else if (run > 5) score++; } else run = 1; }
    }
    for (let r = 0; r < N - 1; r++) for (let c = 0; c < N - 1; c++) {
      const s = g[r][c] + g[r][c + 1] + g[r + 1][c] + g[r + 1][c + 1];
      if (s === 0 || s === 4) score += 3;
    }
    return score;
  };
  let best = null, bestScore = Infinity;
  for (let m = 0; m < 8; m++) { const cand = applyMask(m), sc = penalty(cand); if (sc < bestScore) { bestScore = sc; best = cand; } }
  return best.map(row => Array.from(row));
}
function qrToSvg(text, size = 280, fg = '#14101f', bg = '#ffffff') {
  const mat = qrEncodeMatrix(text), n = mat.length, quiet = 4, total = n + quiet * 2;
  let paths = '';
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (mat[r][c]) paths += `M${c + quiet},${r + quiet}h1v1h-1z`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${total}" width="${size}" height="${size}" shape-rendering="crispEdges"><rect width="${total}" height="${total}" fill="${esc(bg)}"/><path d="${paths}" fill="${esc(fg)}"/></svg>`;
}
function qrToCanvas(text, size = 320, fg = '#14101f', bg = '#ffffff') {
  const mat = qrEncodeMatrix(text), n = mat.length, quiet = 4, total = n + quiet * 2;
  const scale = Math.max(2, Math.floor(size / total)), px = total * scale;
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = px;
  const ctx = canvas.getContext('2d'); ctx.fillStyle = bg; ctx.fillRect(0, 0, px, px); ctx.fillStyle = fg;
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (mat[r][c]) ctx.fillRect((c + quiet) * scale, (r + quiet) * scale, scale, scale);
  return canvas;
}

/* ---------- 0c. Lossless JPEG EXIF Inspector & Stripper ---------- */
const EXIF_TAGS = {
  0x010f: 'Make', 0x0110: 'Model', 0x0112: 'Orientation', 0x0131: 'Software',
  0x0132: 'DateTime', 0x8298: 'Copyright', 0x8769: 'ExifIFDPointer', 0x8825: 'GPSInfoIFDPointer',
  0x9003: 'DateTimeOriginal', 0x9004: 'CreateDate', 0x829a: 'ExposureTime', 0x829d: 'FNumber',
  0x8827: 'ISO', 0x920a: 'FocalLength', 0xa434: 'LensModel',
};
function parseJpegExif(arrayBuffer) {
  const view = new DataView(arrayBuffer), len = view.byteLength;
  if (len < 4 || view.getUint16(0) !== 0xffd8) return { format: 'non-jpeg', hasExif: false, hasGps: false, tags: {} };
  let offset = 2;
  while (offset + 4 < len) {
    if (view.getUint8(offset) !== 0xff) break;
    const marker = view.getUint8(offset + 1);
    if (marker === 0xda || marker === 0xd9) break;
    const segLen = view.getUint16(offset + 2);
    if (marker === 0xe1 && offset + 10 < len) {
      const hdr = String.fromCharCode(view.getUint8(offset+4), view.getUint8(offset+5), view.getUint8(offset+6), view.getUint8(offset+7));
      if (hdr === 'Exif') {
        const tiff = offset + 10, le = view.getUint16(tiff) === 0x4949;
        const u16 = p => view.getUint16(p, le), u32 = p => view.getUint32(p, le);
        const tags = {}; let hasGps = false;
        const readIfd = (ifdOff) => {
          const base = tiff + ifdOff; if (base + 2 > len) return;
          const count = u16(base);
          for (let i = 0; i < count; i++) {
            const ent = base + 2 + i * 12; if (ent + 12 > len) break;
            const tag = u16(ent), type = u16(ent + 2), num = u32(ent + 4), name = EXIF_TAGS[tag];
            if (!name) continue;
            if (tag === 0x8825) { hasGps = true; tags.GPS = 'Present (location metadata found)'; continue; }
            if (tag === 0x8769) { readIfd(u32(ent + 8)); continue; }
            if (type === 2) {
              const p = num <= 4 ? ent + 8 : tiff + u32(ent + 8);
              let s = ''; for (let k = 0; k < num - 1 && p + k < len; k++) s += String.fromCharCode(view.getUint8(p + k));
              if (s.trim()) tags[name] = s.trim();
            } else if (type === 3) tags[name] = u16(ent + 8);
            else if (type === 4) tags[name] = u32(ent + 8);
            else if (type === 5) { const p = tiff + u32(ent + 8); if (p + 8 <= len) { const a = u32(p), b = u32(p + 4); tags[name] = b ? +(a / b).toFixed(4) : a; } }
          }
        };
        readIfd(u32(tiff + 4));
        return { format: 'jpeg', hasExif: true, hasGps, tags };
      }
    }
    offset += 2 + segLen;
  }
  return { format: 'jpeg', hasExif: false, hasGps: false, tags: {} };
}
function stripJpegExif(arrayBuffer) {
  const src = new Uint8Array(arrayBuffer);
  if (src.length < 4 || src[0] !== 0xff || src[1] !== 0xd8) throw new Error('Not a valid JPEG file');
  const out = [src.subarray(0, 2)]; let offset = 2, removedBytes = 0;
  while (offset + 4 <= src.length) {
    if (src[offset] !== 0xff) { out.push(src.subarray(offset)); break; }
    const marker = src[offset + 1];
    if (marker === 0xda) { out.push(src.subarray(offset)); break; }
    if (marker === 0xd9) { out.push(src.subarray(offset, offset + 2)); break; }
    const segLen = (src[offset + 2] << 8) | src[offset + 3];
    const end = Math.min(src.length, offset + 2 + segLen);
    if ((marker >= 0xe1 && marker <= 0xef) || marker === 0xfe) removedBytes += (end - offset);
    else out.push(src.subarray(offset, end));
    offset = end;
  }
  const merged = new Uint8Array(out.reduce((a, b) => a + b.length, 0));
  let pos = 0; for (const c of out) { merged.set(c, pos); pos += c.length; }
  return { bytes: merged, removedBytes };
}

/* ---------- 0d. Pure Local PNG-8 Quantization Engine (Local TinyPNG) ---------- */
const PNG_CRC_TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i; for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  PNG_CRC_TABLE[i] = c >>> 0;
}
function pngCrc32(bytes) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = PNG_CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function pngChunk(type, data) {
  const len = data.length, out = new Uint8Array(12 + len), dv = new DataView(out.buffer);
  dv.setUint32(0, len, false);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(data, 8);
  dv.setUint32(8 + len, pngCrc32(out.subarray(4, 8 + len)), false);
  return out;
}

async function zlibDeflate(bytes) {
  if (typeof CompressionStream === 'undefined') throw new Error('CompressionStream API required for PNG-8 encoding');
  const cs = new CompressionStream('deflate');
  const w = cs.writable.getWriter();
  w.write(bytes);
  w.close();
  return new Uint8Array(await new Response(cs.readable).arrayBuffer());
}

// Median-Cut RGBA quantization (16..256 colors) + optional Floyd-Steinberg dithering -> real PNG-8 bytes
async function quantizeRgbaToPng8(rgba, width, height, { maxColors = 256, dither = true } = {}) {
  const nPx = width * height;
  const maxC = Math.max(2, Math.min(256, Math.round(maxColors)));
  // Sample up to 32k pixels for fast median-cut clustering
  const step = Math.max(1, Math.floor(nPx / 32768));
  const samples = [];
  let hasAlpha = false;
  for (let p = 0; p < nPx; p += step) {
    const i = p * 4, a = rgba[i + 3];
    if (a < 250) hasAlpha = true;
    samples.push([rgba[i], rgba[i + 1], rgba[i + 2], a]);
  }
  if (!samples.length) samples.push([0, 0, 0, 255]);

  // Median-Cut boxes
  const boxes = [samples];
  const boxRange = (pts) => {
    let r0=255,r1=0,g0=255,g1=0,b0=255,b1=0,a0=255,a1=0;
    for (const p of pts) {
      if (p[0]<r0)r0=p[0]; if (p[0]>r1)r1=p[0];
      if (p[1]<g0)g0=p[1]; if (p[1]>g1)g1=p[1];
      if (p[2]<b0)b0=p[2]; if (p[2]>b1)b1=p[2];
      if (p[3]<a0)a0=p[3]; if (p[3]>a1)a1=p[3];
    }
    const ranges = [r1-r0, g1-g0, b1-b0, hasAlpha ? a1-a0 : 0];
    let ch = 0; for (let k = 1; k < 4; k++) if (ranges[k] > ranges[ch]) ch = k;
    return { ch, span: ranges[ch] };
  };
  while (boxes.length < maxC) {
    let bestIdx = -1, bestScore = 0, bestCh = 0;
    for (let i = 0; i < boxes.length; i++) {
      if (boxes[i].length < 2) continue;
      const { ch, span } = boxRange(boxes[i]);
      const score = span * boxes[i].length;
      if (score > bestScore) { bestScore = score; bestIdx = i; bestCh = ch; }
    }
    if (bestIdx < 0) break;
    const pts = boxes.splice(bestIdx, 1)[0];
    pts.sort((a, b) => a[bestCh] - b[bestCh]);
    const mid = pts.length >> 1;
    boxes.push(pts.slice(0, mid), pts.slice(mid));
  }

  // Palette centroids (sort transparent entries first so tRNS chunk stays tiny)
  const palette = boxes.map(pts => {
    let r=0,g=0,b=0,a=0;
    for (const p of pts) { r+=p[0]; g+=p[1]; b+=p[2]; a+=p[3]; }
    const n = pts.length;
    return [Math.round(r/n), Math.round(g/n), Math.round(b/n), Math.round(a/n)];
  }).sort((x, y) => x[3] - y[3]);

  const palLen = palette.length;
  const palR = new Int32Array(palLen), palG = new Int32Array(palLen), palB = new Int32Array(palLen), palA = new Int32Array(palLen);
  for (let i = 0; i < palLen; i++) { palR[i]=palette[i][0]; palG[i]=palette[i][1]; palB[i]=palette[i][2]; palA[i]=palette[i][3]; }

  // Nearest-color lookup with small 4-bit-per-channel cache for speed
  const cache = new Int16Array(65536).fill(-1);
  const nearest = (r, g, b, a) => {
    const key = ((r >> 4) << 12) | ((g >> 4) << 8) | ((b >> 4) << 4) | (a >> 4);
    if (!dither && cache[key] >= 0) return cache[key];
    let best = 0, bestD = Infinity;
    for (let i = 0; i < palLen; i++) {
      const dr = r - palR[i], dg = g - palG[i], db = b - palB[i], da = a - palA[i];
      const d = dr*dr + dg*dg + db*db + (hasAlpha ? da*da*2 : 0);
      if (d < bestD) { bestD = d; best = i; if (d === 0) break; }
    }
    if (!dither) cache[key] = best;
    return best;
  };

  // Build PNG scanlines (1 filter byte 0 + width palette indices per row)
  const raw = new Uint8Array(height * (1 + width));
  const buf = dither ? new Float32Array(rgba) : null;
  const clamp = v => v < 0 ? 0 : v > 255 ? 255 : v;
  for (let y = 0; y < height; y++) {
    const rowOut = y * (1 + width);
    raw[rowOut] = 0; // filter None
    for (let x = 0; x < width; x++) {
      const p = (y * width + x) * 4;
      const r = dither ? clamp(buf[p]) : rgba[p];
      const g = dither ? clamp(buf[p+1]) : rgba[p+1];
      const b = dither ? clamp(buf[p+2]) : rgba[p+2];
      const a = dither ? clamp(buf[p+3]) : rgba[p+3];
      const idx = nearest(r, g, b, a);
      raw[rowOut + 1 + x] = idx;
      if (dither) {
        const er = r - palR[idx], eg = g - palG[idx], eb = b - palB[idx], ea = a - palA[idx];
        const spread = (nx, ny, w) => {
          if (nx < 0 || nx >= width || ny >= height) return;
          const q = (ny * width + nx) * 4;
          buf[q]+=er*w; buf[q+1]+=eg*w; buf[q+2]+=eb*w; if (hasAlpha) buf[q+3]+=ea*w;
        };
        spread(x+1, y, 7/16); spread(x-1, y+1, 3/16); spread(x, y+1, 5/16); spread(x+1, y+1, 1/16);
      }
    }
  }

  // Assemble PNG chunks: signature + IHDR + PLTE + (tRNS) + IDAT + IEND
  const sig = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = new Uint8Array(13), idv = new DataView(ihdr.buffer);
  idv.setUint32(0, width, false); idv.setUint32(4, height, false);
  ihdr[8] = 8; // bit depth 8
  ihdr[9] = 3; // color type 3 = indexed palette
  const plte = new Uint8Array(palLen * 3);
  for (let i = 0; i < palLen; i++) { plte[i*3]=palR[i]; plte[i*3+1]=palG[i]; plte[i*3+2]=palB[i]; }
  const chunks = [sig, pngChunk('IHDR', ihdr), pngChunk('PLTE', plte)];
  if (hasAlpha) {
    let lastAlpha = palLen - 1;
    while (lastAlpha >= 0 && palA[lastAlpha] === 255) lastAlpha--;
    if (lastAlpha >= 0) {
      const trns = new Uint8Array(lastAlpha + 1);
      for (let i = 0; i <= lastAlpha; i++) trns[i] = palA[i];
      chunks.push(pngChunk('tRNS', trns));
    }
  }
  const idat = await zlibDeflate(raw);
  chunks.push(pngChunk('IDAT', idat), pngChunk('IEND', new Uint8Array(0)));
  const out = new Uint8Array(chunks.reduce((a, b) => a + b.length, 0));
  let pos = 0; for (const c of chunks) { out.set(c, pos); pos += c.length; }
  return out;
}

async function quantizeCanvasToPng8Blob(canvas, opts = {}) {
  const ctx = canvas.getContext('2d');
  const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const bytes = await quantizeRgbaToPng8(img.data, canvas.width, canvas.height, opts);
  return new Blob([bytes], { type: 'image/png' });
}

/* ---------- 0e. Gzip & AES-256-GCM (PBKDF2) Web Crypto ---------- */
async function gzipToBase64(text) {
  const cs = new CompressionStream('gzip');
  const w = cs.writable.getWriter();
  w.write(new TextEncoder().encode(String(text)));
  w.close();
  return bytesToBase64(new Uint8Array(await new Response(cs.readable).arrayBuffer()));
}
async function gunzipFromBase64(b64) {
  const ds = new DecompressionStream('gzip');
  const w = ds.writable.getWriter();
  w.write(base64ToBytes(b64));
  w.close();
  return await new Response(ds.readable).text();
}

async function deriveAesKey(password, salt) {
  const enc = new TextEncoder();
  const base = await crypto.subtle.importKey('raw', enc.encode(String(password)), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations: 100000, hash: 'SHA-256' },
    base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']
  );
}
async function encryptAesGcm(plaintext, password) {
  if (!password) throw new Error('Password is required for AES-GCM encryption');
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveAesKey(password, salt);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(String(plaintext))));
  return `v1.${toBase64Url(bytesToBase64(salt))}.${toBase64Url(bytesToBase64(iv))}.${toBase64Url(bytesToBase64(ct))}`;
}
async function decryptAesGcm(token, password) {
  if (!password) throw new Error('Password is required for AES-GCM decryption');
  const parts = String(token).trim().split('.');
  if (parts.length !== 4 || parts[0] !== 'v1') throw new Error('Expected v1.<salt>.<iv>.<ciphertext> token');
  const salt = base64ToBytes(fromBase64Url(parts[1]));
  const iv = base64ToBytes(fromBase64Url(parts[2]));
  const ct = base64ToBytes(fromBase64Url(parts[3]));
  const key = await deriveAesKey(password, salt);
  try {
    const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, ct);
    return new TextDecoder().decode(pt);
  } catch {
    throw new Error('Decryption failed — wrong password or corrupted ciphertext');
  }
}

/* ---------- 0f. JSONPath-lite & JSON -> TypeScript / Zod / JSON Schema ---------- */
function queryJsonPath(obj, expr) {
  let path = String(expr || '$').trim();
  if (!path || path === '$') return obj;
  if (path.startsWith('$')) path = path.slice(1);
  // Tokenize: ..prop, .prop, [*], [0], ['key']
  const tokens = [];
  const rx = /(\.\.)([a-zA-Z0-9_$-]+)|\.([a-zA-Z0-9_$-]+|\*)|\[(\*|-?\d+|'[^']*'|"[^"]*")\]/g;
  let m;
  while ((m = rx.exec(path))) {
    if (m[1]) tokens.push({ type: 'deep', key: m[2] });
    else if (m[3]) tokens.push({ type: m[3] === '*' ? 'wild' : 'prop', key: m[3] });
    else if (m[4]) {
      const raw = m[4];
      if (raw === '*') tokens.push({ type: 'wild' });
      else if (/^-?\d+$/.test(raw)) tokens.push({ type: 'index', idx: Number(raw) });
      else tokens.push({ type: 'prop', key: raw.slice(1, -1) });
    }
  }
  let cur = [obj];
  const collectDeep = (node, key, acc) => {
    if (!node || typeof node !== 'object') return;
    if (!Array.isArray(node) && Object.prototype.hasOwnProperty.call(node, key)) acc.push(node[key]);
    for (const v of (Array.isArray(node) ? node : Object.values(node))) collectDeep(v, key, acc);
  };
  for (const tok of tokens) {
    const next = [];
    for (const item of cur) {
      if (item == null || typeof item !== 'object') continue;
      if (tok.type === 'prop') { if (!Array.isArray(item) && tok.key in item) next.push(item[tok.key]); }
      else if (tok.type === 'index') { if (Array.isArray(item)) { const i = tok.idx < 0 ? item.length + tok.idx : tok.idx; if (i >= 0 && i < item.length) next.push(item[i]); } }
      else if (tok.type === 'wild') { next.push(...(Array.isArray(item) ? item : Object.values(item))); }
      else if (tok.type === 'deep') { collectDeep(item, tok.key, next); }
    }
    cur = next;
  }
  return cur.length === 1 && !tokens.some(t => t.type === 'wild' || t.type === 'deep') ? cur[0] : cur;
}

function generateTypesFromJson(data, rootName = 'Root') {
  const safeName = s => {
    const c = String(s || 'Root').replace(/[^a-zA-Z0-9]+(.)/g, (_, ch) => ch.toUpperCase()).replace(/^[^a-zA-Z]+/, '');
    return c ? c[0].toUpperCase() + c.slice(1) : 'Root';
  };
  const safeKey = k => /^[a-zA-Z_$][\w$]*$/.test(k) ? k : JSON.stringify(k);
  const tsIfaces = [];
  const toTs = (val, name) => {
    if (val === null) return 'null';
    if (Array.isArray(val)) {
      if (!val.length) return 'unknown[]';
      const elemTypes = [...new Set(val.map(v => toTs(v, name.replace(/s$/, '') || 'Item')))];
      return elemTypes.length === 1 ? `${elemTypes[0]}[]` : `(${elemTypes.join(' | ')})[]`;
    }
    if (typeof val === 'object') {
      const iName = safeName(name);
      const lines = Object.entries(val).map(([k, v]) => `  ${safeKey(k)}: ${toTs(v, k)};`);
      tsIfaces.push(`export interface ${iName} {\n${lines.join('\n')}\n}`);
      return iName;
    }
    return typeof val;
  };
  const rootType = toTs(data, rootName);
  const ts = tsIfaces.length ? tsIfaces.join('\n\n') : `export type ${safeName(rootName)} = ${rootType};`;

  const toZod = (val, indent = 0) => {
    const pad = ' '.repeat(indent);
    if (val === null) return 'z.null()';
    if (typeof val === 'string') return 'z.string()';
    if (typeof val === 'number') return Number.isInteger(val) ? 'z.number().int()' : 'z.number()';
    if (typeof val === 'boolean') return 'z.boolean()';
    if (Array.isArray(val)) {
      if (!val.length) return 'z.array(z.unknown())';
      return `z.array(${toZod(val[0], indent)})`;
    }
    const entries = Object.entries(val);
    if (!entries.length) return 'z.record(z.unknown())';
    return `z.object({\n${entries.map(([k, v]) => `${pad}  ${safeKey(k)}: ${toZod(v, indent + 2)},`).join('\n')}\n${pad}})`;
  };
  const zod = `import { z } from "zod";\n\nexport const ${safeName(rootName)}Schema = ${toZod(data)};\nexport type ${safeName(rootName)} = z.infer<typeof ${safeName(rootName)}Schema>;`;

  const toSchema = (val) => {
    if (val === null) return { type: 'null' };
    if (Array.isArray(val)) return { type: 'array', items: val.length ? toSchema(val[0]) : {} };
    if (typeof val === 'object') {
      const props = {}; const req = [];
      for (const [k, v] of Object.entries(val)) { props[k] = toSchema(v); req.push(k); }
      return { type: 'object', properties: props, required: req };
    }
    if (typeof val === 'number') return { type: Number.isInteger(val) ? 'integer' : 'number' };
    return { type: typeof val };
  };
  const jsonSchema = JSON.stringify({ $schema: 'http://json-schema.org/draft-07/schema#', title: safeName(rootName), ...toSchema(data) }, null, 2);
  return { ts, zod, jsonSchema };
}

/* ---------- 0g. Zero-Dependency SQL Formatter ---------- */
const SQL_NEWLINE = /\b(SELECT|FROM|WHERE|INNER JOIN|LEFT JOIN|RIGHT JOIN|FULL OUTER JOIN|CROSS JOIN|JOIN|GROUP BY|ORDER BY|HAVING|LIMIT|OFFSET|UNION ALL|UNION|INSERT INTO|VALUES|UPDATE|SET|DELETE FROM|RETURNING)\b/gi;
const SQL_KW = /\b(select|from|where|and|or|not|in|is|null|as|on|inner|left|right|full|outer|cross|join|group|by|order|asc|desc|having|limit|offset|distinct|case|when|then|else|end|union|all|insert|into|values|update|set|delete|create|table|index|returning|count|sum|avg|min|max|coalesce)\b/gi;

function formatSql(sql) {
  const strings = [];
  let s = String(sql).replace(/'(?:''|[^'])*'|"(?:""|[^"])*"|--[^\n]*/g, m => {
    strings.push(m); return `__SQLTOK_${strings.length - 1}__`;
  });
  s = s.replace(/\s+/g, ' ').trim();
  s = s.replace(SQL_KW, m => m.toUpperCase());
  s = s.replace(SQL_NEWLINE, '\n$1').replace(/\b(AND|OR)\b/g, '\n  $1').replace(/,\s*/g, ',\n  ');
  s = s.split('\n').map(l => l.trimEnd()).filter(Boolean).join('\n');
  return s.replace(/__SQLTOK_(\d+)__/g, (_, i) => strings[+i]);
}
function minifySql(sql) {
  return String(sql).replace(/--[^\n]*/g, '').replace(/\s+/g, ' ').trim();
}

/* ---------- 0h. Pure JS ASN.1 DER X.509 / PEM Certificate Parser ---------- */
const X509_OIDS = {
  '2.5.4.3': 'CN', '2.5.4.6': 'C', '2.5.4.7': 'L', '2.5.4.8': 'ST', '2.5.4.10': 'O', '2.5.4.11': 'OU',
  '1.2.840.113549.1.1.1': 'RSA', '1.2.840.113549.1.1.5': 'SHA1withRSA', '1.2.840.113549.1.1.11': 'SHA256withRSA',
  '1.2.840.113549.1.1.12': 'SHA384withRSA', '1.2.840.113549.1.1.13': 'SHA512withRSA',
  '1.2.840.10045.2.1': 'EC', '1.2.840.10045.4.3.2': 'ECDSAwithSHA256', '1.2.840.10045.4.3.3': 'ECDSAwithSHA384',
  '1.3.101.112': 'Ed25519', '2.5.29.17': 'subjectAltName',
};
function parseAsn1(bytes, offset = 0) {
  const tag = bytes[offset++];
  let len = bytes[offset++];
  if (len & 0x80) {
    const n = len & 0x7f; len = 0;
    for (let i = 0; i < n; i++) len = (len << 8) | bytes[offset++];
  }
  const start = offset, end = offset + len;
  const constructed = (tag & 0x20) !== 0;
  const children = [];
  if (constructed) {
    let p = start;
    while (p < end) { const child = parseAsn1(bytes, p); children.push(child); p = child.end; }
  }
  return { tag, start, end, bytes: bytes.subarray(start, end), children };
}
function decodeOid(b) {
  if (!b.length) return '';
  const out = [Math.floor(b[0] / 40), b[0] % 40];
  let v = 0;
  for (let i = 1; i < b.length; i++) { v = (v << 7) | (b[i] & 0x7f); if (!(b[i] & 0x80)) { out.push(v); v = 0; } }
  return out.join('.');
}
function decodeAsn1Time(node) {
  const s = new TextDecoder().decode(node.bytes);
  if (node.tag === 0x17) { // UTCTime YYMMDDHHMMSSZ
    const yr = Number(s.slice(0, 2));
    return new Date(`${yr >= 50 ? 1900 + yr : 2000 + yr}-${s.slice(2,4)}-${s.slice(4,6)}T${s.slice(6,8)}:${s.slice(8,10)}:${s.slice(10,12)}Z`).toISOString();
  }
  return new Date(`${s.slice(0,4)}-${s.slice(4,6)}-${s.slice(6,8)}T${s.slice(8,10)}:${s.slice(10,12)}:${s.slice(12,14)}Z`).toISOString();
}
function decodeName(seq) {
  const parts = [];
  for (const rdn of seq.children) {
    for (const atv of rdn.children) {
      if (atv.children.length < 2) continue;
      const oid = decodeOid(atv.children[0].bytes);
      const val = new TextDecoder().decode(atv.children[1].bytes);
      parts.push(`${X509_OIDS[oid] || oid}=${val}`);
    }
  }
  return parts.join(', ');
}
function parseX509Pem(pem) {
  const b64 = String(pem).replace(/-----[^-]+-----/g, '').replace(/\s+/g, '');
  if (!b64) throw new Error('Paste a PEM certificate (-----BEGIN CERTIFICATE----- …)');
  const der = base64ToBytes(b64);
  const cert = parseAsn1(der, 0);
  const tbs = cert.children[0];
  if (!tbs || !tbs.children.length) throw new Error('Invalid X.509 DER structure');
  let i = 0, version = 1;
  if (tbs.children[0].tag === 0xa0) { version = (tbs.children[0].children[0].bytes[0] || 0) + 1; i = 1; }
  const serial = [...tbs.children[i++].bytes].map(b => b.toString(16).padStart(2, '0')).join(':');
  const sigOid = decodeOid(tbs.children[i++].children[0].bytes);
  const issuer = decodeName(tbs.children[i++]);
  const validity = tbs.children[i++];
  const notBefore = decodeAsn1Time(validity.children[0]);
  const notAfter = decodeAsn1Time(validity.children[1]);
  const subject = decodeName(tbs.children[i++]);
  const spki = tbs.children[i++];
  const pubAlgOid = spki?.children?.[0]?.children?.[0] ? decodeOid(spki.children[0].children[0].bytes) : '';
  const sans = [];
  for (let k = i; k < tbs.children.length; k++) {
    if (tbs.children[k].tag === 0xa3) {
      const exts = tbs.children[k].children[0]?.children || [];
      for (const ext of exts) {
        const oid = decodeOid(ext.children[0].bytes);
        if (oid === '2.5.29.17') {
          const oct = ext.children[ext.children.length - 1];
          const gnSeq = parseAsn1(oct.bytes, 0);
          for (const gn of gnSeq.children) {
            if (gn.tag === 0x82) sans.push('DNS:' + new TextDecoder().decode(gn.bytes));
            else if (gn.tag === 0x87 && gn.bytes.length === 4) sans.push('IP:' + [...gn.bytes].join('.'));
          }
        }
      }
    }
  }
  const daysLeft = Math.floor((Date.parse(notAfter) - Date.now()) / 86400000);
  return {
    version: 'v' + version,
    serialNumber: serial,
    signatureAlgorithm: X509_OIDS[sigOid] || sigOid,
    publicKeyAlgorithm: X509_OIDS[pubAlgOid] || pubAlgOid,
    issuer,
    subject,
    notBefore,
    notAfter,
    status: daysLeft < 0 ? `EXPIRED (${Math.abs(daysLeft)} days ago)` : `VALID (${daysLeft} days remaining)`,
    subjectAltNames: sans,
  };
}

/* ---------- 0i. Invisible / Zero-Width Character Inspector ---------- */
const INVISIBLE_MAP = {
  0x200b: 'ZWSP (Zero-Width Space)', 0x200c: 'ZWNJ (Zero-Width Non-Joiner)', 0x200d: 'ZWJ (Zero-Width Joiner)',
  0xfeff: 'BOM / ZWNBSP', 0x00a0: 'NBSP (Non-Breaking Space)', 0x2060: 'WJ (Word Joiner)',
  0x00ad: 'SHY (Soft Hyphen)', 0x3000: 'IDSP (Full-Width Space)', 0x2028: 'Line Separator',
  0x2029: 'Paragraph Separator', 0x202a: 'LRE (Bidi)', 0x202b: 'RLE (Bidi)', 0x202c: 'PDF (Bidi)',
  0x202d: 'LRO (Bidi)', 0x202e: 'RLO (Bidi Override!)', 0x2066: 'LRI (Bidi)', 0x2067: 'RLI (Bidi)',
};
function inspectInvisibleChars(str) {
  const hits = [];
  let idx = 0;
  for (const ch of String(str)) {
    const cp = ch.codePointAt(0);
    if (INVISIBLE_MAP[cp]) {
      hits.push({ index: idx, codepoint: 'U+' + cp.toString(16).toUpperCase().padStart(4, '0'), name: INVISIBLE_MAP[cp] });
    }
    idx++;
  }
  return hits;
}
function stripInvisibleChars(str) {
  let out = '';
  for (const ch of String(str)) {
    const cp = ch.codePointAt(0);
    if (cp === 0x00a0 || cp === 0x3000) out += ' ';
    else if (!INVISIBLE_MAP[cp]) out += ch;
  }
  return out;
}

/* ---------- 0j. Secret & PII Redactor (pure JS, zero deps) ---------- */
function luhnCheck(digits) {
  let sum = 0, alt = false;
  for (let i = digits.length - 1; i >= 0; i--) {
    let n = digits.charCodeAt(i) - 48;
    if (n < 0 || n > 9) return false;
    if (alt) { n *= 2; if (n > 9) n -= 9; }
    sum += n;
    alt = !alt;
  }
  return sum > 0 && sum % 10 === 0;
}

function redactPii(input, opts = {}) {
  const cfg = { keys: true, emails: true, phones: true, ids: true, cards: true, ips: true, mode: 'label', ...opts };
  const counts = { keys: 0, emails: 0, cards: 0, ids: 0, ips: 0, phones: 0 };
  const tok = (cat, lbl) => { counts[cat]++; return cfg.mode === 'mask' ? '••••••••' : `[REDACTED_${lbl}]`; };
  let s = String(input ?? '');

  if (cfg.keys) {
    s = s.replace(/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g, () => tok('keys', 'KEY'));
    s = s.replace(/\b(?:sk-(?:proj-|ant-|live_|test_)?[A-Za-z0-9_-]{16,}|(?:pk|rk)_(?:live|test)_[A-Za-z0-9]{16,}|whsec_[A-Za-z0-9]{16,})\b/g, () => tok('keys', 'KEY'));
    s = s.replace(/\b(?:gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})\b/g, () => tok('keys', 'KEY'));
    s = s.replace(/\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g, () => tok('keys', 'KEY'));
    s = s.replace(/\bAIza[0-9A-Za-z_-]{35}\b/g, () => tok('keys', 'KEY'));
    s = s.replace(/\bxox[baprs]-[0-9A-Za-z-]{10,}\b/g, () => tok('keys', 'KEY'));
    s = s.replace(/\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g, () => tok('keys', 'KEY'));
    s = s.replace(/(\bBearer\s+)[A-Za-z0-9._~+/-]{16,}=*/gi, (_, p) => p + tok('keys', 'KEY'));
    s = s.replace(/((?:password|passwd|secret|api[_-]?key|access[_-]?token)\s*[:=]\s*["']?)([^\s"',;}{]{6,})(["']?)/gi,
      (full, pre, val, suf) => (val.includes('REDACTED_') || val === '••••••••') ? full : pre + tok('keys', 'KEY') + suf);
  }
  if (cfg.emails) {
    s = s.replace(/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g, () => tok('emails', 'EMAIL'));
  }
  if (cfg.cards) {
    s = s.replace(/\b(?:\d[ -]*?){13,19}\b/g, m => {
      const d = m.replace(/\D/g, '');
      return (d.length >= 13 && d.length <= 19 && luhnCheck(d)) ? tok('cards', 'CARD') : m;
    });
  }
  if (cfg.ids) {
    s = s.replace(/\b[1-9]\d{5}(?:19|20)\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])\d{3}[\dXx]\b/g, () => tok('ids', 'ID'));
    s = s.replace(/\b\d{3}-\d{2}-\d{4}\b/g, () => tok('ids', 'ID'));
    s = s.replace(/\b[A-Z]{1,2}\d{6}\(?[0-9A]\)?/g, () => tok('ids', 'ID'));
  }
  if (cfg.ips) {
    s = s.replace(/\b(?:(?:25[0-5]|2[0-4]\d|[01]?\d\d?)\.){3}(?:25[0-5]|2[0-4]\d|[01]?\d\d?)\b/g, () => tok('ips', 'IP'));
  }
  if (cfg.phones) {
    s = s.replace(/(?:\+\d{1,3}[\s.-]?)?(?:\(\d{2,4}\)[\s.-]?|\b(?:[4-9]\d{3}|[2-9]\d{2})[\s.-])\d{3,4}(?:[\s.-]\d{3,4})?\b/g, m => {
      if (/^\d{4}-\d{2}-\d{2}$/.test(m.trim()) || m.includes('REDACTED')) return m;
      return tok('phones', 'PHONE');
    });
  }
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  return { text: s, counts, total };
}

/* ---------- 0k. HTML → Clean Markdown for LLMs (pure JS, zero deps) ---------- */
function decodeHtmlEntities(str) {
  const named = {
    amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ',
    mdash: '—', ndash: '–', hellip: '…', lsquo: '‘', rsquo: '’',
    ldquo: '“', rdquo: '”', copy: '©', reg: '®', trade: '™', bull: '•',
    middot: '·', times: '×', divide: '÷', laquo: '«', raquo: '»',
  };
  return String(str).replace(/&(#x[0-9a-fA-F]+|#\d+|[a-zA-Z]+);/g, (m, ent) => {
    if (ent[0] === '#') {
      const code = ent[1] === 'x' || ent[1] === 'X' ? parseInt(ent.slice(2), 16) : parseInt(ent.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : m;
    }
    const key = ent.toLowerCase();
    return Object.prototype.hasOwnProperty.call(named, key) ? named[key] : m;
  });
}

function htmlToMarkdown(html, opts = {}) {
  const cfg = { stripBoilerplate: true, stripLinks: false, stripImages: false, ...opts };
  let s = String(html ?? '').replace(/\r\n?/g, '\n');

  // Remove HTML comments & non-content tags
  s = s.replace(/<!--[\s\S]*?-->/g, '');
  s = s.replace(/<(script|style|noscript|template|svg)\b[^>]*>[\s\S]*?<\/\1>/gi, '');

  // If boilerplate stripping is enabled, prefer <main>/<article> context when stripping header/aside
  if (cfg.stripBoilerplate) {
    s = s.replace(/<(nav|footer)\b[^>]*>[\s\S]*?<\/\1>/gi, '');
    if (/<(main|article)\b/i.test(s)) {
      s = s.replace(/<(header|aside)\b[^>]*>[\s\S]*?<\/\1>/gi, '');
    }
  }

  // Protect <pre> blocks with placeholders
  const codeBlocks = [];
  s = s.replace(/<pre\b[^>]*>([\s\S]*?)<\/pre>/gi, (_, inner) => {
    let lang = '';
    const codeMatch = inner.match(/<code\b([^>]*)>([\s\S]*?)<\/code>/i);
    let body = inner;
    if (codeMatch) {
      const clsMatch = codeMatch[1].match(/(?:language-|lang-)([a-zA-Z0-9_+#.-]+)/i)
        || codeMatch[1].match(/data-lang=["']([a-zA-Z0-9_+#.-]+)["']/i);
      if (clsMatch) lang = clsMatch[1].toLowerCase();
      body = codeMatch[2];
    }
    body = decodeHtmlEntities(body.replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '')).replace(/^\n+|\n+$/g, '');
    const idx = codeBlocks.push(`\n\n\`\`\`${lang}\n${body}\n\`\`\`\n\n`) - 1;
    return `\u0000CODEBLOCK_${idx}\u0000`;
  });

  // Inline code placeholders so tags/markdown chars inside stay literal
  const inlineCodes = [];
  s = s.replace(/<code\b[^>]*>([\s\S]*?)<\/code>/gi, (_, inner) => {
    const clean = decodeHtmlEntities(inner.replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim();
    if (!clean) return '';
    const tick = clean.includes('`') ? '``' : '`';
    const idx = inlineCodes.push(`${tick}${clean}${tick}`) - 1;
    return `\u0000INLINECODE_${idx}\u0000`;
  });

  // Convert HTML tables to GFM pipe tables
  s = s.replace(/<table\b[^>]*>([\s\S]*?)<\/table>/gi, (_, tableInner) => {
    const rows = [];
    const rowRe = /<tr\b[^>]*>([\s\S]*?)<\/tr>/gi;
    let rm;
    while ((rm = rowRe.exec(tableInner))) {
      const cells = [];
      const cellRe = /<(th|td)\b[^>]*>([\s\S]*?)<\/\1>/gi;
      let cm;
      while ((cm = cellRe.exec(rm[1]))) {
        let cell = cm[2]
          .replace(/<br\s*\/?>/gi, ' ')
          .replace(/<(strong|b)\b[^>]*>([\s\S]*?)<\/\1>/gi, (_, _t, c) => `**${c.trim()}**`)
          .replace(/<(em|i)\b[^>]*>([\s\S]*?)<\/\1>/gi, (_, _t, c) => `*${c.trim()}*`)
          .replace(/<a\b[^>]*href=["']([^"']*)["'][^>]*>([\s\S]*?)<\/a>/gi, (_, href, txt) => {
            const label = decodeHtmlEntities(txt.replace(/<[^>]+>/g, '')).trim() || href;
            return cfg.stripLinks ? label : `[${label}](${href})`;
          })
          .replace(/<[^>]+>/g, '');
        cell = decodeHtmlEntities(cell).replace(/\s+/g, ' ').replace(/\|/g, '\\|').trim();
        cells.push(cell);
      }
      if (cells.length) rows.push(cells);
    }
    if (!rows.length) return '';
    const cols = Math.max(...rows.map(r => r.length));
    const pad = r => Array.from({ length: cols }, (_, i) => r[i] ?? '');
    const head = `| ${pad(rows[0]).join(' | ')} |`;
    const sep = `| ${Array(cols).fill('---').join(' | ')} |`;
    const body = rows.slice(1).map(r => `| ${pad(r).join(' | ')} |`).join('\n');
    return `\n\n${head}\n${sep}${body ? '\n' + body : ''}\n\n`;
  });

  // Images
  s = s.replace(/<img\b([^>]*)\/?\s*>/gi, (_, attrs) => {
    if (cfg.stripImages) return '';
    const srcM = attrs.match(/\bsrc=["']([^"']*)["']/i);
    const altM = attrs.match(/\balt=["']([^"']*)["']/i);
    const src = srcM ? srcM[1].trim() : '';
    const alt = altM ? decodeHtmlEntities(altM[1]).trim() : '';
    return src ? `![${alt}](${src})` : '';
  });

  // Headings
  s = s.replace(/<h([1-6])\b[^>]*>([\s\S]*?)<\/h\1>/gi, (_, lvl, inner) => {
    const clean = decodeHtmlEntities(inner.replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim();
    return clean ? `\n\n${'#'.repeat(Number(lvl))} ${clean}\n\n` : '';
  });

  // Horizontal rules & line breaks
  s = s.replace(/<hr\b[^>]*\/?>/gi, '\n\n---\n\n');
  s = s.replace(/<br\s*\/?>/gi, '\n');

  // Inline emphasis
  s = s.replace(/<(strong|b)\b[^>]*>([\s\S]*?)<\/\1>/gi, (_, _t, c) => {
    const t = c.trim();
    return t ? `**${t}**` : '';
  });
  s = s.replace(/<(em|i)\b[^>]*>([\s\S]*?)<\/\1>/gi, (_, _t, c) => {
    const t = c.trim();
    return t ? `*${t}*` : '';
  });
  s = s.replace(/<(del|s|strike)\b[^>]*>([\s\S]*?)<\/\1>/gi, (_, _t, c) => {
    const t = c.trim();
    return t ? `~~${t}~~` : '';
  });

  // Links
  s = s.replace(/<a\b[^>]*href=["']([^"']*)["'][^>]*>([\s\S]*?)<\/a>/gi, (_, href, inner) => {
    const label = decodeHtmlEntities(inner.replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim();
    const url = href.trim();
    if (!label && !url) return '';
    if (cfg.stripLinks || !url || /^javascript:/i.test(url)) return label || '';
    return `[${label || url}](${url})`;
  });

  // Lists (handle nested ul/ol from innermost outward)
  const convertLists = input => {
    let cur = input;
    let prev;
    let guard = 0;
    const listRe = /<(ul|ol)\b[^>]*>((?:(?!<(?:ul|ol)\b)[\s\S])*?)<\/\1>/gi;
    do {
      prev = cur;
      cur = cur.replace(listRe, (_, tag, inner) => {
        const isOrd = tag.toLowerCase() === 'ol';
        let n = 1;
        const items = [];
        const liRe = /<li\b[^>]*>([\s\S]*?)<\/li>/gi;
        let lm;
        while ((lm = liRe.exec(inner))) {
          const itemLines = lm[1]
            .replace(/<\/?(p|div)\b[^>]*>/gi, '\n')
            .replace(/<[^>]+>/g, '')
            .split('\n')
            .map(l => decodeHtmlEntities(l).trimEnd())
            .filter((l, idx, arr) => l.trim() || (idx > 0 && idx < arr.length - 1));
          if (!itemLines.length) continue;
          const prefix = isOrd ? `${n++}. ` : '- ';
          const indent = ' '.repeat(prefix.length);
          const first = itemLines[0].trim();
          const rest = itemLines.slice(1).map(l => (l.trim() ? indent + l : '')).filter(Boolean);
          items.push(prefix + first + (rest.length ? '\n' + rest.join('\n') : ''));
        }
        return items.length ? `\n\n${items.join('\n')}\n\n` : '';
      });
    } while (cur !== prev && ++guard < 8);
    return cur;
  };
  s = convertLists(s);

  // Blockquotes
  s = s.replace(/<blockquote\b[^>]*>([\s\S]*?)<\/blockquote>/gi, (_, inner) => {
    const body = inner
      .replace(/<\/?(p|div)\b[^>]*>/gi, '\n')
      .replace(/<[^>]+>/g, '')
      .split('\n')
      .map(l => decodeHtmlEntities(l).trim())
      .filter(Boolean)
      .map(l => `> ${l}`)
      .join('\n');
    return body ? `\n\n${body}\n\n` : '';
  });

  // Paragraph / container breaks
  s = s.replace(/<\/?(p|div|section|article|main|header|aside|figure|figcaption|tr|dd|dt|dl)\b[^>]*>/gi, '\n\n');
  s = s.replace(/<[^>]+>/g, '');
  s = decodeHtmlEntities(s);

  // Restore inline code and fenced code blocks
  s = s.replace(/\u0000INLINECODE_(\d+)\u0000/g, (_, i) => inlineCodes[Number(i)] ?? '');
  s = s.replace(/\u0000CODEBLOCK_(\d+)\u0000/g, (_, i) => codeBlocks[Number(i)] ?? '');

  // Clean whitespace
  return s
    .split('\n')
    .map(l => l.replace(/[ \t]+$/g, ''))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/* ---------- 0l. Pure-JS LLM Token Estimator (BPE-inspired heuristic) ---------- */
function estimateTokens(input) {
  const text = String(input ?? '');
  const chars = text.length;
  const trimmed = text.trim();
  const words = trimmed ? trimmed.split(/\s+/).length : 0;
  const lines = text ? text.split('\n').length : 0;
  const bytes = new TextEncoder().encode(text).length;

  if (!text) {
    return { chars: 0, words: 0, lines: 0, bytes: 0, cjkChars: 0, o200k: 0, cl100k: 0, claude: 0, gemini: 0, segments: [] };
  }

  const cjkRe = /[\u4e00-\u9fff\u3400-\u4dbf\u3040-\u30ff\uac00-\ud7af]/;
  const pieceRe = /[\u4e00-\u9fff\u3400-\u4dbf\u3040-\u30ff\uac00-\ud7af]|[\uD800-\uDBFF][\uDC00-\uDFFF]| ?[A-Za-z]+|\d{1,3}|[^\sA-Za-z0-9\u4e00-\u9fff\u3400-\u4dbf\u3040-\u30ff\uac00-\ud7af\uD800-\uDFFF]+|\r?\n|[ \t]+/g;

  let cjkChars = 0;
  let nonCjkTokens = 0;
  const segments = [];
  let m;

  while ((m = pieceRe.exec(text)) !== null) {
    const raw = m[0];
    let tok = 1;
    if (cjkRe.test(raw)) {
      cjkChars += raw.length;
      tok = raw.length;
    } else if (/^ ?[A-Za-z]+$/.test(raw)) {
      const letters = raw.trim();
      if (letters.length > 7) {
        const parts = [];
        for (let i = 0; i < raw.length; i += 5) parts.push(raw.slice(i, i + 5));
        for (const p of parts) {
          nonCjkTokens += 1;
          if (segments.length < 1200) segments.push({ text: p, tokens: 1 });
        }
        continue;
      }
      nonCjkTokens += 1;
    } else if (/^[ \t]+$/.test(raw)) {
      tok = raw.length > 3 ? Math.ceil(raw.length / 4) : 1;
      nonCjkTokens += raw.length > 3 ? Math.ceil(raw.length / 4) : 0.2;
    } else if (raw === '\n' || raw === '\r\n') {
      nonCjkTokens += 0.9;
    } else if (/^[^\w\s]+$/.test(raw)) {
      tok = raw.length > 2 ? Math.ceil(raw.length / 2) : 1;
      nonCjkTokens += tok;
    } else {
      nonCjkTokens += 1;
    }
    if (segments.length < 1200) segments.push({ text: raw, tokens: tok });
  }

  const o200k = Math.max(1, Math.round(cjkChars * 1.15 + nonCjkTokens * 1.0));
  const cl100k = Math.max(1, Math.round(cjkChars * 1.75 + nonCjkTokens * 1.05));
  const claude = Math.max(1, Math.round(cjkChars * 1.45 + nonCjkTokens * 1.04));
  const gemini = Math.max(1, Math.round(cjkChars * 1.10 + nonCjkTokens * 0.98));

  return { chars, words, lines, bytes, cjkChars, o200k, cl100k, claude, gemini, segments };
}

/* ---------- 0m. Pure-JS 1D Barcode Encoder & SVG Renderer ---------- */
const C128_PATTERNS = [
  '212222','222122','222221','121223','121322','131222','122213','122312','132212','221213',
  '221312','231212','112232','122132','122231','113222','123122','123221','223211','221132',
  '221231','213212','223112','312131','311222','321122','321221','312212','322112','322211',
  '212123','212321','232121','111323','131123','131321','112313','132113','132311','211313',
  '231113','231311','112133','112331','132131','113123','113321','133121','313121','211331',
  '231131','213113','213311','213131','311123','311321','331121','312113','312311','332111',
  '314111','221411','431111','111224','111422','121124','121421','141122','141221','112214',
  '112412','122114','122411','142112','142211','241211','221114','413111','241112','134111',
  '111242','121142','121241','114212','124112','124211','411212','421112','421211','212141',
  '214121','412121','111143','111341','131141','114113','114311','411113','411311','113141',
  '114131','311141','411131','211412','211214','211232','2331112'
];
const widthsToBits = w => {
  let out = '';
  for (let i = 0; i < w.length; i++) out += (i % 2 === 0 ? '1' : '0').repeat(Number(w[i]));
  return out;
};
const EAN_L = ['0001101','0011001','0010011','0111101','0100011','0110001','0101111','0111011','0110111','0001011'];
const EAN_G = ['0100111','0110011','0011011','0100001','0011101','0111001','0000101','0010001','0001001','0010111'];
const EAN_R = ['1110010','1100110','1101100','1000010','1011100','1001110','1010000','1000100','1001000','1110100'];
const EAN_PARITY = ['LLLLLL','LLGLGG','LLGGLG','LLGGGL','LGLLGG','LGGLLG','LGGGLL','LGLGLG','LGLGGL','LGGLGL'];
const C39_MAP = {
  '0':'nnnwwnwnn','1':'wnnwnnnnw','2':'nnwwnnnnw','3':'wnwwnnnnn','4':'nnnwwnnnw','5':'wnnwwnnnn',
  '6':'nnwwwnnnn','7':'nnnwnnwnw','8':'wnnwnnwnn','9':'nnwwnnwnn','A':'wnnnnwnnw','B':'nnwnnwnnw',
  'C':'wnwnnwnnn','D':'nnnnwwnnw','E':'wnnnwwnnn','F':'nnwnwwnnn','G':'nnnnnwwnw','H':'wnnnnwwnn',
  'I':'nnwnnwwnn','J':'nnnnwwwnn','K':'wnnnnnnww','L':'nnwnnnnww','M':'wnwnnnnwn','N':'nnnnwnnww',
  'O':'wnnnwnnwn','P':'nnwnwnnwn','Q':'nnnnnnwww','R':'wnnnnnwwn','S':'nnwnnnwwn','T':'nnnnwnwwn',
  'U':'wwnnnnnnw','V':'nwwnnnnnw','W':'wwwnnnnnn','X':'nwnnwnnnw','Y':'wwnnwnnnn','Z':'nwwnwnnnn',
  '-':'nwnnnnwnw','.':'wwnnnnwnn',' ':'nwwnnnwnn','$':'nwnwnwnnn','/':'nwnwnnnwn','+':'nwnnnwnwn',
  '%':'nnnwnwnwn','*':'nwnnwnwnn'
};
const ITF_MAP = ['nnwwn','wnnnw','nwnnw','wwnnn','nnwnw','wnwnn','nwwnn','nnnww','wnnwn','nwnwn'];

function ean13CheckDigit(d12) {
  let sum = 0;
  for (let i = 0; i < 12; i++) sum += Number(d12[i]) * (i % 2 === 0 ? 1 : 3);
  return String((10 - (sum % 10)) % 10);
}
function upcaCheckDigit(d11) {
  let sum = 0;
  for (let i = 0; i < 11; i++) sum += Number(d11[i]) * (i % 2 === 0 ? 3 : 1);
  return String((10 - (sum % 10)) % 10);
}
function encodeEan13Bits(d13) {
  const parity = EAN_PARITY[Number(d13[0])];
  let bits = '101';
  for (let i = 1; i <= 6; i++) {
    const dig = Number(d13[i]);
    bits += parity[i - 1] === 'L' ? EAN_L[dig] : EAN_G[dig];
  }
  bits += '01010';
  for (let i = 7; i <= 12; i++) bits += EAN_R[Number(d13[i])];
  return bits + '101';
}

function encodeBarcode(value, format = 'code128') {
  const fmt = String(format || 'code128').toLowerCase().replace(/[^a-z0-9]/g, '');
  const raw = String(value ?? '');
  if (!raw.length) throw new Error('Barcode value is empty.');

  if (fmt === 'code128') {
    const codes = [104]; // Start B
    for (let i = 0; i < raw.length; i++) {
      const ch = raw.charCodeAt(i);
      if (ch < 32 || ch > 126) throw new Error('Code 128 B supports printable ASCII characters (32–126).');
      codes.push(ch - 32);
    }
    let check = codes[0];
    for (let i = 1; i < codes.length; i++) check += codes[i] * i;
    codes.push(check % 103);
    codes.push(106); // Stop
    return { format: 'code128', value: raw, display: raw, modules: codes.map(c => widthsToBits(C128_PATTERNS[c])).join('') };
  }

  if (fmt === 'ean13') {
    const digits = raw.replace(/\s+/g, '');
    if (!/^\d{12,13}$/.test(digits)) throw new Error('EAN-13 requires 12 digits (auto check digit) or 13 digits.');
    const d12 = digits.slice(0, 12);
    const cd = ean13CheckDigit(d12);
    if (digits.length === 13 && digits[12] !== cd) throw new Error(`Invalid EAN-13 check digit (expected ${cd}, got ${digits[12]}).`);
    const full = d12 + cd;
    return { format: 'ean13', value: full, display: `${full[0]} ${full.slice(1, 7)} ${full.slice(7)}`, modules: encodeEan13Bits(full) };
  }

  if (fmt === 'upca') {
    const digits = raw.replace(/\s+/g, '');
    if (!/^\d{11,12}$/.test(digits)) throw new Error('UPC-A requires 11 digits (auto check digit) or 12 digits.');
    const d11 = digits.slice(0, 11);
    const cd = upcaCheckDigit(d11);
    if (digits.length === 12 && digits[11] !== cd) throw new Error(`Invalid UPC-A check digit (expected ${cd}, got ${digits[11]}).`);
    const full = d11 + cd;
    return { format: 'upca', value: full, display: `${full[0]} ${full.slice(1, 6)} ${full.slice(6, 11)} ${full[11]}`, modules: encodeEan13Bits('0' + full) };
  }

  if (fmt === 'code39') {
    const up = raw.toUpperCase();
    for (const ch of up) {
      if (!C39_MAP[ch] || ch === '*') throw new Error(`Code 39 does not support character "${ch}".`);
    }
    const seq = '*' + up + '*';
    let bits = '';
    for (let i = 0; i < seq.length; i++) {
      const pat = C39_MAP[seq[i]];
      for (let j = 0; j < 9; j++) bits += (j % 2 === 0 ? '1' : '0').repeat(pat[j] === 'w' ? 3 : 1);
      if (i < seq.length - 1) bits += '0';
    }
    return { format: 'code39', value: up, display: up, modules: bits };
  }

  if (fmt === 'itf') {
    let digits = raw.replace(/\s+/g, '');
    if (!/^\d+$/.test(digits)) throw new Error('ITF (Interleaved 2 of 5) supports digits only.');
    if (digits.length % 2 === 1) digits = '0' + digits;
    let bits = '1010';
    for (let i = 0; i < digits.length; i += 2) {
      const bPat = ITF_MAP[Number(digits[i])];
      const sPat = ITF_MAP[Number(digits[i + 1])];
      for (let j = 0; j < 5; j++) {
        bits += '1'.repeat(bPat[j] === 'w' ? 3 : 1);
        bits += '0'.repeat(sPat[j] === 'w' ? 3 : 1);
      }
    }
    bits += '11101';
    return { format: 'itf', value: digits, display: digits, modules: bits };
  }

  throw new Error(`Unsupported barcode format "${format}".`);
}

function barcodeToSvg(value, opts = {}) {
  const cfg = {
    format: 'code128', barWidth: 2, height: 70, quietZone: 10,
    showText: true, fg: '#000000', bg: '#ffffff', title: '', subtitle: '',
    ...opts,
  };
  const enc = encodeBarcode(value, cfg.format);
  const bw = Math.max(0.5, Number(cfg.barWidth) || 2);
  const bh = Math.max(20, Number(cfg.height) || 70);
  const qz = Math.max(0, Number(cfg.quietZone) ?? 10) * bw;
  const topPad = (cfg.title ? 18 : 8) + (cfg.subtitle ? 13 : 0);
  const botPad = cfg.showText ? 20 : 8;
  const w = Math.ceil(enc.modules.length * bw + qz * 2);
  const h = Math.ceil(topPad + bh + botPad);

  const rects = [];
  let i = 0;
  while (i < enc.modules.length) {
    if (enc.modules[i] === '1') {
      const start = i;
      while (i < enc.modules.length && enc.modules[i] === '1') i++;
      const x = (qz + start * bw).toFixed(2).replace(/\.00$/, '');
      const rw = ((i - start) * bw).toFixed(2).replace(/\.00$/, '');
      rects.push(`<rect x="${x}" y="${topPad}" width="${rw}" height="${bh}"/>`);
    } else i++;
  }

  const cx = (w / 2).toFixed(1).replace(/\.0$/, '');
  const parts = [`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">`];
  if (cfg.bg && cfg.bg !== 'transparent') parts.push(`<rect width="${w}" height="${h}" fill="${esc(cfg.bg)}"/>`);
  if (cfg.title) parts.push(`<text x="${cx}" y="14" text-anchor="middle" font-family="system-ui,-apple-system,sans-serif" font-size="11.5" font-weight="700" fill="${esc(cfg.fg)}">${esc(cfg.title)}</text>`);
  if (cfg.subtitle) parts.push(`<text x="${cx}" y="${cfg.title ? 27 : 14}" text-anchor="middle" font-family="system-ui,-apple-system,sans-serif" font-size="10.5" font-weight="600" fill="${esc(cfg.fg)}">${esc(cfg.subtitle)}</text>`);
  parts.push(`<g fill="${esc(cfg.fg)}">${rects.join('')}</g>`);
  if (cfg.showText) parts.push(`<text x="${cx}" y="${topPad + bh + 14}" text-anchor="middle" font-family="ui-monospace,SFMono-Regular,Menlo,monospace" font-size="12" fill="${esc(cfg.fg)}">${esc(enc.display)}</text>`);
  parts.push('</svg>');
  return parts.join('');
}

/* ---------- 0n. Pure-JS Bank Statement Row Parser & CSV Exporter ---------- */
const MONTH_IDX = { jan:1, feb:2, mar:3, apr:4, may:5, jun:6, jul:7, aug:8, sep:9, oct:10, nov:11, dec:12 };
function normalizeBankDate(raw, defaultYear) {
  const s = String(raw || '').trim();
  let m;
  if ((m = s.match(/^(\d{4})[\/-](\d{1,2})[\/-](\d{1,2})$/))) {
    return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  }
  if ((m = s.match(/^(\d{1,2})[\/-](\d{1,2})[\/-](\d{2,4})$/))) {
    const yr = m[3].length === 2 ? (Number(m[3]) >= 70 ? '19' + m[3] : '20' + m[3]) : m[3];
    return `${yr}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  }
  if ((m = s.match(/^(\d{1,2})\s+([A-Za-z]{3})[a-z]*(?:\s+(\d{2,4}))?$/))) {
    const mo = MONTH_IDX[m[2].toLowerCase()];
    if (mo) {
      const yr = m[3] ? (m[3].length === 2 ? '20' + m[3] : m[3]) : String(defaultYear);
      return `${yr}-${String(mo).padStart(2, '0')}-${m[1].padStart(2, '0')}`;
    }
  }
  if ((m = s.match(/^([A-Za-z]{3})[a-z]*\s+(\d{1,2})(?:,?\s+(\d{2,4}))?$/))) {
    const mo = MONTH_IDX[m[1].toLowerCase()];
    if (mo) {
      const yr = m[3] ? (m[3].length === 2 ? '20' + m[3] : m[3]) : String(defaultYear);
      return `${yr}-${String(mo).padStart(2, '0')}-${m[2].padStart(2, '0')}`;
    }
  }
  return s;
}
function parseBankAmount(raw, eu = false) {
  let s = String(raw || '').trim();
  if (!s) return null;
  const orig = s;
  let neg = false, tag = '';
  if (/^\(.*\)$/.test(s)) { neg = true; s = s.slice(1, -1).trim(); }
  if (/\bDR\b/i.test(s)) { tag = 'DR'; neg = true; s = s.replace(/\bDR\b/gi, '').trim(); }
  if (/\bCR\b/i.test(s)) { tag = 'CR'; s = s.replace(/\bCR\b/gi, '').trim(); }
  s = s.replace(/^(?:HK\$|US\$|CA\$|AU\$|S\$|HKD|USD|EUR|GBP|CNY|RMB|\$|€|£|¥)\s*/i, '').trim();
  if (s.startsWith('-')) { neg = true; s = s.slice(1).trim(); }
  else if (s.startsWith('+')) { s = s.slice(1).trim(); }
  if (eu) {
    if (!/^\d{1,3}(?:\.\d{3})*,\d{2}$|^\d+,\d{2}$/.test(s)) return null;
    s = s.replace(/\./g, '').replace(',', '.');
  } else {
    if (!/^\d{1,3}(?:,\d{3})*\.\d{2}$|^\d+\.\d{2}$/.test(s)) return null;
    s = s.replace(/,/g, '');
  }
  const n = Number(s);
  if (!Number.isFinite(n)) return null;
  return { value: neg ? -n : n, abs: n, neg, tag, raw: orig };
}
const round2 = n => Math.round(n * 100) / 100;

function parseBankStatementRows(rows, opts = {}) {
  const profile = opts.profile || 'auto';
  const defaultYear = Number(opts.year) || new Date().getFullYear();
  const isEu = profile === 'eu';
  const dateLeadRe = /^(\d{4}[\/-]\d{1,2}[\/-]\d{1,2}|\d{1,2}[\/-]\d{1,2}[\/-]\d{2,4}|\d{1,2}\s+(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*(?:\s+\d{2,4})?|(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+\d{1,2}(?:,?\s+\d{2,4})?)\b/i;
  const noiseRe = /^(?:page\s+\d+(?:\s+of\s+\d+)?|continued\b|statement\s+period|account\s+number|account\s+no|currency|branch|generated\s+on)/i;
  const openRe = /(?:opening\s+balance|balance\s+brought\s+forward|b\/f\b|承前結餘|上期結餘)/i;
  const closeRe = /(?:closing\s+balance|ending\s+balance|balance\s+carried\s+forward|c\/f\b|本期結餘|結存)/i;
  const hdrDebitRe = /\b(?:debit|withdrawal|withdrawals|paid\s*out|dr)\b|支出|支取|提款/i;
  const hdrCreditRe = /\b(?:credit|deposit|deposits|paid\s*in|cr)\b|存入|存款|入賬/i;
  const hdrBalRe = /\b(?:balance|bal)\b|結餘|餘額/i;

  const cols = { debitX: null, creditX: null, balX: null };
  let openingBalance = null, closingBalance = null, prevBal = null;
  const txns = [];

  for (const row of rows || []) {
    const cells = (row.cells || []).filter(c => c && String(c.text || '').trim()).map(c => ({
      x: Number(c.x) || 0,
      text: String(c.text).trim(),
      w: Number(c.w) || 0,
    })).sort((a, b) => a.x - b.x);
    if (!cells.length) continue;
    const joined = cells.map(c => c.text).join(' ').replace(/\s+/g, ' ').trim();
    if (!joined) continue;

    // Learn column positions from header rows
    const hitsHeader = (hdrDebitRe.test(joined) ? 1 : 0) + (hdrCreditRe.test(joined) ? 1 : 0) + (hdrBalRe.test(joined) ? 1 : 0) + (/\bdate\b|日期/i.test(joined) ? 1 : 0);
    if (hitsHeader >= 2 && !dateLeadRe.test(joined)) {
      for (const c of cells) {
        if (hdrDebitRe.test(c.text) && cols.debitX === null) cols.debitX = c.x;
        else if (hdrCreditRe.test(c.text) && cols.creditX === null) cols.creditX = c.x;
        else if (hdrBalRe.test(c.text) && cols.balX === null) cols.balX = c.x;
      }
      continue;
    }

    if (noiseRe.test(joined)) continue;

    // Opening / Closing balance markers
    const amtCells = [];
    for (const c of cells) {
      const parsed = parseBankAmount(c.text, isEu);
      if (parsed) amtCells.push({ ...parsed, x: c.x });
    }
    if (openRe.test(joined)) {
      if (amtCells.length) {
        openingBalance = round2(amtCells[amtCells.length - 1].value);
        prevBal = openingBalance;
      }
      continue;
    }
    if (closeRe.test(joined) && !/deposit|withdrawal/i.test(joined)) {
      if (amtCells.length) closingBalance = round2(amtCells[amtCells.length - 1].value);
      continue;
    }

    // Check if row starts with a transaction date
    const dm = joined.match(dateLeadRe);
    if (dm && amtCells.length) {
      let dateStr = dm[1];
      let descParts = [];
      let usedDate = false;
      for (const c of cells) {
        if (amtCells.some(a => a.x === c.x && a.raw === c.text)) continue;
        let t = c.text;
        if (!usedDate) {
          const cm = t.match(dateLeadRe);
          if (cm) {
            dateStr = cm[1];
            t = t.slice(cm[0].length).trim();
            usedDate = true;
          }
        }
        if (t) descParts.push(t);
      }
      const normDate = normalizeBankDate(dateStr, defaultYear);
      let debit = 0, credit = 0, balance = null;

      if (amtCells.length >= 2) {
        // Last amount is usually running balance if balX matches or >=2 amounts on statement
        const last = amtCells[amtCells.length - 1];
        const looksLikeBal = cols.balX !== null ? Math.abs(last.x - cols.balX) < 60 : true;
        if (looksLikeBal) {
          balance = round2(last.value);
          const txAmts = amtCells.slice(0, -1);
          for (const a of txAmts) {
            if (cols.debitX !== null && cols.creditX !== null) {
              if (Math.abs(a.x - cols.debitX) <= Math.abs(a.x - cols.creditX)) debit += a.abs;
              else credit += a.abs;
            } else if (a.neg || a.tag === 'DR') debit += a.abs;
            else if (a.tag === 'CR') credit += a.abs;
            else if (prevBal !== null && Math.abs((prevBal - a.abs) - balance) < 0.03) debit += a.abs;
            else if (prevBal !== null && Math.abs((prevBal + a.abs) - balance) < 0.03) credit += a.abs;
            else debit += a.abs;
          }
        } else {
          for (const a of amtCells) {
            if (a.neg || a.tag === 'DR') debit += a.abs;
            else credit += a.abs;
          }
        }
      } else {
        const a = amtCells[0];
        if (cols.debitX !== null && cols.creditX !== null) {
          if (Math.abs(a.x - cols.debitX) <= Math.abs(a.x - cols.creditX)) debit = a.abs;
          else credit = a.abs;
        } else if (a.neg || a.tag === 'DR') debit = a.abs;
        else credit = a.abs;
      }

      debit = round2(debit);
      credit = round2(credit);
      let reconciled = null;
      if (balance !== null && prevBal !== null) {
        const expected = round2(prevBal + credit - debit);
        reconciled = Math.abs(expected - balance) <= 0.02;
        if (!reconciled && debit > 0 && credit === 0 && Math.abs(round2(prevBal + debit) - balance) <= 0.02) {
          credit = debit; debit = 0; reconciled = true;
        } else if (!reconciled && credit > 0 && debit === 0 && Math.abs(round2(prevBal - credit) - balance) <= 0.02) {
          debit = credit; credit = 0; reconciled = true;
        }
      }
      if (balance !== null) prevBal = balance;
      txns.push({
        date: normDate,
        description: descParts.join(' ').replace(/\s+/g, ' ').trim(),
        debit, credit, balance,
        page: row.page || 1,
        reconciled,
      });
      continue;
    }

    // Continuation line for previous transaction description
    if (txns.length && amtCells.length === 0 && joined.length < 140 && !/^(?:date|particulars|description)\b/i.test(joined)) {
      txns[txns.length - 1].description = (txns[txns.length - 1].description + ' ' + joined).trim();
    }
  }

  const totalDebit = round2(txns.reduce((a, t) => a + (t.debit || 0), 0));
  const totalCredit = round2(txns.reduce((a, t) => a + (t.credit || 0), 0));
  const mismatchCount = txns.filter(t => t.reconciled === false).length;
  return {
    openingBalance,
    closingBalance: closingBalance !== null ? closingBalance : (txns.length ? txns[txns.length - 1].balance : null),
    transactions: txns,
    summary: { count: txns.length, totalDebit, totalCredit, net: round2(totalCredit - totalDebit), mismatchCount },
    detectedColumns: cols,
  };
}

function bankTransactionsToCsv(transactions, opts = {}) {
  const cfg = { format: 'standard', bom: true, safeExcel: true, ...opts };
  const cell = v => {
    let s = v === null || v === undefined ? '' : String(v);
    if (cfg.safeExcel && typeof v === 'string' && /^[=+\-@\t\r]/.test(s)) s = "'" + s;
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const numStr = n => (n === null || n === undefined || n === 0) ? '' : Number(n).toFixed(2);
  let lines;
  if (cfg.format === 'quickbooks') {
    lines = ['Date,Description,Amount'];
    for (const t of transactions || []) {
      const amt = round2((Number(t.credit) || 0) - (Number(t.debit) || 0));
      lines.push([cell(t.date), cell(t.description), amt.toFixed(2)].join(','));
    }
  } else {
    lines = ['Date,Description,Debit,Credit,Balance'];
    for (const t of transactions || []) {
      lines.push([
        cell(t.date),
        cell(t.description),
        numStr(t.debit),
        numStr(t.credit),
        t.balance === null || t.balance === undefined ? '' : Number(t.balance).toFixed(2),
      ].join(','));
    }
  }
  return (cfg.bom ? '\uFEFF' : '') + lines.join('\r\n');
}

function parseInvoiceText(rawText, fileName = '') {
  const text = String(rawText || '').replace(/\r\n?/g, '\n');
  const lines = text.split('\n').map(l => l.trim()).filter(Boolean);

  // Vendor: first non-generic line near the top
  const skipTop = /^(?:tax\s+invoice|invoice|receipt|bill\s+to|ship\s+to|page\s+\d+|date\b|發票|帳單)/i;
  let vendor = lines.find(l => l.length >= 2 && l.length <= 80 && !skipTop.test(l) && !/^\d+[\s/.-]\d+/.test(l)) || '';
  const fromM = text.match(/(?:^|\n)\s*(?:From|Vendor|Issuer|Supplier|Billed\s+By|賣方|開票公司)\s*[:：]\s*([^\n]{2,70})/i);
  if (fromM) vendor = fromM[1].trim();

  // Invoice number
  const invM = text.match(/(?:Invoice\s*(?:No\.?|Number|#)|Inv\.?\s*#|發票編號|單據編號)\s*[:：#]?\s*([A-Z0-9][A-Z0-9/_-]{2,28})/i)
    || text.match(/\b(INV[-_/]?[A-Z0-9-]{3,20})\b/i);
  const invoiceNumber = invM ? invM[1].trim() : '';

  // Dates
  const dateToken = '(\\d{4}[\\/.-]\\d{1,2}[\\/.-]\\d{1,2}|\\d{1,2}[\\/.-]\\d{1,2}[\\/.-]\\d{2,4}|\\d{1,2}\\s+(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\\s+\\d{2,4}|(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\\s+\\d{1,2},?\\s+\\d{2,4})';
  const invDateM = text.match(new RegExp(`(?:Invoice\\s*Date|Issue\\s*Date|Date\\s*of\\s*Issue|日期|發票日期)\\s*[:：]?\\s*${dateToken}`, 'i'))
    || text.match(new RegExp(`(?:^|\\n)\\s*Date\\s*[:：]\\s*${dateToken}`, 'i'))
    || text.match(new RegExp(dateToken, 'i'));
  const dueDateM = text.match(new RegExp(`(?:Due\\s*Date|Payment\\s*Due|到期日)\\s*[:：]?\\s*${dateToken}`, 'i'));
  const invoiceDate = invDateM ? normalizeBankDate(invDateM[1], new Date().getFullYear()) : '';
  const dueDate = dueDateM ? normalizeBankDate(dueDateM[1], new Date().getFullYear()) : '';

  // Currency detection
  let currency = 'USD';
  if (/\bHKD\b|HK\$/i.test(text)) currency = 'HKD';
  else if (/\bEUR\b|€/.test(text)) currency = 'EUR';
  else if (/\bGBP\b|£/.test(text)) currency = 'GBP';
  else if (/\b(?:CNY|RMB)\b/.test(text)) currency = 'CNY';
  else if (/\bJPY\b|¥/.test(text)) currency = 'JPY';
  else if (/\bSGD\b|S\$/i.test(text)) currency = 'SGD';
  else if (/\bUSD\b|US\$|\$/.test(text)) currency = 'USD';

  const grabAmt = re => {
    const m = text.match(re);
    if (!m) return null;
    const raw = m[1].replace(/,/g, '');
    const n = Number(raw);
    return Number.isFinite(n) ? round2(n) : null;
  };
  const numPat = '(?:(?:HK|US|S|CA|AU)?\\$|€|£|¥|HKD|USD|EUR|GBP|CNY|RMB)?\\s*([\\d,]+\\.\\d{2})';
  const subtotal = grabAmt(new RegExp(`(?:Sub[- ]?total|Net\\s*Amount|小計)[^\\n\\d]{0,24}${numPat}`, 'i'));
  const tax = grabAmt(new RegExp(`(?:Tax|VAT|GST|Sales\\s*Tax|稅額|增值稅)(?:\\s*\\([^)]*\\))?[^\\n\\d]{0,24}${numPat}`, 'i'));
  const total = grabAmt(new RegExp(`(?:Grand\\s*Total|Total\\s*Due|Amount\\s*Due|Balance\\s*Due|Total\\s*Amount|總計|應付總額)[^\\n\\d]{0,24}${numPat}`, 'i'))
    ?? grabAmt(new RegExp(`(?:^|\\n)\\s*Total[^\\n\\d]{0,20}${numPat}`, 'i'));

  let mathOk = null;
  if (subtotal !== null && total !== null) {
    const expected = round2(subtotal + (tax || 0));
    mathOk = Math.abs(expected - total) <= 0.02;
  }
  return { file: fileName, vendor, invoiceNumber, invoiceDate, dueDate, currency, subtotal, tax, total, mathOk };
}

function invoicesToCsv(invoices, opts = {}) {
  const cfg = { bom: true, safeExcel: true, ...opts };
  const cell = v => {
    let s = v === null || v === undefined ? '' : String(v);
    if (cfg.safeExcel && typeof v === 'string' && /^[=+\-@\t\r]/.test(s)) s = "'" + s;
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const num = n => (n === null || n === undefined) ? '' : Number(n).toFixed(2);
  const lines = ['File,Vendor,InvoiceNumber,InvoiceDate,DueDate,Currency,Subtotal,Tax,Total,MathCheck'];
  for (const inv of invoices || []) {
    lines.push([
      cell(inv.file), cell(inv.vendor), cell(inv.invoiceNumber), cell(inv.invoiceDate),
      cell(inv.dueDate), cell(inv.currency), num(inv.subtotal), num(inv.tax), num(inv.total),
      inv.mathOk === true ? 'OK' : inv.mathOk === false ? 'MISMATCH' : ''
    ].join(','));
  }
  return (cfg.bom ? '\uFEFF' : '') + lines.join('\r\n');
}

/* ---------- 0o. Pure-JS URL Cleaner & Tracking Stripper ---------- */
const TRACKING_PARAM_RE = /^(?:utm_[a-z0-9_]+|fbclid|gclid|gbraid|wbraid|dclid|msclkid|yclid|twclid|ttclid|igshid|igsh|si|spm|scm|mc_cid|mc_eid|_hsenc|_hsmi|hsCtaTracking|vero_id|vero_conv|mkt_tok|oly_anon_id|oly_enc_id|rb_clickid|wickedid|s_kwcid|ef_id|ref|ref_src|ref_url|feature|pp|ab_channel|trk|trkCampaign|sc_campaign|sc_channel|sc_content|sc_medium|sc_outcome|sc_geo|sc_country|zanpid|irclickid|cjevent|pd_rd_[a-z]+|pf_rd_[a-z]+|qid|sr|dib|dib_tag|keywords|tag|ascsubtag|linkCode|camp|creative|creativeASIN)$/i;
function cleanSingleUrl(raw) {
  const s = String(raw || '').trim();
  if (!s) return { original: s, cleaned: '', removed: [], unwrapped: false };
  let u;
  try { u = new URL(/^https?:\/\//i.test(s) ? s : 'https://' + s); }
  catch { return { original: s, cleaned: s, removed: [], unwrapped: false }; }

  let unwrapped = false;
  // Unwrap common redirect wrappers (up to 3 hops)
  for (let hop = 0; hop < 3; hop++) {
    const h = u.hostname.toLowerCase();
    let target = null;
    if ((h === 'www.google.com' || h === 'google.com') && u.pathname === '/url') target = u.searchParams.get('q') || u.searchParams.get('url');
    else if ((h === 'l.facebook.com' || h === 'lm.facebook.com') && u.pathname === '/l.php') target = u.searchParams.get('u');
    else if (h.endsWith('safelinks.protection.outlook.com')) target = u.searchParams.get('url');
    else if (h === 'www.youtube.com' && u.pathname === '/redirect') target = u.searchParams.get('q');
    else if (h === 'l.instagram.com') target = u.searchParams.get('u');
    else if (h === 'out.reddit.com') target = u.searchParams.get('url');
    if (target && /^https?:\/\//i.test(target)) {
      try { u = new URL(target); unwrapped = true; continue; } catch {}
    }
    break;
  }

  // Strip Amazon /ref=... path suffix
  if (/amazon\./i.test(u.hostname)) {
    u.pathname = u.pathname.replace(/\/ref=[^/?#]+/i, '');
  }

  const removed = [];
  for (const [k] of [...u.searchParams.entries()]) {
    if (TRACKING_PARAM_RE.test(k)) {
      removed.push(k);
      u.searchParams.delete(k);
    }
  }
  return { original: s, cleaned: u.toString(), removed, unwrapped };
}
function cleanUrls(input) {
  const lines = String(input || '').split(/\r?\n/);
  let totalRemoved = 0, totalUnwrapped = 0;
  const items = [];
  const outLines = lines.map(line => {
    const t = line.trim();
    if (!t) return '';
    const r = cleanSingleUrl(t);
    totalRemoved += r.removed.length;
    if (r.unwrapped) totalUnwrapped++;
    items.push(r);
    return r.cleaned;
  });
  return { text: outLines.join('\n'), items, totalRemoved, totalUnwrapped };
}

/* ---------- 0p. Pure-JS Email Header Analyzer ---------- */
function parseEmailHeaders(raw) {
  const src = String(raw || '').replace(/\r\n/g, '\n');
  // Unfold RFC-5322 continuation lines
  const unfolded = src.replace(/\n[ \t]+/g, ' ');
  const headers = [];
  for (const line of unfolded.split('\n')) {
    if (!line.trim()) break;
    const idx = line.indexOf(':');
    if (idx > 0) headers.push({ name: line.slice(0, idx).trim(), value: line.slice(idx + 1).trim() });
  }
  const get = n => headers.find(h => h.name.toLowerCase() === n.toLowerCase())?.value || '';
  const getAll = n => headers.filter(h => h.name.toLowerCase() === n.toLowerCase()).map(h => h.value);
  const authStr = getAll('Authentication-Results').join(' ; ') + ' ; ' + get('Received-SPF');
  const pickAuth = key => {
    const m = authStr.match(new RegExp(`\\b${key}\\s*=\\s*(pass|fail|softfail|neutral|none|temperror|permerror|bestguesspass)`, 'i'));
    if (m) return m[1].toLowerCase();
    if (key === 'spf') {
      const spfM = get('Received-SPF').match(/^(pass|fail|softfail|neutral|none)/i);
      if (spfM) return spfM[1].toLowerCase();
    }
    return 'none';
  };
  const spf = pickAuth('spf'), dkim = pickAuth('dkim'), dmarc = pickAuth('dmarc');
  const domOf = v => { const m = String(v || '').match(/@([a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/); return m ? m[1].toLowerCase() : ''; };
  const from = get('From'), replyTo = get('Reply-To'), returnPath = get('Return-Path'), subject = get('Subject'), date = get('Date'), msgId = get('Message-ID');
  const fromDom = domOf(from), rpDom = domOf(returnPath), rtDom = domOf(replyTo);
  const dkimDomM = authStr.match(/header\.d=([a-zA-Z0-9.-]+)/i) || get('DKIM-Signature').match(/\bd=([a-zA-Z0-9.-]+)/i);
  const dkimDom = dkimDomM ? dkimDomM[1].toLowerCase() : '';

  const hops = getAll('Received').reverse().map((v, idx) => {
    const fm = v.match(/\bfrom\s+([^\s;()]+)/i);
    const bm = v.match(/\bby\s+([^\s;()]+)/i);
    const ipm = v.match(/\[([0-9a-fA-F:.]+)\]/);
    const dm = v.match(/;\s*([^;]+)$/);
    const ts = dm ? Date.parse(dm[1].trim()) : NaN;
    return { hop: idx + 1, from: fm ? fm[1] : '—', by: bm ? bm[1] : '—', ip: ipm ? ipm[1] : '', date: dm ? dm[1].trim() : '', ts };
  });
  for (let i = 0; i < hops.length; i++) {
    hops[i].delaySec = (i > 0 && Number.isFinite(hops[i].ts) && Number.isFinite(hops[i - 1].ts))
      ? Math.round((hops[i].ts - hops[i - 1].ts) / 1000) : null;
  }

  const warnings = [];
  if (spf === 'fail' || spf === 'softfail') warnings.push(`SPF ${spf.toUpperCase()} — sending server is not authorized for ${rpDom || fromDom || 'sender domain'}.`);
  if (dkim === 'fail') warnings.push('DKIM FAIL — cryptographic signature invalid or message was altered in transit.');
  if (dmarc === 'fail') warnings.push('DMARC FAIL — domain alignment failed (high spoofing risk).');
  if (fromDom && rpDom && fromDom !== rpDom && !rpDom.endsWith('.' + fromDom)) warnings.push(`Domain mismatch: From (${fromDom}) ≠ Return-Path (${rpDom}).`);
  if (fromDom && rtDom && fromDom !== rtDom) warnings.push(`Reply-To (${rtDom}) differs from From (${fromDom}) — common phishing pattern.`);
  if (spf === 'none' && dkim === 'none' && dmarc === 'none') warnings.push('No SPF/DKIM/DMARC Authentication-Results headers found.');

  return { subject, from, replyTo, returnPath, date, messageId: msgId, fromDomain: fromDom, dkimDomain: dkimDom, auth: { spf, dkim, dmarc }, hops, warnings, headerCount: headers.length };
}

/* ---------- 0q. Pure-JS .env Parser, Auditor & Converter ---------- */
function auditAndConvertEnv(raw) {
  const lines = String(raw || '').split(/\r?\n/);
  const entries = [], seen = new Set(), findings = [];
  for (let idx = 0; idx < lines.length; idx++) {
    const line = lines[idx], trim = line.trim();
    if (!trim || trim.startsWith('#')) continue;
    const m = line.match(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_.-]*)\s*=\s*(.*)$/);
    if (!m) { findings.push({ sev: 'warn', line: idx + 1, msg: `Unparseable line: ${trim.slice(0, 40)}` }); continue; }
    const key = m[1];
    let val = m[2].trim();
    const quoted = (val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"));
    if (quoted) val = val.slice(1, -1);
    else val = val.replace(/\s+#.*$/, '').trim();
    if (seen.has(key)) findings.push({ sev: 'warn', line: idx + 1, msg: `Duplicate key: ${key}` });
    seen.add(key);

    // Audit for live secrets & hygiene issues
    const isSecretName = /(?:secret|key|token|pass|pwd|auth|private|dsn|database_url|cred)/i.test(key);
    const liveHit = redactPii(val, { emails: false, phones: false, ids: false, cards: false, ips: false }).counts.keys > 0;
    if (liveHit) findings.push({ sev: 'high', line: idx + 1, msg: `${key} contains a live-looking API key/token — never commit!` });
    else if (isSecretName && val && !/^(\$\{|\{\{|your_|changeme|example|placeholder|xxx|<)/i.test(val)) {
      if (val.length < 12 && /(?:pass|pwd|secret)/i.test(key)) findings.push({ sev: 'warn', line: idx + 1, msg: `${key} looks like a weak/short secret (${val.length} chars).` });
      else findings.push({ sev: 'info', line: idx + 1, msg: `${key} holds a sensitive value — strip before sharing.` });
    }
    if (/^(?:DEBUG|APP_DEBUG)$/i.test(key) && /^(?:true|1|yes)$/i.test(val)) findings.push({ sev: 'warn', line: idx + 1, msg: `${key}=${val} enabled — disable in production.` });
    if (!quoted && /\s/.test(val)) findings.push({ sev: 'warn', line: idx + 1, msg: `${key} has unquoted spaces — wrap in quotes.` });
    entries.push({ key, value: val, line: idx + 1, isSecret: isSecretName || liveHit });
  }

  const example = lines.map(l => {
    const m = l.match(/^(\s*(?:export\s+)?[A-Za-z_][A-Za-z0-9_.-]*\s*=\s*)(.*)$/);
    if (!m) return l;
    const key = m[1].replace(/^export\s+/, '').replace(/\s*=\s*$/, '').trim();
    const val = m[2].trim().replace(/^["']|["']$/g, '');
    if (/^(?:true|false)$/i.test(val)) return m[1] + val.toLowerCase();
    if (/^\d{2,5}$/.test(val) && /port/i.test(key)) return m[1] + val;
    if (/^https?:\/\//i.test(val)) return m[1] + 'https://example.com';
    return m[1] + `your_${key.toLowerCase()}_here`;
  }).join('\n');

  const yamlVal = v => /[:#\n"'\s]|^(?:true|false|null|yes|no|\d+(\.\d+)?)$/i.test(v) ? JSON.stringify(v) : v;
  const compose = 'services:\n  app:\n    environment:\n' + entries.map(e => `      ${e.key}: ${yamlVal(e.value)}`).join('\n');
  const k8sSecret = 'apiVersion: v1\nkind: Secret\nmetadata:\n  name: app-secrets\ntype: Opaque\nstringData:\n' + entries.map(e => `  ${e.key}: ${yamlVal(e.value)}`).join('\n');
  const ghActions = 'env:\n' + entries.map(e => `  ${e.key}: \${{ ${e.isSecret ? 'secrets' : 'vars'}.${e.key} }}`).join('\n');
  const jsonObj = Object.fromEntries(entries.map(e => [e.key, e.value]));
  return { entries, findings, outputs: { example, compose, k8sSecret, ghActions, json: JSON.stringify(jsonObj, null, 2) } };
}

/* ---------- 0r. Pure-JS Subtitle Converter (SRT / VTT / ASS + shift + FPS) ---------- */
function parseSubTime(s) {
  const m = String(s || '').trim().match(/(?:(\d+):)?(\d{1,2}):(\d{1,2})[.,](\d{1,3})/);
  if (!m) return 0;
  const h = Number(m[1] || 0), mi = Number(m[2]), se = Number(m[3]);
  const ms = Number(m[4].padEnd(3, '0').slice(0, 3));
  return ((h * 3600 + mi * 60 + se) * 1000) + ms;
}
function fmtSubTime(ms, sep = ',', centis = false) {
  const v = Math.max(0, Math.round(ms));
  const h = Math.floor(v / 3600000), m = Math.floor((v % 3600000) / 60000), s = Math.floor((v % 60000) / 1000), r = v % 1000;
  const p2 = n => String(n).padStart(2, '0');
  if (centis) return `${h}:${p2(m)}:${p2(s)}.${p2(Math.floor(r / 10))}`;
  return `${p2(h)}:${p2(m)}:${p2(s)}${sep}${String(r).padStart(3, '0')}`;
}
function convertSubtitles(raw, opts = {}) {
  const cfg = { target: 'srt', shiftMs: 0, fromFps: 0, toFps: 0, stripTags: false, ...opts };
  const text = String(raw || '').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').trim();
  if (!text) return { detected: 'unknown', count: 0, output: '' };
  let cues = [], detected = 'srt';

  if (/^\[Script Info\]/im.test(text) || /^Dialogue:/im.test(text)) {
    detected = 'ass';
    for (const line of text.split('\n')) {
      if (!/^Dialogue:/i.test(line)) continue;
      const parts = line.slice(9).split(',');
      if (parts.length < 10) continue;
      const start = parseSubTime(parts[1]), end = parseSubTime(parts[2]);
      let body = parts.slice(9).join(',').replace(/\\N/g, '\n').replace(/\\n/g, '\n');
      if (cfg.stripTags) body = body.replace(/\{[^}]*\}/g, '');
      cues.push({ start, end, text: body.trim() });
    }
  } else {
    detected = /^WEBVTT/i.test(text) ? 'vtt' : 'srt';
    const blocks = text.replace(/^WEBVTT[^\n]*\n*/i, '').split(/\n{2,}/);
    for (const b of blocks) {
      const ls = b.split('\n').map(l => l.trimEnd()).filter(Boolean);
      const tIdx = ls.findIndex(l => l.includes('-->'));
      if (tIdx < 0) continue;
      const [a, c] = ls[tIdx].split('-->');
      let body = ls.slice(tIdx + 1).join('\n');
      if (cfg.stripTags) body = body.replace(/<[^>]+>|\{[^}]*\}/g, '');
      cues.push({ start: parseSubTime(a), end: parseSubTime(c.split(/\s+/)[1] || c), text: body.trim() });
    }
  }

  const ratio = (cfg.fromFps > 0 && cfg.toFps > 0) ? (cfg.fromFps / cfg.toFps) : 1;
  const shift = Number(cfg.shiftMs) || 0;
  cues = cues.map(c => ({
    start: Math.max(0, Math.round(c.start * ratio + shift)),
    end: Math.max(0, Math.round(c.end * ratio + shift)),
    text: c.text,
  }));

  let output = '';
  if (cfg.target === 'vtt') {
    output = 'WEBVTT\n\n' + cues.map(c => `${fmtSubTime(c.start, '.')} --> ${fmtSubTime(c.end, '.')}\n${c.text}`).join('\n\n');
  } else if (cfg.target === 'ass') {
    const hdr = `[Script Info]\nScriptType: v4.00+\nPlayResX: 1920\nPlayResY: 1080\n\n[V4+ Styles]\nFormat: Name, Fontname, Fontsize, PrimaryColour, BackColour, Bold, Italic, Alignment, MarginL, MarginR, MarginV, Encoding\nStyle: Default,Arial,48,&H00FFFFFF,&H64000000,0,0,2,20,20,30,1\n\n[Events]\nFormat: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\n`;
    output = hdr + cues.map(c => `Dialogue: 0,${fmtSubTime(c.start, '.', true)},${fmtSubTime(c.end, '.', true)},Default,,0,0,0,,${c.text.replace(/\n/g, '\\N')}`).join('\n');
  } else if (cfg.target === 'txt') {
    output = cues.map(c => c.text).join('\n');
  } else {
    output = cues.map((c, i) => `${i + 1}\n${fmtSubTime(c.start, ',')} --> ${fmtSubTime(c.end, ',')}\n${c.text}`).join('\n\n');
  }
  return { detected, count: cues.length, output };
}

/* ---------- 1. Standard Text Primitives ---------- */
const TEXT_BLOCKS = {
  'trim':{name:'Trim lines',fn:t=>t.split('\n').map(l=>l.trim()).join('\n')},
  'remove-empty':{name:'Remove empty lines',fn:t=>t.split('\n').filter(l=>l.trim()).join('\n')},
  'dedupe':{name:'Remove duplicate lines',fn:t=>[...new Set(t.split('\n'))].join('\n')},
  'sort-az':{name:'Sort lines A–Z',fn:t=>t.split('\n').sort((a,b)=>a.localeCompare(b)).join('\n')},
  'sort-za':{name:'Sort lines Z–A',fn:t=>t.split('\n').sort((a,b)=>b.localeCompare(a)).join('\n')},
  'reverse-lines':{name:'Reverse line order',fn:t=>t.split('\n').reverse().join('\n')},
  'upper':{name:'UPPERCASE',fn:t=>t.toUpperCase()},
  'lower':{name:'lowercase',fn:t=>t.toLowerCase()},
  'title':{name:'Title Case',fn:t=>t.toLowerCase().replace(/\b\w/g,c=>c.toUpperCase())},
  'slug-lines':{name:'Slugify each line',fn:t=>t.split('\n').map(l=>l.normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9\u4e00-\u9fff]+/g,'-').replace(/^-+|-+$/g,'')).join('\n')},
  'strip-invisible':{name:'Strip invisible/zero-width chars',fn:t=>stripInvisibleChars(t)},
  'redact-pii':{name:'Redact secrets & PII',param:{label:'label or mask',def:'label'},fn:(t,p)=>redactPii(t,{mode:String(p||'label').trim()==='mask'?'mask':'label'}).text},
  'html-to-md':{name:'HTML → Markdown (LLM clean)',fn:t=>htmlToMarkdown(t)},
  'clean-urls':{name:'Strip URL tracking params & unwrap',fn:t=>cleanUrls(t).text},
  'token-count':{name:'Estimate LLM tokens (JSON)',outputType:'json',fn:t=>{const r=estimateTokens(t);return {chars:r.chars,words:r.words,o200k:r.o200k,cl100k:r.cl100k,claude:r.claude,gemini:r.gemini};}},
  'base64-enc':{name:'Base64 encode',fn:t=>b64enc(t)},
  'base64-dec':{name:'Base64 decode',fn:t=>b64dec(t)},
  'gzip-b64':{name:'Gzip → Base64',async:true,fn:t=>gzipToBase64(t)},
  'gunzip-b64':{name:'Base64 → Gunzip',async:true,fn:t=>gunzipFromBase64(t)},
  'aes-encrypt':{name:'AES-256-GCM encrypt',async:true,param:{label:'passphrase',def:'my-secret-pass'},fn:(t,p)=>encryptAesGcm(t,p)},
  'aes-decrypt':{name:'AES-256-GCM decrypt',async:true,param:{label:'passphrase',def:'my-secret-pass'},fn:(t,p)=>decryptAesGcm(t,p)},
  'url-enc':{name:'URL encode',fn:t=>encodeURIComponent(t)},
  'url-dec':{name:'URL decode',fn:t=>decodeURIComponent(t.replace(/\+/g,' '))},
  'json-format':{name:'JSON format',fn:t=>JSON.stringify(JSON.parse(t),null,2)},
  'json-minify':{name:'JSON minify',fn:t=>JSON.stringify(JSON.parse(t))},
  'jsonpath':{name:'JSONPath query',param:{label:'expression (e.g. $.items[*].name)',def:'$..email'},fn:(t,p)=>{
    const res=queryJsonPath(JSON.parse(t),p||'$');
    return typeof res==='string'?res:JSON.stringify(res,null,2);}},
  'yaml-to-json':{name:'YAML → JSON',fn:t=>JSON.stringify(yamlToJson(t),null,2)},
  'json-to-yaml':{name:'JSON → YAML',fn:t=>jsonToYaml(JSON.parse(t))},
  'sql-format':{name:'SQL format',fn:t=>formatSql(t)},
  'jwt-payload':{name:'JWT decode payload',fn:t=>{
    const parts=String(t).trim().split('.');
    if(parts.length<2)throw new Error('Expected a JWT with at least 2 dot-separated segments');
    return JSON.stringify(JSON.parse(b64dec(fromBase64Url(parts[1]))),null,2);}},
  'html-escape':{name:'HTML escape',fn:t=>esc(t)},
  'rot13':{name:'ROT13',fn:t=>t.replace(/[a-zA-Z]/g,c=>{const b=c<='Z'?65:97;return String.fromCharCode((c.charCodeAt(0)-b+13)%26+b);})},
  'reverse-text':{name:'Reverse text',fn:t=>[...t].reverse().join('')},
  'extract-emails':{name:'Extract emails',fn:t=>(t.match(/[\w.+-]+@[\w-]+\.[\w.]+/g)||[]).join('\n')},
  'extract-urls':{name:'Extract URLs',fn:t=>(t.match(/https?:\/\/[^\s"'<>]+/g)||[]).join('\n')},
  'extract-ips':{name:'Extract IPv4s',fn:t=>(t.match(/\b(?:(?:25[0-5]|2[0-4]\d|[01]?\d\d?)\.){3}(?:25[0-5]|2[0-4]\d|[01]?\d\d?)\b/g)||[]).join('\n')},
  'extract-numbers':{name:'Extract numbers',fn:t=>(t.match(/-?\d[\d,]*(?:\.\d+)?/g)||[]).join('\n')},
  'grep':{name:'Filter lines (contains)',param:{label:'substring or /regex/',def:'ERROR'},fn:(t,p)=>{
    if(!p)return t;
    const rx=p.startsWith('/')&&p.lastIndexOf('/')>0?new RegExp(p.slice(1,p.lastIndexOf('/')),p.slice(p.lastIndexOf('/')+1)):null;
    return t.split('\n').filter(l=>rx?rx.test(l):l.includes(p)).join('\n');}},
  'find-replace':{name:'Find & replace',param:{label:'find => replace',def:'foo => bar'},fn:(t,p)=>{
    const i=p.indexOf('=>');if(i<0)throw new Error('Use format: find => replace');
    return t.split(p.slice(0,i).trim()).join(p.slice(i+2).trim());}},
  'prefix-suffix':{name:'Wrap each line',param:{label:'prefix|suffix',def:'- |'},fn:(t,p)=>{
    const[pre='',suf='']=p.split('|');return t.split('\n').map(l=>pre+l+suf).join('\n');}},
  'sha256':{name:'SHA-256 hash',async:true,fn:async t=>{
    const buf=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(t));
    return[...new Uint8Array(buf)].map(b=>b.toString(16).padStart(2,'0')).join('');}},
  'hmac-sha256':{name:'HMAC-SHA256 sign',async:true,param:{label:'shared secret',def:'whsec_example'},fn:async(t,p)=>{
    const enc=new TextEncoder();
    const key=await crypto.subtle.importKey('raw',enc.encode(String(p||'')),{name:'HMAC',hash:'SHA-256'},false,['sign']);
    const sig=await crypto.subtle.sign('HMAC',key,enc.encode(String(t)));
    return[...new Uint8Array(sig)].map(b=>b.toString(16).padStart(2,'0')).join('');}},
  'text-to-qr':{name:'Text → QR Code (Image)',outputType:'image',param:{label:'size px (default 320)',def:'320'},fn:(t,p)=>{
    if(typeof document==='undefined')throw new Error('Canvas QR rendering requires a browser DOM');
    return qrToCanvas(t.trim(),Math.max(128,Math.min(1024,+p||320)));}},
  'word-count':{name:'Word count summary',fn:t=>{
    const words=(t.match(/[\p{L}\p{N}]+/gu)||[]).length;
    return `Words: ${words}\nCharacters: ${t.length}\nLines: ${t.split('\n').length}`;}},
};

/* ---------- 2. Standard Image Primitives ---------- */
const IMG_BLOCKS = {
  'resize':{name:'Resize (max width)',param:{label:'max width px',def:'1200'},fn:(c,p)=>{
    const mw=Math.max(16,+p||1200);if(c.width<=mw)return c;
    const o=document.createElement('canvas');o.width=mw;o.height=Math.round(c.height*mw/c.width);
    o.getContext('2d').drawImage(c,0,0,o.width,o.height);return o;}},
  'crop-square':{name:'Crop square (centre)',fn:c=>{
    const s=Math.min(c.width,c.height),o=document.createElement('canvas');o.width=o.height=s;
    o.getContext('2d').drawImage(c,(c.width-s)/2,(c.height-s)/2,s,s,0,0,s,s);return o;}},
  'rotate-90':{name:'Rotate 90°',fn:c=>{
    const o=document.createElement('canvas');o.width=c.height;o.height=c.width;
    const x=o.getContext('2d');x.translate(o.width/2,o.height/2);x.rotate(Math.PI/2);
    x.drawImage(c,-c.width/2,-c.height/2);return o;}},
  'flip-h':{name:'Flip horizontal',fn:c=>{
    const o=document.createElement('canvas');o.width=c.width;o.height=c.height;
    const x=o.getContext('2d');x.translate(c.width,0);x.scale(-1,1);x.drawImage(c,0,0);return o;}},
  'grayscale':{name:'Grayscale',fn:c=>filterBlock(c,'grayscale(1)')},
  'invert':{name:'Invert colors',fn:c=>filterBlock(c,'invert(1)')},
  'blur':{name:'Blur',param:{label:'radius px',def:'4'},fn:(c,p)=>filterBlock(c,`blur(${Math.max(0,+p||0)}px)`)},
  'brightness':{name:'Brightness',param:{label:'% (100 = same)',def:'120'},fn:(c,p)=>filterBlock(c,`brightness(${Math.max(0,+p||100)}%)`)},
  'contrast':{name:'Contrast',param:{label:'% (100 = same)',def:'120'},fn:(c,p)=>filterBlock(c,`contrast(${Math.max(0,+p||100)}%)`)},
  'saturate':{name:'Saturation',param:{label:'% (100 = same)',def:'150'},fn:(c,p)=>filterBlock(c,`saturate(${Math.max(0,+p||100)}%)`)},
  'watermark':{name:'Add watermark',param:{label:'text | opacity% | tile or corner',def:'wandtools.com | 35 | corner'},fn:(c,p)=>{
    const [txt='wandtools.com', opRaw='35', style='corner'] = String(p||'').split('|').map(s=>s.trim());
    const alpha = Math.max(0.05, Math.min(1, (+opRaw||35)/100));
    const o=document.createElement('canvas');o.width=c.width;o.height=c.height;
    const x=o.getContext('2d');x.drawImage(c,0,0);
    const fs=Math.max(16, Math.round(Math.min(c.width,c.height)*0.045));
    x.save();x.font=`700 ${fs}px system-ui,sans-serif`;x.fillStyle=`rgba(255,255,255,${alpha})`;
    x.strokeStyle=`rgba(0,0,0,${alpha*0.6})`;x.lineWidth=Math.max(1,fs/14);
    if(style==='tile'){
      x.translate(c.width/2,c.height/2);x.rotate(-Math.PI/6);
      const stepX=Math.max(180,x.measureText(txt).width+80),stepY=Math.max(110,fs*3.2);
      for(let yy=-c.height;yy<c.height;yy+=stepY)for(let xx=-c.width;xx<c.width;xx+=stepX){
        x.strokeText(txt,xx,yy);x.fillText(txt,xx,yy);
      }
    }else{
      x.textAlign='right';x.textBaseline='bottom';
      const pad=Math.max(14,Math.round(fs*0.7));
      x.strokeText(txt,c.width-pad,c.height-pad);x.fillText(txt,c.width-pad,c.height-pad);
    }
    x.restore();return o;}},
  'bg-remove-ai':{name:'AI portrait background removal',async:true,note:'Downloads MediaPipe model weights once; image never leaves your device.',fn:async c=>{
    if(!window.SelfieSegmentation){
      const bases=['https://cdn.jsdelivr.net/npm/@mediapipe/selfie_segmentation@0.1.1675465747',
                   'https://unpkg.com/@mediapipe/selfie_segmentation@0.1.1675465747'];
      let loaded=false;
      for(const base of bases){
        try{await new Promise((res,rej)=>{const s=document.createElement('script');
          s.src=base+'/selfie_segmentation.js';s.onload=res;s.onerror=rej;document.head.append(s);});
          window.__segBase=base;loaded=true;break;}catch{}
      }
      if(!loaded)throw new Error('AI model failed to load — solid-background block still works completely offline');
    }
    const seg=window.__wandSeg||(window.__wandSeg=new SelfieSegmentation({
      locateFile:f=>`${window.__segBase||'https://cdn.jsdelivr.net/npm/@mediapipe/selfie_segmentation@0.1.1675465747'}/${f}`}));
    seg.setOptions({modelSelection:1});
    return await new Promise((res,rej)=>{
      seg.onResults(r=>{
        try{
          const o=document.createElement('canvas');o.width=c.width;o.height=c.height;
          const ctx=o.getContext('2d');
          ctx.drawImage(c,0,0);
          ctx.globalCompositeOperation='destination-in';
          ctx.filter='blur(1.5px)';
          ctx.drawImage(r.segmentationMask,0,0,c.width,c.height);
          res(o);
        }catch(e){rej(e);}
      });
      seg.send({image:c}).catch(rej);
    });
  }},
  'bg-remove-solid':{name:'Remove solid background',param:{label:'tolerance',def:'42'},fn:(c,p)=>{
    const tol=Math.max(1,+p||42),W=c.width,H=c.height;
    const o=document.createElement('canvas');o.width=W;o.height=H;
    const ctx=o.getContext('2d');ctx.drawImage(c,0,0);
    const img=ctx.getImageData(0,0,W,H),d=img.data;
    let br=0,bg=0,bb=0,n=0;
    for(const[cx,cy]of[[0,0],[W-1,0],[0,H-1],[W-1,H-1]])
      for(let y=Math.max(0,cy-4);y<Math.min(H,cy+5);y++)for(let x=Math.max(0,cx-4);x<Math.min(W,cx+5);x++){
        const i=(y*W+x)*4;br+=d[i];bg+=d[i+1];bb+=d[i+2];n++;}
    br/=n;bg/=n;bb/=n;
    const dist=i=>Math.hypot(d[i]-br,d[i+1]-bg,d[i+2]-bb);
    const seen=new Uint8Array(W*H),stack=[];
    const push=(x,y)=>{if(x<0||y<0||x>=W||y>=H)return;const q=y*W+x;
      if(seen[q])return;seen[q]=1;if(dist(q*4)<=tol)stack.push(q);};
    for(let x=0;x<W;x++){push(x,0);push(x,H-1);}
    for(let y=0;y<H;y++){push(0,y);push(W-1,y);}
    while(stack.length){const q=stack.pop(),x=q%W,y=(q/W)|0;
      d[q*4+3]=0;push(x+1,y);push(x-1,y);push(x,y+1);push(x,y-1);}
    ctx.putImageData(img,0,0);return o;}},
  'round-corners':{name:'Round corners',param:{label:'radius px',def:'40'},fn:(c,p)=>{
    const o=document.createElement('canvas');o.width=c.width;o.height=c.height;
    const x=o.getContext('2d');x.beginPath();
    x.roundRect(0,0,c.width,c.height,Math.max(0,+p||0));x.clip();x.drawImage(c,0,0);return o;}},
  'border':{name:'Add border',param:{label:'width px | color',def:'24 | #ffffff'},fn:(c,p)=>{
    const[wRaw,col='#ffffff']=p.split('|');const w=Math.max(0,+wRaw||0);
    const o=document.createElement('canvas');o.width=c.width+w*2;o.height=c.height+w*2;
    const x=o.getContext('2d');x.fillStyle=col.trim();x.fillRect(0,0,o.width,o.height);
    x.drawImage(c,w,w);return o;}},
  'img-info':{name:'Inspect image metadata → JSON',outputType:'json',fn:c=>({
    width:c.width,height:c.height,aspectRatio:+(c.width/c.height).toFixed(3),pixels:c.width*c.height})},
};

function filterBlock(c,f){
  const o=document.createElement('canvas');o.width=c.width;o.height=c.height;
  const x=o.getContext('2d');x.filter=f;x.drawImage(c,0,0);return o;
}

/* ---------- 3. Unified Typed I/O Schema & Coercion ---------- */
const IO_TYPES = ['text', 'json', 'bytes', 'image', 'file[]'];
function createEnvelope(type, data, meta = {}) {
  if (!IO_TYPES.includes(type)) throw new Error('Unsupported I/O type: ' + type);
  return { type, data, meta: { ...meta } };
}
function coerce(env, targetType) {
  if (!env || typeof env !== 'object' || !env.type) throw new Error('Expected a typed wand.io envelope { type, data }');
  if (env.type === targetType) return env;
  if (targetType === 'text') {
    if (env.type === 'json') return createEnvelope('text', JSON.stringify(env.data, null, 2), env.meta);
    if (env.type === 'bytes') return createEnvelope('text', new TextDecoder().decode(env.data), env.meta);
  }
  if (targetType === 'json') {
    if (env.type === 'text') return createEnvelope('json', JSON.parse(env.data), env.meta);
    if (env.type === 'bytes') return createEnvelope('json', JSON.parse(new TextDecoder().decode(env.data)), env.meta);
  }
  if (targetType === 'bytes') {
    if (env.type === 'text') return createEnvelope('bytes', new TextEncoder().encode(env.data), env.meta);
    if (env.type === 'json') return createEnvelope('bytes', new TextEncoder().encode(JSON.stringify(env.data)), env.meta);
  }
  throw new Error(`Cannot coerce ${env.type} → ${targetType}`);
}

/* ---------- 4. Zero-Trust Defense-in-Depth Sandbox ---------- */
const DEFAULT_SANDBOX_TIMEOUT = 2500;
const DEFAULT_MAX_OUTPUT_BYTES = 1024 * 1024;
function runSandboxedCode(code, input, optionsOrTimeout) {
  const opts = typeof optionsOrTimeout === 'number' ? { timeoutMs: optionsOrTimeout } : (optionsOrTimeout || {});
  const timeoutMs = opts.timeoutMs || DEFAULT_SANDBOX_TIMEOUT;
  const maxOutputBytes = opts.maxOutputBytes || DEFAULT_MAX_OUTPUT_BYTES;
  const params = opts.params && typeof opts.params === 'object' ? opts.params : {};
  if (typeof document === 'undefined' || typeof window === 'undefined') {
    return Promise.reject(new Error('Zero-trust iframe sandbox requires a browser environment'));
  }
  return new Promise((resolve, reject) => {
    const runId = 'w_' + Math.random().toString(36).slice(2) + Date.now().toString(36);
    const iframe = document.createElement('iframe');
    iframe.setAttribute('sandbox', 'allow-scripts');
    iframe.setAttribute('referrerpolicy', 'no-referrer');
    iframe.style.display = 'none';
    iframe.setAttribute('aria-hidden', 'true');
    let settled = false;
    const cleanup = () => { if (settled) return; settled = true; clearTimeout(timer); window.removeEventListener('message', onMessage); iframe.remove(); };
    const timer = setTimeout(() => { cleanup(); reject(new Error(`Sandbox timed out after ${timeoutMs}ms (infinite loop or heavy computation terminated)`)); }, timeoutMs);
    const onMessage = async (ev) => {
      if (ev.source !== iframe.contentWindow) return;
      const msg = ev.data;
      if (!msg || msg.runId !== runId) return;
      if (msg.type === 'rpc') {
        try {
          let result;
          if (msg.method === 'run') {
            const block = TEXT_BLOCKS[msg.blockId];
            if (!block || block.outputType === 'image') throw new Error('Unknown or disallowed text block: ' + msg.blockId);
            result = await block.fn(String(msg.text ?? ''), String(msg.param ?? ''));
          } else if (msg.method === 'pipe') {
            if (!Array.isArray(msg.steps) || msg.steps.length > 32) throw new Error('wand.pipe() accepts up to 32 steps');
            result = await runText(msg.steps, String(msg.text ?? ''));
          } else throw new Error('Unknown RPC method: ' + msg.method);
          if (!settled && iframe.contentWindow) iframe.contentWindow.postMessage({ runId, type: 'rpc-res', callId: msg.callId, ok: true, result }, '*');
        } catch (err) {
          if (!settled && iframe.contentWindow) iframe.contentWindow.postMessage({ runId, type: 'rpc-res', callId: msg.callId, ok: false, error: String(err && err.message || err) }, '*');
        }
        return;
      }
      if (msg.type === 'done') {
        cleanup();
        if (!msg.ok) { reject(new Error(msg.error || 'Sandboxed code error')); return; }
        const outStr = String(msg.out ?? '');
        if (outStr.length > maxOutputBytes) { reject(new Error(`Sandbox output exceeded ${Math.round(maxOutputBytes / 1024)}KB limit`)); return; }
        resolve(outStr);
      }
    };
    window.addEventListener('message', onMessage);
    const workerBootstrap = `
      'use strict';
      for (const k of ['fetch','XMLHttpRequest','WebSocket','EventSource','importScripts','indexedDB','caches','BroadcastChannel']) {
        try { Object.defineProperty(self, k, { value: undefined, writable: false, configurable: false }); }
        catch { try { self[k] = undefined; } catch {} }
      }
      const pending = new Map(); let seq = 0;
      const rpc = (method, payload) => new Promise((res, rej) => { const callId = ++seq; pending.set(callId, { res, rej }); self.postMessage({ type: 'rpc', callId, method, ...payload }); });
      const wandApi = Object.freeze({
        run: (blockId, text, param = '') => rpc('run', { blockId: String(blockId), text: String(text ?? ''), param: String(param ?? '') }),
        pipe: (steps, text) => rpc('pipe', { steps, text: String(text ?? '') }),
      });
      const AsyncFunction = Object.getPrototypeOf(async function(){}).constructor;
      self.onmessage = async (e) => {
        const d = e.data;
        if (d.type === 'rpc-res') { const p = pending.get(d.callId); if (!p) return; pending.delete(d.callId); d.ok ? p.res(d.result) : p.rej(new Error(d.error)); return; }
        if (d.type === 'exec') {
          try {
            const fn = new AsyncFunction('input', 'params', 'wand', '"use strict";\\n' + d.code);
            const out = await fn(d.input, Object.freeze(d.params || {}), wandApi);
            self.postMessage({ type: 'done', ok: true, out: out === undefined ? '' : (typeof out === 'string' ? out : JSON.stringify(out, null, 2)) });
          } catch (err) { self.postMessage({ type: 'done', ok: false, error: String(err && err.message || err) }); }
        }
      };
    `;
    const csp = "default-src 'none'; connect-src 'none'; img-src 'none'; media-src 'none'; font-src 'none'; frame-src 'none'; worker-src blob:; script-src 'unsafe-inline' 'unsafe-eval' blob:;";
    iframe.srcdoc = `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${csp}"></head><body><script>
      (function(){
        const runId = ${JSON.stringify(runId)};
        const blobUrl = URL.createObjectURL(new Blob([${JSON.stringify(workerBootstrap)}], { type: 'text/javascript' }));
        const worker = new Worker(blobUrl);
        worker.onmessage = function(ev) {
          const d = ev.data;
          if (d.type === 'rpc') parent.postMessage({ runId, type: 'rpc', callId: d.callId, method: d.method, blockId: d.blockId, steps: d.steps, text: d.text, param: d.param }, '*');
          else if (d.type === 'done') { URL.revokeObjectURL(blobUrl); worker.terminate(); parent.postMessage({ runId, type: 'done', ok: d.ok, out: d.out, error: d.error }, '*'); }
        };
        worker.onerror = function(err) { URL.revokeObjectURL(blobUrl); worker.terminate(); parent.postMessage({ runId, type: 'done', ok: false, error: err.message || 'Worker execution failed' }, '*'); };
        window.addEventListener('message', function(ev) { const d = ev.data; if (!d || d.runId !== runId || d.type !== 'rpc-res') return; worker.postMessage({ type: 'rpc-res', callId: d.callId, ok: d.ok, result: d.result, error: d.error }); });
        worker.postMessage({ type: 'exec', code: ${JSON.stringify(String(code || ''))}, input: ${JSON.stringify(String(input ?? ''))}, params: ${JSON.stringify(params)} });
      })();
    <\/script></body></html>`;
    document.body.appendChild(iframe);
  });
}

/* ---------- 5. Pipeline Runners ---------- */
async function runText(chain, input, opts = {}) {
  let t = String(input);
  for (const step of chain) {
    if (step.id === 'custom-js') { t = await runSandboxedCode(step.param || '', t, opts); continue; }
    const block = TEXT_BLOCKS[step.id];
    if (!block) throw new Error('Unknown text block: ' + step.id);
    t = await block.fn(t, step.param || '');
  }
  return t;
}
async function runImage(chain, canvas) {
  let c = canvas;
  for (const step of chain) {
    const block = IMG_BLOCKS[step.id];
    if (!block) throw new Error('Unknown image block: ' + step.id);
    c = await block.fn(c, step.param || '');
  }
  return c;
}
async function runPipeline(chain, inputEnvelope, opts = {}) {
  let env = inputEnvelope && inputEnvelope.type ? inputEnvelope : createEnvelope('text', String(inputEnvelope ?? ''));
  for (const step of chain) {
    if (step.id === 'custom-js') {
      const textEnv = coerce(env, 'text');
      const out = await runSandboxedCode(step.param || '', textEnv.data, opts);
      env = createEnvelope('text', out, env.meta);
      continue;
    }
    if (env.type === 'image') {
      const block = IMG_BLOCKS[step.id];
      if (!block) throw new Error('Unknown image block: ' + step.id);
      const out = await block.fn(env.data, step.param || '');
      env = block.outputType === 'json' ? createEnvelope('json', out, env.meta) : createEnvelope('image', out, env.meta);
    } else {
      const textEnv = coerce(env, 'text');
      const block = TEXT_BLOCKS[step.id];
      if (!block) throw new Error('Unknown text block: ' + step.id);
      const out = await block.fn(textEnv.data, step.param || '');
      env = block.outputType === 'image' ? createEnvelope('image', out, env.meta)
        : block.outputType === 'json' ? createEnvelope('json', out, env.meta)
        : createEnvelope('text', out, env.meta);
    }
  }
  return env;
}

/* ---------- 6. Manifest Validation & Stateless URL Codec ---------- */
const CONTROL_TYPES = ['text', 'number', 'range', 'select', 'toggle'];
function validateManifest(m) {
  const errors = [];
  if (!m || typeof m !== 'object') return ['manifest must be an object'];
  if (m.manifestVersion !== 1) errors.push('manifestVersion must be 1');
  if (!m.name || typeof m.name !== 'string') errors.push('name is required');
  if (!IO_TYPES.includes(m.inputType)) errors.push('inputType must be one of: ' + IO_TYPES.join(', '));
  if (!IO_TYPES.includes(m.outputType)) errors.push('outputType must be one of: ' + IO_TYPES.join(', '));
  const hasBlocks = Array.isArray(m.blocks) && m.blocks.length > 0;
  const hasCode = typeof m.code === 'string' && m.code.trim().length > 0;
  if (!hasBlocks && !hasCode) errors.push('manifest must include non-empty blocks[] or code');
  if (hasBlocks) {
    let curType = m.inputType;
    for (const b of m.blocks) {
      if (!b || typeof b.id !== 'string') { errors.push('every block needs a string id'); continue; }
      if (b.id === 'custom-js') { curType = 'text'; continue; }
      const registry = curType === 'image' ? IMG_BLOCKS : TEXT_BLOCKS;
      const def = registry[b.id];
      if (!def) errors.push('unknown block for ' + curType + ': ' + b.id);
      else if (def.outputType) curType = def.outputType;
    }
  }
  if (m.controls !== undefined) {
    if (!Array.isArray(m.controls)) errors.push('controls must be an array');
    else for (const c of m.controls) {
      if (!c || !c.key || !/^[a-zA-Z_][\w-]*$/.test(c.key)) errors.push('control requires a valid identifier key');
      if (!CONTROL_TYPES.includes(c.type)) errors.push('unsupported control type: ' + c.type);
    }
  }
  return errors;
}
function hasCustomCode(manifestOrRecipe) {
  if (!manifestOrRecipe) return false;
  if (typeof manifestOrRecipe.code === 'string' && manifestOrRecipe.code.trim()) return true;
  const list = manifestOrRecipe.blocks || manifestOrRecipe.chain || [];
  return Array.isArray(list) && list.some(b => b && b.id === 'custom-js');
}
function encodeRecipe(recipe) { return toBase64Url(b64enc(JSON.stringify(recipe))); }
function decodeRecipe(encoded) { return JSON.parse(b64dec(fromBase64Url(encoded))); }
async function encodeLink(payload) {
  const json = JSON.stringify(payload);
  if (typeof CompressionStream !== 'undefined') {
    try {
      const cs = new CompressionStream('deflate-raw');
      const writer = cs.writable.getWriter(); writer.write(new TextEncoder().encode(json)); writer.close();
      const buf = new Uint8Array(await new Response(cs.readable).arrayBuffer());
      const compressed = 'v1.' + toBase64Url(bytesToBase64(buf));
      const raw = encodeRecipe(payload);
      return compressed.length < raw.length ? compressed : raw;
    } catch {}
  }
  return encodeRecipe(payload);
}
async function decodeLink(encoded) {
  const str = String(encoded || '').trim();
  if (str.startsWith('v1.') && typeof DecompressionStream !== 'undefined') {
    const bytes = base64ToBytes(fromBase64Url(str.slice(3)));
    const ds = new DecompressionStream('deflate-raw');
    const writer = ds.writable.getWriter(); writer.write(bytes); writer.close();
    return JSON.parse(await new Response(ds.readable).text());
  }
  return decodeRecipe(str);
}

/* ---------- 7. Standalone Single-File Offline HTML Exporter ---------- */
function toStandaloneHtml(manifest, sdkSource) {
  const errs = validateManifest(manifest);
  if (errs.length) throw new Error('Invalid manifest: ' + errs.join('; '));
  const safeSdk = String(sdkSource || '').replace(/<\/script/gi, '<\\/script');
  const safeManifest = JSON.stringify(manifest).replace(/<\/script/gi, '<\\/script');
  const isImageInput = manifest.inputType === 'image';
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(manifest.name)} — Standalone WandTools Micro-App</title>
<style>
:root{--bg:#14101f;--panel:#211a38;--line:#372c5c;--text:#f2eefc;--muted:#b3a8d4;--accent:#f5c542;--green:#4ade80;--red:#fb7185}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--text);font:15px/1.55 system-ui,-apple-system,sans-serif;padding:24px 16px}
main{max-width:860px;margin:0 auto;background:var(--panel);border:1px solid var(--line);border-radius:16px;padding:22px}
h1{margin:0 0 6px;font-size:26px}.sub{color:var(--muted);margin:0 0 16px}
.badge{display:inline-block;padding:3px 10px;border-radius:999px;font-size:12px;font-weight:700;background:rgba(74,222,128,.1);color:var(--green);border:1px solid rgba(74,222,128,.35);margin-bottom:12px}
label.lbl{display:block;font-size:12px;font-weight:700;text-transform:uppercase;color:var(--muted);margin:12px 0 6px}
textarea,input[type=text],input[type=number],select{width:100%;background:#171126;border:1.5px solid var(--line);border-radius:10px;color:var(--text);padding:10px 12px;font:14px/1.5 ui-monospace,monospace}
textarea{min-height:130px;resize:vertical}.row{display:flex;gap:12px;flex-wrap:wrap;align-items:center}.row>*{flex:1;min-width:150px}
.btns{display:flex;gap:8px;flex-wrap:wrap;margin:14px 0}
button{background:#281f45;color:var(--text);border:1px solid var(--line);border-radius:9px;padding:9px 15px;font-weight:650;cursor:pointer}
button.primary{background:var(--accent);color:#241a02;border-color:var(--accent)}
.out{background:#120d20;border:1.5px solid var(--line);border-radius:10px;padding:12px;min-height:60px;white-space:pre-wrap;word-break:break-word;font:14px/1.55 ui-monospace,monospace}
.err{color:var(--red);font-weight:600}img{max-width:100%;border-radius:10px;border:1px solid var(--line)}
footer{margin-top:18px;font-size:12.5px;color:var(--muted)}footer a{color:var(--accent)}
</style>
</head>
<body>
<main>
  <span class="badge">🔒 100% Offline Standalone Micro-App · Zero Uploads</span>
  <h1>${esc(manifest.name)}</h1>
  <p class="sub">${esc(manifest.description || '')} · by ${esc(manifest.author || 'anonymous')}</p>
  <div id="ctrls" class="row"></div>
  ${isImageInput ? '<label class="lbl">Choose Image</label><input type="file" id="imgIn" accept="image/*">' : `<label class="lbl">Input</label><textarea id="in" spellcheck="false">${esc(manifest.sampleInput || '')}</textarea>`}
  <div class="btns"><button class="primary" id="runBtn">▶ Run locally</button><button id="copyBtn">Copy output</button><button id="dlBtn" hidden>⬇ Download image</button></div>
  <p class="err" id="err"></p>
  <label class="lbl">Output</label>
  <div id="outWrap"><div class="out" id="out"></div></div>
  <footer>Exported from <a href="https://wandtools.com" target="_blank" rel="noopener">WandTools</a> · Powered by MIT-licensed <code>wand-sdk.js</code> (embedded inline).</footer>
</main>
<script>${safeSdk}<\/script>
<script>
(function(){
  const M = ${safeManifest}; const state = {}; const ctrlsEl = document.getElementById('ctrls');
  (M.controls || []).forEach(c => {
    state[c.key] = c.default; const w = document.createElement('div');
    if (c.type === 'toggle') { w.innerHTML = '<label style="display:flex;gap:8px;align-items:center;cursor:pointer"><input type="checkbox" '+(c.default?'checked':'')+'> '+c.label+'</label>'; w.querySelector('input').addEventListener('change', e => { state[c.key] = e.target.checked; run(); }); }
    else if (c.type === 'select') { w.innerHTML = '<label class="lbl">'+c.label+'</label><select>'+(c.options||[]).map(o=>'<option value="'+o+'"'+(o===c.default?' selected':'')+'>'+o+'</option>').join('')+'</select>'; w.querySelector('select').addEventListener('change', e => { state[c.key] = e.target.value; run(); }); }
    else if (c.type === 'range') { w.innerHTML = '<label class="lbl">'+c.label+': <span>'+c.default+'</span></label><input type="range" min="'+(c.min??0)+'" max="'+(c.max??100)+'" value="'+c.default+'">'; const inp = w.querySelector('input'), sp = w.querySelector('span'); inp.addEventListener('input', () => { sp.textContent = inp.value; state[c.key] = Number(inp.value); run(); }); }
    else { w.innerHTML = '<label class="lbl">'+c.label+'</label><input type="'+(c.type==='number'?'number':'text')+'" value="'+(c.default??'')+'">'; w.querySelector('input').addEventListener('input', e => { state[c.key] = c.type==='number' ? Number(e.target.value) : e.target.value; run(); }); }
    ctrlsEl.appendChild(w);
  });
  let imgCanvas = null, lastCanvas = null; const imgIn = document.getElementById('imgIn');
  if (imgIn) imgIn.addEventListener('change', async () => { const f = imgIn.files[0]; if (!f) return; const bmp = await createImageBitmap(f); imgCanvas = document.createElement('canvas'); imgCanvas.width = bmp.width; imgCanvas.height = bmp.height; imgCanvas.getContext('2d').drawImage(bmp, 0, 0); run(); });
  async function run() {
    const err = document.getElementById('err'); err.textContent = '';
    try {
      let res;
      if (M.code && M.code.trim()) res = wand.io.create('text', await wand.sandbox.runCode(M.code, document.getElementById('in').value, { params: state }));
      else { const env = M.inputType === 'image' ? (imgCanvas ? wand.io.create('image', imgCanvas) : null) : wand.io.create('text', document.getElementById('in').value); if (!env) return; res = await wand.pipeline.run(M.blocks, env, { params: state }); }
      const wrap = document.getElementById('outWrap'), dl = document.getElementById('dlBtn');
      if (res.type === 'image') { lastCanvas = res.data; dl.hidden = false; wrap.innerHTML = '<img src="'+res.data.toDataURL('image/png')+'" alt="Output">'; }
      else { lastCanvas = null; dl.hidden = true; wrap.innerHTML = '<div class="out" id="out"></div>'; document.getElementById('out').textContent = res.type === 'json' ? JSON.stringify(res.data, null, 2) : String(res.data); }
    } catch (e) { err.textContent = e.message; }
  }
  document.getElementById('runBtn').addEventListener('click', run);
  document.getElementById('copyBtn').addEventListener('click', () => { const el = document.getElementById('out'); if (el) navigator.clipboard.writeText(el.textContent); });
  document.getElementById('dlBtn').addEventListener('click', () => { if (!lastCanvas) return; lastCanvas.toBlob(b => { const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = 'output.png'; a.click(); }); });
  const inp = document.getElementById('in'); if (inp) { inp.addEventListener('input', run); run(); }
})();
<\/script>
</body>
</html>`;
}

const wand = {
  version: '0.5.0',
  io: { types: IO_TYPES, create: createEnvelope, coerce },
  blocks: { text: TEXT_BLOCKS, image: IMG_BLOCKS },
  pipeline: { run: runPipeline, runText, runImage },
  manifest: { validate: validateManifest, hasCustomCode, encodeRecipe, decodeRecipe, encodeLink, decodeLink },
  qr: { encodeMatrix: qrEncodeMatrix, toSvg: qrToSvg, toCanvas: qrToCanvas },
  yaml: { parse: yamlToJson, stringify: jsonToYaml },
  exif: { parseJpeg: parseJpegExif, stripJpeg: stripJpegExif },
  png: { quantizeRgba: quantizeRgbaToPng8, quantizeCanvas: quantizeCanvasToPng8Blob },
  crypto: { gzipToBase64, gunzipFromBase64, encryptAesGcm, decryptAesGcm },
  json: { query: queryJsonPath },
  codegen: { fromJson: generateTypesFromJson },
  sql: { format: formatSql, minify: minifySql },
  x509: { parsePem: parseX509Pem },
  text: { inspectInvisible: inspectInvisibleChars, stripInvisible: stripInvisibleChars, redactPii, htmlToMarkdown, estimateTokens, cleanUrls, parseEmailHeaders, auditEnv: auditAndConvertEnv, convertSubtitles },
  barcode: { encode: encodeBarcode, toSvg: barcodeToSvg },
  bank: { parseRows: parseBankStatementRows, toCsv: bankTransactionsToCsv, parseInvoice: parseInvoiceText, invoicesToCsv },
  export: { toStandaloneHtml },
  util: { b64enc, b64dec, toBase64Url, fromBase64Url },
  sandbox: {
    runCode: runSandboxedCode,
    model: 'null-origin-iframe+csp-no-connect+web-worker',
    defaultTimeoutMs: DEFAULT_SANDBOX_TIMEOUT,
    defaultMaxOutputBytes: DEFAULT_MAX_OUTPUT_BYTES,
  },
};

global.wand = wand;
if (typeof module !== 'undefined' && module.exports) module.exports = wand;
})(typeof window !== 'undefined' ? window : globalThis);
