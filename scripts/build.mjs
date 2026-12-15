import { mkdir, writeFile, copyFile, rm, readdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(root, 'dist');
const SITE = 'https://wandtools.com';
const TODAY = new Date().toISOString().slice(0, 10);

// slug, name, category, icon, tagline, about, keywords
export const TOOLS = [
['json-formatter','JSON Formatter & Validator','Developer','{ }','Format, validate and minify JSON instantly','Paste messy JSON and get clean, indented output with precise error locations. Sort keys, minify for production, or copy the result in one click.','json formatter,json validator,json beautifier,json minifier'],
['base64','Base64 Encoder / Decoder','Developer','64','Encode and decode Base64, Unicode-safe','Convert text to Base64 and back with full Unicode support, so Chinese, emoji and accented characters survive the round trip.','base64 encode,base64 decode'],
['url-encoder','URL Encoder / Decoder','Developer','%20','Percent-encode URLs and query strings','Encode special characters for safe use in URLs, or decode an unreadable percent-encoded link back to plain text.','url encode,url decode,percent encoding'],
['jwt-decoder','JWT Decoder','Developer','JWT','Inspect JSON Web Token header and payload','Decode a JWT locally to check its claims, expiry and algorithm. Your token never leaves this browser tab.','jwt decoder,json web token,decode jwt'],
['uuid-generator','UUID Generator','Developer','ID','Generate v4 UUIDs in bulk','Create cryptographically random RFC 4122 version 4 UUIDs, one or a thousand at a time, ready to copy.','uuid generator,guid generator,uuid v4'],
['hash-generator','Hash Generator','Developer','SHA','SHA-1, SHA-256, SHA-384 and SHA-512 hashes','Hash any text with the Web Crypto API and compare digests. Everything is computed on your device.','sha256 generator,hash generator,sha512,sha1'],
['regex-tester','Regex Tester','Developer','.*','Test regular expressions with live matches','Write a pattern, see matches highlighted as you type, and inspect capture groups and match positions.','regex tester,regular expression tester'],
['timestamp-converter','Timestamp Converter','Developer','⏱','Unix epoch ⇄ human date, both ways','Convert Unix timestamps in seconds or milliseconds to readable dates in your timezone and UTC, and back again.','unix timestamp converter,epoch converter'],
['cron-parser','Cron Expression Explainer','Developer','◷','Read cron schedules in plain English','Paste a five-field cron expression and get a human-readable explanation plus the next five run times.','cron parser,cron expression explainer,crontab'],
['slug-generator','Slug Generator','Developer','a-b','Turn titles into clean URL slugs','Convert headlines into lowercase, hyphenated, URL-safe slugs, with transliteration for accented characters.','slug generator,url slug'],
['csv-json','CSV ⇄ JSON Converter','Developer','CSV','Convert spreadsheets data both ways','Turn CSV rows into JSON objects or JSON arrays back into CSV, handling quoted fields and commas correctly.','csv to json,json to csv'],
['number-base','Number Base Converter','Developer','0x','Binary, octal, decimal and hexadecimal','Convert integers between bases 2, 8, 10 and 16, with arbitrary precision for very large numbers.','binary converter,hex converter,base converter'],
['word-counter','Word Counter','Text','Aa','Words, characters, sentences and reading time','Count words and characters as you type, with sentence, paragraph and estimated reading-time statistics.','word counter,character counter'],
['case-converter','Case Converter','Text','aA','UPPER, lower, Title, camelCase and more','Convert text between upper, lower, title, sentence, camel, Pascal, snake and kebab case in one click.','case converter,uppercase,lowercase,title case'],
['diff-checker','Text Diff Checker','Text','±','Compare two texts line by line','See exactly which lines were added or removed between two versions of a text, highlighted side by side.','diff checker,text compare,compare text'],
['lorem-ipsum','Lorem Ipsum Generator','Text','¶','Placeholder text by paragraph, sentence or word','Generate classic lorem ipsum placeholder copy in the exact amount your layout needs.','lorem ipsum generator,placeholder text'],
['markdown-preview','Markdown Preview','Text','M↓','Write Markdown, see it rendered live','A lightweight Markdown editor with instant preview and one-click HTML export. Nothing is uploaded.','markdown editor,markdown preview'],
['text-sorter','Line Sorter & Dedupe','Text','⇅','Sort, shuffle and remove duplicate lines','Clean up lists: sort A–Z or Z–A, remove duplicates and empty lines, trim whitespace, or shuffle randomly.','sort lines,remove duplicate lines'],
['password-generator','Password Generator','Security','⚿','Strong random passwords, generated locally','Generate passwords with the Web Crypto API, tune length and character sets, and see the estimated strength.','password generator,strong password'],
['color-converter','Color Converter & Palette','Design','◐','HEX, RGB, HSL and harmonious palettes','Convert colors between HEX, RGB and HSL, and generate complementary, analogous and triadic palettes.','color converter,hex to rgb,color palette'],
['gradient-generator','CSS Gradient Generator','Design','▦','Build linear gradients and copy the CSS','Pick two or more colors, set the angle, preview live and copy production-ready CSS.','css gradient generator,linear gradient'],
['image-compressor','Image Compressor & Resizer','Image','▣','Shrink JPG, PNG and WebP in your browser','Compress and resize images with canvas — your photos are never uploaded to a server. Compare before and after sizes.','image compressor,compress image,resize image,圖片壓縮'],
['image-to-base64','Image to Base64','Image','b64','Turn an image into a data URI','Convert an image file to a Base64 data URI for embedding in HTML or CSS, with size reporting.','image to base64,data uri'],
['favicon-generator','Favicon Generator','Image','★','Make favicons from text or emoji','Design a simple favicon from a letter or emoji and download 512, 192, 180, 32 and 16 pixel PNGs.','favicon generator,icon generator'],
['background-remover','Background Remover','Image','✂','Remove backgrounds — AI portrait mode and solid-color mode','Cut out a person with an on-device AI segmentation model, or strip a solid studio background with flood-fill. Download a transparent PNG, or drop the subject onto white or any color.','remove background,background remover,transparent png,去背,背景移除,摳圖'],
['image-format-converter','Image Format Converter','Image','PNG','Batch-convert PNG, JPG, WebP, BMP and AVIF','Convert images between PNG, JPEG, WebP, BMP and AVIF in batches, control quality, and download everything as a ZIP. Files are processed locally and never uploaded.','image converter,png to jpg,jpg to png,webp converter,圖片轉格式,轉檔'],
['pipeline-builder','Pipeline Builder','Builder','🧱','Stack tools like building blocks — chain transforms into a workflow','Combine text and image operations into your own reusable pipeline: clean a list, encode and hash, or resize, de-background and convert a photo in one pass. Recipes save in your browser and share by link.','pipeline builder,tool chaining,workflow builder,搭積木,工具串連,積木'],
['unit-converter','Unit Converter','Calculator','⇄','Length, weight, temperature, area, data and more','Convert between metric and imperial units across eight categories, including Hong Kong catty and tael.','unit converter,單位換算,斤兩換算'],
['percentage-calculator','Percentage Calculator','Calculator','%','Percent of, percent change and more','Work out percentages, percentage increase or decrease, and what percent one number is of another.','percentage calculator,百分比計算'],
['bmi-calculator','BMI Calculator','Calculator','♥','Body mass index with healthy range','Calculate BMI from height and weight in metric or imperial units, with the corresponding weight category.','bmi calculator,身體質量指數'],
['age-calculator','Age Calculator','Calculator','🎂','Exact age in years, months and days','Find an exact age from a birth date, plus total days lived and the countdown to the next birthday.','age calculator,年齡計算'],
['date-difference','Date Difference Calculator','Calculator','📅','Days between two dates','Count the days, weeks and months between two dates, with or without weekends.','date difference,days between dates,日期計算'],
['aspect-ratio','Aspect Ratio Calculator','Calculator','16:9','Resize dimensions keeping proportions','Calculate a new width or height that preserves an aspect ratio, handy for video and image work.','aspect ratio calculator'],
['subnet-calculator','IP Subnet Calculator','Developer','IP','IPv4 network, broadcast and host range','Enter an IP address and CIDR prefix to get the network address, broadcast address, netmask and usable hosts.','subnet calculator,cidr calculator,ip calculator'],
['hkid-checker','HKID Check Digit Tool','Hong Kong','HK','Validate a Hong Kong ID check digit locally','Check whether a Hong Kong identity card number has a valid check digit, or compute the check digit for a body number. The number never leaves your device.','hkid checker,香港身份證,身份證校驗碼'],
['chinese-amount','Chinese Amount in Words','Hong Kong','圓','港幣金額大寫 — amounts in formal Chinese','Convert a numeric amount into formal Chinese financial characters （壹、貳、參…), as used on Hong Kong cheques and contracts.','金額大寫,港幣大寫,中文大寫數字'],
['lunar-calendar','Lunar Calendar Converter','Hong Kong','農','公曆 ⇄ 農曆 — Gregorian to Chinese lunar date','Convert any Gregorian date to the Chinese lunar calendar, with zodiac year and weekday.','農曆轉換,lunar calendar,西曆轉農曆'],
['pomodoro-timer','Pomodoro Timer','Life','🍅','25-minute focus sessions with breaks','A simple focus timer using the Pomodoro technique, with session counting and a gentle completion chime.','pomodoro timer,番茄鐘'],
['random-picker','Random Picker & Teams','Life','🎲','Pick winners or split into teams fairly','Paste a list of names to pick random winners or divide everyone into balanced teams, using secure randomness.','random picker,抽獎,random name picker'],
['metronome','Metronome','Life','♩','Accurate tempo from 30 to 240 BPM','A Web Audio metronome with tap tempo, time signatures and an accented downbeat for practice.','metronome,節拍器,bpm'],
].map(([slug,name,cat,icon,tag,about,kw])=>({slug,name,cat,icon,tag,about,kw}));

const CATS = [...new Set(TOOLS.map(t=>t.cat))];
const esc = s => s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');

function head({title,desc,url,ld}) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${url}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="WandTools">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${url}">
<meta name="twitter:card" content="summary">
<meta name="theme-color" content="#14101f">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="manifest" href="/manifest.webmanifest">
<link rel="stylesheet" href="/assets/style.css">
${ld ? `<script type="application/ld+json">${JSON.stringify(ld)}</script>` : ''}
</head>`;
}

function header(active='') {
  return `<header class="topbar">
<a class="brand" href="/"><span class="brand-wand" aria-hidden="true">✦</span>wand<span>tools</span></a>
<nav class="topnav" aria-label="Main">
<a href="/#tools">Workbench</a>
<a href="/trials/">Trials</a>
<a href="/community/">Community</a>
<a href="/sdk/">SDK</a>
<button class="kbd-btn" id="paletteBtn" type="button" aria-label="Search tools">⌕ <kbd>Ctrl K</kbd></button>
</nav>
</header>`;
}

const FOOTER = `<footer class="footer">
<div class="footer-in">
<p><strong>wandtools.com</strong> — free online tools that run entirely in your browser. Your files and text are never uploaded.</p>
<nav><a href="/#tools">Workbench</a> · <a href="/trials/">Trials</a> · <a href="/community/">Community</a> · <a href="/sdk/">SDK</a> · <a href="/about/">About</a> · <a href="/privacy/">Privacy</a></nav>
<p class="footer-small">© ${new Date().getFullYear()} WandTools. Client-side computation only — works offline once loaded.</p>
</div>
</footer>
<div class="palette" id="palette" hidden role="dialog" aria-label="Search tools">
<div class="palette-box">
<input id="paletteInput" type="search" placeholder="Search ${TOOLS.length} tools…" autocomplete="off">
<ul id="paletteList"></ul>
</div>
</div>
<script>window.__TOOLS__=${JSON.stringify(TOOLS.map(({slug,name,cat,icon,tag,kw})=>({slug,name,cat,icon,tag,kw})))}</script>
<script src="/assets/wand-sdk.js" defer></script>
<script src="/assets/app.js" defer></script>
</body>
</html>`;

function toolCard(t) {
  return `<a class="card" href="/tools/${t.slug}/" data-slug="${t.slug}" data-cat="${esc(t.cat)}" data-search="${esc((t.name+' '+t.tag+' '+t.kw+' '+t.cat).toLowerCase())}">
<span class="card-icon" aria-hidden="true">${esc(t.icon)}</span>
<span class="card-body"><strong>${esc(t.name)}</strong><small>${esc(t.tag)}</small></span>
<span class="card-cat">${esc(t.cat)}</span>
</a>`;
}

function homePage() {
  const ld = {'@context':'https://schema.org','@type':'WebSite',name:'WandTools',url:SITE+'/',description:'Free online tools that run entirely in your browser.'};
  return head({title:'WandTools — Free Online Tools That Run in Your Browser',desc:`${TOOLS.length} free tools: JSON formatter, image compressor, password generator, unit converter and more. Everything runs client-side — your data never leaves your device.`,url:SITE+'/',ld}) + `<body>
${header()}
<main>
<section class="hero">
<p class="hero-eyebrow">✦ No uploads · No sign-up · No tracking of your input</p>
<h1>Wave the wand.<br><em>It happens in your browser.</em></h1>
<p class="hero-sub">${TOOLS.length} everyday tools — developer, text, image, calculator and Hong Kong utilities — computed 100% on your device. Close the tab and your data is gone, because it was never sent anywhere.</p>
<div class="hero-search">
<input id="homeSearch" type="search" placeholder="Search tools… try “json”, “壓縮” or “bmi”" autocomplete="off" aria-label="Search tools">
<kbd>Ctrl K</kbd>
</div>
<div class="chips" id="catChips" role="tablist" aria-label="Categories">
<button type="button" class="chip on" data-cat="All">All</button>
${CATS.map(c=>`<button type="button" class="chip" data-cat="${esc(c)}">${esc(c)}</button>`).join('')}
</div>
</section>
<section class="promise" style="margin-top:26px">
<div><strong>🧰 Workbench</strong><p>40 tools and the Pipeline Builder. Calm, fast, zero distractions — get the job done.</p><p><a href="/#tools">Open the workbench →</a></p></div>
<div><strong>🏟 Trials</strong><p>State one → state two. Stack blocks to transform the input into the target. Learn the components by playing.</p><p><a href="/trials/">Enter the arena →</a></p></div>
<div><strong>🌐 Community</strong><p>Micro-tools built from the same blocks. Fork a recipe, remix it, share your own by link.</p><p><a href="/community/">Browse micro-tools →</a></p></div>
</section>
<section id="recentWrap" class="shelf" hidden><h2>Recently used</h2><div class="grid" id="recentGrid"></div></section>
<section id="favWrap" class="shelf" hidden><h2>★ Favourites</h2><div class="grid" id="favGrid"></div></section>
<section class="shelf" id="tools">
<h2>All tools <span class="count" id="toolCount">${TOOLS.length}</span></h2>
<div class="grid" id="toolGrid">
${TOOLS.map(toolCard).join('\n')}
</div>
<p class="empty" id="noResults" hidden>No tool matches that search yet. Try a shorter keyword.</p>
</section>
<section class="promise">
<div><strong>🔒 Private by architecture</strong><p>Computation happens in your browser with JavaScript and Web Crypto. There is no server endpoint receiving your text, tokens or images.</p></div>
<div><strong>⚡ Instant</strong><p>No queue, no upload wait. Large images and long texts are processed at the speed of your own device.</p></div>
<div><strong>📴 Works offline</strong><p>Once a tool page has loaded, it keeps working without a connection — handy on planes and in tunnels.</p></div>
</section>
</main>
${FOOTER}`;
}

function toolPage(t) {
  const url = `${SITE}/tools/${t.slug}/`;
  const related = TOOLS.filter(x=>x.cat===t.cat && x.slug!==t.slug).slice(0,4);
  const ld = {'@context':'https://schema.org','@type':'WebApplication',name:t.name,url,applicationCategory:'UtilitiesApplication',operatingSystem:'Any',offers:{'@type':'Offer',price:'0',priceCurrency:'USD'},description:t.about};
  return head({title:`${t.name} — Free Online Tool | WandTools`,desc:`${t.tag}. ${t.about} Free, no sign-up, runs entirely in your browser.`,url,ld}) + `<body data-tool="${t.slug}">
${header()}
<main class="tool-main">
<nav class="crumbs" aria-label="Breadcrumb"><a href="/">Home</a> › <a href="/#tools">${esc(t.cat)}</a> › <span>${esc(t.name)}</span></nav>
<div class="tool-head">
<span class="tool-icon" aria-hidden="true">${esc(t.icon)}</span>
<div><h1>${esc(t.name)}</h1><p>${esc(t.tag)}</p></div>
<button class="fav-btn" id="favBtn" type="button" aria-label="Add to favourites">☆</button>
</div>
<section class="tool-box" id="toolBox" aria-live="off"></section>
<section class="tool-about">
<h2>About this tool</h2>
<p>${esc(t.about)}</p>
<p>Like every WandTools utility, this one runs <strong>entirely on your device</strong>. Nothing you type, paste or open here is uploaded to a server, stored in a database, or shared with anyone. That makes it safe for tokens, identity numbers, private documents and personal photos.</p>
<h2>Frequently asked questions</h2>
<details><summary>Is my data uploaded anywhere?</summary><p>No. The computation happens in your browser using JavaScript. You can disconnect from the internet after the page loads and the tool will keep working.</p></details>
<details><summary>Is it really free?</summary><p>Yes — no sign-up, no limits, no watermark. Bookmark it with Ctrl+D, or press Ctrl+K anywhere on the site to jump between tools.</p></details>
</section>
${related.length?`<section class="shelf"><h2>Related ${esc(t.cat)} tools</h2><div class="grid">${related.map(toolCard).join('\n')}</div></section>`:''}
</main>
${FOOTER}`;
}

function simplePage(slug,title,body) {
  return head({title:`${title} | WandTools`,desc:`${title} — WandTools, free client-side online tools.`,url:`${SITE}/${slug}/`}) + `<body>
${header()}
<main class="tool-main"><h1>${esc(title)}</h1><section class="tool-about">${body}</section></main>
${FOOTER}`;
}

await rm(dist,{recursive:true,force:true});
await mkdir(path.join(dist,'assets'),{recursive:true});
await mkdir(path.join(dist,'tools'),{recursive:true});

await writeFile(path.join(dist,'index.html'),homePage());
for (const t of TOOLS) {
  const dir = path.join(dist,'tools',t.slug);
  await mkdir(dir,{recursive:true});
  await writeFile(path.join(dir,'index.html'),toolPage(t));
}
await mkdir(path.join(dist,'about'),{recursive:true});
await writeFile(path.join(dist,'about','index.html'),simplePage('about','About WandTools',`
<p>WandTools is a collection of ${TOOLS.length} small, sharp utilities for developers, writers, designers and everyday life in Hong Kong and beyond.</p>
<p>The design rule is simple: <strong>if a tool can run in the browser, it must</strong>. Formatting JSON, hashing text, compressing a photo or checking an HKID check digit never needs a server — so we don't use one. That means instant results, no upload limits, and privacy that doesn't depend on trusting us.</p>
<p>Press <kbd>Ctrl K</kbd> anywhere to search tools, star your favourites, and find your recently used tools waiting on the home page. Suggestions are welcome at <a href="mailto:admin@wandtools.com">admin@wandtools.com</a>.</p>`));
await mkdir(path.join(dist,'privacy'),{recursive:true});
await writeFile(path.join(dist,'privacy','index.html'),simplePage('privacy','Privacy',`
<p><strong>Your input never leaves your device.</strong> Every tool on wandtools.com computes locally in your browser. Text you paste, files you open, passwords you generate and numbers you check are not transmitted to us or to any third party.</p>
<p>Favourites and recently-used tools are stored only in your browser's local storage, on your device. Clearing your browser data removes them.</p>
<p>The site is served as static files. Like any website, the hosting provider may log standard request metadata (IP address, browser type, pages requested) for security and delivery; this never includes tool input, because tool input is never sent.</p>`));

function spacePage(slug,title,desc,intro,mountId) {
  return head({title:`${title} | WandTools`,desc,url:`${SITE}/${slug}/`}) + `<body data-page="${slug}">
${header()}
<main class="tool-main" style="max-width:980px">
<h1 style="margin:30px 0 8px;font-size:clamp(30px,5vw,44px);letter-spacing:-.02em">${esc(title)}</h1>
<p style="color:var(--muted);font-size:17px;max-width:760px">${intro}</p>
<div id="${mountId}"></div>
</main>
${FOOTER}`;
}
await mkdir(path.join(dist,'trials'),{recursive:true});
await writeFile(path.join(dist,'trials','index.html'),spacePage('trials','Trials — 試煉場',
  'Puzzle trials: transform state one into state two by stacking WandTools blocks. Learn the components by playing.',
  'Every trial gives you <strong>state one</strong> (the input) and <strong>state two</strong> (the target). Stack blocks until your output matches the target exactly. Fewer blocks, more stars. Solutions you find can be saved as your own micro-tools.',
  'trialsApp'));
await mkdir(path.join(dist,'community'),{recursive:true});
await writeFile(path.join(dist,'community','index.html'),spacePage('community','Community — 社群市集',
  'Micro-tools built from WandTools blocks. Fork, remix and share recipes by link.',
  'Micro-tools are just block recipes with a manifest. <strong>Fork</strong> one into the Pipeline Builder, remix it, then publish your version as a shareable link. Accounts and cloud sync are on the roadmap; today everything lives in your browser and in links you share.',
  'communityApp'));
await mkdir(path.join(dist,'sdk'),{recursive:true});
await writeFile(path.join(dist,'sdk','index.html'),spacePage('sdk','wand-sdk — Developer SDK',
  'The MIT-licensed core components behind wandtools.com: text and image blocks, pipeline runner, manifest schema and a sandboxed code runner.',
  'The same components that power this site, as a library. <strong>MIT licensed</strong> — build tools, plugins and products on top of it freely.',
  'sdkApp'));

await writeFile(path.join(dist,'404.html'),simplePage('404','Page not found',`<p>That page doesn't exist — but the tool you want probably does. <a href="/#tools">Browse all ${TOOLS.length} tools</a> or press Ctrl K to search.</p>`));

for (const f of await readdir(path.join(root,'public','assets'))) {
  await copyFile(path.join(root,'public','assets',f), path.join(dist,'assets',f));
}
await writeFile(path.join(dist,'favicon.svg'),`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" rx="22" fill="#14101f"/><path d="M28 76 L66 34" stroke="#f5c542" stroke-width="9" stroke-linecap="round"/><path d="M74 14 l3.5 9 9 3.5 -9 3.5 -3.5 9 -3.5 -9 -9 -3.5 9 -3.5z" fill="#a78bfa"/><circle cx="50" cy="52" r="4" fill="#fff"/></svg>`);
await writeFile(path.join(dist,'manifest.webmanifest'),JSON.stringify({name:'WandTools',short_name:'WandTools',start_url:'/',display:'standalone',background_color:'#14101f',theme_color:'#14101f',icons:[{src:'/favicon.svg',sizes:'any',type:'image/svg+xml'}]},null,2));
await writeFile(path.join(dist,'robots.txt'),`User-agent: *\nAllow: /\n\nSitemap: ${SITE}/sitemap.xml\n`);
const urls = ['/',...TOOLS.map(t=>`/tools/${t.slug}/`),'/trials/','/community/','/sdk/','/about/','/privacy/'];
await writeFile(path.join(dist,'sitemap.xml'),`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map(u=>`  <url><loc>${SITE}${u}</loc><lastmod>${TODAY}</lastmod></url>`).join('\n')}\n</urlset>\n`);
console.log(`Built ${TOOLS.length} tools, ${urls.length} sitemap URLs -> dist/`);
