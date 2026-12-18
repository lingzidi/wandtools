# WandTools (`wandtools.com`)

![WandTools — a local-first, programmable browser workbench: 51 zero-upload primitives, composable pipelines, MIT SDK](docs/images/banner.svg)

[![CI](https://github.com/lingzidi/wandtools/actions/workflows/ci.yml/badge.svg)](https://github.com/lingzidi/wandtools/actions/workflows/ci.yml)
[![npm version](https://img.shields.io/npm/v/wand-sdk?label=wand-sdk%20npm&color=f5c542)](https://www.npmjs.com/package/wand-sdk)
[![PyPI version](https://img.shields.io/pypi/v/wand-sdk?label=wand-sdk%20PyPI&color=4dd8ff)](https://pypi.org/project/wand-sdk/)
[![Docker](https://img.shields.io/badge/Docker-ghcr.io%2Flingzidi%2Fwandtools-2496ed?logo=docker&logoColor=white)](https://github.com/lingzidi/wandtools/pkgs/container/wandtools)
[![SDK License: MIT](https://img.shields.io/badge/SDK-MIT-4ade80.svg)](./LICENSE-sdk)
[![Platform License: AGPL-3.0](https://img.shields.io/badge/Platform-AGPL--3.0-a78bfa.svg)](./LICENSE)

**A local-first, programmable browser workbench — 57 zero-upload primitives (including PDF Merge & Split, Batch HEIC Converter, Secret & PII Redactor, Image Cropper & OCR, local PNG-8 TinyPNG quantization, AES-GCM, Gzip, JSON→TS/Zod, X.509 SSL, SQL, Code Screenshots & offline QR), cross-modal pipelines, standalone offline HTML export, interactive Trials, and a zero-dependency MIT SDK.**

No sign-up. No server receiving your JWTs, configs, logs, or photos. Everything computes in your browser.

---

## Why WandTools?

| Capability | Static Toolboxes (e.g. IT-Tools) | CyberChef | **WandTools** |
| :--- | :---: | :---: | :---: |
| Zero-upload client-side compute | Yes | Yes | **Yes** |
| Composable multi-step pipelines | No | Yes | **Yes (Text + Image)** |
| Sandboxed custom JS + declarative UI controls | No | No | **Yes (Null-Origin Iframe + CSP)** |
| Interactive puzzles to learn primitives | No | No | **Yes (Trials + JS Code Golf)** |
| Embeddable zero-dependency MIT SDK | No | Heavy bundle | **Yes (`wand-sdk`, MIT + TypeScript types)** |
| One-click Standalone Offline HTML export | No | No | **Yes (~20KB single `.html` file)** |
| PWA Offline Cache + Batch Image ZIP | No | Partial | **Yes (Service Worker + local ZIP)** |
| Stateless compressed share links (`#r=` / `#tool=`) | No | Yes | **Yes (native `deflate-raw`)** |

---

## Three Isolated Spaces, One Local Engine

![Workbench, Trials, Community and SDK — three isolated spaces, one local engine](docs/images/spaces.svg)

- **Workbench** (`/`) — Calm, zero-distraction access to 54 global developer, PDF, text, security, design, and image primitives (including PDF Merge & Split, Batch HEIC → JPG/PNG Converter, Secret & PII Redactor, Interactive Image Resizer & Cropper, Image-to-Text OCR with Traditional Chinese support, Local TinyPNG PNG-8 quantization with Before/After slider & Target KB mode, JSON → TS/Zod/Schema, Gzip & AES-256-GCM, X.509 SSL Decoder, SQL Formatter, Code Screenshot Studio, WCAG Contrast & Tailwind Matcher, Invisible Char Inspector, offline QR Code, YAML ⇄ JSON, HMAC-SHA256 Webhook Verifier, and lossless JPEG EXIF Stripper) + the **Cross-Modal Pipeline Builder** with declarative UI control designer, Watermark primitive, batch multi-image ZIP export, and standalone offline HTML export. (Regional Hong Kong utilities live cleanly under `/collections/hk/`.)
- **Trials** (`/trials/`) — Daily Trial + state-one → state-two block and JS code-golf puzzles, plus a **Custom Puzzle Creator** (`#puzzle=...`) with shareable score cards.
- **Community** (`/community/`) — Portable micro-apps packaged as typed manifests, plus a **zero-upload AI Micro-App Builder** (copy a ready-to-paste prompt for ChatGPT/Claude/Gemini or use optional browser-only BYOK). Run inline with host-rendered declarative UI controls, export any tool as a single offline `.html` file, embed anywhere via chrome-free `/embed/#tool=...` `<iframe>` widgets, inspect source & trust badges, fork into Workbench, or share via stateless compressed URL.
- **SDK** (`/sdk/`) — Live docs, interactive sandbox security probe, and npm-ready package (`packages/wand-sdk/`).

---

## Zero-Trust Security Architecture

When running custom JavaScript or a shared community micro-app, WandTools enforces **defense-in-depth**:

1. **Null-Origin Isolation:** Executes inside `<iframe sandbox="allow-scripts">` (explicitly **without** `allow-same-origin`) — no access to host DOM, cookies, `localStorage`, or `IndexedDB`.
2. **Browser-Enforced Network Lock:** Strict Content Security Policy (`default-src 'none'; connect-src 'none'; img-src 'none'; media-src 'none'; frame-src 'none'`) blocks `fetch`, `XHR`, `WebSocket`, `EventSource`, and pixel exfiltration.
3. **Isolated Web Worker + Whitelisted RPC:** Code runs inside a Blob Web Worker with network/storage globals removed; it can only call official local primitives via postMessage RPC (`await wand.run(...)`, `await wand.pipe(...)`).
4. **DoS Guardrails & Explicit Consent:** Hard 2,500ms watchdog timeout (`worker.terminate()`), 1 MiB output cap, and an explicit inspection gate before executing custom JS from external `#r=` or `#tool=` links.

> **Transparency on AI weights:** All text, crypto, and canvas primitives work 100% offline once loaded. The optional **AI Portrait Background Remover** lazy-loads MediaPipe segmentation weights on first use so segmentation runs locally in your browser; your image data never leaves your device.

---

## 5-Line SDK Quickstart (`wand-sdk`, MIT)

```sh
npm install wand-sdk        # JavaScript / TypeScript
pip install wand-sdk        # Python (36 text blocks, JS-interoperable)
```

### Self-host with Docker

```sh
docker run -p 8080:80 ghcr.io/lingzidi/wandtools:latest
# then open http://localhost:8080
```

Multi-arch image (amd64 + arm64), static site served by nginx — the same zero-upload workbench, on your own machine or LAN.

Or drop directly into any browser page:

```html
<script src="https://wandtools.com/assets/wand-sdk.js"></script>
<script type="module">
  // 1. Chain local primitives
  const clean = await wand.pipeline.runText(
    [{ id: 'trim' }, { id: 'dedupe' }, { id: 'sort-az' }],
    '  beta\nalpha\nbeta '
  );

  // 2. Run untrusted JS inside the null-origin CSP sandbox with whitelisted RPC
  const digest = await wand.sandbox.runCode(
    'const c = await wand.run("trim", input); return await wand.run("sha256", c);',
    '  secret-token  ',
    { timeoutMs: 2500 }
  );

  // 3. Pack any micro-app manifest into a deflate-compressed stateless URL hash
  const hash = await wand.manifest.encodeLink({
    manifestVersion: 1,
    name: 'Email Harvester',
    inputType: 'text',
    outputType: 'text',
    blocks: [{ id: 'extract-emails' }, { id: 'lower' }, { id: 'dedupe' }],
  });
</script>
```

---

## Local Development

Zero npm dependencies. Node.js 18+ only.

```sh
npm run build   # generates static site in dist/ (tools, trials, community, sdk, collections, sitemap)
npm run dev     # builds and serves dist/ locally
```

- Tool registry & static generator: `scripts/build.mjs`
- MIT Core SDK (primitives, typed I/O, manifest codec, null-origin sandbox): `public/assets/wand-sdk.js`
- Application UI (tools, Pipeline Builder, Trials, Community, SDK probe): `public/assets/app.js`
- Styles: `public/assets/style.css`
- Deployment target: Cloudflare Workers static assets (`wrangler.jsonc`)

---

## Open-Core Licensing

- **`public/assets/wand-sdk.js` & `packages/wand-sdk/` — MIT License** (see `LICENSE-sdk`). Audit it, embed it in commercial products, fork it, and contribute new primitives freely. Remains 100% zero-dependency pure MIT.
- **Platform (`scripts/build.mjs`, `public/assets/app.js`, Workbench/Trials/Community site) — AGPL-3.0-or-later** (see `LICENSE`). Anyone can inspect, modify, and self-host the full platform, while preventing wholesale closed-source SaaS clones. Optional lazy-loaded platform engines in `app.js`: `pdf-lib` (MIT), `Tesseract.js` (Apache-2.0), and `heic-to` / `libheif` WASM (LGPL-3.0, loaded dynamically on non-Safari browsers for HEIC decoding).
- **Security disclosures:** See `SECURITY.md`.
