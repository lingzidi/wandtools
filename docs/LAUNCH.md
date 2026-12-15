# WandTools — Western Developer Launch & SEO Playbook

## 1. Product Positioning (One-Liner)
**WandTools** is a local-first, programmable browser workbench with 40 zero-upload primitives, a null-origin CSP JavaScript sandbox, interactive block/code-golf Trials, and a zero-dependency MIT SDK.

### Competitive Pre-Answers (HN Will Ask Immediately)
- **vs IT-Tools:** IT-Tools is a static collection of utilities. WandTools lets you compose primitives into pipelines, add sandboxed JS with declarative UI controls, and share portable micro-apps via stateless URLs.
- **vs CyberChef:** CyberChef is awesome for DFIR/security ops, but its UI is dated, image/multimodal support is limited, and you cannot package recipes as declarative micro-apps or embed a tiny zero-dependency MIT SDK.

---

## 2. SEO Indexation & Quality Gate Rules (Prevent Scaled Content Abuse)
1. **Keep `/collections/hk/` live:** Regional Hong Kong utilities (`hkid-checker`, `chinese-amount`, `lunar-calendar`) remain indexed at `/tools/<slug>/` and `/collections/hk/` without diluting the English developer homepage (`/`).
2. **UGC Micro-App Indexation Gate (for Phase 2 backend index):**
   - Default all newly submitted UGC micro-app pages to `<meta name="robots" content="noindex,follow">`.
   - Automatically promote to `index,follow` **only when** a micro-app passes all 3 gates:
     1. Complete description (≥ 80 chars), valid tags, and working `sampleInput` + verified execution output.
     2. Validated against `wand.manifest.validate()` with zero errors.
     3. Passes human curation OR reaches community traction threshold (e.g., ≥ 5 unique runs/forks).
3. **High-Intent Static Landing Pages (next SEO batch):**
   - *Offline JWT Decoder (Zero Upload)*
   - *Browser-Based CyberChef Alternative*
   - *Local-First .env Redactor & Sorter*

---

## 3. Four-Week Launch Cadence

### Week 0 — Polish & Proof Assets
- Record a **10-second looping GIF / WebM** for GitHub & PH:
  - Left pane: 5-line sandboxed JS calling `wand.run(...)` or an image cutout pipeline.
  - Right pane: Chrome DevTools Network tab visibly showing **0 bytes uploaded**.
- Publish `wand-sdk` to npm (`npm publish`) so developers can `npm i wand-sdk` or drop in `<script>`.

### Week 1 — Security & Self-Hosted Stress Test (Reddit)
- **`r/selfhosted`** — Angle: *Zero-dependency static build you can self-host anywhere (Cloudflare Pages, Nginx, Caddy), zero telemetry, zero uploads.*
- **`r/webdev` / `r/javascript`** — Angle: *"Try to break our null-origin iframe + CSP `connect-src 'none'` JS sandbox"* (link straight to `/sdk/` Live Sandbox Security Probe!). Fix any edge-case bypasses before HN.

### Week 2 — Hacker News (`Show HN`)

**Title (74 chars, factual, zero hype):**
```text
Show HN: WandTools – Local-first programmable browser workbench (MIT SDK)
```

**Maker's First Comment (post within 60 seconds):**
```text
Hi HN! I built WandTools (https://wandtools.com) — a zero-dependency, local-first browser workbench with 40 primitives, a composable pipeline builder, interactive Trials, and an MIT-licensed SDK (`wand-sdk.js`).

Why I built it:
I kept bouncing between CyberChef, random ad-heavy online formatters, and one-off Node scripts just to clean logs, inspect JWTs, redact .env files, or batch-process images — and I never wanted to paste tokens or private files into a site with a backend.

Three technical decisions I'd love feedback on:

1. Defense-in-depth sandbox for custom JS & community micro-apps:
   User code runs inside a null-origin `<iframe sandbox="allow-scripts">` (no `allow-same-origin`), locked down with CSP (`default-src 'none'; connect-src 'none'`), inside an isolated Blob Web Worker with network/storage APIs deleted, a 2.5s watchdog timeout, and a 1 MiB output cap. Scripts can still call whitelisted local primitives over postMessage RPC (`await wand.run("sha256", input)`). You can test `fetch()` exfiltration and `while(true)` DoS live on `/sdk/`.

2. Stateless compressed sharing + declarative UI controls:
   Instead of letting untrusted micro-apps touch the DOM, manifests declare `controls` (number, toggle, range, select) rendered safely by the host, and pack into native `CompressionStream('deflate-raw')` URL hashes (`#r=` / `#tool=`). Opening an external link with custom JS pauses behind an inspection banner until you click Approve.

3. Honest disclosure on offline/network:
   Every text, crypto, and canvas tool works 100% offline once loaded. The single asset exception is the optional AI portrait cutout block, which lazy-loads MediaPipe weights locally on first use (your image itself still never leaves your device).

Licensing: `wand-sdk.js` is MIT; the platform wrapper is AGPL-3.0.

If you have 60 seconds, try Trial #11 (JWT Claims JS Golf) at https://wandtools.com/trials/ — curious how short you can golf it, and whether anyone can find a flaw in the sandbox!
```

### Week 3 — Product Hunt Launch
- **Tagline:** *Local-first programmable browser workbench & zero-trust JS sandbox*
- **First comment:** Share GitHub Star count, HN security audit takeaways, and invite makers to fork one of the 12 curated Community Micro-Apps (especially `.env Key Sorter & Redactor` and `CSV Column Picker`).
- Submit to developer newsletters: **TLDR**, **Console.dev**, **Bytes.dev**, **JavaScript Weekly**.
