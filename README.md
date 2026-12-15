# wandtools.com

Free online tools that run entirely in the user's browser (client-side computation).
No uploads, no sign-up: JSON/text/image (compress, background removal, format conversion)/calculator/Hong Kong utilities computed locally.

## Develop

```sh
npm run build   # generates dist/ (home, one page per tool, sitemap, robots)
```

Static site, zero dependencies. Deployed on Cloudflare Workers static assets
(`wrangler.jsonc`), build command `npm run build`.

Tool registry lives in `scripts/build.mjs`; tool logic in `public/assets/app.js`;
styles in `public/assets/style.css`. Adding a tool = one registry entry + one
`IMPL['slug']` function. Sitemap regenerates on every build.

## Three spaces

- **Workbench** (`/`) — the 40 tools + Pipeline Builder, calm and fast.
- **Trials** (`/trials/`) — state-one → state-two block puzzles that teach the components.
- **Community** (`/community/`) — micro-tools as shareable manifests; fork and remix by link.
- **SDK** (`/sdk/`) — developer documentation for wand-sdk.

## Licensing

- `public/assets/wand-sdk.js` (core components: blocks, pipeline runner,
  manifest schema, sandbox) — **MIT**, see `LICENSE-sdk`. Build anything on it.
- The platform (site, Trials, Community) is source-available under a
  copyleft/source-available license (AGPL-3.0 or FSL — final choice pending),
  so the community platform cannot be cloned wholesale while individual
  developers can read, modify and self-host it.
