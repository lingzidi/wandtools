# Security Policy

## Threat Model & Zero-Trust Sandbox

WandTools executes user-authored JavaScript and community micro-apps locally in the browser using a defense-in-depth sandbox (`public/assets/wand-sdk.js`):

1. **Null-Origin Isolation:** Custom code runs inside `<iframe sandbox="allow-scripts">` without `allow-same-origin`, isolating it from host DOM, cookies, `localStorage`, and `IndexedDB`.
2. **CSP Network Lock:** The sandbox iframe enforces `default-src 'none'; connect-src 'none'; img-src 'none'; media-src 'none'; font-src 'none'; frame-src 'none'; worker-src blob:; script-src 'unsafe-inline' 'unsafe-eval' blob:;`.
3. **Isolated Web Worker:** Code executes inside a Blob Web Worker with `fetch`, `XMLHttpRequest`, `WebSocket`, `EventSource`, `importScripts`, `indexedDB`, `caches`, and `BroadcastChannel` stripped.
4. **Resource Guardrails & Consent:** Hard 2,500ms watchdog timeout (`worker.terminate()`), 1 MiB output cap, and an explicit inspection gate before executing custom JS loaded from external `#r=` or `#tool=` links.

## Reporting a Vulnerability or Sandbox Bypass

If you find a sandbox escape, data exfiltration vector, XSS issue, or DoS bypass:

- Please email **admin@wandtools.com** with a minimal reproduction payload (or a `#r=` / `#tool=` link) and browser version.
- Do not publicly disclose exploitable sandbox escapes before a fix is deployed.
- Confirmed security reports will be credited in the changelog if you wish.
