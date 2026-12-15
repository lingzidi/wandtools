/*!
 * wand-sdk v0.1.0 — core components for wandtools.com
 * Copyright (c) 2026 wandtools.com contributors
 * Licensed under the MIT License. See LICENSE-sdk.
 *
 * Usage (browser):
 *   <script src="https://wandtools.com/assets/wand-sdk.js"></script>
 *   const out = await wand.pipeline.runText(
 *     [{id:'trim'},{id:'dedupe'},{id:'sort-az'}], messyText);
 *   const slug = wand.blocks.text['slug-lines'].fn('Hello World');
 *
 * Everything runs locally. No network calls are made by the SDK itself,
 * except the optional AI portrait block, which lazy-loads its model
 * from a CDN on first use (the image itself is never uploaded).
 */
(function (global) {
'use strict';
const esc=s=>String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
const b64enc=s=>btoa(String.fromCharCode(...new TextEncoder().encode(s)));
const b64dec=s=>new TextDecoder().decode(Uint8Array.from(atob(s.replace(/\s/g,'')),c=>c.charCodeAt(0)));

const TEXT_BLOCKS={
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
  'html-escape':{name:'HTML escape',fn:t=>esc(t)},
  'rot13':{name:'ROT13',fn:t=>t.replace(/[a-zA-Z]/g,c=>{const b=c<='Z'?65:97;return String.fromCharCode((c.charCodeAt(0)-b+13)%26+b);})},
  'reverse-text':{name:'Reverse text',fn:t=>[...t].reverse().join('')},
  'extract-emails':{name:'Extract emails',fn:t=>(t.match(/[\w.+-]+@[\w-]+\.[\w.]+/g)||[]).join('\n')},
  'extract-urls':{name:'Extract URLs',fn:t=>(t.match(/https?:\/\/[^\s"'<>]+/g)||[]).join('\n')},
  'extract-numbers':{name:'Extract numbers',fn:t=>(t.match(/-?\d[\d,]*(?:\.\d+)?/g)||[]).join('\n')},
  'find-replace':{name:'Find & replace',param:{label:'find → replace (use =>)',def:'foo => bar'},fn:(t,p)=>{
    const i=p.indexOf('=>');if(i<0)throw new Error('Use format: find => replace');
    return t.split(p.slice(0,i).trim()).join(p.slice(i+2).trim());}},
  'prefix-suffix':{name:'Wrap each line',param:{label:'prefix|suffix',def:'- |'},fn:(t,p)=>{
    const[pre='',suf='']=p.split('|');return t.split('\n').map(l=>pre+l+suf).join('\n');}},
  'sha256':{name:'SHA-256 hash',async:true,fn:async t=>{
    const buf=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(t));
    return[...new Uint8Array(buf)].map(b=>b.toString(16).padStart(2,'0')).join('');}},
  'word-count':{name:'Word count summary',fn:t=>{
    const words=(t.match(/[\p{L}\p{N}]+/gu)||[]).length;
    return `Words: ${words}\nCharacters: ${t.length}\nLines: ${t.split('\n').length}`;}},
};
const IMG_BLOCKS={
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
  'bg-remove-ai':{name:'AI portrait background removal 人像去背',async:true,fn:async c=>{
    if(!window.SelfieSegmentation){
      const bases=['https://cdn.jsdelivr.net/npm/@mediapipe/selfie_segmentation@0.1.1675465747',
                   'https://unpkg.com/@mediapipe/selfie_segmentation@0.1.1675465747'];
      let loaded=false;
      for(const base of bases){
        try{await new Promise((res,rej)=>{const s=document.createElement('script');
          s.src=base+'/selfie_segmentation.js';s.onload=res;s.onerror=rej;document.head.append(s);});
          window.__segBase=base;loaded=true;break;}catch{}
      }
      if(!loaded)throw new Error('AI model failed to load — solid-background block still works offline');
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
};
function filterBlock(c,f){
  const o=document.createElement('canvas');o.width=c.width;o.height=c.height;
  const x=o.getContext('2d');x.filter=f;x.drawImage(c,0,0);return o;
}

async function runText(chain, input) {
  let t = String(input);
  for (const step of chain) {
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
/* Manifest: the standard description of a publishable micro-tool.
   { manifestVersion:1, name, author, description, tags:[],
     inputType:'text'|'image', outputType:'text'|'image',
     blocks:[{id, param}] }                                        */
function validateManifest(m) {
  const errors = [];
  if (!m || typeof m !== 'object') return ['manifest must be an object'];
  if (m.manifestVersion !== 1) errors.push('manifestVersion must be 1');
  if (!m.name || typeof m.name !== 'string') errors.push('name is required');
  if (!['text','image'].includes(m.inputType)) errors.push('inputType must be text or image');
  if (!['text','image'].includes(m.outputType)) errors.push('outputType must be text or image');
  if (!Array.isArray(m.blocks) || !m.blocks.length) errors.push('blocks must be a non-empty array');
  else {
    const registry = m.inputType === 'image' ? IMG_BLOCKS : TEXT_BLOCKS;
    for (const b of m.blocks) if (!registry[b.id]) errors.push('unknown block: ' + b.id);
  }
  return errors;
}
function encodeRecipe(recipe) {
  return b64enc(JSON.stringify(recipe)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
}
function decodeRecipe(encoded) {
  return JSON.parse(b64dec(encoded.replace(/-/g,'+').replace(/_/g,'/')));
}

/* Sandboxed custom code: runs user code in a Web Worker with network
   APIs removed. The code receives `input` (string) and must return
   a string (or a Promise of one). No DOM, no localStorage, no fetch. */
function runSandboxedCode(code, input, timeoutMs) {
  return new Promise((resolve, reject) => {
    const workerSrc = `
      self.fetch = undefined; self.XMLHttpRequest = undefined;
      self.WebSocket = undefined; self.importScripts = undefined;
      self.onmessage = async (e) => {
        try {
          const fn = new Function('input', '"use strict";' + e.data.code);
          const out = await fn(e.data.input);
          self.postMessage({ ok: true, out: String(out) });
        } catch (err) { self.postMessage({ ok: false, error: String(err && err.message || err) }); }
      };`;
    const url = URL.createObjectURL(new Blob([workerSrc], { type: 'text/javascript' }));
    const worker = new Worker(url);
    const timer = setTimeout(() => { worker.terminate(); URL.revokeObjectURL(url);
      reject(new Error('Code timed out after ' + (timeoutMs || 2000) + 'ms')); }, timeoutMs || 2000);
    worker.onmessage = (e) => { clearTimeout(timer); worker.terminate(); URL.revokeObjectURL(url);
      e.data.ok ? resolve(e.data.out) : reject(new Error(e.data.error)); };
    worker.onerror = (e) => { clearTimeout(timer); worker.terminate(); URL.revokeObjectURL(url);
      reject(new Error(e.message || 'Worker error')); };
    worker.postMessage({ code, input });
  });
}

const wand = {
  version: '0.1.0',
  blocks: { text: TEXT_BLOCKS, image: IMG_BLOCKS },
  pipeline: { runText, runImage },
  manifest: { validate: validateManifest, encodeRecipe, decodeRecipe },
  util: { b64enc, b64dec },
  sandbox: { runCode: runSandboxedCode },
};
global.wand = wand;
if (typeof module !== 'undefined' && module.exports) module.exports = wand;
})(typeof window !== 'undefined' ? window : globalThis);
