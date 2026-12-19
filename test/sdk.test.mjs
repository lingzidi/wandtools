import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const root = process.cwd();
await import(pathToFileURL(path.join(root, 'public/assets/wand-sdk.js')).href);
const wand = globalThis.wand;

assert.equal(wand.version, '0.5.0');

// 1. Text blocks + pipelines
const cleaned = await wand.pipeline.runText(
  [{ id: 'trim' }, { id: 'remove-empty' }, { id: 'dedupe' }, { id: 'sort-az' }],
  ' b\na\n\nb '
);
assert.equal(cleaned, 'a\nb');

const jwt =
  wand.util.toBase64Url(wand.util.b64enc(JSON.stringify({ alg: 'HS256' }))) +
  '.' +
  wand.util.toBase64Url(wand.util.b64enc(JSON.stringify({ sub: 'u1', role: 'admin' }))) +
  '.sig';
const payload = JSON.parse(await wand.pipeline.runText([{ id: 'jwt-payload' }], jwt));
assert.equal(payload.sub, 'u1');

const ips = await wand.pipeline.runText(
  [{ id: 'extract-ips' }, { id: 'dedupe' }],
  'a 10.0.0.1 b 192.168.1.1 c 10.0.0.1'
);
assert.equal(ips, '10.0.0.1\n192.168.1.1');
assert.equal(await wand.pipeline.runText([{ id: 'grep', param: 'ERROR' }], 'INFO ok\nERROR boom\nWARN meh'), 'ERROR boom');

// 2. Typed I/O envelope & coercion
const eText = wand.io.create('text', '{"x":1}');
const eJson = wand.io.coerce(eText, 'json');
assert.deepEqual(eJson.data, { x: 1 });
const eBytes = wand.io.coerce(eJson, 'bytes');
assert.equal(wand.io.coerce(eBytes, 'text').data, '{"x":1}');
const piped = await wand.pipeline.run([{ id: 'json-minify' }, { id: 'sha256' }], eJson);
assert.equal(piped.type, 'text');
assert.equal(piped.data.length, 64);

// 3. YAML <-> JSON & HMAC-SHA256
const parsedYaml = wand.yaml.parse('service: api\nreplicas: 3\nports:\n  - 8080\n  - 8443\nenv:\n  offline: true');
assert.deepEqual(parsedYaml, { service: 'api', replicas: 3, ports: [8080, 8443], env: { offline: true } });
assert.deepEqual(wand.yaml.parse(wand.yaml.stringify(parsedYaml)), parsedYaml);
assert.equal(
  await wand.blocks.text['hmac-sha256'].fn('hello', 'secret'),
  '88aab3ede8d3adf94d26ab90d3bafd4a2083070c3bcce9c014ee04a443847c0b'
);

// 4. ISO 18004 QR Code + Lossless JPEG EXIF Strip
const mat = wand.qr.encodeMatrix('https://wandtools.com');
assert.equal(mat.length, 25);
const fmt =
  (mat[8][0] << 14) | (mat[8][1] << 13) | (mat[8][2] << 12) | (mat[8][3] << 11) |
  (mat[8][4] << 10) | (mat[8][5] << 9) | (mat[8][7] << 8) | (mat[8][8] << 7) |
  (mat[7][8] << 6) | (mat[5][8] << 5) | (mat[4][8] << 4) | (mat[3][8] << 3) |
  (mat[2][8] << 2) | (mat[1][8] << 1) | mat[0][8];
assert.ok([0x77c4, 0x72f3, 0x7daa, 0x789d, 0x662f, 0x6318, 0x6c41, 0x6976].includes(fmt), 'Invalid ISO QR format bits');
assert.ok(wand.qr.toSvg('wandtools').startsWith('<svg '));

const fakeJpeg = new Uint8Array([
  0xff, 0xd8,
  0xff, 0xe1, 0x00, 0x0a, 0x45, 0x78, 0x69, 0x66, 0x00, 0x00, 0x11, 0x22,
  0xff, 0xda, 0x00, 0x02, 0xaa, 0xbb, 0xff, 0xd9,
]);
const stripped = wand.exif.stripJpeg(fakeJpeg.buffer);
assert.equal(stripped.removedBytes, 12);
assert.equal(stripped.bytes[3], 0xda);

// 5. Real PNG-8 quantization (Median-Cut + Floyd-Steinberg + PLTE/tRNS/IDAT)
const w = 64, h = 64;
const rgba = new Uint8ClampedArray(w * h * 4);
for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
  const i = (y * w + x) * 4;
  rgba[i] = (x * 4) & 255;
  rgba[i + 1] = (y * 4) & 255;
  rgba[i + 2] = 180;
  rgba[i + 3] = x < 8 ? 0 : 255;
}
const pngBytes = await wand.png.quantizeRgba(rgba, w, h, { maxColors: 64, dither: true });
assert.deepEqual([...pngBytes.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
const pngAscii = new TextDecoder('latin1').decode(pngBytes);
assert.ok(pngAscii.includes('IHDR') && pngAscii.includes('PLTE') && pngAscii.includes('tRNS') && pngAscii.includes('IDAT') && pngAscii.includes('IEND'));
assert.ok(pngBytes.length < rgba.length / 4);

// 6. Gzip & PBKDF2 AES-256-GCM
const sampleStr = 'wandtools local-first '.repeat(50);
const gz = await wand.crypto.gzipToBase64(sampleStr);
assert.ok(gz.length < sampleStr.length / 4);
assert.equal(await wand.crypto.gunzipFromBase64(gz), sampleStr);

const enc = await wand.crypto.encryptAesGcm('top-secret-token', 'hunter2');
assert.ok(enc.startsWith('v1.'));
assert.equal(await wand.crypto.decryptAesGcm(enc, 'hunter2'), 'top-secret-token');
await assert.rejects(() => wand.crypto.decryptAesGcm(enc, 'wrong-pass'), /Decryption failed/);

// 7. JSONPath, TS/Zod/Schema codegen, SQL formatter, X.509 DER, Invisible chars
const apiObj = { users: [{ name: 'Ada', email: 'ada@a.dev' }, { name: 'Linus', email: 'linus@a.dev' }], count: 2 };
assert.deepEqual(wand.json.query(apiObj, '$.users[*].email'), ['ada@a.dev', 'linus@a.dev']);
assert.deepEqual(wand.json.query(apiObj, '$..name'), ['Ada', 'Linus']);
const gen = wand.codegen.fromJson(apiObj, 'UsersRes');
assert.ok(gen.ts.includes('export interface UsersRes'));
assert.ok(gen.zod.includes('UsersResSchema = z.object('));
assert.equal(JSON.parse(gen.jsonSchema).properties.count.type, 'integer');

const formattedSql = wand.sql.format("select id, name from users where active = true and role = 'admin' order by id desc limit 10;");
assert.ok(formattedSql.includes("SELECT id,\n  name\nFROM users\nWHERE active = true\n  AND role = 'admin'"));
assert.equal(wand.sql.minify(formattedSql).includes('\n'), false);

const tlv = (tag, body) => {
  const l = body.length;
  const lb = l < 128 ? [l] : l < 256 ? [0x81, l] : [0x82, (l >> 8) & 255, l & 255];
  return new Uint8Array([tag, ...lb, ...body]);
};
const cat = (...arrs) => { const out = new Uint8Array(arrs.reduce((a, b) => a + b.length, 0)); let p = 0; for (const a of arrs) { out.set(a, p); p += a.length; } return out; };
const str = (tag, s) => tlv(tag, new TextEncoder().encode(s));
const oid = nums => { const b = [nums[0] * 40 + nums[1]]; for (let i = 2; i < nums.length; i++) { let v = nums[i], tmp = [v & 127]; while (v >>= 7) tmp.unshift((v & 127) | 128); b.push(...tmp); } return tlv(0x06, new Uint8Array(b)); };
const dn = cn => tlv(0x30, tlv(0x31, tlv(0x30, cat(oid([2, 5, 4, 3]), str(0x0c, cn)))));
const san = tlv(0x30, cat(oid([2, 5, 29, 17]), tlv(0x04, tlv(0x30, str(0x82, 'wandtools.com')))));
const tbs = tlv(0x30, cat(tlv(0xa0, tlv(0x02, new Uint8Array([2]))), tlv(0x02, new Uint8Array([1, 2])), tlv(0x30, oid([1, 2, 840, 113549, 1, 1, 11])), dn('Demo CA'), tlv(0x30, cat(str(0x17, '260101000000Z'), str(0x17, '290101000000Z'))), dn('wandtools.com'), tlv(0x30, cat(tlv(0x30, oid([1, 2, 840, 10045, 2, 1])), tlv(0x03, new Uint8Array([0, 4])))), tlv(0xa3, tlv(0x30, san))));
const cert = tlv(0x30, cat(tbs, tlv(0x30, oid([1, 2, 840, 113549, 1, 1, 11])), tlv(0x03, new Uint8Array([0, 1]))));
const parsedCert = wand.x509.parsePem(`-----BEGIN CERTIFICATE-----\n${Buffer.from(cert).toString('base64')}\n-----END CERTIFICATE-----`);
assert.equal(parsedCert.subject, 'CN=wandtools.com');
assert.equal(parsedCert.signatureAlgorithm, 'SHA256withRSA');
assert.deepEqual(parsedCert.subjectAltNames, ['DNS:wandtools.com']);

const sneaky = 'hi\u200B\u00A0there\uFEFF';
assert.equal(wand.text.inspectInvisible(sneaky).length, 3);
assert.equal(wand.text.stripInvisible(sneaky), 'hi there');

// 7b. Secret & PII Redactor (MIT primitive + pipeline block)
const piiSample = [
  'date=2026-12-18',
  'openai=sk-proj-abc123def456ghi789jkl012',
  'aws=AKIAIOSFODNN7EXAMPLE',
  'gh=ghp_1234567890abcdefghij1234567890',
  'jwt=eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ1MSJ9.abc123xyz789',
  'email=alice@acme.dev',
  'phone=+852 9123 4567',
  'hkid=A123456(3)',
  'card=4111-1111-1111-1111',
  'ip=10.24.8.19',
  'password=superSecret99',
].join(' ');
const redacted = wand.text.redactPii(piiSample);
assert.ok(redacted.text.includes('date=2026-12-18'), 'Must not falsely redact ISO date');
assert.ok(!redacted.text.includes('sk-proj-'), 'Should redact OpenAI key');
assert.ok(!redacted.text.includes('AKIAIOSFODNN7EXAMPLE'), 'Should redact AWS key');
assert.ok(!redacted.text.includes('ghp_12345'), 'Should redact GitHub token');
assert.ok(!redacted.text.includes('eyJhbGci'), 'Should redact JWT');
assert.ok(!redacted.text.includes('alice@acme.dev'), 'Should redact email');
assert.ok(!redacted.text.includes('9123 4567'), 'Should redact phone');
assert.ok(!redacted.text.includes('A123456(3)'), 'Should redact HKID');
assert.ok(!redacted.text.includes('4111-1111-1111-1111'), 'Should redact Luhn credit card');
assert.ok(!redacted.text.includes('10.24.8.19'), 'Should redact IPv4');
assert.ok(redacted.text.includes('password=[REDACTED_KEY]'), 'Should preserve key name and redact password value');
assert.ok(redacted.total >= 10, `Expected >=10 redactions, got ${redacted.total}`);

const maskedOut = await wand.pipeline.runText([{ id: 'redact-pii', param: 'mask' }], 'mail=bob@test.org ip=192.168.1.5');
assert.equal(maskedOut, 'mail=•••••••• ip=••••••••');

// 8. Manifest validation, compressed links & Standalone HTML export
const sampleManifest = {
  manifestVersion: 1,
  name: 'Env Redactor',
  inputType: 'text',
  outputType: 'text',
  controls: [{ key: 'col', label: 'Col', type: 'number', default: 1 }],
  blocks: [{ id: 'trim' }, { id: 'remove-empty' }, { id: 'dedupe' }, { id: 'sort-az' }],
  description: 'Repeat repeat repeat repeat repeat repeat repeat repeat',
};
assert.deepEqual(wand.manifest.validate(sampleManifest), []);
assert.equal(wand.manifest.hasCustomCode({ code: 'return input;' }), true);
assert.equal(wand.manifest.hasCustomCode(sampleManifest), false);
const compressed = await wand.manifest.encodeLink(sampleManifest);
assert.ok(compressed.startsWith('v1.'));
assert.deepEqual(await wand.manifest.decodeLink(compressed), sampleManifest);
assert.deepEqual(await wand.manifest.decodeLink(wand.manifest.encodeRecipe(sampleManifest)), sampleManifest);

const sdkSrc = fs.readFileSync(path.join(root, 'public/assets/wand-sdk.js'), 'utf8');
assert.ok(!/libheif|heic-to|ffmpeg|pdfjs/i.test(sdkSrc), 'MIT wand-sdk.js must remain zero-dep and free of LGPL/GPL/PDF decoders');

// 8b. htmlToMarkdown & estimateTokens unit + pipeline tests
const mdOut = wand.text.htmlToMarkdown('<nav>Skip me</nav><main><h1>Hello &amp; Welcome</h1><p><strong>Bold</strong> and <em>italic</em> <a href="https://example.com">link</a></p><ul><li>One</li><li>Two</li></ul><table><tr><th>A</th><th>B</th></tr><tr><td>1</td><td>2</td></tr></table><script>alert(1)</script></main><footer>Bye</footer>');
assert.ok(mdOut.includes('# Hello & Welcome'), 'htmlToMarkdown heading/entity failed: ' + mdOut);
assert.ok(mdOut.includes('**Bold**') && mdOut.includes('*italic*') && mdOut.includes('[link](https://example.com)'), 'htmlToMarkdown inline failed');
assert.ok(mdOut.includes('- One') && mdOut.includes('| A | B |') && mdOut.includes('| 1 | 2 |'), 'htmlToMarkdown list/table failed');
assert.ok(!mdOut.includes('Skip me') && !mdOut.includes('alert(1)') && !mdOut.includes('Bye'), 'htmlToMarkdown boilerplate strip failed');

const tokEn = wand.text.estimateTokens('Hello world, this is a quick LLM token test.');
assert.ok(tokEn.o200k > 5 && tokEn.claude > 5 && tokEn.gemini > 5 && tokEn.cl100k > 5 && tokEn.segments.length > 0, 'estimateTokens English failed');
const tokZh = wand.text.estimateTokens('這是一個本地端執行的繁體中文測試句子。');
assert.ok(tokZh.cjkChars >= 15 && tokZh.cl100k >= tokZh.o200k, 'estimateTokens CJK failed');

const pipeMd = await wand.pipeline.runText([{ id: 'html-to-md' }], '<h2>Pipe</h2><p>Works</p>');
assert.equal(pipeMd, '## Pipe\n\nWorks');
const pipeTok = await wand.pipeline.run([{ id: 'token-count' }], wand.io.create('text', 'hello world'));
assert.equal(pipeTok.type, 'json');
assert.ok(pipeTok.data.o200k >= 2);
const standaloneHtml = wand.export.toStandaloneHtml(sampleManifest, sdkSrc);
assert.ok(standaloneHtml.includes('<!doctype html>') && standaloneHtml.includes('100% Offline Standalone Micro-App'));

// 9. Build output & SEO / OG / Embed / CI assertions
const ogPath = path.join(root, 'dist/assets/og-card.png');
assert.ok(fs.existsSync(ogPath), 'Missing dist/assets/og-card.png');
const ogHead = fs.readFileSync(ogPath).subarray(0, 8);
assert.deepEqual([...ogHead], [137, 80, 78, 71, 13, 10, 26, 10], 'og-card.png must be a valid PNG');

const homeHtml = fs.readFileSync(path.join(root, 'dist/index.html'), 'utf8');
assert.ok(homeHtml.includes('og-card.png'), 'Missing og:image in index.html');
assert.ok(homeHtml.includes('summary_large_image'), 'Missing twitter:card summary_large_image');
assert.ok(/\/assets\/style\.css\?v=[a-f0-9]{8}/.test(homeHtml), 'Missing hashed style.css URL');
assert.ok(/\/assets\/wand-sdk\.js\?v=[a-f0-9]{8}/.test(homeHtml), 'Missing hashed wand-sdk.js URL');
assert.ok(/\/assets\/app\.js\?v=[a-f0-9]{8}/.test(homeHtml), 'Missing hashed app.js URL');

const jsonToolHtml = fs.readFileSync(path.join(root, 'dist/tools/json-formatter/index.html'), 'utf8');
assert.ok(jsonToolHtml.includes('"@type":"BreadcrumbList"'), 'Missing BreadcrumbList JSON-LD');
assert.ok(jsonToolHtml.includes('"@type":"FAQPage"'), 'Missing FAQPage JSON-LD');

const embedHtml = fs.readFileSync(path.join(root, 'dist/embed/index.html'), 'utf8');
assert.ok(embedHtml.includes('data-page="embed"'), 'Missing data-page="embed"');
const headersTxt = fs.readFileSync(path.join(root, 'dist/_headers'), 'utf8');
assert.ok(headersTxt.includes('/embed/*') && headersTxt.includes('! X-Frame-Options') && headersTxt.includes('frame-ancestors *'), 'Missing /embed/* frame headers in _headers');

const sitemap = fs.readFileSync(path.join(root, 'dist/sitemap.xml'), 'utf8');
for (const alt of ['tinypng', 'cyberchef', 'it-tools']) {
  assert.ok(fs.existsSync(path.join(root, 'dist/alternatives', alt, 'index.html')), `Missing /alternatives/${alt}/`);
  assert.ok(sitemap.includes(`/alternatives/${alt}/`), `Missing /alternatives/${alt}/ in sitemap.xml`);
}
for (const slug of ['pdf-merge-split', 'heic-converter', 'pii-redactor', 'image-resizer-cropper', 'image-ocr', 'doc-to-markdown', 'llm-token-counter', 'pdf-to-images', 'zip-tool', 'video-to-mp3']) {
  assert.ok(fs.existsSync(path.join(root, 'dist/tools', slug, 'index.html')), `Missing /tools/${slug}/`);
  assert.ok(sitemap.includes(`/tools/${slug}/`), `Missing /tools/${slug}/ in sitemap.xml`);
}

for (const iconFile of ['favicon.ico', 'favicon.svg', 'favicon-48x48.png', 'favicon-96x96.png', 'apple-touch-icon.png', 'icon-192.png', 'icon-512.png']) {
  assert.ok(fs.existsSync(path.join(root, 'dist', iconFile)), `Missing dist/${iconFile}`);
}
const icoBuf = fs.readFileSync(path.join(root, 'dist/favicon.ico'));
assert.deepEqual([...icoBuf.subarray(0, 4)], [0, 0, 1, 0], 'Invalid ICO header magic bytes');
assert.equal(icoBuf.readUInt16LE(4), 3, 'Expected 3 icon frames in favicon.ico');
const png48Buf = fs.readFileSync(path.join(root, 'dist/favicon-48x48.png'));
assert.deepEqual([...png48Buf.subarray(0, 4)], [0x89, 0x50, 0x4e, 0x47], 'Invalid PNG magic bytes');

const indexHtml = fs.readFileSync(path.join(root, 'dist/index.html'), 'utf8');
for (const expected of ['/favicon.ico', '/favicon-48x48.png', '/favicon-96x96.png', '/apple-touch-icon.png', 'https://github.com/lingzidi/wandtools']) {
  assert.ok(indexHtml.includes(expected), `dist/index.html missing ${expected}`);
}
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'dist/manifest.webmanifest'), 'utf8'));
assert.ok(manifest.icons.some(i => i.src === '/icon-192.png' && i.sizes === '192x192'), 'manifest missing /icon-192.png');
assert.ok(manifest.icons.some(i => i.src === '/icon-512.png' && i.sizes === '512x512'), 'manifest missing /icon-512.png');

const aboutHtml = fs.readFileSync(path.join(root, 'dist/about/index.html'), 'utf8');
assert.ok(aboutHtml.includes('https://github.com/lingzidi/wandtools'), 'dist/about/index.html missing GitHub link');
const appJs = fs.readFileSync(path.join(root, 'dist/assets/app.js'), 'utf8');
assert.ok(appJs.includes('https://github.com/lingzidi/wandtools'), 'dist/assets/app.js missing GitHub link');

console.log('ALL WANDTOOLS SDK & BUILD TESTS PASSED ✓');
