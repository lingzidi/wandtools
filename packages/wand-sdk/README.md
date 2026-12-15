# `wand-sdk`

Zero-dependency, MIT-licensed local-first primitives, typed I/O pipelines, offline QR/YAML/HMAC/EXIF utilities, standalone single-file HTML exporter, and a defense-in-depth null-origin CSP JavaScript sandbox.

Powers [wandtools.com](https://wandtools.com).

## Install

```sh
npm install wand-sdk
```

Or drop in a single browser script tag:

```html
<script src="https://wandtools.com/assets/wand-sdk.js"></script>
```

## Quickstart

```js
// 1. Chain local primitives (including cross-modal text -> QR image)
const clean = await wand.pipeline.runText(
  [{ id: 'trim' }, { id: 'dedupe' }, { id: 'sort-az' }],
  '  beta\nalpha\nbeta '
);

// 2. Run untrusted JS inside a null-origin iframe + CSP connect-src 'none' sandbox
const out = await wand.sandbox.runCode(
  'const t = await wand.run("trim", input); return await wand.run("sha256", t);',
  '  secret-token  ',
  { timeoutMs: 2500, params: { prefix: 'sha256:' } }
);

// 3. Offline SVG QR code, YAML <-> JSON, and lossless JPEG EXIF stripping
const svg = wand.qr.toSvg('https://wandtools.com', 280);
const obj = wand.yaml.parse('service: api\nreplicas: 3');
```

## License

MIT — see [LICENSE](./LICENSE).
