/*!
 * wand-sdk v0.3.0 — local-first primitives, typed I/O, QR/YAML/HMAC/EXIF, zero-trust sandbox & standalone HTML export
 * Copyright (c) 2026 wandtools.com contributors
 * Licensed under the MIT License. See LICENSE-sdk.
 *
 * Usage (browser):
 *   <script src="https://wandtools.com/assets/wand-sdk.js"></script>
 *   const out = await wand.pipeline.runText(
 *     [{id:'trim'},{id:'dedupe'},{id:'sort-az'}], messyText);
 *   const res = await wand.sandbox.runCode(
 *     'return (await wand.run("trim", input)).toUpperCase();',
 *     '  hello  '
 *   );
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

/* ---------- 0b. Pure Local ISO/IEC 18004 QR Code Encoder (V1–V6, ECC-L) ---------- */
const QR_SPEC = [
  null,
  { size: 21, dataPerBlock: 19, ecPerBlock: 7, blocks: 1, align: [] },
  { size: 25, dataPerBlock: 34, ecPerBlock: 10, blocks: 1, align: [6, 18] },
  { size: 29, dataPerBlock: 55, ecPerBlock: 15, blocks: 1, align: [6, 22] },
  { size: 33, dataPerBlock: 80, ecPerBlock: 20, blocks: 1, align: [6, 26] },
  { size: 37, dataPerBlock: 108, ecPerBlock: 26, blocks: 1, align: [6, 30] },
  { size: 41, dataPerBlock: 68, ecPerBlock: 18, blocks: 2, align: [6, 34] },
];

const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
(function initGF() {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) GF_EXP[i] = GF_EXP[i - 255];
})();

function gfMul(a, b) {
  return (a === 0 || b === 0) ? 0 : GF_EXP[GF_LOG[a] + GF_LOG[b]];
}
function rsGenerator(degree) {
  let poly = [1];
  for (let i = 0; i < degree; i++) {
    const next = new Array(poly.length + 1).fill(0);
    const factor = GF_EXP[i];
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], factor);
    }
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
  const data = (0b01 << 3) | mask; // ECC Level L = 01
  let rem = data << 10;
  for (let i = 14; i >= 10; i--) {
    if ((rem >>> i) & 1) rem ^= 0x537 << (i - 10);
  }
  return ((data << 10) | rem) ^ 0x5412;
}

function qrEncodeMatrix(text) {
  const bytes = new TextEncoder().encode(String(text));
  let ver = 0;
  for (let v = 1; v < QR_SPEC.length; v++) {
    const totalData = QR_SPEC[v].dataPerBlock * QR_SPEC[v].blocks;
    if (bytes.length + 2 <= totalData) { ver = v; break; }
  }
  if (!ver) throw new Error('QR payload too long for offline v1–v6 encoder (max 134 UTF-8 bytes)');
  const spec = QR_SPEC[ver];
  const totalData = spec.dataPerBlock * spec.blocks;

  // Build bit buffer (Byte mode 0100 + 8-bit length + bytes + terminator + pad)
  const bits = [];
  const pushBits = (val, len) => { for (let i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1); };
  pushBits(0b0100, 4);
  pushBits(bytes.length, 8);
  for (const b of bytes) pushBits(b, 8);
  for (let i = 0; i < 4 && bits.length < totalData * 8; i++) bits.push(0);
  while (bits.length % 8 !== 0) bits.push(0);
  const codewords = [];
  for (let i = 0; i < bits.length; i += 8) {
    let b = 0;
    for (let j = 0; j < 8; j++) b = (b << 1) | bits[i + j];
    codewords.push(b);
  }
  let padIdx = 0;
  while (codewords.length < totalData) codewords.push(padIdx++ % 2 === 0 ? 0xec : 0x11);

  // Split into RS blocks & interleave
  const dataBlocks = [], ecBlocks = [];
  for (let b = 0; b < spec.blocks; b++) {
    const slice = codewords.slice(b * spec.dataPerBlock, (b + 1) * spec.dataPerBlock);
    dataBlocks.push(slice);
    ecBlocks.push(rsRemainder(slice, spec.ecPerBlock));
  }
  const stream = [];
  for (let i = 0; i < spec.dataPerBlock; i++) for (const blk of dataBlocks) stream.push(blk[i]);
  for (let i = 0; i < spec.ecPerBlock; i++) for (const blk of ecBlocks) stream.push(blk[i]);

  const N = spec.size;
  const mat = Array.from({ length: N }, () => new Int8Array(N));
  const isFn = Array.from({ length: N }, () => new Uint8Array(N));
  const setFn = (r, c, v) => { if (r >= 0 && r < N && c >= 0 && c < N) { mat[r][c] = v ? 1 : 0; isFn[r][c] = 1; } };

  // Finder patterns + separators
  const drawFinder = (r0, c0) => {
    for (let dr = -1; dr <= 7; dr++) for (let dc = -1; dc <= 7; dc++) {
      const dark = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6 &&
        (dr === 0 || dr === 6 || dc === 0 || dc === 6 || (dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4));
      setFn(r0 + dr, c0 + dc, dark);
    }
  };
  drawFinder(0, 0);
  drawFinder(0, N - 7);
  drawFinder(N - 7, 0);

  // Timing patterns
  for (let i = 8; i < N - 8; i++) {
    setFn(6, i, i % 2 === 0);
    setFn(i, 6, i % 2 === 0);
  }

  // Alignment patterns
  for (const r of spec.align) for (const c of spec.align) {
    if (isFn[r][c]) continue;
    for (let dr = -2; dr <= 2; dr++) for (let dc = -2; dc <= 2; dc++) {
      setFn(r + dr, c + dc, Math.max(Math.abs(dr), Math.abs(dc)) !== 1);
    }
  }

  // Reserve format info + dark module
  for (let i = 0; i <= 8; i++) {
    if (i !== 6) { isFn[8][i] = 1; isFn[i][8] = 1; }
  }
  for (let i = N - 8; i < N; i++) { isFn[8][i] = 1; isFn[i][8] = 1; }
  setFn(N - 8, 8, 1);

  // Place data bits in upward/downward 2-column zigzag
  let bitPos = 0;
  const totalBits = stream.length * 8;
  for (let right = N - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    const upward = ((N - 1 - right) >> 1) % 2 === 0;
    for (let step = 0; step < N; step++) {
      const r = upward ? N - 1 - step : step;
      for (let j = 0; j < 2; j++) {
        const c = right - j;
        if (isFn[r][c]) continue;
        const bit = bitPos < totalBits ? (stream[bitPos >> 3] >>> (7 - (bitPos & 7))) & 1 : 0;
        mat[r][c] = bit;
        bitPos++;
      }
    }
  }

  // Evaluate 8 masks and pick lowest penalty
  const maskFn = [
    (r, c) => (r + c) % 2 === 0,
    (r) => r % 2 === 0,
    (r, c) => c % 3 === 0,
    (r, c) => (r + c) % 3 === 0,
    (r, c) => ((r >> 1) + Math.floor(c / 3)) % 2 === 0,
    (r, c) => ((r * c) % 2) + ((r * c) % 3) === 0,
    (r, c) => (((r * c) % 2) + ((r * c) % 3)) % 2 === 0,
    (r, c) => (((r + c) % 2) + ((r * c) % 3)) % 2 === 0,
  ];
  const applyMask = (mIdx) => {
    const out = mat.map(row => Int8Array.from(row));
    for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
      if (!isFn[r][c] && maskFn[mIdx](r, c)) out[r][c] ^= 1;
    }
    const fmt = qrFormatBits(mIdx);
    const fBit = i => (fmt >>> i) & 1;
    // Around top-left
    const tlCoords = [[8,0],[8,1],[8,2],[8,3],[8,4],[8,5],[8,7],[8,8],[7,8],[5,8],[4,8],[3,8],[2,8],[1,8],[0,8]];
    for (let i = 0; i < 15; i++) out[tlCoords[i][0]][tlCoords[i][1]] = fBit(14 - i);
    // Bottom-left & top-right
    for (let i = 0; i < 7; i++) out[N - 1 - i][8] = fBit(14 - i);
    for (let i = 0; i < 8; i++) out[8][N - 8 + i] = fBit(7 - i);
    return out;
  };
  const penalty = (g) => {
    let score = 0;
    for (let r = 0; r < N; r++) {
      let run = 1;
      for (let c = 1; c < N; c++) {
        if (g[r][c] === g[r][c - 1]) { run++; if (run === 5) score += 3; else if (run > 5) score++; }
        else run = 1;
      }
    }
    for (let c = 0; c < N; c++) {
      let run = 1;
      for (let r = 1; r < N; r++) {
        if (g[r][c] === g[r - 1][c]) { run++; if (run === 5) score += 3; else if (run > 5) score++; }
        else run = 1;
      }
    }
    for (let r = 0; r < N - 1; r++) for (let c = 0; c < N - 1; c++) {
      const s = g[r][c] + g[r][c + 1] + g[r + 1][c] + g[r + 1][c + 1];
      if (s === 0 || s === 4) score += 3;
    }
    return score;
  };

  let best = null, bestScore = Infinity;
  for (let m = 0; m < 8; m++) {
    const cand = applyMask(m);
    const sc = penalty(cand);
    if (sc < bestScore) { bestScore = sc; best = cand; }
  }
  return best.map(row => Array.from(row));
}

function qrToSvg(text, size = 280, fg = '#14101f', bg = '#ffffff') {
  const mat = qrEncodeMatrix(text);
  const n = mat.length, quiet = 4, total = n + quiet * 2;
  let paths = '';
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
    if (mat[r][c]) paths += `M${c + quiet},${r + quiet}h1v1h-1z`;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${total}" width="${size}" height="${size}" shape-rendering="crispEdges"><rect width="${total}" height="${total}" fill="${esc(bg)}"/><path d="${paths}" fill="${esc(fg)}"/></svg>`;
}

function qrToCanvas(text, size = 320, fg = '#14101f', bg = '#ffffff') {
  const mat = qrEncodeMatrix(text);
  const n = mat.length, quiet = 4, total = n + quiet * 2;
  const scale = Math.max(2, Math.floor(size / total));
  const px = total * scale;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = px;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, px, px);
  ctx.fillStyle = fg;
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
    if (mat[r][c]) ctx.fillRect((c + quiet) * scale, (r + quiet) * scale, scale, scale);
  }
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
  const view = new DataView(arrayBuffer);
  const len = view.byteLength;
  if (len < 4 || view.getUint16(0) !== 0xffd8) return { format: 'non-jpeg', hasExif: false, hasGps: false, tags: {} };
  let offset = 2;
  while (offset + 4 < len) {
    if (view.getUint8(offset) !== 0xff) break;
    const marker = view.getUint8(offset + 1);
    if (marker === 0xda || marker === 0xd9) break;
    const segLen = view.getUint16(offset + 2);
    if (marker === 0xe1 && offset + 10 < len) {
      const hdr = String.fromCharCode(
        view.getUint8(offset + 4), view.getUint8(offset + 5),
        view.getUint8(offset + 6), view.getUint8(offset + 7)
      );
      if (hdr === 'Exif') {
        const tiff = offset + 10;
        const le = view.getUint16(tiff) === 0x4949;
        const u16 = p => view.getUint16(p, le);
        const u32 = p => view.getUint32(p, le);
        const tags = {};
        let hasGps = false;
        const readIfd = (ifdOff) => {
          const base = tiff + ifdOff;
          if (base + 2 > len) return;
          const count = u16(base);
          for (let i = 0; i < count; i++) {
            const ent = base + 2 + i * 12;
            if (ent + 12 > len) break;
            const tag = u16(ent), type = u16(ent + 2), num = u32(ent + 4);
            const name = EXIF_TAGS[tag];
            if (!name) continue;
            if (tag === 0x8825) { hasGps = true; tags.GPS = 'Present (location metadata found)'; continue; }
            if (tag === 0x8769) { readIfd(u32(ent + 8)); continue; }
            if (type === 2) {
              const p = num <= 4 ? ent + 8 : tiff + u32(ent + 8);
              let s = '';
              for (let k = 0; k < num - 1 && p + k < len; k++) s += String.fromCharCode(view.getUint8(p + k));
              if (s.trim()) tags[name] = s.trim();
            } else if (type === 3) {
              tags[name] = u16(ent + 8);
            } else if (type === 4) {
              tags[name] = u32(ent + 8);
            } else if (type === 5) {
              const p = tiff + u32(ent + 8);
              if (p + 8 <= len) {
                const a = u32(p), b = u32(p + 4);
                tags[name] = b ? +(a / b).toFixed(4) : a;
              }
            }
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
  if (src.length < 4 || src[0] !== 0xff || src[1] !== 0xd8) {
    throw new Error('Not a valid JPEG file');
  }
  const out = [src.subarray(0, 2)];
  let offset = 2, removedBytes = 0;
  while (offset + 4 <= src.length) {
    if (src[offset] !== 0xff) { out.push(src.subarray(offset)); break; }
    const marker = src[offset + 1];
    if (marker === 0xda) { out.push(src.subarray(offset)); break; } // SOS -> image data follows
    if (marker === 0xd9) { out.push(src.subarray(offset, offset + 2)); break; }
    const segLen = (src[offset + 2] << 8) | src[offset + 3];
    const end = Math.min(src.length, offset + 2 + segLen);
    // Strip APP1 (EXIF/XMP), APP2..APP15 (ICC/IPTC/vendor), COM (0xFE)
    const strip = (marker >= 0xe1 && marker <= 0xef) || marker === 0xfe;
    if (strip) removedBytes += (end - offset);
    else out.push(src.subarray(offset, end));
    offset = end;
  }
  const total = out.reduce((a, b) => a + b.length, 0);
  const merged = new Uint8Array(total);
  let pos = 0;
  for (const chunk of out) { merged.set(chunk, pos); pos += chunk.length; }
  return { bytes: merged, removedBytes };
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
  'base64-enc':{name:'Base64 encode',fn:t=>b64enc(t)},
  'base64-dec':{name:'Base64 decode',fn:t=>b64dec(t)},
  'url-enc':{name:'URL encode',fn:t=>encodeURIComponent(t)},
  'url-dec':{name:'URL decode',fn:t=>decodeURIComponent(t.replace(/\+/g,' '))},
  'json-format':{name:'JSON format',fn:t=>JSON.stringify(JSON.parse(t),null,2)},
  'json-minify':{name:'JSON minify',fn:t=>JSON.stringify(JSON.parse(t))},
  'yaml-to-json':{name:'YAML → JSON',fn:t=>JSON.stringify(yamlToJson(t),null,2)},
  'json-to-yaml':{name:'JSON → YAML',fn:t=>jsonToYaml(JSON.parse(t))},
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
  if (!env || typeof env !== 'object' || !env.type) {
    throw new Error('Expected a typed wand.io envelope { type, data }');
  }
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
  const opts = typeof optionsOrTimeout === 'number'
    ? { timeoutMs: optionsOrTimeout }
    : (optionsOrTimeout || {});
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
    const cleanup = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      window.removeEventListener('message', onMessage);
      iframe.remove();
    };

    const timer = setTimeout(() => {
      cleanup();
      reject(new Error(`Sandbox timed out after ${timeoutMs}ms (infinite loop or heavy computation terminated)`));
    }, timeoutMs);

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
            if (!Array.isArray(msg.steps) || msg.steps.length > 32) {
              throw new Error('wand.pipe() accepts up to 32 steps');
            }
            result = await runText(msg.steps, String(msg.text ?? ''));
          } else {
            throw new Error('Unknown RPC method: ' + msg.method);
          }
          if (!settled && iframe.contentWindow) {
            iframe.contentWindow.postMessage({ runId, type: 'rpc-res', callId: msg.callId, ok: true, result }, '*');
          }
        } catch (err) {
          if (!settled && iframe.contentWindow) {
            iframe.contentWindow.postMessage({
              runId, type: 'rpc-res', callId: msg.callId, ok: false,
              error: String(err && err.message || err),
            }, '*');
          }
        }
        return;
      }

      if (msg.type === 'done') {
        cleanup();
        if (!msg.ok) {
          reject(new Error(msg.error || 'Sandboxed code error'));
          return;
        }
        const outStr = String(msg.out ?? '');
        if (outStr.length > maxOutputBytes) {
          reject(new Error(`Sandbox output exceeded ${Math.round(maxOutputBytes / 1024)}KB limit`));
          return;
        }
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
      const pending = new Map();
      let seq = 0;
      const rpc = (method, payload) => new Promise((res, rej) => {
        const callId = ++seq;
        pending.set(callId, { res, rej });
        self.postMessage({ type: 'rpc', callId, method, ...payload });
      });
      const wandApi = Object.freeze({
        run: (blockId, text, param = '') => rpc('run', { blockId: String(blockId), text: String(text ?? ''), param: String(param ?? '') }),
        pipe: (steps, text) => rpc('pipe', { steps, text: String(text ?? '') }),
      });
      const AsyncFunction = Object.getPrototypeOf(async function(){}).constructor;
      self.onmessage = async (e) => {
        const d = e.data;
        if (d.type === 'rpc-res') {
          const p = pending.get(d.callId);
          if (!p) return;
          pending.delete(d.callId);
          d.ok ? p.res(d.result) : p.rej(new Error(d.error));
          return;
        }
        if (d.type === 'exec') {
          try {
            const fn = new AsyncFunction('input', 'params', 'wand', '"use strict";\\n' + d.code);
            const out = await fn(d.input, Object.freeze(d.params || {}), wandApi);
            self.postMessage({ type: 'done', ok: true, out: out === undefined ? '' : (typeof out === 'string' ? out : JSON.stringify(out, null, 2)) });
          } catch (err) {
            self.postMessage({ type: 'done', ok: false, error: String(err && err.message || err) });
          }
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
          if (d.type === 'rpc') {
            parent.postMessage({ runId, type: 'rpc', callId: d.callId, method: d.method, blockId: d.blockId, steps: d.steps, text: d.text, param: d.param }, '*');
          } else if (d.type === 'done') {
            URL.revokeObjectURL(blobUrl);
            worker.terminate();
            parent.postMessage({ runId, type: 'done', ok: d.ok, out: d.out, error: d.error }, '*');
          }
        };
        worker.onerror = function(err) {
          URL.revokeObjectURL(blobUrl);
          worker.terminate();
          parent.postMessage({ runId, type: 'done', ok: false, error: err.message || 'Worker execution failed' }, '*');
        };
        window.addEventListener('message', function(ev) {
          const d = ev.data;
          if (!d || d.runId !== runId || d.type !== 'rpc-res') return;
          worker.postMessage({ type: 'rpc-res', callId: d.callId, ok: d.ok, result: d.result, error: d.error });
        });
        worker.postMessage({ type: 'exec', code: ${JSON.stringify(String(code || ''))}, input: ${JSON.stringify(String(input ?? ''))}, params: ${JSON.stringify(params)} });
      })();
    <\/script></body></html>`;

    document.body.appendChild(iframe);
  });
}

/* ---------- 5. Pipeline Runners (Text, Image, Cross-Modal) ---------- */
async function runText(chain, input, opts = {}) {
  let t = String(input);
  for (const step of chain) {
    if (step.id === 'custom-js') {
      t = await runSandboxedCode(step.param || '', t, opts);
      continue;
    }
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
      env = block.outputType === 'json'
        ? createEnvelope('json', out, env.meta)
        : createEnvelope('image', out, env.meta);
    } else {
      const textEnv = coerce(env, 'text');
      const block = TEXT_BLOCKS[step.id];
      if (!block) throw new Error('Unknown text block: ' + step.id);
      const out = await block.fn(textEnv.data, step.param || '');
      env = block.outputType === 'image'
        ? createEnvelope('image', out, env.meta)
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
    else {
      for (const c of m.controls) {
        if (!c || !c.key || !/^[a-zA-Z_][\w-]*$/.test(c.key)) errors.push('control requires a valid identifier key');
        if (!CONTROL_TYPES.includes(c.type)) errors.push('unsupported control type: ' + c.type);
      }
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

function encodeRecipe(recipe) {
  return toBase64Url(b64enc(JSON.stringify(recipe)));
}
function decodeRecipe(encoded) {
  return JSON.parse(b64dec(fromBase64Url(encoded)));
}

async function encodeLink(payload) {
  const json = JSON.stringify(payload);
  if (typeof CompressionStream !== 'undefined') {
    try {
      const cs = new CompressionStream('deflate-raw');
      const writer = cs.writable.getWriter();
      writer.write(new TextEncoder().encode(json));
      writer.close();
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
    const writer = ds.writable.getWriter();
    writer.write(bytes);
    writer.close();
    const out = await new Response(ds.readable).text();
    return JSON.parse(out);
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
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(manifest.name)} — Standalone WandTools Micro-App</title>
<style>
:root{--bg:#14101f;--panel:#211a38;--line:#372c5c;--text:#f2eefc;--muted:#b3a8d4;--accent:#f5c542;--violet:#a78bfa;--green:#4ade80;--red:#fb7185}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--text);font:15px/1.55 system-ui,-apple-system,sans-serif;padding:24px 16px}
main{max-width:860px;margin:0 auto;background:var(--panel);border:1px solid var(--line);border-radius:16px;padding:22px}
h1{margin:0 0 6px;font-size:26px}.sub{color:var(--muted);margin:0 0 16px}
.badge{display:inline-block;padding:3px 10px;border-radius:999px;font-size:12px;font-weight:700;background:rgba(74,222,128,.1);color:var(--green);border:1px solid rgba(74,222,128,.35);margin-bottom:12px}
label.lbl{display:block;font-size:12px;font-weight:700;text-transform:uppercase;color:var(--muted);margin:12px 0 6px}
textarea,input[type=text],input[type=number],select{width:100%;background:#171126;border:1.5px solid var(--line);border-radius:10px;color:var(--text);padding:10px 12px;font:14px/1.5 ui-monospace,monospace}
textarea{min-height:130px;resize:vertical}
.row{display:flex;gap:12px;flex-wrap:wrap;align-items:center}.row>*{flex:1;min-width:150px}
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
  ${isImageInput
    ? '<label class="lbl">Choose Image</label><input type="file" id="imgIn" accept="image/*">'
    : `<label class="lbl">Input</label><textarea id="in" spellcheck="false">${esc(manifest.sampleInput || '')}</textarea>`}
  <div class="btns">
    <button class="primary" id="runBtn">▶ Run locally</button>
    <button id="copyBtn">Copy output</button>
    <button id="dlBtn" hidden>⬇ Download image</button>
  </div>
  <p class="err" id="err"></p>
  <label class="lbl">Output</label>
  <div id="outWrap"><div class="out" id="out"></div></div>
  <footer>Exported from <a href="https://wandtools.com" target="_blank" rel="noopener">WandTools</a> · Powered by MIT-licensed <code>wand-sdk.js</code> (embedded inline — works with no internet connection).</footer>
</main>
<script>${safeSdk}<\/script>
<script>
(function(){
  const M = ${safeManifest};
  const state = {};
  const ctrlsEl = document.getElementById('ctrls');
  (M.controls || []).forEach(c => {
    state[c.key] = c.default;
    const w = document.createElement('div');
    if (c.type === 'toggle') {
      w.innerHTML = '<label style="display:flex;gap:8px;align-items:center;cursor:pointer"><input type="checkbox" '+(c.default?'checked':'')+'> '+c.label+'</label>';
      w.querySelector('input').addEventListener('change', e => { state[c.key] = e.target.checked; run(); });
    } else if (c.type === 'select') {
      w.innerHTML = '<label class="lbl">'+c.label+'</label><select>'+(c.options||[]).map(o=>'<option value="'+o+'"'+(o===c.default?' selected':'')+'>'+o+'</option>').join('')+'</select>';
      w.querySelector('select').addEventListener('change', e => { state[c.key] = e.target.value; run(); });
    } else if (c.type === 'range') {
      w.innerHTML = '<label class="lbl">'+c.label+': <span>'+c.default+'</span></label><input type="range" min="'+(c.min??0)+'" max="'+(c.max??100)+'" value="'+c.default+'">';
      const inp = w.querySelector('input'), sp = w.querySelector('span');
      inp.addEventListener('input', () => { sp.textContent = inp.value; state[c.key] = Number(inp.value); run(); });
    } else {
      w.innerHTML = '<label class="lbl">'+c.label+'</label><input type="'+(c.type==='number'?'number':'text')+'" value="'+(c.default??'')+'">';
      w.querySelector('input').addEventListener('input', e => { state[c.key] = c.type==='number' ? Number(e.target.value) : e.target.value; run(); });
    }
    ctrlsEl.appendChild(w);
  });
  let imgCanvas = null, lastCanvas = null;
  const imgIn = document.getElementById('imgIn');
  if (imgIn) imgIn.addEventListener('change', async () => {
    const f = imgIn.files[0]; if (!f) return;
    const bmp = await createImageBitmap(f);
    imgCanvas = document.createElement('canvas'); imgCanvas.width = bmp.width; imgCanvas.height = bmp.height;
    imgCanvas.getContext('2d').drawImage(bmp, 0, 0); run();
  });
  async function run() {
    const err = document.getElementById('err'); err.textContent = '';
    try {
      let res;
      if (M.code && M.code.trim()) {
        const text = await wand.sandbox.runCode(M.code, document.getElementById('in').value, { params: state });
        res = wand.io.create('text', text);
      } else {
        const env = M.inputType === 'image'
          ? (imgCanvas ? wand.io.create('image', imgCanvas) : null)
          : wand.io.create('text', document.getElementById('in').value);
        if (!env) return;
        res = await wand.pipeline.run(M.blocks, env, { params: state });
      }
      const wrap = document.getElementById('outWrap'), dl = document.getElementById('dlBtn');
      if (res.type === 'image') {
        lastCanvas = res.data; dl.hidden = false;
        wrap.innerHTML = '<img src="'+res.data.toDataURL('image/png')+'" alt="Output">';
      } else {
        lastCanvas = null; dl.hidden = true;
        wrap.innerHTML = '<div class="out" id="out"></div>';
        document.getElementById('out').textContent = res.type === 'json' ? JSON.stringify(res.data, null, 2) : String(res.data);
      }
    } catch (e) { err.textContent = e.message; }
  }
  document.getElementById('runBtn').addEventListener('click', run);
  document.getElementById('copyBtn').addEventListener('click', () => {
    const el = document.getElementById('out'); if (el) navigator.clipboard.writeText(el.textContent);
  });
  document.getElementById('dlBtn').addEventListener('click', () => {
    if (!lastCanvas) return;
    lastCanvas.toBlob(b => { const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = 'output.png'; a.click(); });
  });
  const inp = document.getElementById('in');
  if (inp) { inp.addEventListener('input', run); run(); }
})();
<\/script>
</body>
</html>`;
}

const wand = {
  version: '0.3.0',
  io: { types: IO_TYPES, create: createEnvelope, coerce },
  blocks: { text: TEXT_BLOCKS, image: IMG_BLOCKS },
  pipeline: { run: runPipeline, runText, runImage },
  manifest: { validate: validateManifest, hasCustomCode, encodeRecipe, decodeRecipe, encodeLink, decodeLink },
  qr: { encodeMatrix: qrEncodeMatrix, toSvg: qrToSvg, toCanvas: qrToCanvas },
  yaml: { parse: yamlToJson, stringify: jsonToYaml },
  exif: { parseJpeg: parseJpegExif, stripJpeg: stripJpegExif },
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
