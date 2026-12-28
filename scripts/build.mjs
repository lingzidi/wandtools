import { mkdir, writeFile, copyFile, rm, readdir, readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(root, 'dist');
const SITE = 'https://wandtools.com';
const GITHUB_URL = 'https://github.com/lingzidi/wandtools';
const TODAY = new Date().toISOString().slice(0, 10);
const assetHash = async f => createHash('sha256').update(await readFile(path.join(root, 'public', 'assets', f))).digest('hex').slice(0, 8);
const H = { css: await assetHash('style.css'), sdk: await assetHash('wand-sdk.js'), app: await assetHash('app.js') };

// slug, name, category, icon, tagline, about, keywords
export const TOOLS = [
['json-formatter','JSON Formatter & Validator','Developer','{ }','Format, validate and minify JSON instantly','Paste messy JSON and get clean, indented output with precise error locations. Sort keys, minify for production, or copy the result in one click.','json formatter,json validator,json beautifier,json minifier'],
['json-to-types','JSON → TypeScript / Zod / Schema','Developer','TS','Generate TypeScript interfaces, Zod schemas & JSON Schema','Paste any JSON API response and instantly generate ready-to-paste TypeScript interfaces, Zod validation schemas, and Draft-07 JSON Schema — 100% locally.','json to typescript,json to zod,json schema generator,ts interface generator'],
['sql-formatter','SQL Formatter & Minifier','Developer','SQL','Beautify and minify SQL queries locally','Auto-indent SELECT, JOIN, WHERE, GROUP BY and ORDER BY clauses, uppercase keywords, or compact SQL into one line without sending queries to a server.','sql formatter,sql beautifier,format sql,sql minifier'],
['base64','Base64 Encoder / Decoder','Developer','64','Encode and decode Base64, Unicode-safe','Convert text to Base64 and back with full Unicode support, so Chinese, emoji and accented characters survive the round trip.','base64 encode,base64 decode'],
['url-encoder','URL Encoder / Decoder','Developer','%20','Percent-encode URLs and query strings','Encode special characters for safe use in URLs, or decode an unreadable percent-encoded link back to plain text.','url encode,url decode,percent encoding'],
['jwt-decoder','JWT Decoder','Developer','JWT','Inspect JSON Web Token header and payload','Decode a JWT locally to check its claims, expiry and algorithm. Your token never leaves this browser tab.','jwt decoder,json web token,decode jwt'],
['uuid-generator','UUID Generator','Developer','ID','Generate v4 UUIDs in bulk','Create cryptographically random RFC 4122 version 4 UUIDs, one or a thousand at a time, ready to copy.','uuid generator,guid generator,uuid v4'],
['hash-generator','Hash Generator','Developer','SHA','SHA-1, SHA-256, SHA-384 and SHA-512 hashes','Hash any text with the Web Crypto API and compare digests. Everything is computed on your device.','sha256 generator,hash generator,sha512,sha1'],
['regex-tester','Regex Tester','Developer','.*','Test regular expressions with live matches','Write a pattern, see matches highlighted as you type, and inspect capture groups and match positions.','regex tester,regular expression tester'],
['timestamp-converter','Timestamp Converter','Developer','⏱','Unix epoch ⇄ human date, both ways','Convert Unix timestamps in seconds or milliseconds to readable dates in your timezone and UTC, and back again.','unix timestamp converter,epoch converter'],
['cron-parser','Cron Expression Explainer','Developer','◷','Read cron schedules in plain English','Paste a five-field cron expression and get a human-readable explanation plus the next five run times.','cron parser,cron expression explainer,crontab'],
['slug-generator','Slug Generator','Developer','a-b','Turn titles into clean URL slugs','Convert headlines into lowercase, hyphenated, URL-safe slugs, with transliteration for accented characters.','slug generator,url slug'],
['csv-json','CSV ⇄ JSON Converter','Developer','CSV','Convert spreadsheet data both ways','Turn CSV rows into JSON objects or JSON arrays back into CSV, handling quoted fields and commas correctly.','csv to json,json to csv'],
['csv-excel-merger','CSV / Excel Merger & Dedupe','Developer','CSV+','Merge multiple CSV, TSV & .xlsx files by column header & deduplicate locally','Align columns across multiple customer lists or reports (.csv, .tsv, .xlsx), remove duplicate rows by Email/ID/full row, and export unlimited rows to Excel UTF-8 CSV or JSON — zero uploads, no row cap.','merge csv files online locally,combine excel files,csv deduplicate,merge spreadsheets browser'],
['yaml-json','YAML ⇄ JSON Converter','Developer','YML','Convert Kubernetes, Docker & CI configs both ways','Convert YAML manifests into clean JSON or serialize JSON back to YAML locally — zero upload, zero dependencies.','yaml to json,json to yaml,yaml converter,k8s yaml'],
['webhook-verifier','Webhook & HMAC-SHA256 Verifier','Security','SIG','Verify Stripe, GitHub & custom HMAC-SHA256 signatures','Compute and constant-time compare HMAC-SHA256 signatures using Web Crypto. Ideal for debugging Stripe or GitHub webhooks without pasting secrets to a third-party server.','stripe webhook verifier,hmac sha256,github webhook signature,hmac generator'],
['gzip-aes-codec','Gzip & AES-256-GCM Codec','Security','AES','Compress with Gzip or encrypt/decrypt with AES-256-GCM','Run CyberChef-style Gzip/Base64 compression and PBKDF2 + AES-256-GCM authenticated encryption locally via Web Crypto. Secrets never leave your browser.','aes gcm encrypt,gzip base64,gunzip online,cyberchef alternative'],
['x509-decoder','X.509 / SSL Certificate Decoder','Security','SSL','Inspect PEM SSL certificates, SANs & expiry locally','Paste any PEM X.509 certificate to decode Issuer, Subject, validity window, days remaining, public key algorithm, and Subject Alternative Names using a pure JS ASN.1 DER parser.','ssl certificate decoder,x509 parser,pem decoder,inspect cert'],
['pii-redactor','Secret & PII Redactor','Security','RED','Auto-redact API keys, JWTs, emails, phones & IDs from logs','Sanitize logs, stack traces, and prompts locally before pasting to AI or Slack. Detects OpenAI/AWS/GitHub/Stripe keys, JWTs, emails, phones, credit cards, IPv4, and HKID/SSN.','pii redactor,redact api keys,log sanitizer,mask secrets,remove pii'],
['metadata-remover','All-File Metadata Remover','Security','META','Inspect & strip metadata from JPEG/PNG/WebP, PDF, Office, MP3 & MP4 locally','View and losslessly remove EXIF/GPS/C2PA from photos, author/title from PDF and DOCX/XLSX/PPTX, ID3 tags from MP3, and GPS atoms from MP4/MOV without uploading files.','remove metadata online,strip pdf metadata,remove docx author,strip mp4 gps,remove mp3 id3,c2pa remover'],
['email-header-analyzer','Email Header Analyzer','Security','MAIL','Check SPF, DKIM, DMARC, hop-by-hop routing & spoofing locally','Paste raw email headers to inspect SPF/DKIM/DMARC authentication, trace hop delays, flag spoofing mismatches, and export a PII-redacted report for IT support.','email header analyzer,spf dkim dmarc checker,phishing header check,trace email hops'],
['url-cleaner','URL Cleaner & Tracking Stripper','Security','URL','Batch-strip utm, fbclid, gclid & unwrap Google/Facebook/Outlook redirects','Clean messy links in bulk by stripping tracking parameters (utm_*, fbclid, gclid, igshid, Amazon ref) and unwrapping redirect links locally with zero uploads.','url cleaner,remove utm parameters,strip fbclid,unwrap safelinks,clean links batch'],
['qr-scanner','QR Code Scanner (Safe, Offline)','Security','QR🔍','Decode QR codes from camera, image or Ctrl+V screenshot — never auto-opens links','Scan QR codes locally via camera or pasted screenshot, classify URLs, Wi-Fi credentials, vCards, and OTP links safely without ever auto-navigating to untrusted URLs.','qr code scanner online,decode qr from image,paste screenshot qr reader,safe qr scanner'],
['exif-stripper','EXIF Inspector & Stripper','Image','EXIF','Inspect camera/GPS metadata and strip EXIF losslessly','View hidden camera, timestamp, and GPS metadata embedded in photos, then strip all EXIF/XMP/COM segments locally without re-compressing JPEG pixels.','exif stripper,remove exif,strip gps metadata,exif viewer'],
['qr-generator','QR Code Generator (Offline)','Design','QR','Generate scannable SVG & PNG QR codes locally','Create crisp vector SVG or PNG QR codes entirely offline in your browser — great for URLs, Wi-Fi strings, and OTP secrets that must never touch a server.','qr code generator,offline qr code,svg qr generator'],
['number-base','Number Base Converter','Developer','0x','Binary, octal, decimal and hexadecimal','Convert integers between bases 2, 8, 10 and 16, with arbitrary precision for very large numbers.','binary converter,hex converter,base converter'],
['text-to-url','Text to URL — Share Text by Link','Text','🔗','Turn text into a shareable link — no server, no account','Compress text into the link itself (gzip + base64url in the URL fragment), optionally AES-256-GCM encrypted with a password. Anyone opening the link reads it in their browser; nothing is stored on a server.','text to url,share text by link,text sharing link,pastebin alternative,文字轉url,分享文字連結'],
['word-counter','Word Counter','Text','Aa','Words, characters, sentences and reading time','Count words and characters as you type, with sentence, paragraph and estimated reading-time statistics.','word counter,character counter'],
['case-converter','Case Converter','Text','aA','UPPER, lower, Title, camelCase and more','Convert text between upper, lower, title, sentence, camel, Pascal, snake and kebab case in one click.','case converter,uppercase,lowercase,title case'],
['diff-checker','Text Diff Checker','Text','±','Compare two texts line by line','See exactly which lines were added or removed between two versions of a text, highlighted side by side.','diff checker,text compare,compare text'],
['lorem-ipsum','Lorem Ipsum Generator','Text','¶','Placeholder text by paragraph, sentence or word','Generate classic lorem ipsum placeholder copy in the exact amount your layout needs.','lorem ipsum generator,placeholder text'],
['markdown-preview','Markdown Preview','Text','M↓','Write Markdown, see it rendered live','A lightweight Markdown editor with instant preview and one-click HTML export. Nothing is uploaded.','markdown editor,markdown preview'],
['doc-to-markdown','Document to Markdown for LLMs','Text','MD','Convert Word (.docx), PDF & HTML to clean Markdown locally','Turn Word documents (.docx), PDFs, and messy HTML pages into clean, token-efficient Markdown ready for ChatGPT, Claude, or RAG pipelines — 100% locally in your browser with zero uploads.','docx to markdown,pdf to markdown,html to markdown,document to markdown llm,word to markdown,markitdown browser'],
['html-to-markdown','HTML to Markdown (Rich-Paste for LLMs)','Text','H→M','Paste from Word, Google Docs or web pages to clean GFM Markdown — never executes scripts','Safely capture rich-text HTML from clipboard or raw HTML source without executing scripts, strip boilerplate nav/footer tags, see live LLM token savings, and export clean GitHub-Flavored Markdown.','html to markdown,rich text to markdown,paste html to markdown,html to gfm llm,clean markdown converter'],
['llm-token-counter','LLM Token Counter & Cost Calculator','Developer','TOK','Estimate GPT, Claude & Gemini tokens and API cost locally','Count tokens and compare API costs across GPT-4o, Claude Sonnet/Haiku/Opus, Gemini Pro/Flash, and DeepSeek with prompt cache savings, context-window gauge, and visual token chunking — zero uploads.','llm token counter,gpt token calculator,claude token counter,openai api cost calculator,gemini token counter'],
['zip-tool','Archive Extractor (ZIP / RAR / 7Z / TAR) & ZIP Creator','Developer','ZIP','Extract ZIP, RAR, 7Z, TAR & TAR.GZ (with password & bomb guard) or create ZIP locally','Unpack ZIP, RAR, 7Z, TAR, TAR.GZ, DOCX, and EPUB archives right in your browser with password support, zip-bomb protection, file previews, and Deflate ZIP creation — zero uploads.','rar extractor online local,7z extractor browser,untar online,unzip password protected zip,zip creator offline'],
['sqlite-viewer','SQLite Viewer & SQL Playground','Developer','DB','Open .db/.sqlite files, browse tables, run SQL & export unlimited CSV/JSON','Inspect local SQLite databases right in your browser via sql.js WebAssembly — browse schemas, execute SELECT queries, and export unlimited rows to CSV or JSON with zero uploads.','sqlite viewer online,open db file browser,sqlite playground,sqlite to csv free'],
['env-auditor','.env Converter & Auditor','Developer','.ENV','Audit .env secrets & convert to .env.example, Compose, K8s & GitHub Actions','Check .env files for live API keys, weak secrets, and duplicate keys locally, then generate sanitized .env.example, Docker Compose, Kubernetes Secret, and GitHub Actions YAML.','env file converter,env to kubernetes secret,generate env example,env secret auditor'],
['ai-chat-viewer','AI Chat Export Viewer','Text','CHAT','Browse, search & export ChatGPT, Claude, Gemini & Telegram JSON/ZIP locally','Open ChatGPT, Claude, Gemini Takeout, or Telegram chat exports in your browser, search across all conversations with highlighting, and export clean Markdown or ZIP — zero uploads.','chatgpt export viewer,claude json viewer,telegram chat viewer,ai chat to markdown'],
['subtitle-converter','Subtitle Converter (SRT / VTT / ASS)','Text','SUB','Convert SRT, WebVTT & ASS with time-shift & FPS drift correction','Convert between SRT, WebVTT, ASS/SSA, and plain text transcripts locally — shift timestamps by ±ms and fix 23.976 ↔ 25 fps subtitle drift in one click.','srt to vtt,vtt to srt,ass to srt,subtitle time shift,fps subtitle sync'],
['text-sorter','Line Sorter & Dedupe','Text','⇅','Sort, shuffle and remove duplicate lines','Clean up lists: sort A–Z or Z–A, remove duplicates and empty lines, trim whitespace, or shuffle randomly.','sort lines,remove duplicate lines'],
['invisible-chars','Invisible & Zero-Width Inspector','Text','ZW','Detect and strip hidden ZWSP, NBSP, BOM & Bidi characters','Reveal invisible Unicode characters hiding in copied code, prompts, or strings (ZWSP, NBSP, BOM, Bidi overrides) with exact U+ codepoints and one-click sanitize.','zero width space detector,invisible character remover,zwsp,unicode sanitizer'],
['password-generator','Password Generator','Security','⚿','Strong random passwords, generated locally','Generate passwords with the Web Crypto API, tune length and character sets, and see the estimated strength.','password generator,strong password'],
['color-converter','Color Converter & Palette','Design','◐','HEX, RGB, HSL and harmonious palettes','Convert colors between HEX, RGB and HSL, and generate complementary, analogous and triadic palettes.','color converter,hex to rgb,color palette'],
['contrast-tailwind','WCAG Contrast & Tailwind Matcher','Design','AA','Check WCAG AA/AAA contrast & match nearest Tailwind color','Compute exact WCAG 2.1 contrast ratios for normal and large text, and find the closest Tailwind CSS palette shade for any HEX color.','wcag contrast checker,tailwind color matcher,accessibility contrast'],
['code-screenshot','Code Screenshot Studio','Design','</>', 'Create Ray.so-style code screenshots with gradients & PNG export','Turn code snippets into crisp, syntax-highlighted Retina PNG images with macOS window chrome, custom gradient themes, and padding — 100% locally on Canvas.','code screenshot,ray.so alternative,carbon code image,code to png'],
['gradient-generator','CSS Gradient Generator','Design','▦','Build linear gradients and copy the CSS','Pick two or more colors, set the angle, preview live and copy production-ready CSS.','css gradient generator,linear gradient'],
['barcode-labels','Barcode Generator + Labels','Design','|||','Generate Code 128, EAN-13, UPC-A, Code 39 & printable A4/thermal label sheets','Create scannable SVG/PNG barcodes and design batch A4, Avery 5160, or 50×30mm thermal sticker sheets from a SKU list with direct Print & PDF export — 100% local.','barcode generator,ean13 generator,code 128 barcode,barcode label sheet print,sku label pdf'],
['image-compressor','Image Compressor (Local TinyPNG)','Image','▣','True PNG-8 quantization, JPEG/WebP, split compare & target KB','Shrink PNGs by 50–75% using local Median-Cut PNG-8 quantization, or compress JPEG/WebP to a target KB with a Before/After split slider and batch ZIP download.','tinypng alternative,png compressor,image compressor,compress to target kb,offline tinypng'],
['image-to-base64','Image to Base64','Image','b64','Turn an image into a data URI','Convert an image file to a Base64 data URI for embedding in HTML or CSS, with size reporting.','image to base64,data uri'],
['favicon-generator','Favicon Generator','Image','★','Make favicons from text or emoji','Design a simple favicon from a letter or emoji and download 512, 192, 180, 32 and 16 pixel PNGs.','favicon generator,icon generator'],
['background-remover','Background Remover','Image','✂','Remove backgrounds — on-device Open RMBG (Apache-2.0) & ISNet AI + solid-color modes','Cut out people, fine hair, products, pets, or objects locally with Open RMBG (1024px, Apache-2.0) or ISNet AI (Fast/HD) and a Before/After split slider — or strip solid studio backdrops offline. Zero uploads.','remove background,background remover,ormbg browser,transparent png,ai background removal local,remove.bg alternative'],
['image-format-converter','Image Format Converter','Image','PNG','Batch-convert PNG, JPG, WebP, BMP and AVIF','Convert images between PNG, JPEG, WebP, BMP and AVIF in batches, control quality, and download everything as a ZIP. Files are processed locally and never uploaded.','image converter,png to jpg,jpg to png,webp converter'],
['heic-converter','HEIC to JPG / PNG (Batch)','Image','HEIC','Batch-convert iPhone HEIC/HEIF photos locally','Convert Apple iPhone HEIC/HEIF photos to JPEG, PNG, or WebP in batches with ZIP download on Chrome, Firefox, Edge, and Safari. Decoded locally in your browser — never uploaded.','heic to jpg,heic to png,iphone photo converter,batch heic converter'],
['image-resizer-cropper','Image Resizer & Cropper','Image','✂','Interactive crop, aspect-ratio presets & exact pixel resize','Crop visually with drag handles or aspect presets (1:1, 16:9, 4:5, OG 1200×630) and resize to exact pixels on Canvas — no upload, no paywall, no watermark.','image cropper,image resizer,crop photo online,resize image px'],
['image-ocr','Image to Text (OCR)','Image','OCR','Extract text from screenshots & photos (EN / 繁中 / 简中 / 日文)','Run local browser OCR powered by Tesseract.js with clipboard paste (Ctrl+V), Traditional Chinese (chi_tra) support, and optional contrast pre-processing. Images never leave your device.','image to text,ocr online,traditional chinese ocr,繁體中文 ocr,tesseract browser'],
['image-redactor','Screenshot & Image Redactor','Image','██','Ctrl+V paste & irreversibly blur, pixelate or black-out sensitive areas','Paste a screenshot (Ctrl+V) or drop any image to blur, pixelate (mosaic), or black-out API keys, faces, emails, and private numbers locally on Canvas. Strips EXIF and copies straight back to clipboard.','blur screenshot online,image redactor,pixelate image locally,hide sensitive info screenshot,censor photo browser'],
['passport-photo','Passport & ID Photo Maker','Image','ID','Country presets (HK/US/UK/EU/CN/CA/JP), head-alignment guide & 4×6"/A4 print sheets — zero watermark','Crop and align passport, visa, and ID photos locally with exact 300 DPI country presets, translucent head/eye compliance guides, optional background swap, and watermark-free 4×6" or A4 print sheets (JPG & PDF).','passport photo maker free,id photo maker online,hk passport photo,us 2x2 passport photo,4x6 photo sheet no watermark'],
['image-stitcher-grid','Long Screenshot Stitcher & 9-Grid','Image','GRID','Stitch chat screenshots vertically/horizontally or split photos into 3×3 social grids','Combine multiple chat screenshots into one seamless long image with overlap trimming, or slice any photo into a 3×3 (九宮格) / 3×2 / 2×2 grid with ZIP download — 100% local Canvas.','long screenshot stitcher,combine screenshots vertically,nine grid photo splitter,九宮格切圖,instagram grid maker'],
['batch-image-watermark','Batch Image Watermark','Image','WM','Stamp text or PNG logo watermarks onto a batch of product photos (+ ZIP)','Apply tiled or corner text/logo watermarks across dozens of product or portfolio images at once on Canvas and download everything as a ZIP — zero uploads.','batch image watermark,add logo to multiple photos,bulk watermark online local,product photo watermark'],
['png-to-svg','PNG to SVG Vectorizer','Image','SVG','Trace PNG & JPG logos/icons into editable multi-color SVG paths locally','Convert raster PNG, JPG, or WebP logos, icons, and illustrations into crisp vector SVG paths locally in your browser with color-count, smoothing, and despeckle controls — unlimited, zero uploads.','png to svg converter free,image vectorizer browser,jpg to svg unlimited,trace logo to svg local'],
['pdf-merge-split','PDF Merge & Split','PDF','PDF','Merge, split & extract PDF pages locally','Combine multiple PDFs, reorder files, extract specific page ranges (e.g. 1-3, 5), or split pages into a ZIP — powered locally by pdf-lib with zero uploads.','pdf merge,pdf split,extract pdf pages,local pdf tool,offline pdf combiner'],
['pdf-to-images','PDF to Images','PDF','IMG','Render PDF pages to PNG, JPEG or WebP locally (+ ZIP)','Convert PDF pages into crisp PNG, JPEG, or WebP images at 1×/2×/3× resolution using local PDF.js canvas rendering, with page-range filtering and one-click ZIP download.','pdf to png,pdf to jpg,pdf to images,convert pdf to image offline,pdf page renderer'],
['pdf-sign-watermark','Sign PDF & Watermark','PDF','SIGN','Draw or type signatures & add diagonal/tiled watermarks to PDFs locally','Sign contracts and stamp English or Chinese watermarks onto PDF pages right in your browser with drag-to-place positioning — powered locally by pdf-lib & PDF.js with zero uploads.','sign pdf online locally,pdf watermark,add signature to pdf offline,confidential pdf watermark,sign contract browser'],
['images-to-pdf','Images to PDF','PDF','I→P','Combine PNG, JPG & WebP photos into one PDF locally','Batch-convert and reorder PNG, JPEG, WebP, or BMP images into a single A4, US Letter, or fit-to-image PDF with rotation and margin controls — zero uploads.','images to pdf,jpg to pdf offline,png to pdf converter,combine photos to pdf,local image to pdf'],
['bank-statement-csv','Bank Statement PDF to CSV','PDF','CSV','Convert bank statement PDFs to Excel/QuickBooks CSV with balance check','Extract transaction tables from HSBC, Hang Seng, BOCHK, Chase, or international bank statement PDFs locally via PDF.js, verify running balances, edit rows inline, and export Excel UTF-8 or QuickBooks CSV.','bank statement pdf to csv,convert bank statement to excel,hsbc pdf to csv,local bank statement parser,pdf statement extractor'],
['pdf-compressor','PDF Compressor (Target Size)','PDF','CMP','Shrink PDFs to a target KB/MB locally — no 5MB limit, no daily cap','Compress scanned or image-heavy PDFs to hit an exact target KB/MB using local PDF.js + pdf-lib binary search, optional grayscale, or lossless object-stream cleanup — zero uploads.','compress pdf online locally,reduce pdf size to target kb,smallpdf alternative offline,shrink pdf browser'],
['pdf-compare','PDF Compare / Document Diff','PDF','DIFF','Compare two PDFs word-by-word locally with change summary & diff export','Spot every added, removed, or edited word between two versions of a contract or spec PDF locally via PDF.js — no US$129/yr subscription, zero document uploads.','pdf compare online,compare two pdfs locally,pdf diff tool,contract diff browser'],
['pdf-protect-unlock','PDF Protect & Unlock','PDF','LOCK','Add AES-256 password or remove a known password from PDFs locally','Encrypt PDFs with AES-256 passwords or unlock password-protected bank statements (using your known password) locally via QPDF WebAssembly — passwords never touch a server.','unlock pdf locally,remove pdf password offline,protect pdf aes 256,encrypt pdf browser'],
['pdf-page-organizer','PDF Page Organizer','PDF','ORG','Drag-reorder, rotate, duplicate & delete PDF pages with live thumbnails','Visually organize PDF pages with PDF.js thumbnails — reorder, rotate 90°, duplicate, reverse, or remove unwanted pages and export a clean PDF locally via pdf-lib.','organize pdf pages,reorder pdf pages online,rotate delete pdf pages locally'],
['pdf-redactor','PDF Redactor (True Flatten)','PDF','█PDF','Auto-find & redact emails, phones, cards & HKID — flattens pages so text is truly gone','Draw redaction boxes or auto-detect sensitive PII/keywords across unlimited PDF pages, then flatten marked pages to pixels via Canvas + pdf-lib so hidden text cannot be copied or searched.','redact pdf online locally,permanent pdf redaction,black out pdf text,flatten redact pdf free'],
['pdf-annotator','PDF Annotator (Highlight, Pen & Notes)','PDF','✎PDF','Highlight text, draw freehand ink & drop sticky notes without altering PDF text','Annotate contracts and study PDFs with translucent highlights, freehand pen strokes, and numbered sticky notes right in your browser — exports non-destructively via pdf-lib so text stays selectable.','pdf annotator online local,highlight pdf browser,add sticky notes to pdf,draw on pdf offline'],
['invoice-extractor','Invoice Extractor to CSV / Excel','PDF','INV','Batch-extract vendor, invoice #, dates, tax & totals from unlimited PDF invoices','Process unlimited digital PDF invoices locally via PDF.js to extract vendor, invoice number, dates, currency, subtotal, tax, and grand total with automatic math reconciliation and Excel UTF-8 CSV export.','invoice pdf to csv,extract invoice data to excel,batch pdf invoice parser local,free invoice extractor'],
['video-to-mp3','Video to MP3 / Extract Audio','Media','MP3','Extract MP3, WAV, M4A or OGG audio from video via FFmpeg WASM','Extract audio from MP4, MOV, WebM, or MKV videos locally in your browser using single-threaded FFmpeg.wasm inside a Web Worker — choose MP3 bitrate, lossless WAV, trim range, or instant stream copy with zero uploads.','video to mp3,extract audio from video,mp4 to mp3 offline,ffmpeg wasm,video to wav'],
['audio-converter','Audio Converter (WAV / FLAC / MP3)','Media','AUD','Convert WAV, FLAC, M4A, OGG & MP3 locally with explicit bitrate control','Convert between MP3 (128–320 kbps), lossless WAV, lossless FLAC, M4A (AAC), and OGG locally via FFmpeg.wasm — exact bitrate & sample-rate control with zero silent quality loss.','wav to mp3 local,flac to mp3 browser,m4a to wav offline,audio converter wasm'],
['video-compressor','Video Compressor (Target MB)','Media','VID','Shrink videos to hit Discord 20MB, Email 25MB or WhatsApp 16MB locally','Compress MP4/MOV/WebM videos to an exact target MB preset (Discord 20MB, Email 25MB, WhatsApp 16MB, or custom) using local FFmpeg.wasm bitrate calculation — zero watermark, zero upload.','compress video to 25mb,discord video compressor 20mb,reduce mp4 size locally,ffmpeg wasm video compress'],
['video-frame-extractor','Video Frame Extractor','Media','FRM','Capture full-resolution PNG/JPG frames from video natively (no WASM wait)','Scrub any video frame-by-frame or auto-extract frames every N seconds at full native resolution using HTML5 Video + Canvas and download individually or as a ZIP — instant & offline.','video frame extractor,extract frames from video,video to png frames browser'],
['av-hardware-test','Webcam, Mic & Speaker Test','Media','CAM','Pre-meeting check: webcam, mic VU + playback, L/R stereo & dead-pixel screen test','Test your camera resolution, microphone level with 5s record/playback, left/right stereo speaker channels, and full-screen dead-pixel colors on one local page — nothing is recorded or uploaded.','webcam test,mic test online,left right speaker test,dead pixel screen test,pre meeting check'],
['vertical-video-maker','Vertical Video Maker (9:16 / 4:5 / 1:1)','Media','9:16','Convert 16:9 videos to 9:16 TikTok/Reels or 4:5 with blurred fill or crop — zero watermark','Turn landscape 16:9 videos into vertical 9:16 (TikTok/Reels/Shorts), 4:5 (Instagram), or 1:1 square videos locally via FFmpeg.wasm with blurred background fill, center crop, or letterbox — zero watermark.','vertical video maker free no watermark,16:9 to 9:16 video converter,blur background vertical video,reels video resizer local'],
['mp3-cutter','MP3 Cutter & Ringtone Maker','Media','♪✂','Visual waveform trim, fade-in/out & iPhone M4R / MP3 / WAV export locally','Trim MP3, WAV, M4A, or OGG audio visually on a live Web Audio waveform with fade-in/fade-out, real-time preview, instant lossless WAV export, and iPhone .m4r / MP3 export via FFmpeg WASM.','mp3 cutter online,iphone ringtone maker m4r,trim audio locally,audio fade in out browser'],
['video-to-gif','Video to GIF','Media','GIF','Convert MP4, MOV & WebM to crisp 2-pass palette GIFs locally — no watermark','Turn video clips into smooth, compact animated GIFs using local 2-pass FFmpeg.wasm palettegen/paletteuse with trim, FPS, width, color count, and speed controls — no ads, no watermark, zero uploads.','video to gif offline,mp4 to gif no watermark,ezgif alternative local,ffmpeg wasm gif'],
['pipeline-builder','Pipeline Builder','Builder','🧱','Stack primitives & sandboxed JS into reusable workflows','Combine text, image, and zero-trust sandboxed JS transforms into reusable workflows. Save locally, publish to Community, or share via a stateless compressed URL.','pipeline builder,tool chaining,workflow builder,cyberchef alternative,programmable workbench'],
['unit-converter','Unit Converter','Calculator','⇄','Length, weight, temperature, area, data and more','Convert between metric and imperial units across eight categories.','unit converter,metric imperial converter'],
['percentage-calculator','Percentage Calculator','Calculator','%','Percent of, percent change and more','Work out percentages, percentage increase or decrease, and what percent one number is of another.','percentage calculator,percent change'],
['bmi-calculator','BMI Calculator','Calculator','♥','Body mass index with healthy range','Calculate BMI from height and weight in metric or imperial units, with the corresponding weight category.','bmi calculator,body mass index'],
['age-calculator','Age Calculator','Calculator','🎂','Exact age in years, months and days','Find an exact age from a birth date, plus total days lived and the countdown to the next birthday.','age calculator,birthday countdown'],
['date-difference','Date Difference Calculator','Calculator','📅','Days between two dates','Count the days, weeks and months between two dates, with or without weekends.','date difference,days between dates'],
['aspect-ratio','Aspect Ratio Calculator','Calculator','16:9','Resize dimensions keeping proportions','Calculate a new width or height that preserves an aspect ratio, handy for video and image work.','aspect ratio calculator'],
['subnet-calculator','IP Subnet Calculator','Developer','IP','IPv4 network, broadcast and host range','Enter an IP address and CIDR prefix to get the network address, broadcast address, netmask and usable hosts.','subnet calculator,cidr calculator,ip calculator'],
['hkid-checker','HKID Check Digit Tool','Hong Kong','HK','Validate a Hong Kong ID check digit locally','Check whether a Hong Kong identity card number has a valid check digit, or compute the check digit for a body number. The number never leaves your device.','hkid checker,香港身份證,身份證校驗碼'],
['chinese-amount','Chinese Amount in Words','Hong Kong','圓','港幣金額大寫 — amounts in formal Chinese','Convert a numeric amount into formal Chinese financial characters (壹、貳、參…), as used on Hong Kong cheques and contracts.','金額大寫,港幣大寫,中文大寫數字'],
['lunar-calendar','Lunar Calendar Converter','Hong Kong','農','公曆 ⇄ 農曆 — Gregorian to Chinese lunar date','Convert any Gregorian date to the Chinese lunar calendar, with zodiac year and weekday.','農曆轉換,lunar calendar,西曆轉農曆'],
['hk-id-watermark','ID Card Watermark & Redactor (HK)','Hong Kong','證','身份證影印加水印遮號碼 — local privacy watermark, redaction & EXIF strip','Add bilingual purpose watermarks (僅供租樓／銀行／求職用途), draw irreversible black/mosaic redaction boxes over HKID digits or photo, strip EXIF/GPS metadata, and export B&W A4 copy locally.','香港身份證加水印,身份證影印水印,hkid watermark,id card redactor,遮號碼,香港身份證副本'],
['pomodoro-timer','Pomodoro Timer','Life','🍅','25-minute focus sessions with breaks','A simple focus timer using the Pomodoro technique, with session counting and a gentle completion chime.','pomodoro timer,focus timer'],
['random-picker','Random Picker & Teams','Life','🎲','Pick winners or split into teams fairly','Paste a list of names to pick random winners or divide everyone into balanced teams, using secure randomness.','random picker,random name picker,team generator'],
['metronome','Metronome','Life','♩','Accurate tempo from 30 to 240 BPM','A Web Audio metronome with tap tempo, time signatures and an accented downbeat for practice.','metronome,bpm,tap tempo'],
].map(([slug,name,cat,icon,tag,about,kw])=>({slug,name,cat,icon,tag,about,kw,regional:cat==='Hong Kong'?'hk':''}));

const GLOBAL_TOOLS = TOOLS.filter(t => !t.regional);
const HK_TOOLS = TOOLS.filter(t => t.regional === 'hk');
const GLOBAL_CATS = [...new Set(GLOBAL_TOOLS.map(t => t.cat))];
const esc = s => s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');

function head({title,desc,url,ld,noindex=false}) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
${noindex ? '<meta name="robots" content="noindex,follow">' : ''}
<link rel="canonical" href="${url}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="WandTools">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${url}">
<meta property="og:image" content="${SITE}/assets/og-card.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:image" content="${SITE}/assets/og-card.png">
<meta name="theme-color" content="#14101f">
<link rel="icon" href="/favicon.ico" sizes="48x48">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="icon" type="image/png" sizes="48x48" href="/favicon-48x48.png">
<link rel="icon" type="image/png" sizes="96x96" href="/favicon-96x96.png">
<link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png">
<link rel="manifest" href="/manifest.webmanifest">
<script>try{var t=localStorage.getItem('wand-theme');if(t==='light'||t==='dark')document.documentElement.dataset.theme=t}catch(e){}</script>
<link rel="stylesheet" href="/assets/style.css?v=${H.css}">
${ld ? (Array.isArray(ld) ? ld : [ld]).map(x => `<script type="application/ld+json">${JSON.stringify(x)}</script>`).join('\n') : ''}
</head>`;
}

function header(active='') {
  const nav = [
    ['workbench', '/#tools', 'Workbench'],
    ['trials', '/trials/', 'Trials'],
    ['community', '/community/', 'Community'],
    ['sdk', '/sdk/', 'SDK'],
  ];
  return `<header class="topbar">
<a class="brand" href="/"><span class="brand-wand" aria-hidden="true">✦</span>wand<span>tools</span></a>
<nav class="topnav" aria-label="Main">
${nav.map(([id, href, label]) => `<a href="${href}"${active === id ? ' class="on" aria-current="page"' : ''}>${label}</a>`).join('\n')}
<span class="badge badge-safe" id="offlineBadge" title="Runs locally in your browser">● Local</span>
<a class="kbd-btn icon-btn" href="${GITHUB_URL}" target="_blank" rel="noopener noreferrer" aria-label="WandTools on GitHub" title="GitHub"><svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27s1.36.09 2 .27c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8z"/></svg></a>
<button class="kbd-btn theme-btn" id="themeBtn" type="button" aria-label="Toggle theme">◐</button>
<button class="kbd-btn" id="paletteBtn" type="button" aria-label="Search tools">⌕ <kbd>Ctrl K</kbd></button>
</nav>
<nav class="mobilenav" aria-label="Sections">${nav.map(([id,href,label])=>`<a href="${href}"${active===id?' class="on" aria-current="page"':''}>${label}</a>`).join('')}</nav>
</header>`;
}

const FOOTER = `<footer class="footer">
<div class="footer-in">
<p><strong>wandtools.com</strong> — local-first, programmable browser workbench &amp; MIT SDK. Your input never leaves your device.</p>
<nav><a href="/#tools">Workbench</a> · <a href="/trials/">Trials</a> · <a href="/community/">Community</a> · <a href="/sdk/">SDK (MIT)</a> · <a href="/collections/hk/">Hong Kong Utilities</a> · <a href="/about/">About</a> · <a href="/privacy/">Privacy</a> · <a href="${GITHUB_URL}" target="_blank" rel="noopener noreferrer">GitHub</a></nav>
<nav style="font-size:13.5px">Compare: <a href="/alternatives/tinypng/">vs TinyPNG</a> · <a href="/alternatives/cyberchef/">vs CyberChef</a> · <a href="/alternatives/it-tools/">vs IT-Tools</a></nav>
<p class="footer-small">© ${new Date().getFullYear()} WandTools. Core SDK licensed under MIT; platform under AGPL-3.0. Zero-upload browser computation.</p>
</div>
</footer>
<div class="palette" id="palette" hidden role="dialog" aria-label="Search tools">
<div class="palette-box">
<input id="paletteInput" type="search" placeholder="Search ${TOOLS.length} tools…" autocomplete="off">
<ul id="paletteList"></ul>
</div>
</div>
<script>window.__TOOLS__=${JSON.stringify(TOOLS.map(({slug,name,cat,icon,tag,kw,regional})=>({slug,name,cat,icon,tag,kw,regional})))}</script>
<script src="/assets/wand-sdk.js?v=${H.sdk}" defer></script>
<script src="/assets/app.js?v=${H.app}" defer></script>
</body>
</html>`;

function toolCard(t, {hideRegional=false} = {}) {
  return `<a class="card" href="/tools/${t.slug}/" data-slug="${t.slug}" data-cat="${esc(t.cat)}" data-regional="${esc(t.regional)}" data-search="${esc((t.name+' '+t.tag+' '+t.kw+' '+t.cat).toLowerCase())}"${hideRegional && t.regional ? ' hidden' : ''}>
<span class="card-icon" aria-hidden="true">${esc(t.icon)}</span>
<span class="card-body"><strong>${esc(t.name)}</strong><small>${esc(t.tag)}</small></span>
<span class="card-cat">${esc(t.cat)}</span>
</a>`;
}

function homePage() {
  const ld = {'@context':'https://schema.org','@type':'WebSite',name:'WandTools',url:SITE+'/',sameAs:[GITHUB_URL],description:'Local-first, programmable browser workbench with composable primitives, sandboxed JS scripting, and an MIT SDK.'};
  return head({title:'WandTools — Local-First, Programmable Browser Workbench',desc:`${GLOBAL_TOOLS.length}+ zero-upload developer, text, and image primitives you can chain into pipelines or script in a null-origin sandbox. MIT-licensed SDK, no sign-up.`,url:SITE+'/',ld}) + `<body>
${header('workbench')}
<main>
<section class="hero">
<p class="hero-eyebrow">✦ Local-First · Programmable · Sandboxed · MIT SDK</p>
<h1>Wave the wand.<br><em>Zero uploads. Pure browser compute.</em></h1>
<p class="hero-sub">A programmable browser workbench with ${GLOBAL_TOOLS.length}+ everyday primitives — JSON, JWT, regex, image processing, and composable pipelines — plus a null-origin JS sandbox. No sign-up, no server receiving your data.</p>
<div class="hero-cta">
  <a class="btn primary" href="/tools/pipeline-builder/">🧱 Open Pipeline Builder</a>
  <a class="btn" href="/trials/">🏟 Try a 60s Trial</a>
  <a class="btn" href="/sdk/">📦 wand-sdk (MIT)</a>
  <a class="btn" href="${GITHUB_URL}" target="_blank" rel="noopener noreferrer">★ GitHub</a>
</div>
</section>

<section class="home-demo" id="homeDemo" aria-label="Live interactive pipeline demo">
  <div class="demo-head">
    <strong>⚡ Live 1-Click Pipeline Demo</strong>
    <span class="badge badge-safe">🔒 0 bytes uploaded · Null-origin sandbox</span>
  </div>
  <div class="btns" id="demoPresets" style="margin:10px 0 12px">
    <button type="button" class="btn primary" data-demo="clean">🧹 Clean &amp; Dedupe</button>
    <button type="button" class="btn" data-demo="emails">📧 Harvest Emails</button>
    <button type="button" class="btn" data-demo="sandbox">🔒 Sandboxed JS + wand.run()</button>
  </div>
  <div class="row">
    <div>
      <label class="lbl" for="demoIn">Input (runs locally as you type)</label>
      <textarea id="demoIn" style="min-height:122px" spellcheck="false"></textarea>
    </div>
    <div>
      <label class="lbl" id="demoOutLbl">Output</label>
      <div class="out" id="demoOut" style="min-height:122px"></div>
    </div>
  </div>
  <div class="demo-foot">
    <code id="demoSteps"></code>
    <a id="demoOpenLink" href="/tools/pipeline-builder/">Open in Pipeline Builder →</a>
  </div>
</section>

<section class="promise" style="margin-top:26px">
<div><strong>🧰 Workbench</strong><p>Calm, distraction-free primitives and the Pipeline Builder. Chain blocks or run sandboxed JS with declarative UI controls.</p><p><a href="/#tools">Browse ${GLOBAL_TOOLS.length} tools →</a></p></div>
<div><strong>🏟 Trials</strong><p>State one → state two. Solve block &amp; code-golf puzzles to master composable transforms — then share your result card.</p><p><a href="/trials/">Enter Trials →</a></p></div>
<div><strong>🌐 Community</strong><p>Micro-apps built from the same typed manifest. Run inline, inspect source &amp; sandbox badges, fork in one click, or share via stateless URL.</p><p><a href="/community/">Explore Community →</a></p></div>
</section>

<section id="recentWrap" class="shelf" hidden><h2>Recently used</h2><div class="grid" id="recentGrid"></div></section>
<section id="favWrap" class="shelf" hidden><h2>★ Favourites</h2><div class="grid" id="favGrid"></div></section>

<section class="shelf" id="tools">
<div class="shelf-head">
  <h2>Workbench <span class="count" id="toolCount">${GLOBAL_TOOLS.length}</span></h2>
  <div class="hero-search" style="max-width:440px;flex:1">
    <input id="homeSearch" type="search" placeholder="Filter tools… try “jwt”, “pipeline”, “compress”" autocomplete="off" aria-label="Search tools">
    <kbd>Ctrl K</kbd>
  </div>
</div>
<div class="chips" id="catChips" role="tablist" aria-label="Categories">
<button type="button" class="chip on" data-cat="All">All</button>
${GLOBAL_CATS.map(c=>`<button type="button" class="chip" data-cat="${esc(c)}">${esc(c)}</button>`).join('')}
</div>
<div class="grid" id="toolGrid">
${TOOLS.map(t => toolCard(t, {hideRegional:true})).join('\n')}
</div>
<p class="empty" id="noResults" hidden>No tool matches that search yet. Try a shorter keyword.</p>
</section>

<section class="promise">
<div><strong>🔒 Zero-Trust Sandbox</strong><p>User scripts run inside a null-origin <code>&lt;iframe sandbox="allow-scripts"&gt;</code> with strict CSP (<code>connect-src 'none'</code>), an isolated Web Worker, and a hard timeout.</p></div>
<div><strong>🧩 Composable Typed I/O</strong><p>Primitives speak a unified envelope (Text, JSON, Bytes, Image) so any two authors' tools can snap together seamlessly in a pipeline.</p></div>
<div><strong>📦 Open-Core (MIT SDK)</strong><p><code>wand-sdk.js</code> is MIT-licensed and zero-dependency — audit it yourself, embed it in your own app, or contribute new primitives.</p></div>
</section>
</main>
${FOOTER}`;
}

function toolPage(t) {
  const url = `${SITE}/tools/${t.slug}/`;
  const related = TOOLS.filter(x=>x.cat===t.cat && x.slug!==t.slug).slice(0,4);
  const backHref = t.regional === 'hk' ? '/collections/hk/' : '/#tools';
  const faq1 = 'Computation runs locally using JavaScript, Canvas, and Web Crypto. (If you use the optional AI Portrait Background Remover, the segmentation model weights are downloaded and cached locally on first use; your image never leaves your device.)';
  const faq2 = 'Yes — open the Pipeline Builder to stack primitives and sandboxed JS into reusable workflows, or embed wand-sdk (MIT) in your own app.';
  const ld = [
    {'@context':'https://schema.org','@type':'WebApplication',name:t.name,url,applicationCategory:'UtilitiesApplication',operatingSystem:'Any',offers:{'@type':'Offer',price:'0',priceCurrency:'USD'},description:t.about},
    {'@context':'https://schema.org','@type':'BreadcrumbList',itemListElement:[
      {'@type':'ListItem',position:1,name:'Workbench',item:SITE+'/'},
      {'@type':'ListItem',position:2,name:t.cat,item:SITE+backHref},
      {'@type':'ListItem',position:3,name:t.name,item:url},
    ]},
    {'@context':'https://schema.org','@type':'FAQPage',mainEntity:[
      {'@type':'Question',name:'Is my data uploaded anywhere?',acceptedAnswer:{'@type':'Answer',text:faq1}},
      {'@type':'Question',name:'Can I chain this with other tools?',acceptedAnswer:{'@type':'Answer',text:faq2}},
    ]},
  ];
  return head({title:`${t.name} — Local-First Browser Tool | WandTools`,desc:`${t.tag}. ${t.about} Free, no sign-up, runs locally in your browser.`,url,ld}) + `<body data-tool="${t.slug}">
${header('workbench')}
<main class="tool-main">
<nav class="crumbs" aria-label="Breadcrumb"><a href="/">Workbench</a> › <a href="${backHref}">${esc(t.cat)}</a> › <span>${esc(t.name)}</span></nav>
<div class="tool-head">
<span class="tool-icon" aria-hidden="true">${esc(t.icon)}</span>
<div><h1>${esc(t.name)}</h1><p>${esc(t.tag)}</p></div>
<button class="fav-btn" id="favBtn" type="button" aria-label="Add to favourites">☆</button>
</div>
<section class="tool-box" id="toolBox" aria-live="off"></section>
<section class="tool-about">
<h2>About this tool</h2>
<p>${esc(t.about)}</p>
<p>Like every WandTools utility, this runs <strong>locally in your browser</strong>. Nothing you type, paste, or open is uploaded to a server or stored in a database — making it safe for JWTs, private configs, IDs, and personal images.</p>
<h2>Frequently asked questions</h2>
<details><summary>Is my data uploaded anywhere?</summary><p>No. Computation runs locally using JavaScript, Canvas, and Web Crypto. (If you use the optional AI Portrait Background Remover, the segmentation model weights are downloaded and cached locally on first use; your image never leaves your device.)</p></details>
<details><summary>Can I chain this with other tools?</summary><p>Yes — open the <a href="/tools/pipeline-builder/">Pipeline Builder</a> to stack primitives and sandboxed JS into reusable workflows, or embed <a href="/sdk/">wand-sdk</a> (MIT) in your own app.</p></details>
</section>
${related.length?`<section class="shelf"><h2>Related ${esc(t.cat)} tools</h2><div class="grid">${related.map(r => toolCard(r)).join('\n')}</div></section>`:''}
</main>
${FOOTER}`;
}

function hkCollectionPage() {
  const url = `${SITE}/collections/hk/`;
  return head({
    title: 'Hong Kong Utilities — ID Watermark, HKID, Cheque Amount & Lunar | WandTools',
    desc: 'Local-first Hong Kong utilities: ID card watermark & redactor (身份證加水印遮號碼), HKID check digit validator, formal Chinese cheque amount (港幣金額大寫), and Lunar calendar converter.',
    url,
  }) + `<body>
${header()}
<main class="tool-main" style="max-width:980px">
<nav class="crumbs" aria-label="Breadcrumb"><a href="/">Workbench</a> › <span>Regional Collections</span> › <span>Hong Kong</span></nav>
<h1 style="margin:12px 0 8px;font-size:clamp(30px,5vw,44px);letter-spacing:-.02em">Hong Kong Utilities</h1>
<p style="color:var(--muted);font-size:17px;max-width:740px">Dedicated local-first utilities for Hong Kong daily workflows — ID card watermark &amp; redactor (身份證影印加水印遮號碼), HKID check digits, formal Chinese financial characters (港幣金額大寫), and Lunar calendar conversion. Everything computes on your device; sensitive numbers and ID photos never leave your browser.</p>
<div class="grid" style="margin-top:24px">
${HK_TOOLS.map(t => toolCard(t)).join('\n')}
</div>
</main>
${FOOTER}`;
}

function simplePage(slug,title,body,active='') {
  return head({title:`${title} | WandTools`,desc:`${title} — WandTools, local-first programmable browser workbench.`,url:`${SITE}/${slug}/`}) + `<body>
${header(active)}
<main class="tool-main"><h1>${esc(title)}</h1><section class="tool-about">${body}</section></main>
${FOOTER}`;
}

function spacePage(slug,title,desc,intro,mountId) {
  return head({title:`${title} | WandTools`,desc,url:`${SITE}/${slug}/`}) + `<body data-page="${slug}">
${header(slug)}
<main class="tool-main" style="max-width:1020px">
<h1 style="margin:30px 0 8px;font-size:clamp(30px,5vw,44px);letter-spacing:-.02em">${esc(title)}</h1>
<p style="color:var(--muted);font-size:17px;max-width:780px">${intro}</p>
<div id="${mountId}"></div>
</main>
${FOOTER}`;
}

await rm(dist,{recursive:true,force:true});
await mkdir(path.join(dist,'assets'),{recursive:true});
await mkdir(path.join(dist,'tools'),{recursive:true});
await mkdir(path.join(dist,'collections','hk'),{recursive:true});

await writeFile(path.join(dist,'index.html'),homePage());
for (const t of TOOLS) {
  const dir = path.join(dist,'tools',t.slug);
  await mkdir(dir,{recursive:true});
  await writeFile(path.join(dir,'index.html'),toolPage(t));
}
await writeFile(path.join(dist,'collections','hk','index.html'),hkCollectionPage());

await mkdir(path.join(dist,'about'),{recursive:true});
await writeFile(path.join(dist,'about','index.html'),simplePage('about','About WandTools',`
<p>WandTools is a local-first, programmable browser workbench built around ${TOOLS.length} client-side primitives, a composable Pipeline Builder, interactive Trials, and an MIT-licensed SDK.</p>
<p>The architectural rule is simple: <strong>if a transform can run in the browser, it must</strong>. Formatting JSON, decoding JWTs, hashing text, resizing photos, or running community micro-tools never needs your data on our servers.</p>
<h2>How WandTools differs</h2>
<ul>
  <li><strong>vs static toolboxes (e.g. IT-Tools):</strong> primitives compose into multi-step pipelines and shareable micro-apps with declarative UI controls.</li>
  <li><strong>vs CyberChef:</strong> modern zero-dependency UI, image + text primitives, a null-origin CSP sandbox for custom JS, interactive Trials, and an embeddable MIT SDK.</li>
</ul>
<h2>Open-Core Licensing</h2>
<p>The core SDK (<code>public/assets/wand-sdk.js</code> — primitives, typed I/O pipeline, manifest validator, and zero-trust sandbox) is <strong>MIT-licensed</strong>. The WandTools platform (Workbench site, Trials, Community) is licensed under <strong>AGPL-3.0</strong> so anyone can audit or self-host it while preventing wholesale closed-source clones.</p>
<p>Source code: <a href="${GITHUB_URL}" target="_blank" rel="noopener noreferrer">github.com/lingzidi/wandtools</a>. Looking for regional tools? See our <a href="/collections/hk/">Hong Kong Utilities collection</a>. Contact: <a href="mailto:admin@wandtools.com">admin@wandtools.com</a>.</p>`));

await mkdir(path.join(dist,'privacy'),{recursive:true});
await writeFile(path.join(dist,'privacy','index.html'),simplePage('privacy','Privacy & Security Model',`
<p><strong>Zero-upload architecture:</strong> every tool on wandtools.com computes locally in your browser. Text you paste, tokens you decode, passwords you generate, and files you open are never transmitted to our servers.</p>
<h2>Defense-in-Depth Sandbox for Custom Code</h2>
<p>When you run a custom JavaScript block or community micro-app, code executes inside a <strong>null-origin <code>&lt;iframe sandbox="allow-scripts"&gt;</code></strong> (no <code>allow-same-origin</code>), locked down by Content Security Policy (<code>default-src 'none'; connect-src 'none'</code>), inside an isolated Web Worker with network/storage APIs stripped, a 2.5s execution timeout, and a 1 MiB output limit. Strangers' code cannot read your storage or phone home.</p>
<h2>Transparency on Optional Local Engines &amp; AI Weights</h2>
<p>All core text, crypto, and canvas tools work 100% offline once loaded. Optional heavy local engines — <strong>AI Background Remover</strong> (ISNet via <code>@imgly/background-removal</code>, AGPL-3.0), <strong>PDF Merge / Sign / Organize</strong> (<code>pdf-lib</code>, MIT), <strong>PDF Protect &amp; Unlock</strong> (<code>qpdf-wasm</code>, Apache-2.0), <strong>PDF to Images / Diff / Bank CSV</strong> (<code>pdfjs-dist</code>, Apache-2.0), <strong>SQLite Viewer</strong> (<code>sql.js</code>, MIT), <strong>HEIC Converter</strong> (<code>heic-to</code> / <code>libheif</code> WASM on non-Safari browsers), <strong>Image to Text OCR</strong> (<code>Tesseract.js</code>), and <strong>Video / Audio Tools</strong> (single-threaded <code>@ffmpeg/core</code> WASM, GPL-2.0+) — lazy-load their code/models from CDN on first use so your browser can run them locally. Your documents, databases, images, and videos still never leave your device.</p>
<p>Favourites, saved recipes, and Trial progress are stored solely in your browser's <code>localStorage</code>. Static file hosting logs standard HTTP request metadata (IP, User-Agent, path) for delivery and abuse prevention — never your tool inputs.</p>`));

await mkdir(path.join(dist,'trials'),{recursive:true});
await writeFile(path.join(dist,'trials','index.html'),spacePage('trials','Trials',
  'Interactive state-one to state-two block and code-golf puzzles that teach WandTools primitives and sandboxed JS.',
  'Every trial gives you <strong>state one</strong> (input) and <strong>state two</strong> (target). Stack primitives — or solve script trials in sandboxed JS with character-count golf — then open your winning solution directly in the Workbench.',
  'trialsApp'));

await mkdir(path.join(dist,'community'),{recursive:true});
await writeFile(path.join(dist,'community','index.html'),spacePage('community','Community Micro-Apps',
  'Zero-upload micro-tools built from WandTools blocks and sandboxed JS. Run inline, inspect source, fork in one click, or share by stateless URL.',
  'Every micro-app is a portable manifest. <strong>Run inline</strong> right here with declarative UI controls, inspect its trust badge &amp; source code, <strong>Fork</strong> it into the Pipeline Builder, or publish your own as a stateless compressed link.',
  'communityApp'));

await mkdir(path.join(dist,'sdk'),{recursive:true});
await writeFile(path.join(dist,'sdk','index.html'),spacePage('sdk','wand-sdk — MIT Developer SDK',
  'Zero-dependency MIT-licensed browser SDK: local-first text & image primitives, typed I/O pipelines, declarative manifests, and a null-origin CSP sandbox.',
  'The exact local-first engine powering WandTools, packaged as a zero-dependency <strong>MIT-licensed</strong> library. Embed primitives, typed pipelines, and a null-origin JS sandbox in any web app.',
  'sdkApp'));

await writeFile(path.join(dist,'404.html'),simplePage('404','Page not found',`<p>That page doesn't exist — but the tool you want probably does. <a href="/#tools">Browse the Workbench</a> or press <kbd>Ctrl K</kbd> to search all ${TOOLS.length} tools.</p>`));

// Chrome-free embeddable micro-app host (/embed/#tool=... or #r=...)
await mkdir(path.join(dist,'embed'),{recursive:true});
await writeFile(path.join(dist,'embed','index.html'), head({
  title:'WandTools Embeddable Micro-App',
  desc:'Zero-upload local browser micro-app powered by WandTools.',
  url:`${SITE}/embed/`,
  noindex:true,
}) + `<body data-page="embed" class="embed-body">
<main class="embed-main" id="embedApp"></main>
<script src="/assets/wand-sdk.js?v=${H.sdk}" defer></script>
<script src="/assets/app.js?v=${H.app}" defer></script>
</body>
</html>`);

// High-intent comparison landing pages (/alternatives/*/)
const ALT_PAGES = [
  ['tinypng', 'Offline TinyPNG Alternative — Local PNG-8 Quantization, Zero Uploads',
   'Compress PNGs 50–75% locally in your browser with Median-Cut PNG-8 quantization, Before/After split slider, target KB limit & batch ZIP. No 5MB or 20-file cap.',
   `<p>Unlike server-based image compressors that require uploading photos over the network and enforce 5MB or 20-image limits, <a href="/tools/image-compressor/">WandTools Image Compressor</a> runs true <strong>Median-Cut PNG-8 color quantization + Floyd-Steinberg dithering</strong> entirely inside your browser.</p>
   <table class="kv">
     <tr><td><strong>Privacy &amp; Uploads</strong></td><td><strong>WandTools:</strong> 0 bytes uploaded (100% local) · <strong>TinyPNG:</strong> Uploads image to remote servers</td></tr>
     <tr><td><strong>File Limits</strong></td><td><strong>WandTools:</strong> Unlimited files &amp; sizes · <strong>TinyPNG:</strong> 20 images / 5 MB free tier cap</td></tr>
     <tr><td><strong>PNG-8 Lossy + Alpha</strong></td><td><strong>WandTools:</strong> Built-in PLTE + tRNS quantization · <strong>TinyPNG:</strong> Yes (server-side)</td></tr>
     <tr><td><strong>Visual Compare &amp; Target KB</strong></td><td><strong>WandTools:</strong> Split-screen slider + auto-fit max KB + batch ZIP · <strong>TinyPNG:</strong> Basic list</td></tr>
     <tr><td><strong>Offline PWA</strong></td><td><strong>WandTools:</strong> Works with Wi-Fi off · <strong>TinyPNG:</strong> Requires internet</td></tr>
   </table>
   <div class="btns"><a class="btn primary" href="/tools/image-compressor/">▣ Open Local PNG-8 Compressor</a><a class="btn" href="/tools/image-format-converter/">PNG / WebP / AVIF Batch Converter</a><a class="btn" href="/tools/exif-stripper/">Lossless EXIF Stripper</a></div>`],
  ['cyberchef', 'Modern CyberChef Alternative — Composable Pipelines, Null-Origin Sandbox & MIT SDK',
   'Chain text, JSON, YAML, AES-GCM, Gzip, X.509 & image primitives, write sandboxed JS with declarative UI controls, or export standalone offline HTML micro-apps.',
   `<p>CyberChef is legendary for DFIR and binary ops, while <a href="/tools/pipeline-builder/">WandTools</a> brings a modern developer workbench combining <strong>text + image cross-modal pipelines</strong>, a <strong>null-origin CSP JS sandbox</strong>, host-rendered UI controls, and a tiny <strong>MIT SDK</strong>.</p>
   <table class="kv">
     <tr><td><strong>Custom Scripting</strong></td><td><strong>WandTools:</strong> Sandboxed JS + declarative UI controls · <strong>CyberChef:</strong> Built-in operations only</td></tr>
     <tr><td><strong>Cross-Modal Pipelines</strong></td><td><strong>WandTools:</strong> Text → QR Image, Image → Metadata JSON, AI Cutout · <strong>CyberChef:</strong> Byte/text focus</td></tr>
     <tr><td><strong>Portable Export</strong></td><td><strong>WandTools:</strong> 1-click ~20KB standalone offline HTML + iframe embed · <strong>CyberChef:</strong> URL recipe link</td></tr>
     <tr><td><strong>Learning Curve</strong></td><td><strong>WandTools:</strong> Interactive Trials &amp; JS Code Golf puzzles · <strong>CyberChef:</strong> Steep operation list</td></tr>
     <tr><td><strong>Embeddable SDK</strong></td><td><strong>WandTools:</strong> <code>npm install wand-sdk</code> (MIT, zero deps) · <strong>CyberChef:</strong> Heavy bundle</td></tr>
   </table>
   <div class="btns"><a class="btn primary" href="/tools/pipeline-builder/">🧱 Open Pipeline Builder</a><a class="btn" href="/tools/gzip-aes-codec/">AES-256-GCM &amp; Gzip</a><a class="btn" href="/tools/x509-decoder/">X.509 SSL Decoder</a></div>`],
  ['it-tools', 'Programmable IT-Tools Alternative — 48+ Composable Primitives & Offline Export',
   'Everything in a fast local-first developer toolbox, plus composable pipelines, null-origin sandboxed JS, standalone HTML export & MIT wand-sdk.',
   `<p>Static toolboxes like IT-Tools give you isolated single-purpose pages. <strong>WandTools</strong> gives you 48+ clean developer utilities <em>plus</em> the ability to snap them together into reusable pipelines, generate tools with AI safely, and export standalone offline apps.</p>
   <table class="kv">
     <tr><td><strong>Tool Chaining</strong></td><td><strong>WandTools:</strong> Composable pipelines + cross-modal typed I/O · <strong>IT-Tools:</strong> Independent tools only</td></tr>
     <tr><td><strong>Extensibility</strong></td><td><strong>WandTools:</strong> Sandboxed JS + declarative controls + Community · <strong>IT-Tools:</strong> Fork &amp; rebuild Vue app</td></tr>
     <tr><td><strong>Sharing &amp; Embedding</strong></td><td><strong>WandTools:</strong> Compressed <code>#tool=</code> links, standalone HTML &amp; <code>/embed/</code> · <strong>IT-Tools:</strong> URL route only</td></tr>
     <tr><td><strong>SDK &amp; Gamified Practice</strong></td><td><strong>WandTools:</strong> MIT <code>wand-sdk</code> on npm + Trials arena · <strong>IT-Tools:</strong> App only</td></tr>
   </table>
   <div class="btns"><a class="btn primary" href="/#tools">🧰 Browse All 48+ Tools</a><a class="btn" href="/community/">🌐 Explore Community Micro-Apps</a><a class="btn" href="/sdk/">📦 wand-sdk (MIT)</a></div>`],
];
for (const [slug, title, desc, body] of ALT_PAGES) {
  const dir = path.join(dist, 'alternatives', slug);
  await mkdir(dir, { recursive: true });
  await writeFile(path.join(dir, 'index.html'), head({ title: `${title} | WandTools`, desc, url: `${SITE}/alternatives/${slug}/` }) + `<body>
${header()}
<main class="tool-main"><nav class="crumbs" aria-label="Breadcrumb"><a href="/">Workbench</a> › <span>Alternatives</span> › <span>${esc(slug)}</span></nav><h1>${esc(title)}</h1><section class="tool-about">${body}</section></main>
${FOOTER}`);
}

for (const f of await readdir(path.join(root,'public','assets'))) {
  await copyFile(path.join(root,'public','assets',f), path.join(dist,'assets',f));
}
for (const f of await readdir(path.join(root,'public','icons'))) {
  await copyFile(path.join(root,'public','icons',f), path.join(dist,f));
}
// Sync MIT SDK into packages/wand-sdk for npm publishing
const pkgDir = path.join(root, 'packages', 'wand-sdk');
await mkdir(pkgDir, { recursive: true });
await copyFile(path.join(root, 'public', 'assets', 'wand-sdk.js'), path.join(pkgDir, 'wand-sdk.js'));
await copyFile(path.join(root, 'LICENSE-sdk'), path.join(pkgDir, 'LICENSE'));

// Generate offline-first PWA Service Worker
const swCache = `wandtools-v17-${TODAY}`;
const swUrls = ['/', '/trials/', '/community/', '/sdk/', '/embed/', '/tools/pipeline-builder/', `/assets/style.css?v=${H.css}`, `/assets/wand-sdk.js?v=${H.sdk}`, `/assets/app.js?v=${H.app}`, '/assets/wand-sdk.js', '/favicon.ico', '/favicon.svg', '/manifest.webmanifest'];
await writeFile(path.join(dist, 'sw.js'), `const CACHE = ${JSON.stringify(swCache)};
const CORE = ${JSON.stringify(swUrls)};
self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(CORE)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  if (url.origin !== self.location.origin) return;
  e.respondWith(
    fetch(e.request).then(res => {
      if (res && res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); }
      return res;
    }).catch(() => caches.match(e.request).then(hit => hit || caches.match('/')))
  );
});
`);

await writeFile(path.join(dist,'favicon.svg'),`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><defs><linearGradient id="bg" x1="0" y1="1" x2="1" y2="0"><stop offset="0%" stop-color="#141024"/><stop offset="100%" stop-color="#2e1d5e"/></linearGradient><radialGradient id="gl" cx="72%" cy="28%" r="36%"><stop offset="0%" stop-color="#f5c542" stop-opacity=".34"/><stop offset="100%" stop-color="#f5c542" stop-opacity="0"/></radialGradient><linearGradient id="wd" x1="22" y1="78" x2="64" y2="36" gradientUnits="userSpaceOnUse"><stop offset="0%" stop-color="#ffffff"/><stop offset="55%" stop-color="#fde68a"/><stop offset="100%" stop-color="#f5c542"/></linearGradient></defs><rect width="100" height="100" rx="22" fill="url(#bg)"/><rect width="100" height="100" rx="22" fill="url(#gl)"/><path d="M23 77 L64 36" stroke="url(#wd)" stroke-width="12" stroke-linecap="round"/><path d="M76 17 l2.6 5.4 5.4 2.6 -5.4 2.6 -2.6 5.4 -2.6 -5.4 -5.4 -2.6 5.4 -2.6z" fill="#f5c542"/><path d="M76 20 l1.5 3.5 3.5 1.5 -3.5 1.5 -1.5 3.5 -1.5 -3.5 -3.5 -1.5 3.5 -1.5z" fill="#f5f3ff"/><path d="M68 16.5 l.9 1.9 1.9 .9 -1.9 .9 -.9 1.9 -.9 -1.9 -1.9 -.9 1.9 -.9z" fill="#fde68a"/><path d="M81.5 30.5 l.9 1.9 1.9 .9 -1.9 .9 -.9 1.9 -.9 -1.9 -1.9 -.9 1.9 -.9z" fill="#fde68a"/></svg>`);
await writeFile(path.join(dist,'manifest.webmanifest'),JSON.stringify({name:'WandTools',short_name:'WandTools',start_url:'/',display:'standalone',background_color:'#14101f',theme_color:'#14101f',icons:[{src:'/favicon.svg',sizes:'any',type:'image/svg+xml'},{src:'/icon-192.png',sizes:'192x192',type:'image/png'},{src:'/icon-512.png',sizes:'512x512',type:'image/png'}]},null,2));
await writeFile(path.join(dist,'robots.txt'),`User-agent: *\nAllow: /\n\nSitemap: ${SITE}/sitemap.xml\n`);
await writeFile(path.join(dist,'_headers'),`/*
  X-Content-Type-Options: nosniff
  Referrer-Policy: no-referrer
  X-Frame-Options: SAMEORIGIN
  Permissions-Policy: camera=(), microphone=(), geolocation=()

/sw.js
  Cache-Control: no-cache, no-store, must-revalidate

/embed/*
  ! X-Frame-Options
  Content-Security-Policy: frame-ancestors *

/assets/*
  Cache-Control: public, max-age=86400, stale-while-revalidate=604800
`);
const urls = ['/',...TOOLS.map(t=>`/tools/${t.slug}/`),'/collections/hk/','/alternatives/tinypng/','/alternatives/cyberchef/','/alternatives/it-tools/','/trials/','/community/','/sdk/','/about/','/privacy/'];
await writeFile(path.join(dist,'sitemap.xml'),`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map(u=>`  <url><loc>${SITE}${u}</loc><lastmod>${TODAY}</lastmod></url>`).join('\n')}\n</urlset>\n`);
console.log(`Built ${TOOLS.length} tools (${GLOBAL_TOOLS.length} global + ${HK_TOOLS.length} regional), ${urls.length} sitemap URLs -> dist/`);
