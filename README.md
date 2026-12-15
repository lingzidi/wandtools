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
