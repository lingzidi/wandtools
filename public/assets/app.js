'use strict';
const $=(s,r=document)=>r.querySelector(s), $$=(s,r=document)=>[...r.querySelectorAll(s)];
const esc=s=>String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
const TOOLS=window.__TOOLS__||[];
function toast(msg){const t=document.createElement('div');t.className='toast';t.textContent=msg;document.body.append(t);setTimeout(()=>t.remove(),1800);}
async function copyText(txt){try{await navigator.clipboard.writeText(txt);toast('Copied ✓');}catch{toast('Copy failed — select and copy manually');}}
function download(name,content,type='text/plain'){const a=document.createElement('a');a.href=URL.createObjectURL(content instanceof Blob?content:new Blob([content],{type}));a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),4000);}
const store={get(k,d){try{return JSON.parse(localStorage.getItem('wand:'+k))??d}catch{return d}},set(k,v){try{localStorage.setItem('wand:'+k,JSON.stringify(v))}catch{}}};

/* ---------- PWA offline status & Service Worker ---------- */
(function(){
  const badge=$('#offlineBadge');
  const paint=(swReady)=>{
    if(!badge)return;
    if(!navigator.onLine){badge.textContent='● Offline Mode';badge.className='badge badge-warn';badge.title='Running completely offline from local cache';}
    else if(swReady){badge.textContent='● Offline Ready';badge.className='badge badge-safe';badge.title='Cached locally — works with Wi-Fi off';}
    else{badge.textContent='● Local';badge.className='badge badge-safe';}
  };
  let swReady=false;
  window.addEventListener('online',()=>paint(swReady));
  window.addEventListener('offline',()=>paint(swReady));
  paint(false);
  if('serviceWorker' in navigator&&location.protocol!=='file:'){
    navigator.serviceWorker.register('/sw.js').then(()=>{swReady=true;paint(true);}).catch(()=>{});
  }
})();

/* ---------- theme toggle (auto follows OS, manual override persisted) ---------- */
(function(){const btn=$('#themeBtn');if(!btn)return;const mq=matchMedia('(prefers-color-scheme: light)');
const eff=()=>document.documentElement.dataset.theme||(mq.matches?'light':'dark');
const paint=()=>{const t=eff();btn.textContent=t==='light'?'☾':'☀';btn.title=t==='light'?'Switch to dark theme':'Switch to light theme';btn.setAttribute('aria-label',btn.title);const m=document.querySelector('meta[name="theme-color"]');if(m)m.content=t==='light'?'#f6f5fb':'#14101f';};
btn.addEventListener('click',()=>{const n=eff()==='light'?'dark':'light';document.documentElement.dataset.theme=n;try{localStorage.setItem('wand-theme',n)}catch{}paint();});
if(mq.addEventListener)mq.addEventListener('change',paint);paint();})();

let __sdkSourceCache=null;
async function exportStandaloneMicroApp(manifest){
  if(!__sdkSourceCache){
    const r=await fetch('/assets/wand-sdk.js');
    if(!r.ok)throw new Error('Could not load local wand-sdk.js');
    __sdkSourceCache=await r.text();
  }
  const html=window.wand.export.toStandaloneHtml(manifest,__sdkSourceCache);
  const fname=(manifest.name||'micro-app').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')||'wand-micro-app';
  download(fname+'-offline.html',html,'text/html;charset=utf-8');
  toast('Exported standalone offline HTML ⬇');
}
function buildEmbedSnippet(hashParam){
  return `<iframe src="${location.origin}/embed/${hashParam}" width="100%" height="460" style="border:1px solid #e3dff0;border-radius:14px" loading="lazy" title="WandTools Micro-App"></iframe>`;
}
const __extScriptPromises=new Map();
function loadExternalScript(urls,checkFn){
  if(checkFn&&checkFn())return Promise.resolve(checkFn());
  const key=urls[0];
  if(__extScriptPromises.has(key))return __extScriptPromises.get(key);
  const p=(async()=>{
    for(const src of urls){
      try{
        await new Promise((res,rej)=>{
          const s=document.createElement('script');
          s.src=src;s.onload=res;s.onerror=rej;
          document.head.append(s);
        });
        if(!checkFn||checkFn())return checkFn?checkFn():true;
      }catch{}
    }
    __extScriptPromises.delete(key);
    throw new Error('Failed to load local engine from CDN — check internet connection for first-time initialization.');
  })();
  __extScriptPromises.set(key,p);
  return p;
}

/* ---------- command palette ---------- */
(function(){
  const pal=$('#palette'),input=$('#paletteInput'),list=$('#paletteList');
  if(!pal)return;
  let sel=0,items=[];
  function render(q=''){
    const query=q.trim().toLowerCase();
    items=TOOLS.filter(t=>!query||(t.name+' '+t.tag+' '+t.kw+' '+t.cat).toLowerCase().includes(query)).slice(0,12);
    sel=0;
    list.innerHTML=items.map((t,i)=>`<li><a href="/tools/${t.slug}/" class="${i===sel?'sel':''}"><span>${esc(t.icon)}</span>${esc(t.name)}<small>${esc(t.cat)}</small></a></li>`).join('')||'<li><a>No match</a></li>';
  }
  function open(){pal.hidden=false;input.value='';render();input.focus();}
  function close(){pal.hidden=true;}
  $('#paletteBtn')?.addEventListener('click',open);
  pal.addEventListener('click',e=>{if(e.target===pal)close();});
  input.addEventListener('input',()=>render(input.value));
  document.addEventListener('keydown',e=>{
    if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'){e.preventDefault();pal.hidden?open():close();}
    if(pal.hidden)return;
    if(e.key==='Escape')close();
    if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();sel=Math.max(0,Math.min(items.length-1,sel+(e.key==='ArrowDown'?1:-1)));$$('#paletteList a').forEach((a,i)=>a.classList.toggle('sel',i===sel));}
    if(e.key==='Enter'&&items[sel])location.href='/tools/'+items[sel].slug+'/';
  });
})();

/* ---------- home page ---------- */
(function(){
  const grid=$('#toolGrid');if(!grid)return;
  const search=$('#homeSearch'),count=$('#toolCount'),none=$('#noResults');
  let cat='All';
  function apply(){
    const q=search.value.trim().toLowerCase();let shown=0;
    $$('.card',grid).forEach(c=>{
      const regionalHidden=!!c.dataset.regional&&!q&&cat==='All';
      const ok=!regionalHidden&&(cat==='All'||c.dataset.cat===cat)&&(!q||c.dataset.search.includes(q));
      c.hidden=!ok;if(ok)shown++;
    });
    count.textContent=shown;none.hidden=shown>0;
  }
  search.addEventListener('input',apply);
  $$('#catChips .chip').forEach(ch=>ch.addEventListener('click',()=>{
    $$('#catChips .chip').forEach(x=>x.classList.remove('on'));ch.classList.add('on');cat=ch.dataset.cat;apply();
  }));
  const card=t=>`<a class="card" href="/tools/${t.slug}/"><span class="card-icon">${esc(t.icon)}</span><span class="card-body"><strong>${esc(t.name)}</strong><small>${esc(t.tag)}</small></span><span class="card-cat">${esc(t.cat)}</span></a>`;
  const bySlug=s=>TOOLS.find(t=>t.slug===s);
  const recent=store.get('recent',[]).map(bySlug).filter(Boolean);
  if(recent.length){$('#recentWrap').hidden=false;$('#recentGrid').innerHTML=recent.map(card).join('');}
  const favs=store.get('favs',[]).map(bySlug).filter(Boolean);
  if(favs.length){$('#favWrap').hidden=false;$('#favGrid').innerHTML=favs.map(card).join('');}

  // Live 1-click homepage pipeline demo
  const demo=$('#homeDemo');
  if(demo&&window.wand){
    const DEMOS={
      clean:{
        label:'trim → remove-empty → dedupe → sort-az',
        sample:'  zeta\nalpha\n\n  beta \nalpha\nGamma',
        chain:[{id:'trim'},{id:'remove-empty'},{id:'dedupe'},{id:'sort-az'}],
      },
      emails:{
        label:'extract-emails → lower → dedupe → sort-az',
        sample:'Ping Alice@Example.com or bob@acme.dev; duplicate: alice@example.com, ops@wandtools.com!',
        chain:[{id:'extract-emails'},{id:'lower'},{id:'dedupe'},{id:'sort-az'}],
      },
      sandbox:{
        label:'custom-js (null-origin iframe + wand.run("sha256"))',
        sample:'  prod-api-key-example  ',
        chain:[{id:'custom-js',param:'const clean = await wand.run("trim", input);\nconst hash = await wand.run("sha256", clean);\nreturn `clean: ${clean}\\nsha256: ${hash}`;'}],
      },
    };
    let cur='clean',seq=0;
    const dIn=$('#demoIn'),dOut=$('#demoOut'),dSteps=$('#demoSteps'),dOpen=$('#demoOpenLink');
    const runDemo=async()=>{
      const my=++seq,cfg=DEMOS[cur];
      dSteps.textContent=cfg.label;
      try{
        const out=await window.wand.pipeline.runText(cfg.chain,dIn.value);
        if(my!==seq)return;
        dOut.textContent=out;
        const enc=await window.wand.manifest.encodeLink({mode:'text',chain:cfg.chain});
        if(my===seq)dOpen.href='/tools/pipeline-builder/#r='+enc;
      }catch(e){if(my===seq)dOut.textContent='Error: '+e.message;}
    };
    const pick=k=>{
      cur=k;
      $$('#demoPresets [data-demo]').forEach(b=>b.classList.toggle('primary',b.dataset.demo===k));
      dIn.value=DEMOS[k].sample;
      runDemo();
    };
    $$('#demoPresets [data-demo]').forEach(b=>b.addEventListener('click',()=>pick(b.dataset.demo)));
    dIn.addEventListener('input',runDemo);
    pick('clean');
  }
})();

/* ---------- tool page shell ---------- */
const slug=document.body.dataset.tool;
if(slug){
  const recent=[slug,...store.get('recent',[]).filter(s=>s!==slug)].slice(0,4);
  store.set('recent',recent);
  const favBtn=$('#favBtn');
  const paint=()=>{const on=store.get('favs',[]).includes(slug);favBtn.textContent=on?'★':'☆';favBtn.classList.toggle('on',on);};
  favBtn.addEventListener('click',()=>{
    let favs=store.get('favs',[]);
    favs=favs.includes(slug)?favs.filter(s=>s!==slug):[slug,...favs];
    store.set('favs',favs);paint();toast(favs.includes(slug)?'Added to favourites ★':'Removed from favourites');
  });
  paint();
}

/* ---------- shared builders ---------- */
const box=$('#toolBox');
function ioTool({inputLabel='Input',outputLabel='Output',placeholder='',sample='',buttons=[],run,mono=true}){
  box.innerHTML=`
  <label class="lbl" for="in">${inputLabel}</label>
  <textarea id="in" placeholder="${esc(placeholder)}" spellcheck="false">${esc(sample)}</textarea>
  <div class="btns">${buttons.map((b,i)=>`<button type="button" class="btn ${b.primary?'primary':''}" data-b="${i}">${b.label}</button>`).join('')}
  <button type="button" class="btn" id="copyBtn">Copy result</button>
  <button type="button" class="btn" id="clearBtn">Clear</button></div>
  <label class="lbl">${outputLabel}</label>
  <div class="out" id="out"></div><p class="err" id="err"></p>`;
  const inp=$('#in'),out=$('#out'),err=$('#err');
  const api={inp,out,err,set(v){out.textContent=v;err.textContent='';},fail(m){err.textContent=m;}};
  buttons.forEach((b,i)=>$(`[data-b="${i}"]`).addEventListener('click',()=>{try{b.fn(api)}catch(e){api.fail(e.message)}}));
  $('#copyBtn').addEventListener('click',()=>copyText(out.textContent));
  $('#clearBtn').addEventListener('click',()=>{inp.value='';out.textContent='';err.textContent='';inp.focus();});
  if(run){const go=()=>{try{run(api)}catch(e){api.fail(e.message)}};inp.addEventListener('input',go);go();}
  return api;
}
const b64enc=s=>btoa(String.fromCharCode(...new TextEncoder().encode(s)));
const b64dec=s=>new TextDecoder().decode(Uint8Array.from(atob(s.replace(/\s/g,'')),c=>c.charCodeAt(0)));

const IMPL={};

/* ---------- developer ---------- */
IMPL['json-formatter']=()=>{
  const api=ioTool({placeholder:'{"paste":"your JSON here"}',buttons:[
    {label:'Format',primary:true,fn:a=>a.set(JSON.stringify(JSON.parse(a.inp.value),null,2))},
    {label:'Minify',fn:a=>a.set(JSON.stringify(JSON.parse(a.inp.value)))},
    {label:'Sort keys',fn:a=>{const sort=v=>Array.isArray(v)?v.map(sort):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,sort(v[k])])):v;a.set(JSON.stringify(sort(JSON.parse(a.inp.value)),null,2));}},
    {label:'Validate',fn:a=>{JSON.parse(a.inp.value);a.set('✓ Valid JSON');}},
  ]});
  api.inp.addEventListener('input',()=>{if(!api.inp.value.trim()){api.out.textContent='';api.err.textContent='';return;}try{api.set(JSON.stringify(JSON.parse(api.inp.value),null,2));}catch(e){api.fail('Invalid JSON: '+e.message);}});
};
IMPL['base64']=()=>ioTool({placeholder:'Type or paste text…',buttons:[
  {label:'Encode →',primary:true,fn:a=>a.set(b64enc(a.inp.value))},
  {label:'← Decode',fn:a=>a.set(b64dec(a.inp.value))},
]});
IMPL['url-encoder']=()=>ioTool({placeholder:'https://example.com/?q=香港 美食',buttons:[
  {label:'Encode',primary:true,fn:a=>a.set(encodeURIComponent(a.inp.value))},
  {label:'Encode full URL',fn:a=>a.set(encodeURI(a.inp.value))},
  {label:'Decode',fn:a=>a.set(decodeURIComponent(a.inp.value.replace(/\+/g,' ')))},
]});
IMPL['jwt-decoder']=()=>ioTool({inputLabel:'JWT token',outputLabel:'Decoded',placeholder:'eyJhbGciOi…',run:a=>{
  const v=a.inp.value.trim();if(!v){a.out.textContent='';a.err.textContent='';return;}
  const parts=v.split('.');if(parts.length<2)throw new Error('A JWT has three dot-separated parts.');
  const dec=p=>JSON.parse(b64dec(p.replace(/-/g,'+').replace(/_/g,'/').padEnd(Math.ceil(p.length/4)*4,'=')));
  const head=dec(parts[0]),pay=dec(parts[1]);
  let extra='';
  if(pay.exp)extra+=`\nExpires: ${new Date(pay.exp*1000).toLocaleString()} (${pay.exp*1000>Date.now()?'still valid':'EXPIRED'})`;
  if(pay.iat)extra+=`\nIssued:  ${new Date(pay.iat*1000).toLocaleString()}`;
  a.set(`HEADER\n${JSON.stringify(head,null,2)}\n\nPAYLOAD\n${JSON.stringify(pay,null,2)}${extra}\n\nSignature is not verified — decoding only.`);
}});
IMPL['uuid-generator']=()=>{
  box.innerHTML=`<div class="row"><div class="narrow"><label class="lbl">How many</label><input type="number" id="n" value="5" min="1" max="1000"></div>
  <div class="checks"><label><input type="checkbox" id="upper"> UPPERCASE</label><label><input type="checkbox" id="braces"> {braces}</label></div></div>
  <div class="btns"><button class="btn primary" id="gen">Generate</button><button class="btn" id="cp">Copy all</button></div>
  <div class="out" id="out"></div>`;
  const gen=()=>{const n=Math.min(1000,Math.max(1,+$('#n').value||1));
    $('#out').textContent=Array.from({length:n},()=>{let u=crypto.randomUUID();if($('#upper').checked)u=u.toUpperCase();if($('#braces').checked)u='{'+u+'}';return u;}).join('\n');};
  $('#gen').addEventListener('click',gen);$('#cp').addEventListener('click',()=>copyText($('#out').textContent));gen();
};
IMPL['hash-generator']=()=>{
  box.innerHTML=`<label class="lbl">Text to hash</label><textarea id="in" placeholder="Type anything…"></textarea>
  <div class="btns">${['SHA-1','SHA-256','SHA-384','SHA-512'].map((h,i)=>`<button class="btn ${i===1?'primary':''}" data-h="${h}">${h}</button>`).join('')}
  <button class="btn" id="cp">Copy</button></div><div class="out" id="out"></div>`;
  const run=async algo=>{const buf=await crypto.subtle.digest(algo,new TextEncoder().encode($('#in').value));
    $('#out').textContent=algo+': '+[...new Uint8Array(buf)].map(b=>b.toString(16).padStart(2,'0')).join('');};
  $$('[data-h]').forEach(b=>b.addEventListener('click',()=>run(b.dataset.h)));
  $('#in').addEventListener('input',()=>run('SHA-256'));
  $('#cp').addEventListener('click',()=>copyText($('#out').textContent.replace(/^SHA-\d+: /,'')));
};
IMPL['regex-tester']=()=>{
  box.innerHTML=`<div class="row"><div style="flex:3"><label class="lbl">Pattern</label><input type="text" id="pat" value="\\b\\w+@\\w+\\.\\w+\\b" spellcheck="false"></div>
  <div class="narrow"><label class="lbl">Flags</label><input type="text" id="flags" value="gi" spellcheck="false"></div></div>
  <label class="lbl" style="margin-top:14px">Test text</label><textarea id="in">Contact alice@example.com or bob@test.org for details.</textarea>
  <p class="err" id="err"></p><label class="lbl">Matches</label><div class="out" id="out"></div>`;
  const run=()=>{const err=$('#err'),out=$('#out');err.textContent='';
    try{
      let flags=$('#flags').value;if(!flags.includes('g'))flags+='g';
      const re=new RegExp($('#pat').value,flags),text=$('#in').value;
      const ms=[...text.matchAll(re)];
      let html='',last=0;
      for(const m of ms){html+=esc(text.slice(last,m.index))+'<mark>'+esc(m[0])+'</mark>';last=m.index+m[0].length;if(m[0]==='')last++;}
      html+=esc(text.slice(last));
      out.innerHTML=`<strong>${ms.length} match${ms.length===1?'':'es'}</strong>\n\n`+html+(ms.some(m=>m.length>1)?'\n\nGroups:\n'+ms.map((m,i)=>`#${i+1}: ${m.slice(1).map(g=>JSON.stringify(g??null)).join(', ')}`).join('\n'):'');
    }catch(e){err.textContent='Invalid regex: '+e.message;out.textContent='';}};
  ['pat','flags','in'].forEach(id=>$('#'+id).addEventListener('input',run));run();
};
IMPL['timestamp-converter']=()=>{
  box.innerHTML=`<div class="row"><div><label class="lbl">Unix timestamp (s or ms)</label><input type="text" id="ts" inputmode="numeric"></div>
  <div><label class="lbl">Date & time</label><input type="datetime-local" id="dt" step="1"></div></div>
  <div class="btns"><button class="btn primary" id="now">Now</button><button class="btn" id="cp">Copy result</button></div>
  <div class="out" id="out"></div><p class="err" id="err"></p>`;
  const show=ms=>{const d=new Date(ms);
    $('#out').textContent=`Local:  ${d.toLocaleString()}\nUTC:    ${d.toUTCString()}\nISO:    ${d.toISOString()}\nSeconds: ${Math.floor(ms/1000)}\nMillis:  ${ms}`;$('#err').textContent='';};
  $('#ts').addEventListener('input',()=>{const v=$('#ts').value.trim();if(!v)return;
    const n=Number(v);if(!isFinite(n)){$('#err').textContent='Not a number.';return;}
    show(Math.abs(n)<1e12?n*1000:n);});
  $('#dt').addEventListener('input',()=>{const v=$('#dt').value;if(v)show(new Date(v).getTime());});
  $('#now').addEventListener('click',()=>{const n=Date.now();$('#ts').value=Math.floor(n/1000);show(n);});
  $('#cp').addEventListener('click',()=>copyText($('#out').textContent));
  $('#now').click();
};
IMPL['cron-parser']=()=>ioTool({inputLabel:'Cron expression (5 fields)',placeholder:'*/15 9-17 * * 1-5',sample:'*/15 9-17 * * 1-5',run:a=>{
  const f=a.inp.value.trim().split(/\s+/);if(f.length!==5)throw new Error('Expected 5 fields: minute hour day-of-month month day-of-week.');
  const names={min:'minute',hour:'hour',dom:'day of month',mon:'month',dow:'day of week'};
  const DOW=['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
  const MON=['','January','February','March','April','May','June','July','August','September','October','November','December'];
  const describe=(v,kind)=>{
    if(v==='*')return 'every '+names[kind];
    if(v.startsWith('*/'))return `every ${v.slice(2)} ${names[kind]}s`;
    const one=x=>kind==='dow'?DOW[+x%7]:kind==='mon'?MON[+x]:x;
    return v.split(',').map(p=>p.includes('-')?`${one(p.split('-')[0])} through ${one(p.split('-')[1])}`:one(p)).join(', ');
  };
  const match=(v,val)=>v==='*'||v.split(',').some(p=>{
    if(p.startsWith('*/'))return val%+p.slice(2)===0;
    if(p.includes('-')){const[x,y]=p.split('-').map(Number);return val>=x&&val<=y;}
    return +p===val;});
  const next=[];const d=new Date();d.setSeconds(0,0);d.setMinutes(d.getMinutes()+1);
  for(let i=0;i<527040&&next.length<5;i++){ 
    if(match(f[0],d.getMinutes())&&match(f[1],d.getHours())&&match(f[2],d.getDate())&&match(f[3],d.getMonth()+1)&&match(f[4],d.getDay()))next.push(new Date(d));
    d.setMinutes(d.getMinutes()+1);
  }
  a.set(`Minute: ${describe(f[0],'min')} · Hour: ${describe(f[1],'hour')} · Day of month: ${describe(f[2],'dom')} · Month: ${describe(f[3],'mon')} · Day of week: ${describe(f[4],'dow')}.\n\nNext runs:\n${next.map(x=>'• '+x.toLocaleString()).join('\n')||'(none in the next year)'}`);
}});
IMPL['slug-generator']=()=>ioTool({placeholder:'10 Best Cafés in Hong Kong — 2026 Guide!',run:a=>{
  a.set(a.inp.value.normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/&/g,' and ').replace(/[^a-z0-9\u4e00-\u9fff]+/g,'-').replace(/^-+|-+$/g,''));
}});
function parseCSV(text){
  const rows=[];let row=[],cur='',q=false;
  for(let i=0;i<text.length;i++){const c=text[i];
    if(q){if(c==='"'&&text[i+1]==='"'){cur+='"';i++;}else if(c==='"')q=false;else cur+=c;}
    else if(c==='"')q=true;
    else if(c===','){row.push(cur);cur='';}
    else if(c==='\n'){row.push(cur.replace(/\r$/,''));rows.push(row);row=[];cur='';}
    else cur+=c;}
  if(cur!==''||row.length){row.push(cur.replace(/\r$/,''));rows.push(row);}
  return rows.filter(r=>r.length>1||r[0]!=='');
}
IMPL['csv-json']=()=>ioTool({placeholder:'name,age,city\nAlice,30,Hong Kong',buttons:[
  {label:'CSV → JSON',primary:true,fn:a=>{const rows=parseCSV(a.inp.value);if(rows.length<2)throw new Error('Need a header row plus at least one data row.');
    const head=rows[0];a.set(JSON.stringify(rows.slice(1).map(r=>Object.fromEntries(head.map((h,i)=>[h,r[i]??'']))),null,2));}},
  {label:'JSON → CSV',fn:a=>{const data=JSON.parse(a.inp.value);if(!Array.isArray(data)||!data.length)throw new Error('Expected a non-empty JSON array of objects.');
    const head=[...new Set(data.flatMap(o=>Object.keys(o)))];
    const cell=v=>{const s=v==null?'':String(v);return /[",\n]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s;};
    a.set([head.join(','),...data.map(o=>head.map(h=>cell(o[h])).join(','))].join('\n'));}},
]});
IMPL['yaml-json']=()=>ioTool({
  sample:'service: wand-api\nreplicas: 3\nports:\n  - 8080\n  - 8443\nenv:\n  mode: local-first\n  uploads: false',
  buttons:[
    {label:'YAML → JSON',primary:true,fn:a=>a.set(JSON.stringify(window.wand.yaml.parse(a.inp.value),null,2))},
    {label:'JSON → YAML',fn:a=>a.set(window.wand.yaml.stringify(JSON.parse(a.inp.value)))},
  ]
});
IMPL['webhook-verifier']=()=>{
  box.innerHTML=`
  <div class="row">
    <div><label class="lbl">Signing secret (never leaves browser)</label><input type="text" id="whSec" value="whsec_test_secret_123" spellcheck="false"></div>
    <div class="narrow"><label class="lbl">Format preset</label><select id="whMode">
      <option value="raw">Raw HMAC-SHA256 (Hex)</option>
      <option value="github">GitHub (sha256=...)</option>
      <option value="stripe">Stripe (t=...,v1=...)</option>
    </select></div>
  </div>
  <label class="lbl" style="margin-top:12px">Raw Request Body (exact bytes)</label>
  <textarea id="whBody" spellcheck="false">{"id":"evt_123","type":"invoice.paid"}</textarea>
  <label class="lbl" style="margin-top:12px">Expected Signature Header (optional — leave blank to generate)</label>
  <input type="text" id="whSig" placeholder="sha256=... or t=1700000000,v1=... or hex digest" spellcheck="false">
  <div class="btns">
    <button class="btn primary" id="whRun">Compute &amp; Verify</button>
    <button class="btn" id="whCopy">Copy Signature</button>
  </div>
  <div class="out" id="whOut"></div>
  <p class="err" id="whErr"></p>`;
  let lastHex='';
  const constEq=(a,b)=>{if(a.length!==b.length)return false;let d=0;for(let i=0;i<a.length;i++)d|=a.charCodeAt(i)^b.charCodeAt(i);return d===0;};
  const go=async()=>{
    $('#whErr').textContent='';
    try{
      const sec=$('#whSec').value,body=$('#whBody').value,mode=$('#whMode').value,exp=$('#whSig').value.trim();
      let payload=body,expectedHex=exp;
      if(mode==='stripe'){
        const tm=exp.match(/(?:^|,)t=(\d+)/),vm=exp.match(/(?:^|,)v1=([a-f0-9]+)/i);
        const ts=tm?tm[1]:String(Math.floor(Date.now()/1000));
        payload=`${ts}.${body}`;
        expectedHex=vm?vm[1].toLowerCase():'';
      }else if(mode==='github'){
        expectedHex=exp.replace(/^sha256=/i,'').toLowerCase();
      }else{
        expectedHex=exp.toLowerCase();
      }
      const hex=await window.wand.blocks.text['hmac-sha256'].fn(payload,sec);
      lastHex=mode==='github'?'sha256='+hex:hex;
      let status='Computed locally via Web Crypto HMAC-SHA256.';
      if(expectedHex){
        const ok=constEq(hex,expectedHex);
        status=ok?'✓ SIGNATURE VALID (constant-time match)':'✕ SIGNATURE MISMATCH';
      }
      $('#whOut').innerHTML=`<strong class="${expectedHex?(constEq(hex,expectedHex)?'ok':'err'):''}">${esc(status)}</strong>\nComputed: ${esc(lastHex)}`;
    }catch(e){$('#whErr').textContent=e.message;}
  };
  $('#whRun').addEventListener('click',go);
  $('#whCopy').addEventListener('click',()=>copyText(lastHex));
  ['#whSec','#whBody','#whSig'].forEach(s=>$(s).addEventListener('input',go));
  $('#whMode').addEventListener('change',go);
  go();
};
IMPL['exif-stripper']=()=>{
  box.innerHTML=`
  <div class="drop" id="exDrop">Drop a photo (JPEG, PNG, WebP), or click to choose<br><small>Inspected &amp; stripped locally — your photo never leaves your device</small></div>
  <input type="file" id="exFile" accept="image/*" hidden>
  <div id="exMeta" style="margin-top:16px"></div>
  <div class="btns" id="exActions" hidden>
    <button class="btn primary" id="exStripBtn">🧹 Strip all EXIF &amp; download clean photo</button>
  </div>
  <p class="err" id="exErr"></p>`;
  const drop=$('#exDrop'),fileIn=$('#exFile');
  let curFile=null,curBuf=null;
  const load=async f=>{
    if(!f)return;curFile=f;$('#exErr').textContent='';
    curBuf=await f.arrayBuffer();
    const info=window.wand.exif.parseJpeg(curBuf);
    const entries=Object.entries(info.tags);
    const badge=info.hasGps?'<span class="badge badge-warn">⚠ GPS Location Metadata Detected</span>'
      :info.hasExif?'<span class="badge badge-sandbox">EXIF Metadata Found</span>'
      :'<span class="badge badge-safe">✓ No JPEG EXIF Tags Found</span>';
    $('#exMeta').innerHTML=`
      <div style="margin-bottom:10px">${badge} <span class="badge">${esc(f.name)} · ${(f.size/1024).toFixed(1)} KB</span></div>
      ${entries.length?`<table class="kv">${entries.map(([k,v])=>`<tr><td>${esc(k)}</td><td>${esc(v)}</td></tr>`).join('')}</table>`
        :'<p style="color:var(--muted)">No standard EXIF tags detected. You can still run Strip to remove any APP/XMP/comment segments.</p>'}`;
    $('#exActions').hidden=false;
  };
  drop.addEventListener('click',()=>fileIn.click());
  drop.addEventListener('dragover',e=>{e.preventDefault();drop.classList.add('over');});
  drop.addEventListener('dragleave',()=>drop.classList.remove('over'));
  drop.addEventListener('drop',e=>{e.preventDefault();drop.classList.remove('over');load(e.dataTransfer.files[0]);});
  fileIn.addEventListener('change',()=>load(fileIn.files[0]));
  $('#exStripBtn').addEventListener('click',async()=>{
    if(!curFile||!curBuf)return;
    try{
      const base=curFile.name.replace(/\.\w+$/,'');
      if(/jpe?g$/i.test(curFile.name)||curFile.type==='image/jpeg'){
        const {bytes,removedBytes}=window.wand.exif.stripJpeg(curBuf);
        download(base+'-clean.jpg',new Blob([bytes],{type:'image/jpeg'}));
        toast(`Stripped ${removedBytes} bytes losslessly ✓`);
      }else{
        const bmp=await createImageBitmap(curFile);
        const c=document.createElement('canvas');c.width=bmp.width;c.height=bmp.height;
        c.getContext('2d').drawImage(bmp,0,0);
        const mime=curFile.type==='image/webp'?'image/webp':'image/png';
        c.toBlob(b=>{download(base+'-clean.'+mime.split('/')[1],b);toast('Re-encoded cleanly without metadata ✓');},mime,0.94);
      }
    }catch(e){$('#exErr').textContent=e.message;}
  });
};
IMPL['qr-generator']=()=>{
  box.innerHTML=`
  <label class="lbl">Text, URL, or Wi-Fi string (max 2,953 UTF-8 bytes, 100% offline)</label>
  <textarea id="qrText" style="min-height:86px" spellcheck="false">https://wandtools.com</textarea>
  <div class="row" style="margin-top:12px">
    <div><label class="lbl">Size: <span id="qrSzVal">280</span>px</label><input type="range" id="qrSz" min="160" max="512" step="16" value="280"></div>
    <div class="narrow"><label class="lbl">Foreground</label><input type="color" id="qrFg" value="#14101f"></div>
    <div class="narrow"><label class="lbl">Background</label><input type="color" id="qrBg" value="#ffffff"></div>
  </div>
  <div class="btns">
    <button class="btn primary" id="qrDlPng">⬇ Download PNG</button>
    <button class="btn" id="qrDlSvg">⬇ Download SVG</button>
    <button class="btn" id="qrCopySvg">Copy SVG</button>
  </div>
  <p class="err" id="qrErr"></p>
  <div id="qrPreview" style="margin-top:14px;display:flex;justify-content:center;padding:18px;background:var(--well);border:1px solid var(--line);border-radius:14px"></div>`;
  let lastSvg='';
  const paint=()=>{
    $('#qrErr').textContent='';
    const txt=$('#qrText').value.trim(),sz=+$('#qrSz').value,fg=$('#qrFg').value,bg=$('#qrBg').value;
    $('#qrSzVal').textContent=sz;
    if(!txt){$('#qrPreview').innerHTML='<span style="color:var(--muted)">Type text above to generate QR code…</span>';return;}
    try{
      lastSvg=window.wand.qr.toSvg(txt,sz,fg,bg);
      $('#qrPreview').innerHTML=lastSvg;
    }catch(e){$('#qrErr').textContent=e.message;}
  };
  ['#qrText','#qrSz','#qrFg','#qrBg'].forEach(s=>$(s).addEventListener('input',paint));
  $('#qrDlSvg').addEventListener('click',()=>{if(lastSvg)download('wand-qr.svg',lastSvg,'image/svg+xml');});
  $('#qrCopySvg').addEventListener('click',()=>{if(lastSvg)copyText(lastSvg);});
  $('#qrDlPng').addEventListener('click',()=>{
    try{
      const c=window.wand.qr.toCanvas($('#qrText').value.trim(),+$('#qrSz').value,$('#qrFg').value,$('#qrBg').value);
      c.toBlob(b=>download('wand-qr.png',b),'image/png');
    }catch(e){$('#qrErr').textContent=e.message;}
  });
  paint();
};
IMPL['number-base']=()=>{
  box.innerHTML=`<div class="row"><div><label class="lbl">Number</label><input type="text" id="n" value="255" spellcheck="false"></div>
  <div class="narrow"><label class="lbl">Input base</label><select id="base"><option value="2">Binary (2)</option><option value="8">Octal (8)</option><option value="10" selected>Decimal (10)</option><option value="16">Hex (16)</option></select></div></div>
  <div class="out" id="out" style="margin-top:16px"></div><p class="err" id="err"></p>`;
  const run=()=>{const v=$('#n').value.trim().replace(/^0[xbo]/i,'');$('#err').textContent='';
    if(!v){$('#out').textContent='';return;}
    try{const base=BigInt($('#base').value);let n=0n;
      for(const ch of v.toLowerCase()){const d=BigInt(parseInt(ch,36));if(isNaN(Number(d))||d>=base)throw new Error(`"${ch}" is not valid in base ${base}.`);n=n*base+d;}
      $('#out').textContent=`Binary:  ${n.toString(2)}\nOctal:   ${n.toString(8)}\nDecimal: ${n.toString(10)}\nHex:     ${n.toString(16).toUpperCase()}`;
    }catch(e){$('#err').textContent=e.message;$('#out').textContent='';}};
  $('#n').addEventListener('input',run);$('#base').addEventListener('change',run);run();
};
IMPL['subnet-calculator']=()=>{
  box.innerHTML=`<div class="row"><div><label class="lbl">IP address / CIDR</label><input type="text" id="ip" value="192.168.1.10/24" spellcheck="false"></div></div>
  <div class="out" id="out" style="margin-top:16px"></div><p class="err" id="err"></p>`;
  const run=()=>{const m=$('#ip').value.trim().match(/^(\d+)\.(\d+)\.(\d+)\.(\d+)(?:\/(\d+))?$/);$('#err').textContent='';
    if(!m){$('#err').textContent='Enter like 192.168.1.10/24';$('#out').textContent='';return;}
    const oct=m.slice(1,5).map(Number),cidr=m[5]==null?24:+m[5];
    if(oct.some(o=>o>255)||cidr>32){$('#err').textContent='Octets must be 0–255 and CIDR 0–32.';return;}
    const ip=oct.reduce((a,o)=>a*256+o,0),mask=cidr===0?0:(0xFFFFFFFF<<(32-cidr))>>>0;
    const net=(ip&mask)>>>0,bcast=(net|(~mask>>>0))>>>0;
    const fmt=n=>[24,16,8,0].map(s=>(n>>>s)&255).join('.');
    const hosts=cidr>=31?Math.pow(2,32-cidr):Math.pow(2,32-cidr)-2;
    $('#out').textContent=`Network:   ${fmt(net)}/${cidr}\nBroadcast: ${fmt(bcast)}\nNetmask:   ${fmt(mask)}\nWildcard:  ${fmt(~mask>>>0)}\nFirst host: ${cidr>=31?fmt(net):fmt(net+1)}\nLast host:  ${cidr>=31?fmt(bcast):fmt(bcast-1)}\nUsable hosts: ${hosts.toLocaleString()}`;};
  $('#ip').addEventListener('input',run);run();
};

/* ---------- text ---------- */
IMPL['word-counter']=()=>{
  box.innerHTML=`<label class="lbl">Your text</label><textarea id="in" placeholder="Start typing or paste…" style="min-height:210px"></textarea>
  <div class="stats" id="stats"></div>`;
  const run=()=>{const t=$('#in').value;
    const words=(t.match(/[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu)||[]).length;
    const cjk=(t.match(/[\u4e00-\u9fff\u3400-\u4dbf]/g)||[]).length;
    const sentences=(t.match(/[^.!?。！？]+[.!?。！？]+/g)||[]).length;
    const paras=t.split(/\n\s*\n/).filter(p=>p.trim()).length;
    const mins=Math.max(words/200,cjk/400);
    const items=[[words+cjk,'Words + 字'],[t.length,'Characters'],[t.replace(/\s/g,'').length,'No spaces'],[sentences,'Sentences'],[paras,'Paragraphs'],[mins<1?'<1 min':Math.round(mins)+' min','Reading time']];
    $('#stats').innerHTML=items.map(([v,l])=>`<div class="stat"><b>${v}</b><span>${l}</span></div>`).join('');};
  $('#in').addEventListener('input',run);run();
};
IMPL['case-converter']=()=>{
  const words=s=>s.replace(/([a-z0-9])([A-Z])/g,'$1 $2').split(/[^A-Za-z0-9\u4e00-\u9fff]+/).filter(Boolean);
  const cap=w=>w.charAt(0).toUpperCase()+w.slice(1).toLowerCase();
  ioTool({placeholder:'the quick brown fox',buttons:[
    {label:'UPPERCASE',fn:a=>a.set(a.inp.value.toUpperCase())},
    {label:'lowercase',fn:a=>a.set(a.inp.value.toLowerCase())},
    {label:'Title Case',primary:true,fn:a=>a.set(words(a.inp.value).map(cap).join(' '))},
    {label:'Sentence case',fn:a=>a.set(a.inp.value.toLowerCase().replace(/(^\s*\w|[.!?]\s*\w)/g,c=>c.toUpperCase()))},
    {label:'camelCase',fn:a=>a.set(words(a.inp.value).map((w,i)=>i?cap(w):w.toLowerCase()).join(''))},
    {label:'PascalCase',fn:a=>a.set(words(a.inp.value).map(cap).join(''))},
    {label:'snake_case',fn:a=>a.set(words(a.inp.value).map(w=>w.toLowerCase()).join('_'))},
    {label:'kebab-case',fn:a=>a.set(words(a.inp.value).map(w=>w.toLowerCase()).join('-'))},
    {label:'aLtErNaTiNg',fn:a=>a.set([...a.inp.value].map((c,i)=>i%2?c.toUpperCase():c.toLowerCase()).join(''))},
  ]});
};
IMPL['diff-checker']=()=>{
  box.innerHTML=`<div class="row"><div><label class="lbl">Original</label><textarea id="a">line one
line two
line three</textarea></div>
  <div><label class="lbl">Changed</label><textarea id="b">line one
line 2
line three
line four</textarea></div></div>
  <div class="btns"><button class="btn primary" id="go">Compare</button></div>
  <div class="out" id="out"></div>`;
  const run=()=>{
    const A=$('#a').value.split('\n'),B=$('#b').value.split('\n');
    const dp=Array.from({length:A.length+1},()=>new Uint16Array(B.length+1));
    for(let i=A.length-1;i>=0;i--)for(let j=B.length-1;j>=0;j--)dp[i][j]=A[i]===B[j]?dp[i+1][j+1]+1:Math.max(dp[i+1][j],dp[i][j+1]);
    let i=0,j=0,html='',add=0,del=0;
    while(i<A.length&&j<B.length){
      if(A[i]===B[j]){html+='  '+esc(A[i])+'\n';i++;j++;}
      else if(dp[i+1][j]>=dp[i][j+1]){html+=`<span class="diff-del">- ${esc(A[i])}</span>\n`;i++;del++;}
      else{html+=`<span class="diff-add">+ ${esc(B[j])}</span>\n`;j++;add++;}
    }
    while(i<A.length){html+=`<span class="diff-del">- ${esc(A[i++])}</span>\n`;del++;}
    while(j<B.length){html+=`<span class="diff-add">+ ${esc(B[j++])}</span>\n`;add++;}
    $('#out').innerHTML=`<strong>+${add} added · −${del} removed</strong>\n\n`+html;
  };
  $('#go').addEventListener('click',run);['a','b'].forEach(id=>$('#'+id).addEventListener('input',run));run();
};
IMPL['lorem-ipsum']=()=>{
  box.innerHTML=`<div class="row"><div class="narrow"><label class="lbl">Amount</label><input type="number" id="n" value="3" min="1" max="100"></div>
  <div class="narrow"><label class="lbl">Unit</label><select id="unit"><option value="p">Paragraphs</option><option value="s">Sentences</option><option value="w">Words</option></select></div></div>
  <div class="btns"><button class="btn primary" id="gen">Generate</button><button class="btn" id="cp">Copy</button></div>
  <div class="out" id="out" style="font-family:inherit"></div>`;
  const W='lorem ipsum dolor sit amet consectetur adipiscing elit sed do eiusmod tempor incididunt ut labore et dolore magna aliqua enim ad minim veniam quis nostrud exercitation ullamco laboris nisi aliquip ex ea commodo consequat duis aute irure in reprehenderit voluptate velit esse cillum fugiat nulla pariatur'.split(' ');
  const rnd=n=>{const a=new Uint32Array(1);crypto.getRandomValues(a);return a[0]%n;};
  const sentence=()=>{const n=6+rnd(10);const w=Array.from({length:n},()=>W[rnd(W.length)]);w[0]=w[0][0].toUpperCase()+w[0].slice(1);return w.join(' ')+'.';};
  const para=()=>Array.from({length:4+rnd(4)},sentence).join(' ');
  const gen=()=>{const n=Math.min(100,Math.max(1,+$('#n').value||1)),u=$('#unit').value;
    $('#out').textContent=u==='p'?Array.from({length:n},para).join('\n\n'):u==='s'?Array.from({length:n},sentence).join(' '):Array.from({length:n},()=>W[rnd(W.length)]).join(' ');};
  $('#gen').addEventListener('click',gen);$('#cp').addEventListener('click',()=>copyText($('#out').textContent));gen();
};
IMPL['markdown-preview']=()=>{
  box.innerHTML=`<div class="row"><div><label class="lbl">Markdown</label><textarea id="in" style="min-height:260px"># Hello WandTools

Write **bold**, *italic* and \`code\`.

- Client-side
- Private
- Fast

&gt; Nothing is uploaded.

[wandtools.com](https://wandtools.com)</textarea></div>
  <div><label class="lbl">Preview</label><div class="md-preview" id="out"></div></div></div>
  <div class="btns"><button class="btn" id="cpHtml">Copy HTML</button><button class="btn" id="dl">Download .html</button></div>`;
  const inline=s=>esc(s)
    .replace(/`([^`]+)`/g,'<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g,'<strong>$1</strong>')
    .replace(/\*([^*]+)\*/g,'<em>$1</em>')
    .replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g,'<a href="$2" rel="noopener">$1</a>');
  const render=md=>{
    const lines=md.split('\n');let html='',inList=false;
    for(const line of lines){
      const h=line.match(/^(#{1,6})\s+(.*)/),li=line.match(/^\s*[-*]\s+(.*)/),bq=line.match(/^>\s?(.*)/);
      if(li){if(!inList){html+='<ul>';inList=true;}html+=`<li>${inline(li[1])}</li>`;continue;}
      if(inList){html+='</ul>';inList=false;}
      if(h)html+=`<h${h[1].length}>${inline(h[2])}</h${h[1].length}>`;
      else if(bq)html+=`<blockquote>${inline(bq[1])}</blockquote>`;
      else if(/^---+$/.test(line.trim()))html+='<hr>';
      else if(line.trim())html+=`<p>${inline(line)}</p>`;
    }
    if(inList)html+='</ul>';
    return html;
  };
  const run=()=>{$('#out').innerHTML=render($('#in').value);};
  $('#in').addEventListener('input',run);run();
  $('#cpHtml').addEventListener('click',()=>copyText($('#out').innerHTML));
  $('#dl').addEventListener('click',()=>download('document.html',`<!doctype html><meta charset="utf-8"><title>Document</title>${$('#out').innerHTML}`,'text/html'));
};
IMPL['text-sorter']=()=>ioTool({inputLabel:'One item per line',placeholder:'banana\napple\nbanana\ncherry',buttons:[
  {label:'Sort A–Z',primary:true,fn:a=>a.set(a.inp.value.split('\n').sort((x,y)=>x.localeCompare(y)).join('\n'))},
  {label:'Sort Z–A',fn:a=>a.set(a.inp.value.split('\n').sort((x,y)=>y.localeCompare(x)).join('\n'))},
  {label:'Remove duplicates',fn:a=>a.set([...new Set(a.inp.value.split('\n'))].join('\n'))},
  {label:'Remove empty lines',fn:a=>a.set(a.inp.value.split('\n').filter(l=>l.trim()).join('\n'))},
  {label:'Trim each line',fn:a=>a.set(a.inp.value.split('\n').map(l=>l.trim()).join('\n'))},
  {label:'Shuffle',fn:a=>{const l=a.inp.value.split('\n');for(let i=l.length-1;i>0;i--){const j=crypto.getRandomValues(new Uint32Array(1))[0]%(i+1);[l[i],l[j]]=[l[j],l[i]];}a.set(l.join('\n'));}},
  {label:'Reverse lines',fn:a=>a.set(a.inp.value.split('\n').reverse().join('\n'))},
]});

/* ---------- security / design ---------- */
IMPL['password-generator']=()=>{
  box.innerHTML=`<label class="lbl">Length: <span id="lenVal">16</span></label>
  <input type="range" id="len" min="6" max="64" value="16">
  <div class="checks">
  <label><input type="checkbox" id="lower" checked> abc</label>
  <label><input type="checkbox" id="upper" checked> ABC</label>
  <label><input type="checkbox" id="digits" checked> 123</label>
  <label><input type="checkbox" id="symbols" checked> !@#</label>
  <label><input type="checkbox" id="ambig"> Avoid ambiguous (0O1lI)</label></div>
  <div class="out" id="out" style="font-size:19px;text-align:center"></div>
  <p id="strength" style="text-align:center;color:var(--muted)"></p>
  <div class="btns" style="justify-content:center"><button class="btn primary" id="gen">Generate</button><button class="btn" id="cp">Copy</button></div>`;
  const gen=()=>{
    let pool=($('#lower').checked?'abcdefghijklmnopqrstuvwxyz':'')+($('#upper').checked?'ABCDEFGHIJKLMNOPQRSTUVWXYZ':'')+($('#digits').checked?'0123456789':'')+($('#symbols').checked?'!@#$%^&*()-_=+[]{};:,.<>?':'');
    if($('#ambig').checked)pool=pool.replace(/[0O1lI]/g,'');
    if(!pool){$('#out').textContent='Select at least one character set.';return;}
    const len=+$('#len').value,bytes=new Uint32Array(len);crypto.getRandomValues(bytes);
    const pw=[...bytes].map(b=>pool[b%pool.length]).join('');
    $('#out').textContent=pw;
    const bits=Math.round(len*Math.log2(pool.length));
    $('#strength').textContent=`~${bits} bits of entropy — ${bits<50?'weak':bits<80?'fair':bits<110?'strong':'very strong'}. Generated locally, never transmitted.`;
  };
  $('#len').addEventListener('input',e=>{$('#lenVal').textContent=e.target.value;gen();});
  $$('.checks input').forEach(c=>c.addEventListener('change',gen));
  $('#gen').addEventListener('click',gen);$('#cp').addEventListener('click',()=>copyText($('#out').textContent));gen();
};
function hexToRgb(h){h=h.replace('#','');if(h.length===3)h=[...h].map(c=>c+c).join('');const n=parseInt(h,16);return[(n>>16)&255,(n>>8)&255,n&255];}
function rgbToHex(r,g,b){return '#'+[r,g,b].map(v=>Math.round(Math.max(0,Math.min(255,v))).toString(16).padStart(2,'0')).join('').toUpperCase();}
function rgbToHsl(r,g,b){r/=255;g/=255;b/=255;const mx=Math.max(r,g,b),mn=Math.min(r,g,b);let h=0,s=0;const l=(mx+mn)/2;
  if(mx!==mn){const d=mx-mn;s=l>0.5?d/(2-mx-mn):d/(mx+mn);
    h=mx===r?(g-b)/d+(g<b?6:0):mx===g?(b-r)/d+2:(r-g)/d+4;h*=60;}
  return[Math.round(h),Math.round(s*100),Math.round(l*100)];}
function hslToRgb(h,s,l){s/=100;l/=100;const k=n=>(n+h/30)%12,a=s*Math.min(l,1-l);
  const f=n=>l-a*Math.max(-1,Math.min(k(n)-3,Math.min(9-k(n),1)));
  return[f(0)*255,f(8)*255,f(4)*255];}
IMPL['color-converter']=()=>{
  box.innerHTML=`<div class="row"><div class="narrow"><label class="lbl">Pick</label><input type="color" id="pick" value="#f5c542"></div>
  <div><label class="lbl">HEX</label><input type="text" id="hex" value="#F5C542" spellcheck="false"></div></div>
  <div class="out" id="out" style="margin-top:16px"></div>
  <label class="lbl" style="margin-top:18px">Harmonious palette (click to copy)</label>
  <div class="swatches" id="pal"></div>`;
  const render=hex=>{
    if(!/^#?[0-9a-fA-F]{3}([0-9a-fA-F]{3})?$/.test(hex.trim()))return;
    const[r,g,b]=hexToRgb(hex.trim()),[h,s,l]=rgbToHsl(r,g,b);
    $('#pick').value=rgbToHex(r,g,b);
    $('#out').textContent=`HEX: ${rgbToHex(r,g,b)}\nRGB: rgb(${r}, ${g}, ${b})\nHSL: hsl(${h}, ${s}%, ${l}%)\nCSS variable: --color: ${rgbToHex(r,g,b)};`;
    const variants=[['Base',h],['Complementary',h+180],['Analogous −30°',h-30],['Analogous +30°',h+30],['Triadic +120°',h+120],['Triadic +240°',h+240]];
    $('#pal').innerHTML=variants.map(([name,hh])=>{
      const c=rgbToHex(...hslToRgb(((hh%360)+360)%360,s,l));
      const dark=rgbToHsl(...hexToRgb(c))[2]<55;
      return `<div class="swatch" data-c="${c}" style="background:${c};color:${dark?'#fff':'#14101f'}">${name}<br>${c}</div>`;}).join('');
    $$('.swatch').forEach(sw=>sw.addEventListener('click',()=>copyText(sw.dataset.c)));
  };
  $('#pick').addEventListener('input',e=>{$('#hex').value=e.target.value.toUpperCase();render(e.target.value);});
  $('#hex').addEventListener('input',e=>render(e.target.value));
  render('#F5C542');
};
IMPL['gradient-generator']=()=>{
  box.innerHTML=`<div class="row">
  <div class="narrow"><label class="lbl">Color 1</label><input type="color" id="c1" value="#f5c542"></div>
  <div class="narrow"><label class="lbl">Color 2</label><input type="color" id="c2" value="#a78bfa"></div>
  <div class="narrow"><label class="lbl">Color 3 (optional)</label><input type="color" id="c3" value="#38bdf8"></div>
  <div><label class="lbl">Angle: <span id="angVal">135</span>°</label><input type="range" id="ang" min="0" max="360" value="135"></div></div>
  <div class="checks"><label><input type="checkbox" id="use3"> Use third color</label></div>
  <div id="prev" style="height:190px;border-radius:14px;border:1px solid var(--line)"></div>
  <div class="out" id="out" style="margin-top:14px"></div>
  <div class="btns"><button class="btn primary" id="cp">Copy CSS</button></div>`;
  const run=()=>{const cols=[$('#c1').value,$('#c2').value];if($('#use3').checked)cols.splice(1,0,$('#c3').value);
    const css=`background: linear-gradient(${$('#ang').value}deg, ${cols.join(', ')});`;
    $('#angVal').textContent=$('#ang').value;$('#prev').style.background=css.replace('background: ','').replace(';','');
    $('#out').textContent=css;};
  $$('#toolBox input').forEach(i=>i.addEventListener('input',run));run();
  $('#cp').addEventListener('click',()=>copyText($('#out').textContent));
};

/* ---------- image ---------- */
function fileDrop(onFile,accept='image/*'){
  box.innerHTML=`<div class="drop" id="drop" tabindex="0">Drop an image here, or click to choose<br><small>Processed locally — never uploaded</small></div>
  <input type="file" id="file" accept="${accept}" hidden><div id="stage"></div>`;
  const drop=$('#drop'),file=$('#file');
  drop.addEventListener('click',()=>file.click());
  drop.addEventListener('dragover',e=>{e.preventDefault();drop.classList.add('over');});
  drop.addEventListener('dragleave',()=>drop.classList.remove('over'));
  drop.addEventListener('drop',e=>{e.preventDefault();drop.classList.remove('over');if(e.dataTransfer.files[0])onFile(e.dataTransfer.files[0]);});
  file.addEventListener('change',()=>file.files[0]&&onFile(file.files[0]));
}
const fmtBytes=n=>n<1024?n+' B':n<1048576?(n/1024).toFixed(1)+' KB':(n/1048576).toFixed(2)+' MB';
IMPL['image-compressor']=()=>{
  box.innerHTML=`
  <div class="drop" id="icDrop">Drop one or multiple images (PNG, JPEG, WebP), or click to choose<br><small>Local TinyPNG engine: true PNG-8 color quantization, target KB mode, split compare &amp; batch ZIP</small></div>
  <input type="file" id="icFile" accept="image/*" multiple hidden>
  <div id="icStage" hidden>
    <div class="stats">
      <div class="stat"><b id="icOrig">—</b><span>Original</span></div>
      <div class="stat"><b id="icNew">—</b><span>Compressed</span></div>
      <div class="stat"><b id="icSaved">—</b><span>Saved</span></div>
      <div class="stat"><b id="icDims">—</b><span>Dimensions</span></div>
    </div>
    <div class="row">
      <div class="narrow"><label class="lbl">Format</label><select id="icFmt">
        <option value="png8">PNG-8 (TinyPNG Lossy)</option>
        <option value="image/webp">WebP</option>
        <option value="image/jpeg">JPEG</option>
        <option value="image/png">PNG-32 (Lossless)</option>
      </select></div>
      <div id="icColorsWrap" class="narrow"><label class="lbl">Palette: <span id="icColVal">128</span> colors</label><input type="range" id="icColors" min="16" max="256" step="16" value="128"></div>
      <div id="icQualWrap" class="narrow" hidden><label class="lbl">Quality: <span id="icQVal">80</span>%</label><input type="range" id="icQ" min="10" max="100" value="80"></div>
      <div class="narrow"><label class="lbl">Max width (px)</label><input type="number" id="icMw" min="16" value="1920"></div>
      <div class="narrow"><label class="lbl">Target max KB (opt)</label><input type="number" id="icTargetKb" min="5" placeholder="e.g. 200"></div>
    </div>
    <div class="checks" id="icDitherWrap"><label><input type="checkbox" id="icDither" checked> Floyd-Steinberg dithering (smoother gradients for PNG-8)</label></div>
    <div id="icSplitBox">
      <div class="split-wrap" id="icSplitWrap">
        <img id="icOrigImg" alt="Original image">
        <div class="split-after" id="icAfterLayer" style="clip-path:inset(0 0 0 50%)"><img id="icNewImg" alt="Compressed image"></div>
        <div class="split-line" id="icSplitLine" style="left:50%"></div>
        <span class="split-tag" style="left:10px">Original</span>
        <span class="split-tag" style="right:10px">Compressed</span>
      </div>
      <label class="lbl">Before / After split slider: <span id="icSplitPct">50</span>%</label>
      <input type="range" id="icSplitRange" min="0" max="100" value="50">
    </div>
    <div id="icBatchList" style="margin:12px 0"></div>
    <div class="btns">
      <button class="btn primary" id="icDl">⬇ Download compressed</button>
      <button class="btn primary" id="icZip" hidden>📦 Download all (.zip)</button>
    </div>
    <p class="err" id="icErr"></p>
  </div>`;

  let files=[],results=[],origUrl='',newUrl='',seq=0;
  const encodeOne=async(bmp,fmt,mw,q,colors,dither,targetKb)=>{
    const drawCanvas=wMax=>{
      const scale=Math.min(1,wMax/bmp.width);
      const c=document.createElement('canvas');
      c.width=Math.max(1,Math.round(bmp.width*scale));c.height=Math.max(1,Math.round(bmp.height*scale));
      const ctx=c.getContext('2d');
      if(fmt==='image/jpeg'){ctx.fillStyle='#fff';ctx.fillRect(0,0,c.width,c.height);}
      ctx.drawImage(bmp,0,0,c.width,c.height);
      return c;
    };
    const encodeWith=async(c,qual,pal)=>fmt==='png8'
      ?window.wand.png.quantizeCanvas(c,{maxColors:pal,dither})
      :new Promise(res=>c.toBlob(res,fmt,qual/100));

    let curW=Math.min(bmp.width,Math.max(16,mw||bmp.width));
    let c=drawCanvas(curW);
    let blob=await encodeWith(c,q,colors);
    if(targetKb&&targetKb>0){
      const limit=targetKb*1024;
      if(blob.size>limit){
        if(fmt==='png8'){
          for(const pal of [128,64,32,16]){
            if(pal>=colors)continue;
            const b=await encodeWith(c,q,pal);blob=b;if(b.size<=limit)break;
          }
        }else if(fmt==='image/jpeg'||fmt==='image/webp'){
          let lo=10,hi=q,best=blob;
          for(let it=0;it<6;it++){
            const mid=Math.round((lo+hi)/2);
            const b=await encodeWith(c,mid,colors);
            if(b.size<=limit){best=b;lo=mid+1;}else{hi=mid-1;}
          }
          blob=best;
        }
        // If still larger, step down dimensions gently
        let tries=0;
        while(blob.size>limit&&curW>128&&tries++<4){
          curW=Math.max(128,Math.round(curW*0.75));
          c=drawCanvas(curW);
          blob=await encodeWith(c,fmt==='png8'?q:Math.min(q,72),Math.min(colors,64));
        }
      }
    }
    return {blob,w:c.width,h:c.height};
  };

  const syncControls=()=>{
    const f=$('#icFmt').value;
    $('#icColorsWrap').hidden=f!=='png8';
    $('#icDitherWrap').hidden=f!=='png8';
    $('#icQualWrap').hidden=f==='png8'||f==='image/png';
  };
  const render=async()=>{
    if(!files.length)return;
    const my=++seq;syncControls();
    $('#icErr').textContent='';$('#icNew').textContent='Working…';
    const fmt=$('#icFmt').value,mw=+$('#icMw').value||1920,q=+$('#icQ').value,colors=+$('#icColors').value;
    const dither=$('#icDither').checked,targetKb=+$('#icTargetKb').value||0;
    try{
      const out=[];let origTotal=0,newTotal=0;
      for(const f of files){
        const bmp=await createImageBitmap(f);
        const r=await encodeOne(bmp,fmt,mw,q,colors,dither,targetKb);
        if(my!==seq)return;
        origTotal+=f.size;newTotal+=r.blob.size;
        out.push({file:f,...r});
      }
      results=out;
      $('#icOrig').textContent=fmtBytes(origTotal);
      $('#icNew').textContent=fmtBytes(newTotal);
      const pct=Math.round((1-newTotal/origTotal)*100);
      $('#icSaved').textContent=(pct>=0?'-':'+')+Math.abs(pct)+'%';
      $('#icDims').textContent=out.length===1?`${out[0].w}×${out[0].h}`:`${out.length} files`;
      if(origUrl)URL.revokeObjectURL(origUrl);if(newUrl)URL.revokeObjectURL(newUrl);
      origUrl=URL.createObjectURL(out[0].file);newUrl=URL.createObjectURL(out[0].blob);
      $('#icOrigImg').src=origUrl;$('#icNewImg').src=newUrl;
      $('#icDl').hidden=out.length>1;$('#icZip').hidden=out.length<2;
      $('#icBatchList').innerHTML=out.length>1?`<table class="kv">${out.map(x=>`<tr><td>${esc(x.file.name)}</td><td>${fmtBytes(x.file.size)} → <strong>${fmtBytes(x.blob.size)}</strong> (${Math.round((1-x.blob.size/x.file.size)*100)}% saved)</td></tr>`).join('')}</table>`:'';
    }catch(e){if(my===seq)$('#icErr').textContent=e.message;}
  };

  const load=list=>{
    const arr=[...(list||[])].filter(f=>f.type.startsWith('image/'));
    if(!arr.length)return;
    files=arr;$('#icStage').hidden=false;
    if(arr.length===1&&/png$/i.test(arr[0].name))$('#icFmt').value='png8';
    createImageBitmap(arr[0]).then(b=>{$('#icMw').value=Math.min(b.width,1920);render();});
  };
  const drop=$('#icDrop'),fileIn=$('#icFile');
  drop.addEventListener('click',()=>fileIn.click());
  drop.addEventListener('dragover',e=>{e.preventDefault();drop.classList.add('over');});
  drop.addEventListener('dragleave',()=>drop.classList.remove('over'));
  drop.addEventListener('drop',e=>{e.preventDefault();drop.classList.remove('over');load(e.dataTransfer.files);});
  fileIn.addEventListener('change',()=>load(fileIn.files));
  $('#icSplitRange').addEventListener('input',e=>{
    const v=e.target.value;$('#icSplitPct').textContent=v;
    $('#icAfterLayer').style.clipPath=`inset(0 0 0 ${v}%)`;
    $('#icSplitLine').style.left=v+'%';
  });
  ['icFmt','icColors','icQ','icMw','icTargetKb','icDither'].forEach(id=>{
    $('#'+id).addEventListener(id==='icFmt'||id==='icDither'?'change':'input',()=>{
      $('#icColVal').textContent=$('#icColors').value;$('#icQVal').textContent=$('#icQ').value;render();
    });
  });
  const extOf=()=>($('#icFmt').value==='png8'||$('#icFmt').value==='image/png')?'png':$('#icFmt').value.split('/')[1].replace('jpeg','jpg');
  $('#icDl').addEventListener('click',()=>{if(results[0])download(results[0].file.name.replace(/\.\w+$/,'')+'-tiny.'+extOf(),results[0].blob);});
  $('#icZip').addEventListener('click',async()=>{
    if(!results.length)return;
    const ext=extOf();
    const entries=results.map((r,i)=>({name:`${r.file.name.replace(/\.\w+$/,'')}-tiny-${i+1}.${ext}`,blob:r.blob}));
    download('wandtools-compressed.zip',await makeZip(entries));
    toast(`Downloaded ${entries.length} compressed images 📦`);
  });
};

/* ---------- v0.4.0 Golden Top 8 Tools ---------- */
IMPL['json-to-types']=()=>{
  box.innerHTML=`
  <div class="row">
    <div><label class="lbl">Root Type / Schema Name</label><input type="text" id="jtName" value="ApiResponse"></div>
    <div class="narrow"><label class="lbl">Output Format</label><select id="jtMode">
      <option value="ts">TypeScript Interfaces</option>
      <option value="zod">Zod Schema + Inferred Type</option>
      <option value="jsonSchema">JSON Schema (Draft-07)</option>
    </select></div>
  </div>
  <label class="lbl" style="margin-top:12px">Sample JSON Payload</label>
  <textarea id="jtIn" spellcheck="false">{
  "id": 42,
  "active": true,
  "user": { "name": "Ada Lovelace", "email": "ada@wandtools.com" },
  "tags": ["local-first", "sandbox"]
}</textarea>
  <div class="btns">
    <button class="btn primary" id="jtCopy">Copy generated code</button>
  </div>
  <p class="err" id="jtErr"></p>
  <label class="lbl">Generated Output</label>
  <div class="out" id="jtOut"></div>`;
  const run=()=>{
    $('#jtErr').textContent='';
    try{
      const res=window.wand.codegen.fromJson(JSON.parse($('#jtIn').value),$('#jtName').value||'Root');
      $('#jtOut').textContent=res[$('#jtMode').value];
    }catch(e){$('#jtErr').textContent=e.message;}
  };
  ['jtIn','jtName','jtMode'].forEach(id=>$('#'+id).addEventListener(id==='jtMode'?'change':'input',run));
  $('#jtCopy').addEventListener('click',()=>copyText($('#jtOut').textContent));
  run();
};

IMPL['sql-formatter']=()=>ioTool({
  inputLabel:'SQL Query',
  outputLabel:'Formatted SQL',
  sample:"select u.id, u.email, count(o.id) as orders from users u left join orders o on o.user_id = u.id where u.active = true and o.total > 50 group by u.id, u.email order by orders desc limit 25;",
  buttons:[
    {label:'Format SQL',primary:true,fn:a=>a.set(window.wand.sql.format(a.inp.value))},
    {label:'Minify SQL',fn:a=>a.set(window.wand.sql.minify(a.inp.value))},
  ],
  run:a=>a.set(window.wand.sql.format(a.inp.value)),
});

IMPL['gzip-aes-codec']=()=>{
  box.innerHTML=`
  <div class="row">
    <div><label class="lbl">Passphrase (for AES-256-GCM PBKDF2)</label><input type="text" id="gaPass" value="wand-demo-passphrase" spellcheck="false"></div>
  </div>
  <label class="lbl" style="margin-top:12px">Input (plain text, Gzip Base64, or AES v1 token)</label>
  <textarea id="gaIn" spellcheck="false">{"secret":"runs-100-percent-locally","zeroUploads":true}</textarea>
  <div class="btns">
    <button class="btn primary" id="gaEnc">🔒 AES-256-GCM Encrypt</button>
    <button class="btn" id="gaDec">🔓 AES-256-GCM Decrypt</button>
    <button class="btn" id="gaZip">🗜 Gzip → Base64</button>
    <button class="btn" id="gaUnzip">📦 Base64 → Gunzip</button>
    <button class="btn" id="gaCopy">Copy output</button>
  </div>
  <p class="err" id="gaErr"></p>
  <label class="lbl">Output</label>
  <div class="out" id="gaOut"></div>`;
  const exec=async fn=>{
    $('#gaErr').textContent='';
    try{$('#gaOut').textContent=await fn();}catch(e){$('#gaErr').textContent=e.message;}
  };
  $('#gaEnc').addEventListener('click',()=>exec(()=>window.wand.crypto.encryptAesGcm($('#gaIn').value,$('#gaPass').value)));
  $('#gaDec').addEventListener('click',()=>exec(()=>window.wand.crypto.decryptAesGcm($('#gaIn').value,$('#gaPass').value)));
  $('#gaZip').addEventListener('click',()=>exec(()=>window.wand.crypto.gzipToBase64($('#gaIn').value)));
  $('#gaUnzip').addEventListener('click',()=>exec(()=>window.wand.crypto.gunzipFromBase64($('#gaIn').value)));
  $('#gaCopy').addEventListener('click',()=>copyText($('#gaOut').textContent));
};

IMPL['x509-decoder']=()=>{
  // Minimal self-contained valid ASN.1 DER X.509 v3 sample cert (wandtools.com)
  const makeSamplePem=()=>{
    const tlv=(tag,body)=>{const l=body.length;const lb=l<128?[l]:l<256?[0x81,l]:[0x82,(l>>8)&255,l&255];return new Uint8Array([tag,...lb,...body]);};
    const cat=(...arrs)=>{const out=new Uint8Array(arrs.reduce((a,b)=>a+b.length,0));let p=0;for(const a of arrs){out.set(a,p);p+=a.length;}return out;};
    const str=(tag,s)=>tlv(tag,new TextEncoder().encode(s));
    const oid=nums=>{const b=[nums[0]*40+nums[1]];for(let i=2;i<nums.length;i++){let v=nums[i],tmp=[v&127];while(v>>=7)tmp.unshift((v&127)|128);b.push(...tmp);}return tlv(0x06,new Uint8Array(b));};
    const dn=(cn,o)=>tlv(0x30,cat(tlv(0x31,tlv(0x30,cat(oid([2,5,4,3]),str(0x0c,cn)))),tlv(0x31,tlv(0x30,cat(oid([2,5,4,10]),str(0x0c,o))))));
    const sanExt=tlv(0x30,cat(oid([2,5,29,17]),tlv(0x04,tlv(0x30,cat(str(0x82,'wandtools.com'),str(0x82,'*.wandtools.com'))))));
    const tbs=tlv(0x30,cat(
      tlv(0xa0,tlv(0x02,new Uint8Array([2]))),
      tlv(0x02,new Uint8Array([0x04,0x2a,0x91,0xbe])),
      tlv(0x30,oid([1,2,840,113549,1,1,11])),
      dn('WandTools Local Demo CA','WandTools'),
      tlv(0x30,cat(str(0x17,'260101000000Z'),str(0x17,'280101000000Z'))),
      dn('wandtools.com','WandTools'),
      tlv(0x30,cat(tlv(0x30,oid([1,2,840,10045,2,1])),tlv(0x03,new Uint8Array([0,4,1,2,3])))),
      tlv(0xa3,tlv(0x30,sanExt))
    ));
    const cert=tlv(0x30,cat(tbs,tlv(0x30,oid([1,2,840,113549,1,1,11])),tlv(0x03,new Uint8Array([0,1,2,3]))));
    let b64='';for(let i=0;i<cert.length;i++)b64+=String.fromCharCode(cert[i]);
    const lines=btoa(b64).match(/.{1,64}/g).join('\n');
    return `-----BEGIN CERTIFICATE-----\n${lines}\n-----END CERTIFICATE-----`;
  };
  box.innerHTML=`
  <label class="lbl">PEM Certificate (parsed locally — never uploaded)</label>
  <textarea id="xIn" spellcheck="false" placeholder="-----BEGIN CERTIFICATE-----&#10;...&#10;-----END CERTIFICATE-----"></textarea>
  <div class="btns">
    <button class="btn primary" id="xParse">Decode Certificate</button>
    <button class="btn" id="xSample">Load Sample Cert</button>
    <button class="btn" id="xCopy">Copy JSON</button>
  </div>
  <p class="err" id="xErr"></p>
  <div id="xOut"></div>`;
  let lastJson='';
  const go=()=>{
    $('#xErr').textContent='';
    try{
      const info=window.wand.x509.parsePem($('#xIn').value);
      lastJson=JSON.stringify(info,null,2);
      const expired=info.status.startsWith('EXPIRED');
      $('#xOut').innerHTML=`
        <div style="margin-bottom:10px"><span class="badge ${expired?'badge-warn':'badge-safe'}">${esc(info.status)}</span> <span class="badge">${esc(info.version)} · ${esc(info.signatureAlgorithm)}</span></div>
        <table class="kv">
          <tr><td>Subject</td><td>${esc(info.subject)}</td></tr>
          <tr><td>Issuer</td><td>${esc(info.issuer)}</td></tr>
          <tr><td>Serial Number</td><td><code>${esc(info.serialNumber)}</code></td></tr>
          <tr><td>Valid From</td><td>${esc(info.notBefore)}</td></tr>
          <tr><td>Valid Until</td><td>${esc(info.notAfter)}</td></tr>
          <tr><td>Public Key</td><td>${esc(info.publicKeyAlgorithm)}</td></tr>
          <tr><td>SANs</td><td>${info.subjectAltNames.length?info.subjectAltNames.map(s=>`<code>${esc(s)}</code>`).join(' · '):'—'}</td></tr>
        </table>`;
    }catch(e){$('#xErr').textContent=e.message;$('#xOut').innerHTML='';}
  };
  $('#xParse').addEventListener('click',go);
  $('#xIn').addEventListener('input',go);
  $('#xSample').addEventListener('click',()=>{$('#xIn').value=makeSamplePem();go();});
  $('#xCopy').addEventListener('click',()=>copyText(lastJson));
  $('#xIn').value=makeSamplePem();go();
};

IMPL['code-screenshot']=()=>{
  const THEMES={
    violet:['#4c1d95','#1e1b4b','#db2777'],
    sunset:['#f97316','#ec4899','#6366f1'],
    ocean:['#0284c7','#0f766e','#1e1b4b'],
    emerald:['#059669','#0d9488','#0f172a'],
    gold:['#ca8a04','#9333ea','#14101f'],
    slate:['#334155','#0f172a','#020617'],
  };
  box.innerHTML=`
  <div class="row">
    <div><label class="lbl">Window title</label><input type="text" id="csTitle" value="sandbox.js"></div>
    <div class="narrow"><label class="lbl">Theme</label><select id="csTheme">
      <option value="violet">Neon Violet</option><option value="sunset">Sunset Glow</option>
      <option value="ocean">Deep Ocean</option><option value="emerald">Emerald Matrix</option>
      <option value="gold">Wand Gold</option><option value="slate">Minimal Slate</option>
    </select></div>
    <div class="narrow"><label class="lbl">Padding: <span id="csPadVal">48</span>px</label><input type="range" id="csPad" min="20" max="96" value="48"></div>
    <div class="narrow"><label class="lbl">Font: <span id="csFsVal">15</span>px</label><input type="range" id="csFs" min="12" max="22" value="15"></div>
  </div>
  <label class="lbl" style="margin-top:12px">Code snippet</label>
  <textarea id="csCode" class="code-editor" spellcheck="false">// Zero-upload local pipeline (wand-sdk MIT)
const clean = await wand.pipeline.runText(
  [{ id: "trim" }, { id: "dedupe" }, { id: "sort-az" }],
  messyInput
);
console.log("0 bytes uploaded:", clean);</textarea>
  <div class="btns">
    <button class="btn primary" id="csDl">⬇ Download 2× Retina PNG</button>
    <button class="btn" id="csCopyImg">📋 Copy PNG to clipboard</button>
  </div>
  <div style="margin-top:12px;overflow:auto"><canvas id="csCanvas" style="max-width:100%;border-radius:12px;border:1px solid var(--line)"></canvas></div>`;

  const tokenize=line=>{
    const out=[];let i=0;
    const rx=/\/\/.*$|"(?:\\.|[^"])*"|'(?:\\.|[^'])*'|`(?:\\.|[^`])*`|\b(?:const|let|var|async|await|return|function|if|else|for|of|import|export|from|new|try|catch|true|false|null|SELECT|FROM|WHERE)\b|\b\d+(?:\.\d+)?\b/g;
    let m;
    while((m=rx.exec(line))){
      if(m.index>i)out.push({t:line.slice(i,m.index),c:'#e2e8f0'});
      const tok=m[0];
      const col=tok.startsWith('//')?'#64748b':/^["'`]/.test(tok)?'#4ade80':/^\d/.test(tok)?'#f5c542':'#c084fc';
      out.push({t:tok,c:col});i=m.index+tok.length;
    }
    if(i<line.length)out.push({t:line.slice(i),c:'#e2e8f0'});
    return out;
  };
  const render=()=>{
    const code=$('#csCode').value.replace(/\t/g,'  '),title=$('#csTitle').value,pad=+$('#csPad').value,fs=+$('#csFs').value;
    $('#csPadVal').textContent=pad;$('#csFsVal').textContent=fs;
    const lines=code.split('\n'),lh=Math.round(fs*1.65),dpr=2;
    const cv=$('#csCanvas'),ctx=cv.getContext('2d');
    ctx.font=`500 ${fs}px ui-monospace,SFMono-Regular,Menlo,Consolas,monospace`;
    const maxLineW=Math.max(320,...lines.map(l=>ctx.measureText(l).width));
    const cardW=Math.ceil(maxLineW+56),cardH=46+lines.length*lh+24;
    const W=cardW+pad*2,H=cardH+pad*2;
    cv.width=W*dpr;cv.height=H*dpr;cv.style.width=W+'px';
    ctx.scale(dpr,dpr);
    const cols=THEMES[$('#csTheme').value]||THEMES.violet;
    const grad=ctx.createLinearGradient(0,0,W,H);
    grad.addColorStop(0,cols[0]);grad.addColorStop(0.55,cols[1]);grad.addColorStop(1,cols[2]);
    ctx.fillStyle=grad;ctx.fillRect(0,0,W,H);
    // macOS window card
    ctx.save();
    ctx.shadowColor='rgba(0,0,0,0.48)';ctx.shadowBlur=32;ctx.shadowOffsetY=14;
    ctx.fillStyle='rgba(15,12,26,0.92)';ctx.beginPath();ctx.roundRect(pad,pad,cardW,cardH,14);ctx.fill();
    ctx.restore();
    ctx.strokeStyle='rgba(255,255,255,0.14)';ctx.lineWidth=1;ctx.beginPath();ctx.roundRect(pad,pad,cardW,cardH,14);ctx.stroke();
    // traffic lights
    [['#ff5f56',0],['#ffbd2e',20],['#27c93f',40]].forEach(([c,dx])=>{
      ctx.fillStyle=c;ctx.beginPath();ctx.arc(pad+20+dx,pad+22,5.5,0,Math.PI*2);ctx.fill();
    });
    if(title){
      ctx.fillStyle='rgba(203,213,225,0.7)';ctx.font='600 13px system-ui,sans-serif';ctx.textAlign='center';
      ctx.fillText(title,pad+cardW/2,pad+26);ctx.textAlign='left';
    }
    ctx.font=`500 ${fs}px ui-monospace,SFMono-Regular,Menlo,Consolas,monospace`;
    lines.forEach((line,idx)=>{
      let x=pad+24,y=pad+58+idx*lh;
      for(const seg of tokenize(line)){ctx.fillStyle=seg.c;ctx.fillText(seg.t,x,y);x+=ctx.measureText(seg.t).width;}
    });
  };
  ['csCode','csTitle','csTheme','csPad','csFs'].forEach(id=>$('#'+id).addEventListener(id==='csTheme'?'change':'input',render));
  $('#csDl').addEventListener('click',()=>$('#csCanvas').toBlob(b=>download(($('#csTitle').value||'code')+'.png',b),'image/png'));
  $('#csCopyImg').addEventListener('click',()=>$('#csCanvas').toBlob(async b=>{
    try{await navigator.clipboard.write([new ClipboardItem({'image/png':b})]);toast('Copied PNG ✓');}
    catch{toast('Clipboard image copy not supported here — use Download PNG');}
  },'image/png'));
  render();
};

IMPL['contrast-tailwind']=()=>{
  const TW=[
    ['slate-50','#f8fafc'],['slate-200','#e2e8f0'],['slate-400','#94a3b8'],['slate-600','#475569'],['slate-800','#1e293b'],['slate-950','#020617'],
    ['red-400','#f87171'],['red-500','#ef4444'],['red-600','#dc2626'],['orange-500','#f97316'],['amber-400','#fbbf24'],['yellow-400','#facc15'],
    ['lime-500','#84cc16'],['green-400','#4ade80'],['green-500','#22c55e'],['emerald-500','#10b981'],['teal-500','#14b8a6'],['cyan-400','#22d3ee'],
    ['sky-500','#0ea5e9'],['blue-500','#3b82f6'],['blue-600','#2563eb'],['indigo-500','#6366f1'],['indigo-600','#4f46e5'],
    ['violet-400','#a78bfa'],['violet-500','#8b5cf6'],['purple-600','#9333ea'],['fuchsia-500','#d946ef'],['pink-500','#ec4899'],['rose-500','#f43f5e'],
  ];
  const hex2rgb=h=>{const c=h.replace('#','');const n=parseInt(c.length===3?c.split('').map(x=>x+x).join(''):c,16);return[(n>>16)&255,(n>>8)&255,n&255];};
  const lum=([r,g,b])=>{const f=v=>{v/=255;return v<=0.03928?v/12.92:Math.pow((v+0.055)/1.055,2.4);};return 0.2126*f(r)+0.7152*f(g)+0.0722*f(b);};
  box.innerHTML=`
  <div class="row">
    <div class="narrow"><label class="lbl">Foreground</label><div style="display:flex;gap:8px"><input type="color" id="ctFg" value="#f5c542"><input type="text" id="ctFgHex" value="#f5c542"></div></div>
    <div class="narrow"><label class="lbl">Background</label><div style="display:flex;gap:8px"><input type="color" id="ctBg" value="#14101f"><input type="text" id="ctBgHex" value="#14101f"></div></div>
    <div style="flex:0 0 auto"><button class="btn" id="ctSwap">⇄ Swap</button></div>
  </div>
  <div id="ctPreview" style="margin:16px 0;padding:22px;border-radius:14px;border:1px solid var(--line)">
    <strong style="font-size:24px;display:block">The quick brown fox jumps over the lazy dog.</strong>
    <p style="margin:8px 0 0;font-size:15px">Normal body text preview — check readability across WCAG 2.1 AA and AAA thresholds.</p>
  </div>
  <div class="stats" id="ctStats"></div>
  <label class="lbl">Nearest Tailwind CSS Colors (Foreground)</label>
  <div class="swatches" id="ctTw"></div>`;
  const render=()=>{
    const fg=$('#ctFgHex').value.trim(),bg=$('#ctBgHex').value.trim();
    if(!/^#[0-9a-f]{6}$/i.test(fg)||!/^#[0-9a-f]{6}$/i.test(bg))return;
    $('#ctFg').value=fg;$('#ctBg').value=bg;
    $('#ctPreview').style.color=fg;$('#ctPreview').style.background=bg;
    const l1=lum(hex2rgb(fg)),l2=lum(hex2rgb(bg));
    const ratio=(Math.max(l1,l2)+0.05)/(Math.min(l1,l2)+0.05);
    const badge=ok=>ok?'<span class="ok">PASS ✓</span>':'<span class="err">FAIL ✕</span>';
    $('#ctStats').innerHTML=`
      <div class="stat"><b>${ratio.toFixed(2)}:1</b><span>Contrast Ratio</span></div>
      <div class="stat"><b>${badge(ratio>=4.5)}</b><span>AA Normal (4.5)</span></div>
      <div class="stat"><b>${badge(ratio>=3)}</b><span>AA Large (3.0)</span></div>
      <div class="stat"><b>${badge(ratio>=7)}</b><span>AAA Normal (7.0)</span></div>`;
    const rgb=hex2rgb(fg);
    const nearest=TW.map(([name,hex])=>{const t=hex2rgb(hex);return{name,hex,d:Math.hypot(rgb[0]-t[0],rgb[1]-t[1],rgb[2]-t[2])};}).sort((a,b)=>a.d-b.d).slice(0,5);
    $('#ctTw').innerHTML=nearest.map(x=>`<div class="swatch" data-hex="${x.hex}" style="background:${x.hex};color:${lum(hex2rgb(x.hex))>0.38?'#111':'#fff'}">${x.name}<br>${x.hex}</div>`).join('');
    $$('#ctTw .swatch').forEach(s=>s.addEventListener('click',()=>copyText(s.dataset.hex)));
  };
  $('#ctFg').addEventListener('input',e=>{$('#ctFgHex').value=e.target.value;render();});
  $('#ctBg').addEventListener('input',e=>{$('#ctBgHex').value=e.target.value;render();});
  $('#ctFgHex').addEventListener('input',render);$('#ctBgHex').addEventListener('input',render);
  $('#ctSwap').addEventListener('click',()=>{const a=$('#ctFgHex').value;$('#ctFgHex').value=$('#ctBgHex').value;$('#ctBgHex').value=a;render();});
  render();
};

IMPL['invisible-chars']=()=>{
  const SAMPLE='const\u00A0apiKey = "sk_live_\u200B12345\uFEFF"; // \u202Ehidden bidi & ZWSP!';
  box.innerHTML=`
  <label class="lbl">Paste suspicious text or code</label>
  <textarea id="invIn" spellcheck="false"></textarea>
  <div class="btns">
    <button class="btn primary" id="invClean">🧹 Copy sanitized text</button>
    <button class="btn" id="invSample">Load sneaky sample</button>
  </div>
  <div id="invSummary" style="margin:10px 0"></div>
  <label class="lbl">Highlighted View</label>
  <div class="out" id="invView"></div>
  <div id="invTable" style="margin-top:12px"></div>`;
  const render=()=>{
    const txt=$('#invIn').value;
    const hits=window.wand.text.inspectInvisible(txt);
    $('#invSummary').innerHTML=hits.length
      ?`<span class="badge badge-warn">⚠ Found ${hits.length} invisible / special Unicode character${hits.length>1?'s':''}</span>`
      :`<span class="badge badge-safe">✓ Clean — 0 hidden zero-width or Bidi characters</span>`;
    let html='';let idx=0;
    const hitMap=new Map(hits.map(h=>[h.index,h]));
    for(const ch of txt){
      const h=hitMap.get(idx);
      html+=h?`<span class="inv-chip" title="${esc(h.name)}">${esc(h.codepoint)}</span>`:esc(ch);
      idx++;
    }
    $('#invView').innerHTML=html;
    $('#invTable').innerHTML=hits.length?`<table class="kv">${hits.map(h=>`<tr><td>Index ${h.index} · <code>${esc(h.codepoint)}</code></td><td>${esc(h.name)}</td></tr>`).join('')}</table>`:'';
  };
  $('#invIn').addEventListener('input',render);
  $('#invSample').addEventListener('click',()=>{$('#invIn').value=SAMPLE;render();});
  $('#invClean').addEventListener('click',()=>{
    const clean=window.wand.text.stripInvisible($('#invIn').value);
    $('#invIn').value=clean;render();copyText(clean);toast('Sanitized & copied ✓');
  });
  $('#invIn').value=SAMPLE;render();
};
IMPL['image-to-base64']=()=>{
  fileDrop(file=>{
    const reader=new FileReader();
    reader.onload=()=>{
      const uri=reader.result;
      $('#stage').innerHTML=`<img class="preview-img" src="${uri}" alt="Preview">
      <div class="stats"><div class="stat"><b>${fmtBytes(file.size)}</b><span>File size</span></div>
      <div class="stat"><b>${uri.length.toLocaleString()}</b><span>URI characters</span></div></div>
      <label class="lbl">Data URI</label><textarea id="uri" readonly>${esc(uri)}</textarea>
      <div class="btns"><button class="btn primary" id="cp">Copy data URI</button>
      <button class="btn" id="cpHtml">Copy &lt;img&gt; tag</button>
      <button class="btn" id="cpCss">Copy CSS background</button></div>`;
      $('#cp').addEventListener('click',()=>copyText(uri));
      $('#cpHtml').addEventListener('click',()=>copyText(`<img src="${uri}" alt="">`));
      $('#cpCss').addEventListener('click',()=>copyText(`background-image: url("${uri}");`));
    };
    reader.readAsDataURL(file);
  });
};
IMPL['favicon-generator']=()=>{
  box.innerHTML=`<div class="row"><div class="narrow"><label class="lbl">Letter / emoji</label><input type="text" id="glyph" value="✦" maxlength="4"></div>
  <div class="narrow"><label class="lbl">Background</label><input type="color" id="bg" value="#14101f"></div>
  <div class="narrow"><label class="lbl">Foreground</label><input type="color" id="fg" value="#f5c542"></div>
  <div><label class="lbl">Corner radius</label><input type="range" id="rad" min="0" max="50" value="22"></div></div>
  <div style="text-align:center;margin:18px 0"><canvas id="cv" width="192" height="192" style="border-radius:12px;border:1px solid var(--line)"></canvas></div>
  <div class="btns" style="justify-content:center" id="dls"></div>
  <p style="color:var(--muted);text-align:center">Add to your site: <code>&lt;link rel="icon" href="/favicon-32.png"&gt;</code></p>`;
  const draw=size=>{
    const c=document.createElement('canvas');c.width=c.height=size;const x=c.getContext('2d');
    const r=size*+$('#rad').value/100;
    x.fillStyle=$('#bg').value;x.beginPath();x.roundRect(0,0,size,size,r);x.fill();
    x.fillStyle=$('#fg').value;x.font=`700 ${size*0.58}px system-ui,sans-serif`;
    x.textAlign='center';x.textBaseline='middle';
    x.fillText($('#glyph').value||'✦',size/2,size/2+size*0.03);
    return c;
  };
  const render=()=>{const main=$('#cv');main.getContext('2d').drawImage(draw(192),0,0);};
  $$('#toolBox input').forEach(i=>i.addEventListener('input',render));render();
  $('#dls').innerHTML=[512,192,180,32,16].map(s=>`<button class="btn" data-s="${s}">PNG ${s}×${s}</button>`).join('');
  $$('#dls button').forEach(b=>b.addEventListener('click',()=>draw(+b.dataset.s).toBlob(bl=>download(`favicon-${b.dataset.s}.png`,bl),'image/png')));
};

/* ---------- calculators ---------- */
const UNITS={
 'Length':{m:1,km:1000,cm:.01,mm:.001,'in':.0254,ft:.3048,yd:.9144,mi:1609.344,'尺 (chi)':.30303,'寸 (cun)':.030303},
 'Weight':{kg:1,g:.001,mg:1e-6,lb:.453592,oz:.0283495,'斤 (catty)':.604789,'兩 (tael)':.037799,'噸 tonne':1000},
 'Area':{'m²':1,'km²':1e6,'cm²':1e-4,'ft²':.092903,'呎² sq ft':.092903,acre:4046.86,hectare:10000},
 'Volume':{L:1,mL:.001,'m³':1000,'US gal':3.78541,'UK gal':4.54609,cup:.236588,'fl oz':.0295735},
 'Speed':{'km/h':1,'m/s':3.6,mph:1.60934,knot:1.852},
 'Data':{B:1,KB:1024,MB:1024**2,GB:1024**3,TB:1024**4,bit:.125},
 'Time':{s:1,min:60,h:3600,day:86400,week:604800},
};
IMPL['unit-converter']=()=>{
  box.innerHTML=`<div class="row"><div class="narrow"><label class="lbl">Category</label><select id="cat">${[...Object.keys(UNITS),'Temperature'].map(c=>`<option>${c}</option>`).join('')}</select></div>
  <div><label class="lbl">Value</label><input type="number" id="val" value="1" step="any"></div>
  <div><label class="lbl">From</label><select id="from"></select></div>
  <div><label class="lbl">To</label><select id="to"></select></div></div>
  <div class="btns"><button class="btn" id="swap">⇄ Swap</button></div>
  <div class="out" id="out" style="font-size:19px;text-align:center"></div>`;
  const fill=()=>{const cat=$('#cat').value;
    const units=cat==='Temperature'?['°C','°F','K']:Object.keys(UNITS[cat]);
    $('#from').innerHTML=units.map(u=>`<option>${u}</option>`).join('');
    $('#to').innerHTML=units.map((u,i)=>`<option ${i===1?'selected':''}>${u}</option>`).join('');
    run();};
  const run=()=>{const cat=$('#cat').value,v=parseFloat($('#val').value),f=$('#from').value,t=$('#to').value;
    if(isNaN(v)){$('#out').textContent='';return;}
    let res;
    if(cat==='Temperature'){
      const c=f==='°C'?v:f==='°F'?(v-32)*5/9:v-273.15;
      res=t==='°C'?c:t==='°F'?c*9/5+32:c+273.15;
    }else res=v*UNITS[cat][f]/UNITS[cat][t];
    const fmt=n=>Math.abs(n)>=1e12||(Math.abs(n)<1e-6&&n!==0)?n.toExponential(6):parseFloat(n.toPrecision(10)).toLocaleString(undefined,{maximumFractionDigits:8});
    $('#out').textContent=`${fmt(v)} ${f} = ${fmt(res)} ${t}`;};
  $('#cat').addEventListener('change',fill);
  ['val','from','to'].forEach(id=>$('#'+id).addEventListener('input',run));
  $('#swap').addEventListener('click',()=>{[$('#from').value,$('#to').value]=[$('#to').value,$('#from').value];run();});
  fill();
};
IMPL['percentage-calculator']=()=>{
  box.innerHTML=`
  <label class="lbl">What is X% of Y?</label>
  <div class="row"><div><input type="number" id="a1" value="15" step="any"></div><div><input type="number" id="a2" value="200" step="any"></div>
  <div class="out" id="r1" style="text-align:center"></div></div>
  <label class="lbl" style="margin-top:20px">X is what percent of Y?</label>
  <div class="row"><div><input type="number" id="b1" value="30" step="any"></div><div><input type="number" id="b2" value="200" step="any"></div>
  <div class="out" id="r2" style="text-align:center"></div></div>
  <label class="lbl" style="margin-top:20px">Percentage change from X to Y</label>
  <div class="row"><div><input type="number" id="c1" value="80" step="any"></div><div><input type="number" id="c2" value="100" step="any"></div>
  <div class="out" id="r3" style="text-align:center"></div></div>
  <label class="lbl" style="margin-top:20px">Discount: price Y with X% off</label>
  <div class="row"><div><input type="number" id="d1" value="20" step="any"></div><div><input type="number" id="d2" value="500" step="any"></div>
  <div class="out" id="r4" style="text-align:center"></div></div>`;
  const v=id=>parseFloat($('#'+id).value);
  const run=()=>{
    $('#r1').textContent=isNaN(v('a1')*v('a2'))?'—':(v('a1')/100*v('a2')).toLocaleString(undefined,{maximumFractionDigits:6});
    $('#r2').textContent=v('b2')?(v('b1')/v('b2')*100).toFixed(4).replace(/\.?0+$/,'')+'%':'—';
    if(v('c1')){const ch=(v('c2')-v('c1'))/Math.abs(v('c1'))*100;$('#r3').textContent=(ch>=0?'+':'')+ch.toFixed(4).replace(/\.?0+$/,'')+'%';}
    $('#r4').textContent=isNaN(v('d1')*v('d2'))?'—':'Pay '+(v('d2')*(1-v('d1')/100)).toLocaleString(undefined,{maximumFractionDigits:2})+' (save '+(v('d2')*v('d1')/100).toLocaleString(undefined,{maximumFractionDigits:2})+')';
  };
  $$('#toolBox input').forEach(i=>i.addEventListener('input',run));run();
};
IMPL['bmi-calculator']=()=>{
  box.innerHTML=`<div class="row"><div><label class="lbl">Height (cm)</label><input type="number" id="h" value="170" min="50" max="260"></div>
  <div><label class="lbl">Weight (kg)</label><input type="number" id="w" value="65" min="20" max="400" step="0.1"></div></div>
  <div class="stats" id="stats"></div><p id="note" style="color:var(--muted)"></p>`;
  const run=()=>{const h=+$('#h').value/100,w=+$('#w').value;if(!h||!w)return;
    const bmi=w/(h*h);
    const cat=bmi<18.5?'Underweight':bmi<24?'Healthy range':bmi<28?'Overweight':'Obese';
    $('#stats').innerHTML=`<div class="stat"><b>${bmi.toFixed(1)}</b><span>BMI</span></div>
    <div class="stat"><b>${cat}</b><span>Category (HK)</span></div>
    <div class="stat"><b>${(18.5*h*h).toFixed(1)}–${(24*h*h).toFixed(1)} kg</b><span>Healthy weight</span></div>`;
    $('#note').textContent='Hong Kong / Asian cut-offs: underweight < 18.5, healthy 18.5–23.9, overweight 24–27.9, obese ≥ 28. BMI is a screening measure, not a diagnosis.';};
  ['h','w'].forEach(id=>$('#'+id).addEventListener('input',run));run();
};
IMPL['age-calculator']=()=>{
  box.innerHTML=`<div class="row"><div><label class="lbl">Date of birth</label><input type="date" id="dob" value="1990-06-15"></div>
  <div><label class="lbl">Age at date</label><input type="date" id="at"></div></div>
  <div class="stats" id="stats" style="margin-top:18px"></div><div class="out" id="out"></div>`;
  $('#at').value=new Date().toISOString().slice(0,10);
  const run=()=>{const dob=new Date($('#dob').value+'T00:00'),at=new Date($('#at').value+'T00:00');
    if(isNaN(dob)||isNaN(at)||at<dob){$('#out').textContent='Pick a birth date before the target date.';$('#stats').innerHTML='';return;}
    let y=at.getFullYear()-dob.getFullYear(),m=at.getMonth()-dob.getMonth(),d=at.getDate()-dob.getDate();
    if(d<0){m--;d+=new Date(at.getFullYear(),at.getMonth(),0).getDate();}
    if(m<0){y--;m+=12;}
    const days=Math.floor((at-dob)/86400000);
    let next=new Date(at.getFullYear(),dob.getMonth(),dob.getDate());
    if(next<=at)next=new Date(at.getFullYear()+1,dob.getMonth(),dob.getDate());
    const toNext=Math.ceil((next-at)/86400000);
    $('#stats').innerHTML=`<div class="stat"><b>${y}</b><span>Years</span></div><div class="stat"><b>${m}</b><span>Months</span></div>
    <div class="stat"><b>${d}</b><span>Days</span></div><div class="stat"><b>${days.toLocaleString()}</b><span>Total days</span></div>`;
    $('#out').textContent=`Exact age: ${y} years, ${m} months, ${d} days.\nBorn on a ${dob.toLocaleDateString(undefined,{weekday:'long'})}. Next birthday in ${toNext} day${toNext===1?'':'s'} (${next.toLocaleDateString()}).`;};
  ['dob','at'].forEach(id=>$('#'+id).addEventListener('input',run));run();
};
IMPL['date-difference']=()=>{
  box.innerHTML=`<div class="row"><div><label class="lbl">Start date</label><input type="date" id="a"></div>
  <div><label class="lbl">End date</label><input type="date" id="b"></div></div>
  <div class="checks"><label><input type="checkbox" id="incl"> Include end date</label></div>
  <div class="stats" id="stats"></div>`;
  const today=new Date();$('#a').value=today.toISOString().slice(0,10);
  $('#b').value=new Date(today.getTime()+30*86400000).toISOString().slice(0,10);
  const run=()=>{const a=new Date($('#a').value+'T00:00'),b=new Date($('#b').value+'T00:00');
    if(isNaN(a)||isNaN(b))return;
    let days=Math.round((b-a)/86400000);if($('#incl').checked)days+=days>=0?1:-1;
    let weekdays=0;const step=b>=a?1:-1;const cur=new Date(a);
    const total=Math.abs(Math.round((b-a)/86400000));
    for(let i=0;i<total;i++){cur.setDate(cur.getDate()+step);const wd=cur.getDay();if(wd&&wd!==6)weekdays++;}
    $('#stats').innerHTML=`<div class="stat"><b>${days.toLocaleString()}</b><span>Days</span></div>
    <div class="stat"><b>${(days/7).toFixed(1)}</b><span>Weeks</span></div>
    <div class="stat"><b>${weekdays.toLocaleString()}</b><span>Weekdays between</span></div>
    <div class="stat"><b>${(days*24).toLocaleString()}</b><span>Hours</span></div>`;};
  ['a','b','incl'].forEach(id=>$('#'+id).addEventListener('input',run));run();
};
IMPL['aspect-ratio']=()=>{
  box.innerHTML=`<div class="row"><div><label class="lbl">Original width</label><input type="number" id="ow" value="1920"></div>
  <div><label class="lbl">Original height</label><input type="number" id="oh" value="1080"></div>
  <div><label class="lbl">New width</label><input type="number" id="nw" value="1280"></div>
  <div><label class="lbl">New height</label><input type="number" id="nh"></div></div>
  <div class="out" id="out" style="margin-top:16px;text-align:center;font-size:18px"></div>`;
  const gcd=(a,b)=>b?gcd(b,a%b):a;
  const run=fromWidth=>{const ow=+$('#ow').value,oh=+$('#oh').value;if(!ow||!oh)return;
    if(fromWidth)$('#nh').value=Math.round(+$('#nw').value*oh/ow);
    else $('#nw').value=Math.round(+$('#nh').value*ow/oh);
    const g=gcd(Math.round(ow),Math.round(oh));
    $('#out').textContent=`Ratio ${ow/g}:${oh/g} (${(ow/oh).toFixed(4)}:1) → ${$('#nw').value} × ${$('#nh').value}`;};
  ['ow','oh','nw'].forEach(id=>$('#'+id).addEventListener('input',()=>run(true)));
  $('#nh').addEventListener('input',()=>run(false));run(true);
};

/* ---------- Hong Kong ---------- */
function hkidCheck(body){
  let s=body.toUpperCase().replace(/[^A-Z0-9]/g,'');
  if(s.length===7)s=' '+s;
  if(s.length!==8||!/^[ A-Z][A-Z]\d{6}$/.test(s))return null;
  let sum=0;
  for(let i=0;i<8;i++){const c=s[i];const v=c===' '?36:/[A-Z]/.test(c)?c.charCodeAt(0)-55:+c;sum+=v*(9-i);}
  const r=(11-(sum%11))%11;
  return r===10?'A':String(r);
}
IMPL['hkid-checker']=()=>{
  box.innerHTML=`<label class="lbl">HKID number 身份證號碼</label>
  <input type="text" id="in" placeholder="e.g. A123456(3) or AB123456" style="font-size:19px;text-transform:uppercase" autocomplete="off">
  <div class="out" id="out" style="margin-top:16px;font-size:17px"></div>
  <p style="color:var(--muted)">Checked locally in your browser — the number is never sent anywhere. This verifies the check digit maths only; it cannot confirm whether a card is genuine or issued.</p>`;
  const run=()=>{const raw=$('#in').value.trim().toUpperCase();const out=$('#out');
    if(!raw){out.textContent='Type an HKID to validate its check digit.';return;}
    const m=raw.match(/^([A-Z]{1,2}\d{6})\(?([0-9A])\)?$/);
    if(m){const expect=hkidCheck(m[1]);
      out.innerHTML=expect===m[2]?`<span class="ok">✓ Valid check digit</span> — ${esc(m[1])}(${esc(m[2])}) passes the checksum.`
        :`<span style="color:var(--red);font-weight:700">✗ Invalid</span> — for ${esc(m[1])} the check digit should be (${expect}), not (${esc(m[2])}).`;
      return;}
    const body=raw.match(/^([A-Z]{1,2}\d{6})$/);
    if(body){out.innerHTML=`Check digit for ${esc(body[1])} is <strong>(${hkidCheck(body[1])})</strong>.`;return;}
    out.textContent='Format: 1–2 letters + 6 digits, optionally with the check digit in brackets.';};
  $('#in').addEventListener('input',run);run();
};
IMPL['chinese-amount']=()=>{
  box.innerHTML=`<label class="lbl">Amount 金額 (HKD)</label>
  <input type="number" id="amt" value="12345.67" min="0" step="0.01" style="font-size:20px">
  <div class="out" id="out" style="margin-top:16px;font-size:22px;text-align:center;font-family:inherit"></div>
  <div class="btns" style="justify-content:center"><button class="btn primary" id="cp">Copy 大寫</button></div>`;
  const D='零壹貳參肆伍陸柒捌玖';
  const convert=n=>{
    if(n===0)return '零';
    const units=['','拾','佰','仟'],big=['','萬','億','兆'];
    const digits=String(n).split('').map(Number);
    let s='',zeroPending=false;
    digits.forEach((d,idx)=>{
      const pos=digits.length-1-idx,unit=units[pos%4],bigUnit=pos%4===0?big[pos/4]:'';
      if(d===0){zeroPending=true;const groupHas=digits.slice(Math.max(0,idx-3),idx+1).some(x=>x!==0);if(bigUnit&&groupHas&&s&&!s.endsWith(bigUnit))s+=bigUnit;return;}
      if(zeroPending&&s)s+='零';
      zeroPending=false;
      s+=D[d]+unit+bigUnit;
    });
    return s;
  };
  const run=()=>{const v=parseFloat($('#amt').value);
    if(isNaN(v)||v<0){$('#out').textContent='Enter a non-negative amount.';return;}
    const int=Math.floor(v),cents=Math.round((v-int)*100);
    const jiao=Math.floor(cents/10),fen=cents%10;
    let s='港幣'+convert(int)+'圓';
    if(jiao||fen){if(jiao)s+=D[jiao]+'角';if(fen)s+=(jiao?'':'零')+D[fen]+'分';}
    else s+='正';
    $('#out').textContent=s;};
  $('#amt').addEventListener('input',run);run();
  $('#cp').addEventListener('click',()=>copyText($('#out').textContent));
};
IMPL['lunar-calendar']=()=>{
  box.innerHTML=`<div class="row"><div><label class="lbl">Gregorian date 公曆日期</label><input type="date" id="d"></div></div>
  <div class="out" id="out" style="margin-top:16px;font-size:19px;text-align:center;font-family:inherit"></div>`;
  $('#d').value=new Date().toISOString().slice(0,10);
  const Z='鼠牛虎兔龍蛇馬羊猴雞狗豬';
  const run=()=>{const v=$('#d').value;if(!v)return;
    const date=new Date(v+'T12:00:00');
    const lunar=new Intl.DateTimeFormat('zh-Hant-u-ca-chinese',{dateStyle:'full'}).format(date);
    const yearPart=new Intl.DateTimeFormat('zh-Hant-u-ca-chinese',{year:'numeric'}).format(date);
    const zodiac=[...Z].find(z=>yearPart.includes(z))||'';
    $('#out').textContent=`${date.toLocaleDateString('zh-HK',{dateStyle:'full'})}\n農曆：${lunar}${zodiac?`（${zodiac}年）`:''}`;};
  $('#d').addEventListener('input',run);run();
};

/* ---------- life ---------- */
IMPL['pomodoro-timer']=()=>{
  box.innerHTML=`<div class="big-num" id="clock">25:00</div>
  <p id="phase" style="text-align:center;color:var(--muted);margin:0">Focus session · completed: <span id="done">0</span></p>
  <div class="btns" style="justify-content:center">
  <button class="btn primary" id="toggle">Start</button>
  <button class="btn" data-min="25">Focus 25</button>
  <button class="btn" data-min="5">Break 5</button>
  <button class="btn" data-min="15">Long break 15</button>
  <button class="btn" id="reset">Reset</button></div>`;
  let total=25*60,left=total,timer=null,done=0,focus=true;
  const paint=()=>{$('#clock').textContent=String(Math.floor(left/60)).padStart(2,'0')+':'+String(left%60).padStart(2,'0');
    document.title=`${$('#clock').textContent} · Pomodoro | WandTools`;};
  const chime=()=>{try{const ctx=new AudioContext();[880,1174,1568].forEach((f,i)=>{
    const o=ctx.createOscillator(),g=ctx.createGain();o.frequency.value=f;o.connect(g);g.connect(ctx.destination);
    g.gain.setValueAtTime(.18,ctx.currentTime+i*.22);g.gain.exponentialRampToValueAtTime(.001,ctx.currentTime+i*.22+.5);
    o.start(ctx.currentTime+i*.22);o.stop(ctx.currentTime+i*.22+.55);});}catch{}};
  const stop=()=>{clearInterval(timer);timer=null;$('#toggle').textContent='Start';};
  const setPhase=(min,isFocus,label)=>{stop();total=left=min*60;focus=isFocus;
    $('#phase').innerHTML=`${label} · completed: <span id="done">${done}</span>`;paint();};
  $('#toggle').addEventListener('click',()=>{
    if(timer){stop();return;}
    $('#toggle').textContent='Pause';
    let end=Date.now()+left*1000;
    timer=setInterval(()=>{left=Math.max(0,Math.round((end-Date.now())/1000));paint();
      if(left<=0){chime();if(focus){done++;setPhase(5,false,'Break time');}else setPhase(25,true,'Focus session');toast('Time up ⏰');}
    },250);
  });
  $$('[data-min]').forEach(b=>b.addEventListener('click',()=>setPhase(+b.dataset.min,+b.dataset.min===25,+b.dataset.min===25?'Focus session':'Break time')));
  $('#reset').addEventListener('click',()=>setPhase(focus?25:5,focus,focus?'Focus session':'Break time'));
  paint();
};
IMPL['random-picker']=()=>{
  box.innerHTML=`<label class="lbl">Names / options — one per line</label>
  <textarea id="in">Alice
Bob
Carol
David
Emma
Frank</textarea>
  <div class="row" style="margin-top:12px"><div class="narrow"><label class="lbl">Pick winners</label><input type="number" id="k" value="1" min="1"></div>
  <div class="narrow"><label class="lbl">Or split into teams</label><input type="number" id="teams" value="2" min="2"></div></div>
  <div class="btns"><button class="btn primary" id="pick">🎲 Pick</button><button class="btn" id="split">Split into teams</button></div>
  <div class="out" id="out" style="font-family:inherit;font-size:17px"></div>`;
  const shuffled=()=>{const l=$('#in').value.split('\n').map(s=>s.trim()).filter(Boolean);
    for(let i=l.length-1;i>0;i--){const j=crypto.getRandomValues(new Uint32Array(1))[0]%(i+1);[l[i],l[j]]=[l[j],l[i]];}
    return l;};
  $('#pick').addEventListener('click',()=>{const l=shuffled();if(!l.length)return;
    const k=Math.min(l.length,Math.max(1,+$('#k').value||1));
    $('#out').innerHTML='🏆 '+l.slice(0,k).map(esc).join('<br>🏆 ');});
  $('#split').addEventListener('click',()=>{const l=shuffled();const t=Math.max(2,+$('#teams').value||2);
    const teams=Array.from({length:t},()=>[]);l.forEach((name,i)=>teams[i%t].push(name));
    $('#out').innerHTML=teams.map((team,i)=>`<strong>Team ${i+1}:</strong> ${team.map(esc).join(', ')}`).join('<br>');});
};
IMPL['metronome']=()=>{
  box.innerHTML=`<div class="big-num"><span id="bpmVal">100</span><small style="font-size:20px;color:var(--muted)"> BPM</small></div>
  <input type="range" id="bpm" min="30" max="240" value="100">
  <div class="row" style="margin-top:10px"><div class="narrow"><label class="lbl">Beats per bar</label>
  <select id="beats"><option>2</option><option>3</option><option selected>4</option><option>6</option></select></div>
  <div style="align-self:end"><div class="btns" style="margin:0">
  <button class="btn primary" id="toggle">Start</button><button class="btn" id="tap">Tap tempo</button></div></div></div>
  <div id="dots" style="text-align:center;font-size:30px;letter-spacing:12px;margin-top:14px;color:var(--line)"></div>`;
  let ctx=null,timer=null,beat=0,taps=[];
  const paintDots=()=>{const n=+$('#beats').value;
    $('#dots').innerHTML=Array.from({length:n},(_,i)=>`<span style="color:${timer&&i===beat?'var(--accent)':'var(--line)'}">●</span>`).join('');};
  const click=accent=>{const o=ctx.createOscillator(),g=ctx.createGain();
    o.frequency.value=accent?1568:1046;o.connect(g);g.connect(ctx.destination);
    g.gain.setValueAtTime(accent?.3:.18,ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(.001,ctx.currentTime+.07);
    o.start();o.stop(ctx.currentTime+.08);};
  const restart=()=>{if(!timer)return;clearInterval(timer);
    timer=setInterval(()=>{beat=(beat+1)%+$('#beats').value;click(beat===0);paintDots();},60000/+$('#bpm').value);};
  $('#toggle').addEventListener('click',()=>{
    if(timer){clearInterval(timer);timer=null;$('#toggle').textContent='Start';paintDots();return;}
    ctx=ctx||new AudioContext();beat=0;click(true);paintDots();
    timer=setInterval(()=>{beat=(beat+1)%+$('#beats').value;click(beat===0);paintDots();},60000/+$('#bpm').value);
    $('#toggle').textContent='Stop';
  });
  $('#bpm').addEventListener('input',e=>{$('#bpmVal').textContent=e.target.value;restart();});
  $('#beats').addEventListener('change',()=>{beat=0;paintDots();});
  $('#tap').addEventListener('click',()=>{const now=performance.now();
    taps=taps.filter(t=>now-t<2500);taps.push(now);
    if(taps.length>1){const avg=(taps[taps.length-1]-taps[0])/(taps.length-1);
      const bpm=Math.round(Math.max(30,Math.min(240,60000/avg)));
      $('#bpm').value=bpm;$('#bpmVal').textContent=bpm;restart();}});
  paintDots();
};


/* ---------- background remover + format converter ---------- */
IMPL['background-remover']=()=>{
  const IMGLY_CDNS=[
    'https://cdn.jsdelivr.net/npm/@imgly/background-removal@1.7.0/+esm',
    'https://esm.sh/@imgly/background-removal@1.7.0'
  ];
  const TFJS_CDNS=[
    'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3/+esm',
    'https://esm.sh/@huggingface/transformers@3'
  ];
  let imglyMod=null,ormbgPipe=null;
  const ensureImgly=async()=>{
    if(imglyMod)return imglyMod;
    let lastErr;
    for(const u of IMGLY_CDNS){
      try{imglyMod=await import(u);if(typeof imglyMod.removeBackground==='function')return imglyMod;}
      catch(e){lastErr=e;}
    }
    throw lastErr||new Error('Failed to load AI background removal module');
  };
  const ensureOrmbg=async(onProg)=>{
    if(ormbgPipe)return ormbgPipe;
    let tf=null,lastErr;
    for(const u of TFJS_CDNS){
      try{tf=await import(u);if(typeof tf.pipeline==='function')break;}
      catch(e){lastErr=e;}
    }
    if(!tf)throw lastErr||new Error('Failed to load Transformers.js v3');
    const progress_callback=p=>{
      if(p&&p.status==='progress'&&typeof p.progress==='number')onProg?.(Math.min(96,Math.round(p.progress)),`Downloading Open RMBG (1024px, Apache-2.0)… ${Math.round(p.progress)}%`);
    };
    ormbgPipe=await tf.pipeline('background-removal','onnx-community/ormbg-ONNX',{device:'wasm',dtype:'q8',progress_callback});
    return ormbgPipe;
  };

  box.innerHTML=`
  <div style="margin-bottom:10px"><span class="badge badge-safe">🔒 Local AI (ISNet &amp; Open RMBG · 1024px) · Zero Uploads</span></div>
  <div class="drop" id="brDrop" tabindex="0">Drop an image, click to choose, or press <kbd>Ctrl V</kbd> to paste<br><small>PNG · JPG · WebP — runs ISNet AI locally via WebAssembly/WebGPU (no server upload)</small></div>
  <input type="file" id="brFile" accept="image/*" hidden>
  <div class="btns" style="margin:10px 0">
    <button type="button" class="btn btn-sm" id="brSample">Load sample product &amp; portrait</button>
  </div>
  <div id="brStage"></div>`;

  let currentFile=null;
  const loadImage=async file=>{
    if(!file||!file.type.startsWith('image/'))return;
    currentFile=file;
    const bmp=await createImageBitmap(file);
    const scale=Math.min(1,2048/Math.max(bmp.width,bmp.height));
    const W=Math.round(bmp.width*scale),H=Math.round(bmp.height*scale);
    const src=document.createElement('canvas');src.width=W;src.height=H;
    src.getContext('2d').drawImage(bmp,0,0,W,H);bmp.close();

    $('#brStage').innerHTML=`
    <div class="row" style="margin-top:10px">
      <div><label class="lbl">Mode</label><select id="brMode">
        <option value="ai-fast" selected>AI Fast — ISNet 8-bit (~40 MB)</option>
        <option value="ai-hd">AI HD — ISNet FP16 (~80 MB)</option>
        <option value="ormbg">AI Open RMBG — 1024px (Apache-2.0 · ~42 MB)</option>
        <option value="solid">Solid Background (Instant, Offline)</option>
      </select></div>
      <div id="brTolWrap" hidden><label class="lbl">Tolerance: <span id="brTolVal">38</span></label>
        <input type="range" id="brTol" min="5" max="130" value="38"></div>
      <div class="narrow"><label class="lbl">New Background</label><select id="brBgMode">
        <option value="transparent">Transparent</option><option value="#ffffff">White</option>
        <option value="#000000">Black</option><option value="#dbeafe">Light Blue</option>
        <option value="custom">Custom color…</option></select></div>
      <div class="narrow" id="brBgColorWrap" hidden><label class="lbl">Color</label><input type="color" id="brBgColor" value="#f5c542"></div>
    </div>
    <div class="prog-track" id="brProgWrap" hidden><div class="prog-fill" id="brProg"></div></div>
    <p id="brStatus" style="color:var(--muted);font-size:13.5px;margin:6px 0">Starting…</p>
    <p class="err" id="brErr"></p>
    <div class="split-wrap" id="brSplit" style="max-width:760px;margin:10px auto">
      <img id="brOrigImg" alt="Original">
      <div class="split-after" id="brAfter" style="clip-path:inset(0 0 0 50%)">
        <canvas id="brResult" width="${W}" height="${H}" style="display:block;width:100%;height:auto;background:repeating-conic-gradient(var(--chk1) 0% 25%,var(--chk2) 0% 50%) 0 0/22px 22px"></canvas>
      </div>
      <div class="split-line" id="brLine" style="left:50%"></div>
      <span class="split-tag" style="left:10px">Original</span>
      <span class="split-tag" style="right:10px">Cutout</span>
    </div>
    <div class="btns" style="margin-top:10px">
      <button type="button" class="btn primary" id="brDl" disabled>⬇ Download PNG</button>
      <button type="button" class="btn" id="brCopy" disabled>📋 Copy PNG</button>
      <button type="button" class="btn" id="brRerun">↻ Re-run</button>
    </div>
    <p style="color:var(--muted);font-size:12.5px">AI modes run locally in your browser: <strong>ISNet</strong> (<code>@imgly/background-removal</code>, AGPL-3.0) or <strong>Open RMBG</strong> (<code>onnx-community/ormbg-ONNX</code>, Apache-2.0 via Transformers.js v3) for people, hair, pets &amp; products. First run caches weights locally; your photo never leaves your device.</p>`;

    $('#brOrigImg').src=src.toDataURL('image/png');
    // Interactive Before/After split slider
    const sp=$('#brSplit');let splitDrag=false;
    const setSplit=e=>{
      const r=sp.getBoundingClientRect();
      const pct=Math.max(0,Math.min(100,((e.clientX-r.left)/r.width)*100));
      $('#brAfter').style.clipPath=`inset(0 0 0 ${pct}%)`;
      $('#brLine').style.left=pct+'%';
    };
    sp.addEventListener('pointerdown',e=>{splitDrag=true;sp.setPointerCapture(e.pointerId);setSplit(e);});
    sp.addEventListener('pointermove',e=>{if(splitDrag)setSplit(e);});
    sp.addEventListener('pointerup',()=>{splitDrag=false;});

    let cutout=null;
    const setStatus=t=>{$('#brStatus').textContent=t;};
    const compose=()=>{
      if(!cutout)return;
      const out=$('#brResult'),ctx=out.getContext('2d');
      ctx.clearRect(0,0,W,H);
      const bg=$('#brBgMode').value;
      if(bg!=='transparent'){ctx.fillStyle=bg==='custom'?$('#brBgColor').value:bg;ctx.fillRect(0,0,W,H);}
      ctx.drawImage(cutout,0,0,W,H);
      $('#brDl').disabled=false;$('#brCopy').disabled=false;
    };

    const solidRun=()=>{
      $('#brErr').textContent='';$('#brProgWrap').hidden=true;
      setStatus('Removing solid background…');
      const tol=+$('#brTol').value;
      const c=document.createElement('canvas');c.width=W;c.height=H;
      const ctx=c.getContext('2d');ctx.drawImage(src,0,0);
      const img=ctx.getImageData(0,0,W,H),d=img.data;
      let br=0,bg=0,bb=0,n=0;
      for(const[cx,cy]of[[0,0],[W-1,0],[0,H-1],[W-1,H-1]]){
        for(let y=Math.max(0,cy-4);y<Math.min(H,cy+5);y++)for(let x=Math.max(0,cx-4);x<Math.min(W,cx+5);x++){
          const i=(y*W+x)*4;br+=d[i];bg+=d[i+1];bb+=d[i+2];n++;}}
      br/=n;bg/=n;bb/=n;
      const dist=i=>Math.hypot(d[i]-br,d[i+1]-bg,d[i+2]-bb);
      const removed=new Uint8Array(W*H),seen=new Uint8Array(W*H),stack=[];
      const push=(x,y)=>{if(x<0||y<0||x>=W||y>=H)return;const p=y*W+x;
        if(seen[p])return;seen[p]=1;if(dist(p*4)<=tol)stack.push(p);};
      for(let x=0;x<W;x++){push(x,0);push(x,H-1);}
      for(let y=0;y<H;y++){push(0,y);push(W-1,y);}
      while(stack.length){const p=stack.pop(),x=p%W,y=(p/W)|0;
        removed[p]=1;d[p*4+3]=0;push(x+1,y);push(x-1,y);push(x,y+1);push(x,y-1);}
      // Only feather boundary pixels adjacent to flood-filled removed background (never eat interior!)
      for(let y=1;y<H-1;y++){
        for(let x=1;x<W-1;x++){
          const p=y*W+x;if(removed[p])continue;
          if(removed[p-1]||removed[p+1]||removed[p-W]||removed[p+W]){
            const dd=dist(p*4);
            if(dd<tol*1.6)d[p*4+3]=Math.round(255*Math.min(1,Math.max(0.15,(dd-tol*0.8)/(tol*0.8))));
          }
        }
      }
      ctx.putImageData(img,0,0);
      cutout=c;compose();setStatus('✓ Done — solid background removed (edge-only feathering).');
    };

    const aiRun=async(hd=false)=>{
      $('#brErr').textContent='';$('#brProgWrap').hidden=false;$('#brProg').style.width='5%';
      const t0=performance.now();
      try{
        setStatus('Loading ISNet AI engine…');
        const mod=await ensureImgly();
        const srcBlob=await new Promise(r=>src.toBlob(r,'image/png'));
        const outBlob=await mod.removeBackground(srcBlob,{
          model:hd?'isnet_fp16':'isnet_quint8',
          output:{format:'image/png',quality:1},
          progress:(key,cur,tot)=>{
            const pct=tot>0?Math.min(99,Math.round((cur/tot)*100)):50;
            $('#brProg').style.width=Math.max(8,pct)+'%';
            const lbl=String(key).includes('fetch')?'Downloading AI model (cached after first use)':'Running ISNet matting locally';
            setStatus(`${lbl}… ${pct}%`);
          }
        });
        const outBmp=await createImageBitmap(outBlob);
        const c=document.createElement('canvas');c.width=W;c.height=H;
        c.getContext('2d').drawImage(outBmp,0,0,W,H);outBmp.close();
        cutout=c;compose();
        $('#brProg').style.width='100%';
        setStatus(`✓ Done in ${((performance.now()-t0)/1000).toFixed(2)}s (${hd?'ISNet HD':'ISNet Fast'}, ${W}×${H}px). Drag the split line to compare.`);
      }catch(e){
        $('#brErr').textContent='AI mode error: '+e.message+' — you can switch to Solid Background mode (100% offline).';
        setStatus('');
      }
    };

    const ormbgRun=async()=>{
      $('#brErr').textContent='';$('#brProgWrap').hidden=false;$('#brProg').style.width='6%';
      const t0=performance.now();
      let srcUrl=null;
      try{
        setStatus('Loading Open RMBG (1024px, Apache-2.0) via Transformers.js…');
        const seg=await ensureOrmbg((pct,msg)=>{
          $('#brProg').style.width=Math.max(8,pct)+'%';setStatus(msg);
        });
        setStatus('Running Open RMBG 1024px matting locally…');
        $('#brProg').style.width='92%';
        const srcBlob=await new Promise(r=>src.toBlob(r,'image/png'));
        srcUrl=URL.createObjectURL(srcBlob);
        const [outImg]=await seg([srcUrl]);
        const outBlob=await outImg.toBlob();
        const outBmp=await createImageBitmap(outBlob);
        const c=document.createElement('canvas');c.width=W;c.height=H;
        c.getContext('2d').drawImage(outBmp,0,0,W,H);outBmp.close();
        cutout=c;compose();
        $('#brProg').style.width='100%';
        setStatus(`✓ Done in ${((performance.now()-t0)/1000).toFixed(2)}s (Open RMBG · 1024px, ${W}×${H}px). Drag the split line to compare.`);
      }catch(e){
        const msg=e&&e.message?e.message:String(e);
        $('#brErr').textContent='Open RMBG error: '+msg+' — try ISNet Fast or Solid Background mode.';
        setStatus('');
      }finally{if(srcUrl)URL.revokeObjectURL(srcUrl);}
    };

    const run=()=>{
      const m=$('#brMode').value;
      $('#brTolWrap').hidden=m!=='solid';
      if(m==='solid')solidRun();
      else if(m==='ormbg')ormbgRun();
      else aiRun(m==='ai-hd');
    };
    $('#brMode').addEventListener('change',run);
    $('#brRerun').addEventListener('click',run);
    $('#brTol').addEventListener('input',e=>{$('#brTolVal').textContent=e.target.value;if($('#brMode').value==='solid')solidRun();});
    $('#brBgMode').addEventListener('change',()=>{$('#brBgColorWrap').hidden=$('#brBgMode').value!=='custom';compose();});
    $('#brBgColor').addEventListener('input',compose);
    $('#brDl').addEventListener('click',()=>$('#brResult').toBlob(b=>download(file.name.replace(/\.\w+$/,'')+'-nobg.png',b,'image/png'),'image/png'));
    $('#brCopy').addEventListener('click',()=>$('#brResult').toBlob(async b=>{
      try{await navigator.clipboard.write([new ClipboardItem({'image/png':b})]);toast('Cutout PNG copied ✓');}
      catch{toast('Clipboard copy blocked — use Download PNG');}
    },'image/png'));
    run();
  };

  const drop=$('#brDrop'),fin=$('#brFile');
  drop.addEventListener('click',()=>fin.click());
  drop.addEventListener('dragover',e=>{e.preventDefault();drop.classList.add('over');});
  drop.addEventListener('dragleave',()=>drop.classList.remove('over'));
  drop.addEventListener('drop',e=>{e.preventDefault();drop.classList.remove('over');loadImage(e.dataTransfer.files[0]);});
  fin.addEventListener('change',()=>loadImage(fin.files[0]));
  document.addEventListener('paste',e=>{
    if(document.body.dataset.tool!=='background-remover')return;
    const it=[...(e.clipboardData?.items||[])].find(x=>x.type.startsWith('image/'));
    if(it)loadImage(it.getAsFile());
  });
  $('#brSample').addEventListener('click',async()=>{
    const c=document.createElement('canvas');c.width=640;c.height=480;
    const ctx=c.getContext('2d');
    const g=ctx.createLinearGradient(0,0,640,480);g.addColorStop(0,'#bae6fd');g.addColorStop(1,'#e0e7ff');
    ctx.fillStyle=g;ctx.fillRect(0,0,640,480);
    // Draw a crisp coffee mug product object in center
    ctx.fillStyle='#ffffff';ctx.strokeStyle='#1e293b';ctx.lineWidth=14;
    ctx.beginPath();ctx.arc(415,270,54,-Math.PI/2,Math.PI/2);ctx.stroke();
    ctx.fillStyle='#dc2626';ctx.fillRect(210,165,195,215);
    ctx.fillStyle='#991b1b';ctx.beginPath();ctx.ellipse(307,165,97,24,0,0,Math.PI*2);ctx.fill();
    ctx.fillStyle='#451a03';ctx.beginPath();ctx.ellipse(307,165,80,16,0,0,Math.PI*2);ctx.fill();
    ctx.fillStyle='#fef08a';ctx.font='bold 26px system-ui';ctx.fillText('WAND',268,285);
    const b=await new Promise(r=>c.toBlob(r,'image/png'));
    loadImage(new File([b],'sample-mug.png',{type:'image/png'}));
  });
};

function canvasToBMP(canvas){
  const ctx=canvas.getContext('2d'),{width:W,height:H}=canvas;
  const data=ctx.getImageData(0,0,W,H).data;
  const rowSize=Math.floor((24*W+31)/32)*4,total=54+rowSize*H;
  const buf=new ArrayBuffer(total),v=new DataView(buf),u=new Uint8Array(buf);
  u[0]=0x42;u[1]=0x4D;v.setUint32(2,total,true);v.setUint32(10,54,true);
  v.setUint32(14,40,true);v.setInt32(18,W,true);v.setInt32(22,H,true);
  v.setUint16(26,1,true);v.setUint16(28,24,true);v.setUint32(34,rowSize*H,true);
  for(let y=0;y<H;y++){const srcY=H-1-y;let o=54+y*rowSize;
    for(let x=0;x<W;x++){const i=(srcY*W+x)*4;u[o++]=data[i+2];u[o++]=data[i+1];u[o++]=data[i];}}
  return new Blob([buf],{type:'image/bmp'});
}
const CRC_TABLE=(()=>{const t=new Uint32Array(256);
  for(let n=0;n<256;n++){let c=n;for(let k=0;k<8;k++)c=c&1?0xEDB88320^(c>>>1):c>>>1;t[n]=c;}
  return t;})();
function crc32(u8){let c=0xFFFFFFFF;for(const b of u8)c=CRC_TABLE[(c^b)&0xFF]^(c>>>8);return(c^0xFFFFFFFF)>>>0;}
function fmtSize(n){
  if(!Number.isFinite(n)||n<0)return '0 B';
  if(n<1024)return n+' B';
  if(n<1024*1024)return (n/1024).toFixed(1)+' KB';
  if(n<1024*1024*1024)return (n/(1024*1024)).toFixed(2)+' MB';
  return (n/(1024*1024*1024)).toFixed(2)+' GB';
}
async function pipeStreamBytes(u8,streamCtor,maxBytes=268435456){
  const cs=new streamCtor('deflate-raw');
  const w=cs.writable.getWriter();
  w.write(u8);w.close();
  const r=cs.readable.getReader();
  const parts=[];let total=0;
  for(;;){
    const {done,value}=await r.read();
    if(done)break;
    total+=value.length;
    if(total>maxBytes)throw new Error('Decompressed entry exceeds 256 MB safety cap');
    parts.push(value);
  }
  const out=new Uint8Array(total);let pos=0;
  for(const p of parts){out.set(p,pos);pos+=p.length;}
  return out;
}
async function makeZip(files,opts={}){ // [{name, blob|bytes}] optional deflate-raw
  const enc=new TextEncoder(),chunks=[],central=[];let offset=0;
  const wantDeflate=Boolean(opts.compress)&&typeof CompressionStream==='function';
  for(const f of files){
    const raw=f.bytes instanceof Uint8Array?f.bytes:new Uint8Array(await f.blob.arrayBuffer());
    const name=enc.encode(String(f.name).replace(/^\/+/,''));
    const crc=crc32(raw);
    let body=raw,method=0;
    if(wantDeflate&&raw.length>32){
      try{
        const def=await pipeStreamBytes(raw,CompressionStream,raw.length+1024*1024);
        if(def.length<raw.length){body=def;method=8;}
      }catch{}
    }
    const head=new DataView(new ArrayBuffer(30));
    head.setUint32(0,0x04034b50,true);head.setUint16(4,20,true);head.setUint16(6,0x0800,true);
    head.setUint16(8,method,true);head.setUint32(14,crc,true);
    head.setUint32(18,body.length,true);head.setUint32(22,raw.length,true);
    head.setUint16(26,name.length,true);
    chunks.push(new Uint8Array(head.buffer),name,body);
    const cen=new DataView(new ArrayBuffer(46));
    cen.setUint32(0,0x02014b50,true);cen.setUint16(4,20,true);cen.setUint16(6,20,true);
    cen.setUint16(8,0x0800,true);cen.setUint16(10,method,true);cen.setUint32(16,crc,true);
    cen.setUint32(20,body.length,true);cen.setUint32(24,raw.length,true);
    cen.setUint16(28,name.length,true);cen.setUint32(42,offset,true);
    central.push(new Uint8Array(cen.buffer),name);
    offset+=30+name.length+body.length;
  }
  const cenSize=central.reduce((a,c)=>a+c.length,0);
  const end=new DataView(new ArrayBuffer(22));
  end.setUint32(0,0x06054b50,true);end.setUint16(8,files.length,true);end.setUint16(10,files.length,true);
  end.setUint32(12,cenSize,true);end.setUint32(16,offset,true);
  return new Blob([...chunks,...central,new Uint8Array(end.buffer)],{type:'application/zip'});
}
function readZip(arrayBuffer){
  const u8=arrayBuffer instanceof Uint8Array?arrayBuffer:new Uint8Array(arrayBuffer);
  const dv=new DataView(u8.buffer,u8.byteOffset,u8.byteLength);
  const minPos=Math.max(0,u8.length-65557);
  let eocd=-1;
  for(let i=u8.length-22;i>=minPos;i--){
    if(dv.getUint32(i,true)===0x06054b50){eocd=i;break;}
  }
  if(eocd<0)throw new Error('Not a valid ZIP archive (EOCD marker missing).');
  const count=dv.getUint16(eocd+10,true);
  const cdOffset=dv.getUint32(eocd+16,true);
  const dec=new TextDecoder('utf-8',{fatal:false});
  const entries=[];let p=cdOffset,totalComp=0,totalUncomp=0;
  for(let i=0;i<count;i++){
    if(p+46>u8.length||dv.getUint32(p,true)!==0x02014b50)break;
    const flags=dv.getUint16(p+8,true);
    const method=dv.getUint16(p+10,true);
    const crc=dv.getUint32(p+16,true);
    const compSize=dv.getUint32(p+20,true);
    const uncompSize=dv.getUint32(p+24,true);
    const nLen=dv.getUint16(p+28,true);
    const eLen=dv.getUint16(p+30,true);
    const cLen=dv.getUint16(p+32,true);
    const lOff=dv.getUint32(p+42,true);
    const name=dec.decode(u8.subarray(p+46,p+46+nLen));
    p+=46+nLen+eLen+cLen;
    const isDir=name.endsWith('/');
    const unsafePath=/^(\/|\\|[a-zA-Z]:)/.test(name)||name.split(/[\\/]/).includes('..');
    const safeName=name.replace(/\\/g,'/').split('/').filter(s=>s&&s!=='..'&&s!=='.').join('/')||'entry';
    totalComp+=compSize;totalUncomp+=uncompSize;
    entries.push({
      name,safeName,unsafePath,isDir,method,compSize,uncompSize,
      encrypted:Boolean(flags&1),crc,
      async bytes(){
        if(isDir)return new Uint8Array(0);
        if(flags&1)throw new Error('Password-protected ZIP entries are not supported');
        if(lOff+30>u8.length||dv.getUint32(lOff,true)!==0x04034b50)throw new Error('Corrupt local header for '+name);
        const ln=dv.getUint16(lOff+26,true),le=dv.getUint16(lOff+28,true);
        const start=lOff+30+ln+le;
        const slice=u8.subarray(start,start+compSize);
        if(method===0)return new Uint8Array(slice);
        if(method===8){
          if(typeof DecompressionStream!=='function')throw new Error('Browser lacks DecompressionStream support');
          return pipeStreamBytes(slice,DecompressionStream);
        }
        throw new Error('Unsupported ZIP compression method '+method);
      }
    });
  }
  return {entries,totalComp,totalUncomp};
}
let _pdfjsWorkerUrl=null;
async function ensurePdfJs(){
  const mainCdns=[
    'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.min.js',
    'https://unpkg.com/pdfjs-dist@3.11.174/build/pdf.min.js'
  ];
  const workerCdns=[
    'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.worker.min.js',
    'https://unpkg.com/pdfjs-dist@3.11.174/build/pdf.worker.min.js'
  ];
  const lib=await loadExternalScript(mainCdns,()=>window.pdfjsLib);
  if(!_pdfjsWorkerUrl){
    let lastErr;
    for(const u of workerCdns){
      try{
        const res=await fetch(u);
        if(!res.ok)throw new Error('HTTP '+res.status);
        const code=await res.text();
        _pdfjsWorkerUrl=URL.createObjectURL(new Blob([code],{type:'text/javascript'}));
        break;
      }catch(e){lastErr=e;}
    }
    if(!_pdfjsWorkerUrl)throw lastErr||new Error('Failed to fetch PDF.js worker');
  }
  lib.GlobalWorkerOptions.workerSrc=_pdfjsWorkerUrl;
  return lib;
}
function parsePageSelection(expr,total){
  const raw=String(expr||'').trim().toLowerCase();
  if(!raw||raw==='all')return Array.from({length:total},(_,i)=>i+1);
  const out=[];
  for(const part of raw.split(',').map(s=>s.trim()).filter(Boolean)){
    const m=part.match(/^(\d+)(?:\s*-\s*(\d+))?$/);
    if(!m)throw new Error(`Invalid page range "${part}" (use e.g. 1-3, 5)`);
    const a=Number(m[1]),b=m[2]?Number(m[2]):a;
    if(a<1||b<1||a>total||b>total)throw new Error(`Page ${Math.max(a,b)} out of range (PDF has ${total} pages)`);
    if(a<=b)for(let q=a;q<=b;q++)out.push(q);
    else for(let q=a;q>=b;q--)out.push(q);
  }
  return out;
}
function makeSampleTwoPagePdf(){
  const enc=new TextEncoder();
  const pdfStr=t=>'('+t.replace(/\\/g,'\\\\').replace(/\(/g,'\\(').replace(/\)/g,'\\)')+')';
  const s1=['BT /F1 22 Tf 50 760 Td '+pdfStr('WandTools Quarterly Report')+' Tj',
    '/F1 12 Tf 0 -34 Td '+pdfStr('Executive Summary')+' Tj',
    '/F1 11 Tf 0 -22 Td '+pdfStr('All document parsing and image rendering run locally in your browser.')+' Tj',
    '0 -18 Td '+pdfStr('Zero bytes are uploaded to any external server or cloud storage bucket.')+' Tj',
    '0 -32 Td '+pdfStr('Key Metrics: 59+ local tools, MIT core SDK, zero runtime dependencies.')+' Tj ET'].join('\n');
  const s2=['BT /F1 20 Tf 50 760 Td '+pdfStr('Page 2: Engineering Notes')+' Tj',
    '/F1 11 Tf 0 -30 Td '+pdfStr('PDF pages can be extracted to clean Markdown or rendered to PNG/WebP.')+' Tj',
    '0 -18 Td '+pdfStr('Use the LLM Token Counter to estimate GPT, Claude, and Gemini costs.')+' Tj ET'].join('\n');
  const objs=[
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 >>\nendobj',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 842] /Resources << /Font << /F1 7 0 R >> >> /Contents 5 0 R >>\nendobj',
    '4 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 842] /Resources << /Font << /F1 7 0 R >> >> /Contents 6 0 R >>\nendobj',
    `5 0 obj\n<< /Length ${s1.length} >>\nstream\n${s1}\nendstream\nendobj`,
    `6 0 obj\n<< /Length ${s2.length} >>\nstream\n${s2}\nendstream\nendobj`,
    '7 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj'
  ];
  let out='%PDF-1.4\n';const offs=[0];
  for(const o of objs){offs.push(out.length);out+=o+'\n';}
  const xrefPos=out.length;
  out+=`xref\n0 ${objs.length+1}\n0000000000 65535 f \n`;
  for(let i=1;i<offs.length;i++)out+=String(offs[i]).padStart(10,'0')+' 00000 n \n';
  out+=`trailer\n<< /Size ${objs.length+1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF`;
  return enc.encode(out);
}
const PDF_LIB_CDNS=['https://cdn.jsdelivr.net/npm/pdf-lib@1.17.1/dist/pdf-lib.min.js','https://unpkg.com/pdf-lib@1.17.1/dist/pdf-lib.min.js'];
const ensurePdfLib=()=>loadExternalScript(PDF_LIB_CDNS,()=>window.PDFLib);
function makePdfFromStreams(pageStreams,w=612,h=842){
  const enc=new TextEncoder();
  const kids=pageStreams.map((_,i)=>`${3+i} 0 R`).join(' ');
  const fontObjNum=3+pageStreams.length*2;
  const objs=[
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj',
    `2 0 obj\n<< /Type /Pages /Kids [${kids}] /Count ${pageStreams.length} >>\nendobj`,
  ];
  for(let i=0;i<pageStreams.length;i++){
    const pNum=3+i,cNum=3+pageStreams.length+i;
    objs.push(`${pNum} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${w} ${h}] /Resources << /Font << /F1 ${fontObjNum} 0 R >> >> /Contents ${cNum} 0 R >>\nendobj`);
  }
  for(let i=0;i<pageStreams.length;i++){
    const cNum=3+pageStreams.length+i,st=pageStreams[i];
    objs.push(`${cNum} 0 obj\n<< /Length ${st.length} >>\nstream\n${st}\nendstream\nendobj`);
  }
  objs.push(`${fontObjNum} 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj`);
  let out='%PDF-1.4\n';const offs=[0];
  for(const o of objs){offs.push(out.length);out+=o+'\n';}
  const xref=out.length;
  out+=`xref\n0 ${objs.length+1}\n0000000000 65535 f \n`;
  for(let i=1;i<offs.length;i++)out+=String(offs[i]).padStart(10,'0')+' 00000 n \n';
  out+=`trailer\n<< /Size ${objs.length+1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return enc.encode(out);
}
IMPL['image-format-converter']=()=>{
  box.innerHTML=`<div class="drop" id="drop" tabindex="0">Drop images here, or click to choose (multiple OK)<br>
  <small>PNG · JPG · WebP · GIF · BMP · SVG in — processed locally, never uploaded</small></div>
  <input type="file" id="file" accept="image/*,.svg" multiple hidden>
  <div id="stage"></div>`;
  const drop=$('#drop'),fileIn=$('#file');
  let files=[];
  const stage=()=>{
    if(!files.length){$('#stage').innerHTML='';return;}
    $('#stage').innerHTML=`
    <div class="row" style="margin-top:16px">
      <div class="narrow"><label class="lbl">Convert to</label><select id="fmt">
        <option value="image/png">PNG</option><option value="image/jpeg">JPEG</option>
        <option value="image/webp">WebP</option><option value="image/avif">AVIF</option>
        <option value="image/bmp">BMP</option></select></div>
      <div><label class="lbl">Quality (JPEG/WebP/AVIF): <span id="qVal">90</span>%</label>
        <input type="range" id="q" min="10" max="100" value="90"></div>
      <div class="narrow"><label class="lbl">Max width (0 = original)</label>
        <input type="number" id="mw" value="0" min="0"></div>
    </div>
    <div class="btns"><button class="btn primary" id="convert">Convert ${files.length} image${files.length>1?'s':''}</button>
    <button class="btn" id="zip" disabled>Download all (.zip)</button></div>
    <div id="list">${files.map((f,i)=>`<div class="row" style="align-items:center;margin:8px 0" id="row${i}">
      <div style="flex:3;min-width:180px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(f.name)} <small style="color:var(--muted)">${fmtBytes(f.size)}</small></div>
      <div id="res${i}" style="color:var(--muted)">waiting…</div></div>`).join('')}</div>
    <p style="color:var(--muted)">Transparency is flattened onto white for JPEG/BMP. Animated GIFs convert their first frame. HEIC opens only in Safari.</p>`;
    let results=[];
    const loadBitmap=async f=>{
      try{return await createImageBitmap(f);}catch{
        const url=URL.createObjectURL(f);
        const img=await new Promise((res,rej)=>{const im=new Image();im.onload=()=>res(im);im.onerror=rej;im.src=url;});
        return img;}
    };
    $('#q').addEventListener('input',e=>$('#qVal').textContent=e.target.value);
    $('#convert').addEventListener('click',async()=>{
      const fmt=$('#fmt').value,ext={ 'image/png':'png','image/jpeg':'jpg','image/webp':'webp','image/avif':'avif','image/bmp':'bmp'}[fmt];
      const q=+$('#q').value/100,mw=+$('#mw').value||0;
      results=[];
      for(let i=0;i<files.length;i++){
        const cell=$('#res'+i);cell.textContent='converting…';
        try{
          const bmp=await loadBitmap(files[i]);
          const bw=bmp.width||bmp.naturalWidth,bh=bmp.height||bmp.naturalHeight;
          const scale=mw&&bw>mw?mw/bw:1;
          const c=document.createElement('canvas');
          c.width=Math.round(bw*scale);c.height=Math.round(bh*scale);
          const ctx=c.getContext('2d');
          if(fmt==='image/jpeg'||fmt==='image/bmp'){ctx.fillStyle='#fff';ctx.fillRect(0,0,c.width,c.height);}
          ctx.drawImage(bmp,0,0,c.width,c.height);
          const blob=fmt==='image/bmp'?canvasToBMP(c)
            :await new Promise(r=>c.toBlob(r,fmt,q));
          if(!blob||blob.type!==fmt)throw new Error('this browser cannot encode '+ext.toUpperCase());
          const name=files[i].name.replace(/\.\w+$/,'')+'.'+ext;
          results.push({name,blob});
          cell.innerHTML=`${c.width}×${c.height} · ${fmtBytes(blob.size)} `;
          const btn=document.createElement('button');btn.className='btn';btn.textContent='Download';
          btn.addEventListener('click',()=>download(name,blob));cell.append(btn);
        }catch(e){cell.innerHTML='<span style="color:var(--red)">failed: '+esc(e.message)+'</span>';}
      }
      $('#zip').disabled=!results.length;
    });
    $('#zip').addEventListener('click',async()=>{
      if(results.length)download('wandtools-converted.zip',await makeZip(results));});
  };
  const add=list=>{files=[...files,...list].filter(f=>f.type.startsWith('image/')||/\.svg$/i.test(f.name));stage();};
  drop.addEventListener('click',()=>fileIn.click());
  drop.addEventListener('dragover',e=>{e.preventDefault();drop.classList.add('over');});
  drop.addEventListener('dragleave',()=>drop.classList.remove('over'));
  drop.addEventListener('drop',e=>{e.preventDefault();drop.classList.remove('over');add([...e.dataTransfer.files]);});
  fileIn.addEventListener('change',()=>add([...fileIn.files]));
};

/* ---------- v0.5.0: Secret & PII Redactor ---------- */
IMPL['pii-redactor']=()=>{
  const SAMPLE=`2026-12-18T14:05:12Z INFO auth login user=alice@acme.dev ip=10.24.8.19
2026-12-18T14:05:13Z WARN openai_key=sk-proj-abc123def456ghi789jkl012 aws=AKIAIOSFODNN7EXAMPLE
2026-12-18T14:05:14Z DEBUG Authorization: Bearer eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ1MSJ9.abc123xyz789
2026-12-18T14:05:15Z INFO contact phone=+852 9123 4567 hkid=A123456(3) password=superSecret99`;
  box.innerHTML=`
  <label class="lbl" for="piiIn">Paste logs, stack traces, or prompts (sanitized locally)</label>
  <textarea id="piiIn" spellcheck="false"></textarea>
  <div class="row" style="margin-top:12px;align-items:center">
    <div class="checks" style="flex:3;margin:0">
      <label><input type="checkbox" data-pcat="keys" checked> API Keys / JWT / Secrets</label>
      <label><input type="checkbox" data-pcat="emails" checked> Emails</label>
      <label><input type="checkbox" data-pcat="phones" checked> Phones</label>
      <label><input type="checkbox" data-pcat="ids" checked> HKID / SSN / CN ID</label>
      <label><input type="checkbox" data-pcat="cards" checked> Credit Cards (Luhn)</label>
      <label><input type="checkbox" data-pcat="ips" checked> IPv4</label>
    </div>
    <div class="narrow"><label class="lbl">Replacement</label><select id="piiMode"><option value="label">[REDACTED_TYPE]</option><option value="mask">••••••••</option></select></div>
  </div>
  <div class="stats" id="piiStats"></div>
  <label class="lbl">Sanitized Output</label>
  <div class="out" id="piiOut"></div>
  <div class="btns">
    <button type="button" class="btn primary" id="piiCopy">Copy sanitized</button>
    <button type="button" class="btn" id="piiDl">⬇ Download .txt</button>
    <a class="btn" id="piiPipeLink" href="/tools/pipeline-builder/">🧱 Open in Pipeline Builder →</a>
  </div>`;
  const run=async()=>{
    const opts={mode:$('#piiMode').value};
    $$('[data-pcat]').forEach(c=>{opts[c.dataset.pcat]=c.checked;});
    const res=window.wand.text.redactPii($('#piiIn').value,opts);
    $('#piiOut').textContent=res.text;
    $('#piiStats').innerHTML=`
      <div class="stat"><b>${res.total}</b><span>Total Redacted</span></div>
      <div class="stat"><b>${res.counts.keys}</b><span>Keys / Tokens</span></div>
      <div class="stat"><b>${res.counts.emails}</b><span>Emails</span></div>
      <div class="stat"><b>${res.counts.phones}</b><span>Phones</span></div>
      <div class="stat"><b>${res.counts.ids+res.counts.cards}</b><span>IDs / Cards</span></div>
      <div class="stat"><b>${res.counts.ips}</b><span>IPv4s</span></div>`;
    try{
      const enc=await window.wand.manifest.encodeLink({mode:'text',chain:[{id:'redact-pii',param:opts.mode}]});
      $('#piiPipeLink').href='/tools/pipeline-builder/#r='+enc;
    }catch{}
  };
  $('#piiIn').value=SAMPLE;
  $('#piiIn').addEventListener('input',run);
  $('#piiMode').addEventListener('change',run);
  $$('[data-pcat]').forEach(c=>c.addEventListener('change',run));
  $('#piiCopy').addEventListener('click',()=>copyText($('#piiOut').textContent));
  $('#piiDl').addEventListener('click',()=>download('sanitized-log.txt',$('#piiOut').textContent));
  run();
};

/* ---------- v0.5.0: Image Resizer & Cropper ---------- */
IMPL['image-resizer-cropper']=()=>{
  const PRESETS=[
    ['Free','free',null,null],
    ['1:1 Square',1,null,null],
    ['16:9',16/9,null,null],
    ['4:5',4/5,null,null],
    ['3:2',3/2,null,null],
    ['OG 1200×630',1200/630,1200,630],
    ['Avatar 512×512',1,512,512],
  ];
  box.innerHTML=`
  <div class="drop" id="rcDrop">Drop an image, or click to choose<br><small>Interactive visual crop &amp; exact pixel resize — 100% local on Canvas</small></div>
  <input type="file" id="rcFile" accept="image/*" hidden>
  <div id="rcStage" hidden>
    <label class="lbl" style="margin-top:14px">Aspect Ratio &amp; Size Presets</label>
    <div class="btns" id="rcPresets">${PRESETS.map(([lbl],i)=>`<button type="button" class="btn btn-sm ${i===0?'primary':''}" data-rcp="${i}">${lbl}</button>`).join('')}</div>
    <div style="text-align:center;margin:10px 0">
      <div class="crop-stage"><canvas id="rcCanvas"></canvas></div>
    </div>
    <div class="row">
      <div class="narrow"><label class="lbl">Crop X</label><input type="number" id="rcX" min="0"></div>
      <div class="narrow"><label class="lbl">Crop Y</label><input type="number" id="rcY" min="0"></div>
      <div class="narrow"><label class="lbl">Crop W</label><input type="number" id="rcW" min="1"></div>
      <div class="narrow"><label class="lbl">Crop H</label><input type="number" id="rcH" min="1"></div>
    </div>
    <div class="row" style="margin-top:10px">
      <div class="narrow"><label class="lbl">Output W (px)</label><input type="number" id="rcOutW" min="1"></div>
      <div class="narrow"><label class="lbl">Output H (px)</label><input type="number" id="rcOutH" min="1"></div>
      <div class="narrow"><label class="lbl">Format</label><select id="rcFmt"><option value="image/png">PNG</option><option value="image/jpeg">JPEG</option><option value="image/webp">WebP</option></select></div>
      <div><label class="lbl">Quality: <span id="rcQVal">92</span>%</label><input type="range" id="rcQ" min="10" max="100" value="92"></div>
    </div>
    <div class="checks"><label><input type="checkbox" id="rcLock" checked> Lock output aspect ratio</label></div>
    <p style="color:var(--muted)" id="rcInfo"></p>
    <div class="btns">
      <button type="button" class="btn primary" id="rcDl">⬇ Download Cropped Image</button>
    </div>
  </div>`;

  let bmp=null,fileName='image',scale=1,ratio='free';
  const crop={x:0,y:0,w:100,h:100};
  let drag=null;

  const clampCrop=()=>{
    crop.w=Math.max(8,Math.min(bmp.width,Math.round(crop.w)));
    crop.h=Math.max(8,Math.min(bmp.height,Math.round(crop.h)));
    crop.x=Math.max(0,Math.min(bmp.width-crop.w,Math.round(crop.x)));
    crop.y=Math.max(0,Math.min(bmp.height-crop.h,Math.round(crop.y)));
  };
  const syncNums=(syncOut=true)=>{
    $('#rcX').value=crop.x;$('#rcY').value=crop.y;$('#rcW').value=crop.w;$('#rcH').value=crop.h;
    if(syncOut){$('#rcOutW').value=crop.w;$('#rcOutH').value=crop.h;}
    $('#rcInfo').textContent=`Source: ${bmp.width}×${bmp.height}px · Crop: ${crop.w}×${crop.h}px → Output: ${$('#rcOutW').value}×${$('#rcOutH').value}px`;
  };
  const draw=()=>{
    if(!bmp)return;
    const cv=$('#rcCanvas'),ctx=cv.getContext('2d');
    const dispW=cv.width,dispH=cv.height;
    ctx.clearRect(0,0,dispW,dispH);
    ctx.drawImage(bmp,0,0,dispW,dispH);
    const rx=crop.x*scale,ry=crop.y*scale,rw=crop.w*scale,rh=crop.h*scale;
    ctx.fillStyle='rgba(10,8,20,0.58)';
    ctx.fillRect(0,0,dispW,ry);
    ctx.fillRect(0,ry+rh,dispW,dispH-(ry+rh));
    ctx.fillRect(0,ry,rx,rh);
    ctx.fillRect(rx+rw,ry,dispW-(rx+rw),rh);
    ctx.strokeStyle='#f5c542';ctx.lineWidth=2;ctx.strokeRect(rx,ry,rw,rh);
    // Corner resize handle
    ctx.fillStyle='#f5c542';
    ctx.fillRect(rx+rw-12,ry+rh-12,14,14);
    ctx.strokeStyle='#14101f';ctx.lineWidth=1.5;ctx.strokeRect(rx+rw-12,ry+rh-12,14,14);
  };
  const applyRatio=r=>{
    ratio=r;
    if(!bmp||r==='free')return;
    let w=crop.w,h=Math.round(w/r);
    if(crop.y+h>bmp.height){h=bmp.height-crop.y;w=Math.round(h*r);}
    if(crop.x+w>bmp.width){w=bmp.width-crop.x;h=Math.round(w/r);}
    crop.w=Math.max(16,w);crop.h=Math.max(16,h);
    clampCrop();syncNums(true);draw();
  };
  const loadFile=async f=>{
    if(!f)return;
    fileName=f.name.replace(/\.\w+$/,'');
    bmp=await createImageBitmap(f);
    const maxDisp=Math.min(760,box.clientWidth-48||700);
    scale=Math.min(1,maxDisp/bmp.width,460/bmp.height);
    const cv=$('#rcCanvas');
    cv.width=Math.max(60,Math.round(bmp.width*scale));
    cv.height=Math.max(60,Math.round(bmp.height*scale));
    crop.x=0;crop.y=0;crop.w=bmp.width;crop.h=bmp.height;
    $('#rcStage').hidden=false;
    if(ratio!=='free')applyRatio(ratio);
    else{clampCrop();syncNums(true);draw();}
  };

  const drop=$('#rcDrop'),fileIn=$('#rcFile');
  drop.addEventListener('click',()=>fileIn.click());
  drop.addEventListener('dragover',e=>{e.preventDefault();drop.classList.add('over');});
  drop.addEventListener('dragleave',()=>drop.classList.remove('over'));
  drop.addEventListener('drop',e=>{e.preventDefault();drop.classList.remove('over');loadFile(e.dataTransfer.files[0]);});
  fileIn.addEventListener('change',()=>loadFile(fileIn.files[0]));

  const ptOf=e=>{
    const r=$('#rcCanvas').getBoundingClientRect();
    return{x:(e.clientX-r.left)*( $('#rcCanvas').width/r.width )/scale, y:(e.clientY-r.top)*( $('#rcCanvas').height/r.height )/scale};
  };
  $('#rcCanvas').addEventListener('pointerdown',e=>{
    if(!bmp)return;
    $('#rcCanvas').setPointerCapture(e.pointerId);
    const p=ptOf(e),tol=20/scale;
    const onCorner=Math.abs(p.x-(crop.x+crop.w))<=tol&&Math.abs(p.y-(crop.y+crop.h))<=tol;
    const inside=p.x>=crop.x&&p.x<=crop.x+crop.w&&p.y>=crop.y&&p.y<=crop.y+crop.h;
    if(onCorner)drag={mode:'resize',sx:p.x,sy:p.y,orig:{...crop}};
    else if(inside)drag={mode:'move',sx:p.x,sy:p.y,orig:{...crop}};
    else drag={mode:'new',sx:Math.max(0,Math.min(bmp.width,p.x)),sy:Math.max(0,Math.min(bmp.height,p.y))};
  });
  $('#rcCanvas').addEventListener('pointermove',e=>{
    if(!drag||!bmp)return;
    const p=ptOf(e);
    if(drag.mode==='move'){
      crop.x=Math.max(0,Math.min(bmp.width-crop.w,drag.orig.x+(p.x-drag.sx)));
      crop.y=Math.max(0,Math.min(bmp.height-crop.h,drag.orig.y+(p.y-drag.sy)));
    }else if(drag.mode==='resize'){
      let nw=Math.max(16,drag.orig.w+(p.x-drag.sx));
      let nh=ratio==='free'?Math.max(16,drag.orig.h+(p.y-drag.sy)):Math.max(16,nw/ratio);
      if(crop.x+nw>bmp.width){nw=bmp.width-crop.x;if(ratio!=='free')nh=nw/ratio;}
      if(crop.y+nh>bmp.height){nh=bmp.height-crop.y;if(ratio!=='free')nw=nh*ratio;}
      crop.w=nw;crop.h=nh;
    }else{
      const cx=Math.max(0,Math.min(bmp.width,p.x)),cy=Math.max(0,Math.min(bmp.height,p.y));
      let nw=Math.max(16,Math.abs(cx-drag.sx)),nh=ratio==='free'?Math.max(16,Math.abs(cy-drag.sy)):nw/ratio;
      crop.x=cx>=drag.sx?drag.sx:Math.max(0,drag.sx-nw);
      crop.y=cy>=drag.sy?drag.sy:Math.max(0,drag.sy-nh);
      crop.w=nw;crop.h=nh;
    }
    clampCrop();syncNums(true);draw();
  });
  $('#rcCanvas').addEventListener('pointerup',()=>{drag=null;});

  $$('#rcPresets [data-rcp]').forEach(b=>b.addEventListener('click',()=>{
    $$('#rcPresets [data-rcp]').forEach(x=>x.classList.remove('primary'));b.classList.add('primary');
    const [,r,tw,th]=PRESETS[+b.dataset.rcp];
    applyRatio(r);
    if(tw&&th){$('#rcOutW').value=tw;$('#rcOutH').value=th;syncNums(false);}
  }));
  ['rcX','rcY','rcW','rcH'].forEach(id=>$('#'+id).addEventListener('input',()=>{
    if(!bmp)return;
    crop.x=+$('#rcX').value||0;crop.y=+$('#rcY').value||0;crop.w=+$('#rcW').value||16;crop.h=+$('#rcH').value||16;
    clampCrop();syncNums(true);draw();
  }));
  $('#rcOutW').addEventListener('input',()=>{
    if($('#rcLock').checked&&crop.w){$('#rcOutH').value=Math.max(1,Math.round((+$('#rcOutW').value||1)*(crop.h/crop.w)));}
    syncNums(false);
  });
  $('#rcOutH').addEventListener('input',()=>{
    if($('#rcLock').checked&&crop.h){$('#rcOutW').value=Math.max(1,Math.round((+$('#rcOutH').value||1)*(crop.w/crop.h)));}
    syncNums(false);
  });
  $('#rcQ').addEventListener('input',e=>{$('#rcQVal').textContent=e.target.value;});
  $('#rcDl').addEventListener('click',()=>{
    if(!bmp)return;
    const ow=Math.max(1,+$('#rcOutW').value||crop.w),oh=Math.max(1,+$('#rcOutH').value||crop.h);
    const fmt=$('#rcFmt').value,ext=fmt.split('/')[1].replace('jpeg','jpg');
    const off=document.createElement('canvas');off.width=ow;off.height=oh;
    const ctx=off.getContext('2d');
    if(fmt==='image/jpeg'){ctx.fillStyle='#fff';ctx.fillRect(0,0,ow,oh);}
    ctx.drawImage(bmp,crop.x,crop.y,crop.w,crop.h,0,0,ow,oh);
    off.toBlob(b=>download(`${fileName}-${ow}x${oh}.${ext}`,b),fmt,+$('#rcQ').value/100);
  });
};

/* ---------- v0.5.0: PDF Merge & Split (lazy-loaded pdf-lib MIT) ---------- */
IMPL['pdf-merge-split']=()=>{
  function parsePageRanges(expr,total){
    const raw=String(expr||'').trim().toLowerCase();
    if(!raw||raw==='all')return Array.from({length:total},(_,i)=>i);
    const out=[];
    for(const part of raw.split(',').map(s=>s.trim()).filter(Boolean)){
      const m=part.match(/^(\d+)(?:\s*-\s*(\d+))?$/);
      if(!m)throw new Error(`Invalid page range "${part}" (use e.g. 1-3, 5)`);
      const a=Number(m[1]),b=m[2]?Number(m[2]):a;
      if(a<1||b<1||a>total||b>total)throw new Error(`Page ${Math.max(a,b)} out of range (PDF has ${total} pages)`);
      if(a<=b)for(let p=a;p<=b;p++)out.push(p-1);
      else for(let p=a;p>=b;p--)out.push(p-1);
    }
    if(!out.length)throw new Error('No pages selected');
    return out;
  }

  let mode='merge',pdfs=[];
  box.innerHTML=`
  <div class="btns" role="tablist">
    <button type="button" class="btn primary" id="pdfModeMerge">📎 Merge PDFs</button>
    <button type="button" class="btn" id="pdfModeSplit">✂ Split / Extract Pages</button>
    <button type="button" class="btn" id="pdfDemoBtn" style="margin-left:auto">📄 Load 3-page Demo PDF</button>
  </div>
  <div style="margin-bottom:12px"><span class="badge badge-safe">🔒 Local pdf-lib (MIT) · Documents never leave your browser</span></div>
  <div class="drop" id="pdfDrop">Drop PDF file(s) here, or click to choose<br><small>100% client-side merge, reorder, range extract &amp; ZIP split</small></div>
  <input type="file" id="pdfFile" accept=".pdf,application/pdf" multiple hidden>
  <div id="pdfList" style="margin:14px 0"></div>
  <div id="pdfSplitOpts" hidden style="background:var(--field);border:1px solid var(--line);border-radius:12px;padding:14px;margin:12px 0">
    <div class="row">
      <div class="narrow"><label class="lbl">Split Mode</label><select id="pdfSplitType"><option value="extract">Extract page range → 1 PDF</option><option value="chunks">Split every N pages → ZIP</option></select></div>
      <div id="pdfRangeWrap"><label class="lbl">Page range (e.g. 1-2, 3)</label><input type="text" id="pdfRange" value="1-2"></div>
      <div id="pdfChunkWrap" hidden class="narrow"><label class="lbl">Pages per chunk</label><input type="number" id="pdfChunkSize" min="1" value="1"></div>
    </div>
  </div>
  <div class="btns">
    <button type="button" class="btn primary" id="pdfRunBtn" disabled>📎 Merge &amp; Download PDF</button>
    <button type="button" class="btn" id="pdfClearBtn">Clear</button>
  </div>
  <p class="err" id="pdfErr"></p>
  <div class="out" id="pdfStatus">Load one or more PDFs (or click “Load 3-page Demo PDF”) to begin.</div>`;

  const renderList=()=>{
    $('#pdfRunBtn').disabled=!pdfs.length;
    $('#pdfRunBtn').textContent=mode==='merge'?'📎 Merge & Download PDF':'✂ Split / Extract & Download';
    $('#pdfSplitOpts').hidden=mode!=='split'||!pdfs.length;
    if(!pdfs.length){$('#pdfList').innerHTML='';return;}
    $('#pdfList').innerHTML=pdfs.map((p,i)=>`
      <div class="row" style="align-items:center;margin:7px 0;background:var(--field);border:1px solid var(--line);border-radius:12px;padding:9px 12px">
        <div style="flex:0 0 28px;font-weight:800;color:var(--accent)">${i+1}</div>
        <div style="flex:2;min-width:150px"><strong>${esc(p.name)}</strong><br><small style="color:var(--muted)">${p.pages} page${p.pages===1?'':'s'} · ${fmtBytes(p.bytes.byteLength)}</small></div>
        ${mode==='merge'?`<div style="flex:1;min-width:120px"><input type="text" data-prange="${i}" value="${esc(p.range)}" placeholder="all or 1-3" aria-label="Page range"></div>`:''}
        <div style="flex:0 0 auto;display:flex;gap:5px">
          ${mode==='merge'?`<button type="button" class="btn btn-sm" data-pup="${i}" ${i===0?'disabled':''}>↑</button><button type="button" class="btn btn-sm" data-pdown="${i}" ${i===pdfs.length-1?'disabled':''}>↓</button>`:''}
          <button type="button" class="btn btn-sm" data-pdel="${i}">✕</button>
        </div>
      </div>`).join('');
    $$('#pdfList [data-prange]').forEach(inp=>inp.addEventListener('input',()=>{pdfs[+inp.dataset.prange].range=inp.value;}));
    $$('#pdfList [data-pup]').forEach(b=>b.addEventListener('click',()=>{const i=+b.dataset.pup;[pdfs[i-1],pdfs[i]]=[pdfs[i],pdfs[i-1]];renderList();}));
    $$('#pdfList [data-pdown]').forEach(b=>b.addEventListener('click',()=>{const i=+b.dataset.pdown;[pdfs[i+1],pdfs[i]]=[pdfs[i],pdfs[i+1]];renderList();}));
    $$('#pdfList [data-pdel]').forEach(b=>b.addEventListener('click',()=>{pdfs.splice(+b.dataset.pdel,1);renderList();}));
  };

  const addPdfBuffers=async items=>{
    $('#pdfErr').textContent='';
    $('#pdfStatus').textContent='Loading pdf-lib locally…';
    try{
      const PDFLib=await ensurePdfLib();
      for(const item of items){
        const doc=await PDFLib.PDFDocument.load(item.bytes);
        if(mode==='split')pdfs=[{name:item.name,bytes:item.bytes,pages:doc.getPageCount(),range:'all'}];
        else pdfs.push({name:item.name,bytes:item.bytes,pages:doc.getPageCount(),range:'all'});
      }
      renderList();
      $('#pdfStatus').textContent=`Ready: ${pdfs.length} PDF${pdfs.length===1?'':'s'} loaded (${pdfs.reduce((a,b)=>a+b.pages,0)} total pages).`;
    }catch(e){$('#pdfErr').textContent=e.message;$('#pdfStatus').textContent='';}
  };

  const loadFiles=async fileList=>{
    const arr=[...(fileList||[])].filter(f=>f.type==='application/pdf'||/\.pdf$/i.test(f.name));
    if(!arr.length)return;
    const loaded=[];
    for(const f of arr)loaded.push({name:f.name,bytes:new Uint8Array(await f.arrayBuffer())});
    await addPdfBuffers(loaded);
  };

  $('#pdfDemoBtn').addEventListener('click',async()=>{
    $('#pdfErr').textContent='';
    $('#pdfStatus').textContent='Loading pdf-lib & generating 3-page demo PDF…';
    try{
      const PDFLib=await ensurePdfLib();
      const doc=await PDFLib.PDFDocument.create();
      for(let p=1;p<=3;p++){
        const pg=doc.addPage([500,320]);
        pg.drawText(`WandTools Local Demo PDF — Page ${p} of 3`,{x:42,y:240,size:18});
        pg.drawText(`Processed 100% client-side with zero uploads.`,{x:42,y:205,size:12});
      }
      const bytes=await doc.save();
      await addPdfBuffers([{name:mode==='merge'&&pdfs.length?`demo-${pdfs.length+1}.pdf`:'wand-demo-3pages.pdf',bytes}]);
    }catch(e){$('#pdfErr').textContent=e.message;}
  });

  const setMode=m=>{
    mode=m;
    $('#pdfModeMerge').classList.toggle('primary',m==='merge');
    $('#pdfModeSplit').classList.toggle('primary',m==='split');
    if(m==='split'&&pdfs.length>1)pdfs=[pdfs[0]];
    renderList();
  };
  $('#pdfModeMerge').addEventListener('click',()=>setMode('merge'));
  $('#pdfModeSplit').addEventListener('click',()=>setMode('split'));
  $('#pdfSplitType').addEventListener('change',e=>{
    const ex=e.target.value==='extract';
    $('#pdfRangeWrap').hidden=!ex;$('#pdfChunkWrap').hidden=ex;
  });
  $('#pdfClearBtn').addEventListener('click',()=>{pdfs=[];$('#pdfErr').textContent='';$('#pdfStatus').textContent='Cleared.';renderList();});
  $('#pdfRunBtn').addEventListener('click',async()=>{
    $('#pdfErr').textContent='';
    try{
      const PDFLib=await ensurePdfLib();
      if(mode==='merge'){
        const out=await PDFLib.PDFDocument.create();
        for(const item of pdfs){
          const src=await PDFLib.PDFDocument.load(item.bytes);
          const idxs=parsePageRanges(item.range,item.pages);
          const copied=await out.copyPages(src,idxs);
          copied.forEach(p=>out.addPage(p));
        }
        const bytes=await out.save();
        download('wandtools-merged.pdf',new Blob([bytes],{type:'application/pdf'}));
        $('#pdfStatus').textContent=`✓ Merged ${out.getPageCount()} pages into wandtools-merged.pdf (${fmtBytes(bytes.byteLength)})`;
        toast('Merged PDF downloaded ✓');
      }else{
        const item=pdfs[0];
        const src=await PDFLib.PDFDocument.load(item.bytes);
        if($('#pdfSplitType').value==='extract'){
          const idxs=parsePageRanges($('#pdfRange').value,item.pages);
          const out=await PDFLib.PDFDocument.create();
          const copied=await out.copyPages(src,idxs);
          copied.forEach(p=>out.addPage(p));
          const bytes=await out.save();
          const name=item.name.replace(/\.pdf$/i,'')+'-extracted.pdf';
          download(name,new Blob([bytes],{type:'application/pdf'}));
          $('#pdfStatus').textContent=`✓ Extracted ${idxs.length} page${idxs.length===1?'':'s'} into ${name} (${fmtBytes(bytes.byteLength)})`;
          toast('Extracted PDF downloaded ✓');
        }else{
          const n=Math.max(1,+$('#pdfChunkSize').value||1);
          const entries=[];
          for(let s=0;s<item.pages;s+=n){
            const out=await PDFLib.PDFDocument.create();
            const idxs=[];for(let k=s;k<Math.min(item.pages,s+n);k++)idxs.push(k);
            const copied=await out.copyPages(src,idxs);
            copied.forEach(p=>out.addPage(p));
            const bytes=await out.save();
            entries.push({name:`${item.name.replace(/\.pdf$/i,'')}-p${s+1}${idxs.length>1?'-'+(s+idxs.length):''}.pdf`,blob:new Blob([bytes],{type:'application/pdf'})});
          }
          download('wandtools-split-pdfs.zip',await makeZip(entries));
          $('#pdfStatus').textContent=`✓ Split into ${entries.length} PDF files → wandtools-split-pdfs.zip`;
          toast('Split PDFs ZIP downloaded 📦');
        }
      }
    }catch(e){$('#pdfErr').textContent=e.message;}
  });

  const drop=$('#pdfDrop'),fileIn=$('#pdfFile');
  drop.addEventListener('click',()=>fileIn.click());
  drop.addEventListener('dragover',e=>{e.preventDefault();drop.classList.add('over');});
  drop.addEventListener('dragleave',()=>drop.classList.remove('over'));
  drop.addEventListener('drop',e=>{e.preventDefault();drop.classList.remove('over');loadFiles(e.dataTransfer.files);});
  fileIn.addEventListener('change',()=>loadFiles(fileIn.files));
};

/* ---------- v0.5.0: HEIC to JPG / PNG Batch Converter ---------- */
IMPL['heic-converter']=()=>{
  const HEIC_CDNS=['https://cdn.jsdelivr.net/npm/heic-to@1/dist/iife/heic-to.js','https://unpkg.com/heic-to@1/dist/iife/heic-to.js'];
  box.innerHTML=`
  <div class="drop" id="hcDrop">Drop iPhone .HEIC / .HEIF photos here (batch supported), or click to choose<br><small>Works on Chrome, Firefox, Edge &amp; Safari — decoded 100% locally in your browser</small></div>
  <input type="file" id="hcFile" accept=".heic,.heif,image/heic,image/heif,image/*" multiple hidden>
  <div class="row" style="margin-top:14px">
    <div class="narrow"><label class="lbl">Output format</label><select id="hcFmt"><option value="image/jpeg">JPEG (.jpg)</option><option value="image/png">PNG (.png)</option><option value="image/webp">WebP (.webp)</option></select></div>
    <div><label class="lbl">Quality: <span id="hcQVal">90</span>%</label><input type="range" id="hcQ" min="10" max="100" value="90"></div>
    <div class="narrow"><label class="lbl">Max width px (opt)</label><input type="number" id="hcMw" min="16" placeholder="Original"></div>
  </div>
  <div class="btns">
    <button type="button" class="btn primary" id="hcConvertBtn" disabled>🔄 Convert All</button>
    <button type="button" class="btn primary" id="hcZipBtn" disabled>📦 Download all (.zip)</button>
    <button type="button" class="btn" id="hcClearBtn">Clear</button>
  </div>
  <p style="color:var(--muted);font-size:13px;margin:6px 0">Decodes natively on Safari, or locally via lazy-loaded <code>heic-to</code> / <code>libheif</code> WASM (<strong>LGPL-3.0</strong>) on Chrome/Firefox/Edge. Photos never leave your device.</p>
  <p class="err" id="hcErr"></p>
  <div id="hcList" class="grid" style="margin-top:14px"></div>`;

  let files=[],results=[];
  const decodeToBlob=async(file,outMime,q,mw)=>{
    let srcBlob=null,bmp=null;
    try{
      bmp=await createImageBitmap(file);
    }catch{
      await loadExternalScript(HEIC_CDNS,()=>window.HeicTo||window.heicTo);
      const fn=typeof window.HeicTo==='function'?window.HeicTo:(window.HeicTo?.heicTo||window.heicTo);
      if(typeof fn!=='function')throw new Error('HEIC decoder failed to initialize');
      const targetType=outMime==='image/webp'?'image/png':outMime;
      srcBlob=await fn({blob:file,type:targetType,quality:q});
      if(outMime!=='image/webp'&&!mw)return srcBlob;
      bmp=await createImageBitmap(srcBlob);
    }
    const scale=mw&&bmp.width>mw?mw/bmp.width:1;
    const c=document.createElement('canvas');
    c.width=Math.max(1,Math.round(bmp.width*scale));c.height=Math.max(1,Math.round(bmp.height*scale));
    const ctx=c.getContext('2d');
    if(outMime==='image/jpeg'){ctx.fillStyle='#fff';ctx.fillRect(0,0,c.width,c.height);}
    ctx.drawImage(bmp,0,0,c.width,c.height);
    return await new Promise(res=>c.toBlob(res,outMime,q));
  };

  const runConvert=async()=>{
    if(!files.length)return;
    $('#hcErr').textContent='';$('#hcZipBtn').disabled=true;results=[];
    const outMime=$('#hcFmt').value,ext=outMime.split('/')[1].replace('jpeg','jpg'),q=+$('#hcQ').value/100,mw=+$('#hcMw').value||0;
    $('#hcList').innerHTML=files.map((f,i)=>`<div class="card app-card" id="hcCard${i}"><strong>${esc(f.name)}</strong><small>${fmtBytes(f.size)}</small><small id="hcSt${i}" style="color:var(--muted)">Converting locally…</small></div>`).join('');
    for(let i=0;i<files.length;i++){
      const f=files[i];
      try{
        const blob=await decodeToBlob(f,outMime,q,mw);
        const name=f.name.replace(/\.(heic|heif|\w+)$/i,'')+'.'+ext;
        results.push({name,blob});
        const url=URL.createObjectURL(blob);
        $(`#hcSt${i}`).innerHTML=`<span class="ok">✓ ${fmtBytes(blob.size)}</span>`;
        const card=$(`#hcCard${i}`);
        const img=document.createElement('img');img.src=url;img.alt=name;img.style.cssText='max-width:100%;max-height:140px;object-fit:contain;border-radius:8px;margin-top:6px';
        const btn=document.createElement('button');btn.type='button';btn.className='btn primary btn-sm';btn.textContent='⬇ Download '+ext.toUpperCase();btn.style.marginTop='8px';
        btn.addEventListener('click',()=>download(name,blob));
        card.append(img,btn);
      }catch(e){$(`#hcSt${i}`).innerHTML=`<span class="err">${esc(e.message)}</span>`;}
    }
    $('#hcZipBtn').disabled=!results.length;
  };

  const add=list=>{
    const arr=[...(list||[])].filter(f=>/\.(heic|heif|jpe?g|png|webp)$/i.test(f.name)||f.type.startsWith('image/'));
    if(!arr.length)return;
    files=[...files,...arr];$('#hcConvertBtn').disabled=false;
    runConvert();
  };
  const drop=$('#hcDrop'),fileIn=$('#hcFile');
  drop.addEventListener('click',()=>fileIn.click());
  drop.addEventListener('dragover',e=>{e.preventDefault();drop.classList.add('over');});
  drop.addEventListener('dragleave',()=>drop.classList.remove('over'));
  drop.addEventListener('drop',e=>{e.preventDefault();drop.classList.remove('over');add(e.dataTransfer.files);});
  fileIn.addEventListener('change',()=>add(fileIn.files));
  $('#hcQ').addEventListener('input',e=>$('#hcQVal').textContent=e.target.value);
  $('#hcConvertBtn').addEventListener('click',runConvert);
  $('#hcZipBtn').addEventListener('click',async()=>{if(results.length)download('wandtools-heic-converted.zip',await makeZip(results));});
  $('#hcClearBtn').addEventListener('click',()=>{files=[];results=[];$('#hcList').innerHTML='';$('#hcConvertBtn').disabled=true;$('#hcZipBtn').disabled=true;});
};

/* ---------- v0.5.0: Image to Text OCR (lazy-loaded Tesseract.js Apache-2.0) ---------- */
IMPL['image-ocr']=()=>{
  const TESS_CDNS=['https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js','https://unpkg.com/tesseract.js@5/dist/tesseract.min.js'];
  box.innerHTML=`
  <div class="drop" id="ocrDrop">Drop an image, click to choose, or press <kbd>Ctrl V</kbd> to paste a screenshot<br><small>Runs locally via Tesseract.js — your image never leaves your device</small></div>
  <input type="file" id="ocrFile" accept="image/*" hidden>
  <div class="row" style="margin-top:14px">
    <div><label class="lbl">Language</label><select id="ocrLang">
      <option value="eng">English (fast)</option>
      <option value="chi_tra">繁體中文 (Traditional Chinese)</option>
      <option value="eng+chi_tra" selected>English + 繁體中文</option>
      <option value="chi_sim">简体中文 (Simplified Chinese)</option>
      <option value="jpn">日本語 (Japanese)</option>
    </select></div>
    <div style="flex:0 0 auto"><button type="button" class="btn" id="ocrSampleBtn">🧪 Load Sample (EN + 繁體中文)</button></div>
  </div>
  <div class="checks"><label><input type="checkbox" id="ocrPre" checked> Enhance contrast &amp; upscale small text (recommended for Chinese / screenshots)</label></div>
  <div id="ocrPreviewWrap" hidden style="margin:10px 0"><img id="ocrPreview" class="preview-img" alt="OCR source"></div>
  <div class="btns">
    <button type="button" class="btn primary" id="ocrRunBtn" disabled>🔍 Extract Text (OCR)</button>
    <button type="button" class="btn" id="ocrCopyBtn">Copy text</button>
    <button type="button" class="btn" id="ocrDlBtn">⬇ Download .txt</button>
  </div>
  <div id="ocrProgWrap" hidden>
    <div class="prog-track"><div class="prog-fill" id="ocrProgBar"></div></div>
    <small id="ocrStatus" style="color:var(--muted)">Initializing…</small>
  </div>
  <div style="margin:8px 0"><span class="badge" id="ocrConf" hidden></span></div>
  <p class="err" id="ocrErr"></p>
  <label class="lbl">Extracted Text</label>
  <textarea id="ocrOut" placeholder="Recognized text will appear here…" spellcheck="false"></textarea>
  <p style="color:var(--muted);font-size:13px;margin:8px 0 0">Powered locally by Tesseract.js (Apache-2.0). First run caches the selected language model in IndexedDB; your image never leaves your device.</p>`;

  let srcCanvas=null,previewUrl='';
  const setSourceCanvas=cv=>{
    srcCanvas=cv;
    $('#ocrPreview').src=cv.toDataURL('image/png');
    $('#ocrPreviewWrap').hidden=false;
    $('#ocrRunBtn').disabled=false;
    $('#ocrErr').textContent='';
  };
  const loadImageSource=async blobOrFile=>{
    if(!blobOrFile)return;
    const bmp=await createImageBitmap(blobOrFile);
    const cv=document.createElement('canvas');cv.width=bmp.width;cv.height=bmp.height;
    cv.getContext('2d').drawImage(bmp,0,0);
    setSourceCanvas(cv);
  };
  const prepareOcrCanvas=()=>{
    if(!$('#ocrPre').checked)return srcCanvas;
    const scale=srcCanvas.width<1400?Math.min(3,1400/srcCanvas.width):1;
    const o=document.createElement('canvas');
    o.width=Math.round(srcCanvas.width*scale);o.height=Math.round(srcCanvas.height*scale);
    const x=o.getContext('2d');
    x.fillStyle='#ffffff';x.fillRect(0,0,o.width,o.height);
    x.filter='grayscale(1) contrast(1.35)';
    x.drawImage(srcCanvas,0,0,o.width,o.height);
    return o;
  };

  $('#ocrSampleBtn').addEventListener('click',()=>{
    const cv=document.createElement('canvas');cv.width=960;cv.height=320;
    const x=cv.getContext('2d');
    x.fillStyle='#ffffff';x.fillRect(0,0,cv.width,cv.height);
    x.fillStyle='#111111';
    x.font='700 42px system-ui,-apple-system,"Microsoft JhengHei","PingFang HK",sans-serif';
    x.fillText('WandTools Local OCR Test',56,115);
    x.font='600 38px "Microsoft JhengHei","PingFang HK",system-ui,sans-serif';
    x.fillText('純本地繁體中文辨識測試：資料絕不上傳',56,210);
    setSourceCanvas(cv);
  });

  $('#ocrRunBtn').addEventListener('click',async()=>{
    if(!srcCanvas)return;
    const btn=$('#ocrRunBtn');btn.disabled=true;$('#ocrErr').textContent='';
    $('#ocrProgWrap').hidden=false;$('#ocrConf').hidden=true;
    $('#ocrProgBar').style.width='5%';$('#ocrStatus').textContent='Loading Tesseract.js locally…';
    let worker=null;
    try{
      const Tesseract=await loadExternalScript(TESS_CDNS,()=>window.Tesseract);
      const lang=$('#ocrLang').value;
      const inputCanvas=prepareOcrCanvas();
      worker=await Tesseract.createWorker(lang,1,{
        logger:m=>{
          if(m.status)$('#ocrStatus').textContent=m.status+(typeof m.progress==='number'?` (${Math.round(m.progress*100)}%)`:'');
          if(typeof m.progress==='number')$('#ocrProgBar').style.width=Math.max(8,Math.round(m.progress*100))+'%';
        }
      });
      const {data}=await worker.recognize(inputCanvas);
      $('#ocrOut').value=(data.text||'').trim();
      $('#ocrProgBar').style.width='100%';
      $('#ocrStatus').textContent='✓ OCR complete';
      $('#ocrConf').hidden=false;
      $('#ocrConf').className='badge '+(data.confidence>=75?'badge-safe':'badge-warn');
      $('#ocrConf').textContent=`Confidence: ${Math.round(data.confidence||0)}%`;
    }catch(e){
      $('#ocrErr').textContent=e.message;
    }finally{
      if(worker)try{await worker.terminate();}catch{}
      btn.disabled=false;
    }
  });

  const drop=$('#ocrDrop'),fileIn=$('#ocrFile');
  drop.addEventListener('click',()=>fileIn.click());
  drop.addEventListener('dragover',e=>{e.preventDefault();drop.classList.add('over');});
  drop.addEventListener('dragleave',()=>drop.classList.remove('over'));
  drop.addEventListener('drop',e=>{e.preventDefault();drop.classList.remove('over');loadImageSource(e.dataTransfer.files[0]);});
  fileIn.addEventListener('change',()=>loadImageSource(fileIn.files[0]));
  document.addEventListener('paste',e=>{
    if(document.body.dataset.tool!=='image-ocr')return;
    const item=[...(e.clipboardData?.items||[])].find(it=>it.type.startsWith('image/'));
    if(item)loadImageSource(item.getAsFile());
  });
  $('#ocrCopyBtn').addEventListener('click',()=>copyText($('#ocrOut').value));
  $('#ocrDlBtn').addEventListener('click',()=>download('ocr-text.txt',$('#ocrOut').value));
};


/* ---------- v0.6.0: Document to Markdown for LLMs ---------- */
async function buildSampleDocxBlob(){
  const enc=new TextEncoder();
  const contentTypes='<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>';
  const rootRels='<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>';
  const docRels='<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rIdLink1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="https://wandtools.com" TargetMode="External"/></Relationships>';
  const numbering='<?xml version="1.0" encoding="UTF-8"?><w:numbering xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:abstractNum w:abstractNumId="0"><w:lvl w:ilvl="0"><w:numFmt w:val="bullet"/></w:lvl></w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num></w:numbering>';
  const docXml='<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><w:body>'+
    '<w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>Product Spec: Local Workbench</w:t></w:r></w:p>'+
    '<w:p><w:r><w:t xml:space="preserve">Convert </w:t></w:r><w:r><w:rPr><w:b/></w:rPr><w:t>Word</w:t></w:r><w:r><w:t xml:space="preserve"> and </w:t></w:r><w:r><w:rPr><w:i/></w:rPr><w:t>PDF</w:t></w:r><w:r><w:t xml:space="preserve"> files at </w:t></w:r><w:hyperlink r:id="rIdLink1"><w:r><w:t>WandTools</w:t></w:r></w:hyperlink><w:r><w:t>.</w:t></w:r></w:p>'+
    '<w:p><w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr></w:pPr><w:r><w:t>Zero server uploads</w:t></w:r></w:p>'+
    '<w:p><w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr></w:pPr><w:r><w:t>Clean GFM tables and lists</w:t></w:r></w:p>'+
    '<w:tbl>'+
      '<w:tr><w:tc><w:p><w:r><w:t>Format</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>Engine</w:t></w:r></w:p></w:tc></w:tr>'+
      '<w:tr><w:tc><w:p><w:r><w:t>.docx</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>Browser XML parser</w:t></w:r></w:p></w:tc></w:tr>'+
      '<w:tr><w:tc><w:p><w:r><w:t>.pdf</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>Local PDF.js</w:t></w:r></w:p></w:tc></w:tr>'+
    '</w:tbl>'+
    '</w:body></w:document>';
  return makeZip([
    {name:'[Content_Types].xml',bytes:enc.encode(contentTypes)},
    {name:'_rels/.rels',bytes:enc.encode(rootRels)},
    {name:'word/_rels/document.xml.rels',bytes:enc.encode(docRels)},
    {name:'word/numbering.xml',bytes:enc.encode(numbering)},
    {name:'word/document.xml',bytes:enc.encode(docXml)}
  ],{compress:true});
}
function xmlKids(el,tag){return [...(el?.children||[])].filter(c=>c.localName===tag);}
function xmlAttr(el,name){return el?.getAttribute('w:'+name)||el?.getAttribute('r:'+name)||el?.getAttribute(name)||'';}
async function docxBufferToMarkdown(buf,opts={}){
  const {entries}=readZip(buf);
  const byName=n=>entries.find(e=>e.name.toLowerCase()===n.toLowerCase());
  const docEntry=byName('word/document.xml');
  if(!docEntry)throw new Error('Missing word/document.xml — is this a valid .docx file?');
  const dec=new TextDecoder();
  const parser=new DOMParser();
  const docXml=parser.parseFromString(dec.decode(await docEntry.bytes()),'application/xml');
  const relMap={};
  const relEntry=byName('word/_rels/document.xml.rels');
  if(relEntry){
    const relXml=parser.parseFromString(dec.decode(await relEntry.bytes()),'application/xml');
    for(const r of xmlKids(relXml.documentElement,'Relationship')){
      const id=r.getAttribute('Id'),target=r.getAttribute('Target');
      if(id&&target)relMap[id]=target;
    }
  }
  const numFmts={};
  const numEntry=byName('word/numbering.xml');
  if(numEntry){
    const nXml=parser.parseFromString(dec.decode(await numEntry.bytes()),'application/xml');
    const absFmt={};
    for(const an of xmlKids(nXml.documentElement,'abstractNum')){
      const aid=xmlAttr(an,'abstractNumId');
      const lvl=xmlKids(an,'lvl')[0];
      const nf=lvl?xmlKids(lvl,'numFmt')[0]:null;
      if(aid&&nf)absFmt[aid]=xmlAttr(nf,'val');
    }
    for(const num of xmlKids(nXml.documentElement,'num')){
      const nid=xmlAttr(num,'numId');
      const ref=xmlKids(num,'abstractNumId')[0];
      if(nid&&ref)numFmts[nid]=absFmt[xmlAttr(ref,'val')]||'bullet';
    }
  }
  const runToMd=r=>{
    const rPr=xmlKids(r,'rPr')[0];
    let txt='';
    for(const c of r.children||[]){
      if(c.localName==='t')txt+=c.textContent||'';
      else if(c.localName==='tab')txt+='\t';
      else if(c.localName==='br')txt+='\n';
    }
    if(!txt)return '';
    if(!rPr)return txt;
    const has=n=>xmlKids(rPr,n).length>0&&xmlAttr(xmlKids(rPr,n)[0],'val')!=='0'&&xmlAttr(xmlKids(rPr,n)[0],'val')!=='false';
    const fontEl=xmlKids(rPr,'rFonts')[0];
    const mono=fontEl&&/mono|consolas|courier|menlo/i.test(xmlAttr(fontEl,'ascii')+' '+xmlAttr(fontEl,'hAnsi'));
    if(mono&&!txt.includes('`'))txt='`'+txt+'`';
    if(has('strike'))txt='~~'+txt+'~~';
    if(has('b')&&has('i'))txt='***'+txt.trim()+'***';
    else if(has('b'))txt='**'+txt.trim()+'**';
    else if(has('i'))txt='*'+txt.trim()+'*';
    return txt;
  };
  const paraInline=p=>{
    let out='';
    for(const c of p.children||[]){
      if(c.localName==='r')out+=runToMd(c);
      else if(c.localName==='hyperlink'){
        const rid=xmlAttr(c,'id');
        const url=relMap[rid]||'';
        const inner=xmlKids(c,'r').map(runToMd).join('').trim();
        out+=(!opts.stripLinks&&url)?`[${inner||url}](${url})`:inner;
      }
    }
    return out.trim();
  };
  const body=xmlKids(docXml.documentElement,'body')[0];
  if(!body)return '';
  const blocks=[];let olCount=0;
  for(const node of body.children||[]){
    if(node.localName==='p'){
      const txt=paraInline(node);
      if(!txt){olCount=0;continue;}
      const pPr=xmlKids(node,'pPr')[0];
      const styleEl=pPr?xmlKids(pPr,'pStyle')[0]:null;
      const st=styleEl?xmlAttr(styleEl,'val'):'';
      const numPr=pPr?xmlKids(pPr,'numPr')[0]:null;
      const hm=st.match(/^(?:Heading|heading)\s*([1-6])$/);
      if(st==='Title'){olCount=0;blocks.push('# '+txt);}
      else if(st==='Subtitle'){olCount=0;blocks.push('## '+txt);}
      else if(hm){olCount=0;blocks.push('#'.repeat(Number(hm[1]))+' '+txt);}
      else if(numPr){
        const nid=xmlAttr(xmlKids(numPr,'numId')[0],'val');
        const ilvl=Number(xmlAttr(xmlKids(numPr,'ilvl')[0],'val')||0);
        const pad='  '.repeat(Math.min(ilvl,4));
        const fmt=numFmts[nid]||'bullet';
        if(fmt==='decimal'||fmt==='lowerLetter'||fmt==='upperLetter')blocks.push(`${pad}${++olCount}. ${txt}`);
        else{olCount=0;blocks.push(`${pad}- ${txt}`);}
      }else{olCount=0;blocks.push(txt);}
    }else if(node.localName==='tbl'){
      olCount=0;
      const rows=xmlKids(node,'tr').map(tr=>xmlKids(tr,'tc').map(tc=>xmlKids(tc,'p').map(paraInline).filter(Boolean).join(' ').replace(/\|/g,'\\|').trim()));
      if(rows.length){
        const cols=Math.max(...rows.map(r=>r.length));
        const pad=r=>Array.from({length:cols},(_,i)=>r[i]??'');
        blocks.push([`| ${pad(rows[0]).join(' | ')} |`,`| ${Array(cols).fill('---').join(' | ')} |`,...rows.slice(1).map(r=>`| ${pad(r).join(' | ')} |`)].join('\n'));
      }
    }
  }
  return blocks.join('\n\n').replace(/\n{3,}/g,'\n\n').trim();
}
async function pdfBufferToMarkdown(buf,onStatus){
  onStatus?.('Loading PDF.js locally…');
  const lib=await ensurePdfJs();
  const doc=await lib.getDocument({data:buf instanceof Uint8Array?buf:new Uint8Array(buf)}).promise;
  const pages=[];let totalChars=0;
  for(let p=1;p<=doc.numPages;p++){
    onStatus?.(`Extracting page ${p} / ${doc.numPages}…`);
    const page=await doc.getPage(p);
    const tc=await page.getTextContent();
    const items=tc.items.filter(it=>it.str&&it.str.trim()).map(it=>({
      str:it.str,
      x:it.transform[4],
      y:it.transform[5],
      h:Math.abs(it.transform[3]||it.height||10)
    }));
    if(!items.length)continue;
    const heights=items.map(i=>Math.round(i.h*10)/10).sort((a,b)=>a-b);
    const bodyH=heights[Math.floor(heights.length/2)]||11;
    // Group text items into horizontal lines by Y coordinate
    items.sort((a,b)=>Math.abs(b.y-a.y)>3?b.y-a.y:a.x-b.x);
    const lines=[];
    for(const it of items){
      const last=lines[lines.length-1];
      if(last&&Math.abs(last.y-it.y)<=Math.max(3,bodyH*0.35)){
        last.text+=(last.text.endsWith(' ')||it.str.startsWith(' ')?'':' ')+it.str;
        last.maxH=Math.max(last.maxH,it.h);
      }else lines.push({y:it.y,text:it.str.trim(),maxH:it.h});
    }
    const mdLines=lines.map(l=>{
      const t=l.text.replace(/\s+/g,' ').trim();
      totalChars+=t.length;
      if(l.maxH>=bodyH*1.35&&t.length<120)return '# '+t;
      if(l.maxH>=bodyH*1.15&&t.length<120)return '## '+t;
      return t;
    });
    pages.push((doc.numPages>1?`<!-- Page ${p} -->\n`:'')+mdLines.join('\n\n'));
  }
  return {markdown:pages.join('\n\n---\n\n').trim(),pages:doc.numPages,chars:totalChars};
}
function simpleMdPreview(md){
  return esc(md)
    .replace(/^###### (.+)$/gm,'<h6>$1</h6>').replace(/^##### (.+)$/gm,'<h5>$1</h5>')
    .replace(/^#### (.+)$/gm,'<h4>$1</h4>').replace(/^### (.+)$/gm,'<h3>$1</h3>')
    .replace(/^## (.+)$/gm,'<h2>$1</h2>').replace(/^# (.+)$/gm,'<h1>$1</h1>')
    .replace(/```[\w-]*\n([\s\S]*?)```/g,'<pre><code>$1</code></pre>')
    .replace(/`([^`]+)`/g,'<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g,'<strong>$1</strong>').replace(/\*([^*]+)\*/g,'<em>$1</em>')
    .replace(/\[([^\]]+)\]\((https?:\/\/[^)]+)\)/g,'<a href="$2" target="_blank" rel="noopener">$1</a>')
    .replace(/^---$/gm,'<hr>').replace(/^- (.+)$/gm,'<li>$1</li>')
    .replace(/\n{2,}/g,'<br><br>');
}

IMPL['doc-to-markdown']=()=>{
  const SAMPLE_HTML=`<!doctype html><html><body><nav><a href="/">Home</a> | <a href="/pricing">Pricing</a></nav>
<main><article><h1>Local-First Document Parsing</h1>
<p>Convert messy web pages into <strong>clean Markdown</strong> with <em>zero server uploads</em> for <a href="https://wandtools.com">LLM prompts</a>.</p>
<h2>Why Markdown saves tokens</h2>
<ul><li>Removes <code>&lt;nav&gt;</code>, scripts, and boilerplate HTML</li><li>Keeps tables, headings, and code fences intact</li></ul>
<table><tr><th>Input</th><th>Output</th></tr><tr><td>HTML / Word</td><td>Clean GFM Markdown</td></tr><tr><td>PDF</td><td>Structured text</td></tr></table>
<pre><code class="language-js">const md = wand.text.htmlToMarkdown(rawHtml);</code></pre>
</article></main><footer>Copyright 2026 Example Corp</footer></body></html>`;
  let tab='file',viewMode='raw',rawMd='',rawInputLen=0,sourceName='document';
  box.innerHTML=`
  <div class="tab-row">
    <button type="button" class="btn primary btn-sm" data-dtab="file">📄 Upload (.docx / .pdf / .html / .txt)</button>
    <button type="button" class="btn btn-sm" data-dtab="paste">📋 Paste HTML / Rich Text</button>
  </div>
  <div id="dmFilePane">
    <div class="drop" id="dmDrop">Drop a <strong>.docx</strong>, <strong>.pdf</strong>, <strong>.html</strong>, or <strong>.txt</strong> file here, or click to browse<br><small>100% local conversion — files never leave your browser</small></div>
    <input type="file" id="dmFile" accept=".docx,.pdf,.html,.htm,.txt,.md,text/html,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document" hidden>
  </div>
  <div id="dmPastePane" hidden>
    <label class="lbl">Paste HTML or copy rich text straight from a web page / Word</label>
    <textarea id="dmHtmlIn" style="min-height:140px" placeholder="<h1>Title</h1><p>Paste HTML or rich formatted text here…</p>"></textarea>
  </div>
  <div class="btns" style="margin:12px 0">
    <button type="button" class="btn btn-sm" id="dmSampleHtml">Sample HTML article</button>
    <button type="button" class="btn btn-sm" id="dmSampleDocx">Sample .docx</button>
    <button type="button" class="btn btn-sm" id="dmSamplePdf">Sample .pdf</button>
  </div>
  <div class="row" style="margin-bottom:10px;align-items:center">
    <label style="display:flex;gap:7px;align-items:center;cursor:pointer"><input type="checkbox" id="dmClean" checked> Strip nav / footer / scripts</label>
    <label style="display:flex;gap:7px;align-items:center;cursor:pointer"><input type="checkbox" id="dmFront"> Add YAML frontmatter</label>
    <label style="display:flex;gap:7px;align-items:center;cursor:pointer"><input type="checkbox" id="dmStripMedia"> Text-only (strip links &amp; images)</label>
  </div>
  <p id="dmStatus" style="color:var(--muted);font-size:13.5px;margin:4px 0"></p>
  <p class="err" id="dmErr"></p>
  <div class="demo-head" style="margin:10px 0 6px">
    <div id="dmStats" style="display:flex;gap:6px;flex-wrap:wrap"></div>
    <div class="btns" style="margin:0">
      <button type="button" class="btn btn-sm primary" data-dview="raw">Markdown</button>
      <button type="button" class="btn btn-sm" data-dview="prev">Preview</button>
    </div>
  </div>
  <textarea id="dmOut" style="min-height:220px" readonly placeholder="Clean Markdown output will appear here…"></textarea>
  <div id="dmPreview" class="md-preview" hidden></div>
  <div class="btns" style="margin-top:12px">
    <button type="button" class="btn primary" id="dmCopy">Copy Markdown</button>
    <button type="button" class="btn" id="dmDl">⬇ Download .md</button>
    <button type="button" class="btn" id="dmSendTok">Send to Token Counter →</button>
  </div>`;

  const applyOutput=(md,inLen,name)=>{
    rawMd=md;rawInputLen=inLen||0;sourceName=(name||'document').replace(/\.[^.]+$/,'');
    let finalMd=md;
    if($('#dmFront').checked&&md){
      finalMd=`---\nsource: ${JSON.stringify(name||'pasted-content')}\nconverted: ${new Date().toISOString().slice(0,10)}\n---\n\n${md}`;
    }
    $('#dmOut').value=finalMd;
    $('#dmPreview').innerHTML=simpleMdPreview(finalMd);
    const est=window.wand.text.estimateTokens(finalMd);
    const rawEst=inLen>finalMd.length?window.wand.text.estimateTokens('x'.repeat(Math.min(inLen,20000))).o200k*(inLen>20000?inLen/20000:1):0;
    const saved=rawEst>est.o200k?Math.round((1-est.o200k/rawEst)*100):0;
    $('#dmStats').innerHTML=finalMd
      ?`<span class="badge badge-safe">~${est.o200k.toLocaleString()} tokens (o200k)</span><span class="badge">${est.chars.toLocaleString()} chars · ${est.words.toLocaleString()} words</span>`+(saved>3?`<span class="badge badge-sandbox">~${saved}% smaller than raw HTML</span>`:'')
      :'';
  };
  const convertHtml=(html,name='pasted.html')=>{
    const md=window.wand.text.htmlToMarkdown(html,{
      stripBoilerplate:$('#dmClean').checked,
      stripLinks:$('#dmStripMedia').checked,
      stripImages:$('#dmStripMedia').checked
    });
    applyOutput(md,html.length,name);
    $('#dmErr').textContent='';$('#dmStatus').textContent=`✓ Converted ${name} locally`;
  };
  let lastFile=null;
  const processFile=async f=>{
    if(!f)return;
    lastFile=f;$('#dmErr').textContent='';$('#dmStatus').textContent=`Reading ${f.name}…`;
    try{
      const ext=(f.name.split('.').pop()||'').toLowerCase();
      if(ext==='docx'){
        const md=await docxBufferToMarkdown(await f.arrayBuffer(),{stripLinks:$('#dmStripMedia').checked});
        applyOutput(md,0,f.name);$('#dmStatus').textContent=`✓ Converted ${f.name} (${fmtSize(f.size)}) locally`;
      }else if(ext==='pdf'){
        const res=await pdfBufferToMarkdown(await f.arrayBuffer(),msg=>{$('#dmStatus').textContent=msg;});
        applyOutput(res.markdown,0,f.name);
        $('#dmStatus').innerHTML=res.chars===0
          ?'⚠ No embedded text found (likely a scanned PDF). Try <a href="/tools/image-ocr/">Image to Text (OCR) →</a>'
          :`✓ Extracted ${res.pages} page(s) from ${esc(f.name)} locally`;
      }else if(ext==='html'||ext==='htm'){
        convertHtml(await f.text(),f.name);
      }else{
        const txt=await f.text();
        applyOutput(txt.trim(),0,f.name);$('#dmStatus').textContent=`✓ Loaded ${f.name}`;
      }
    }catch(e){$('#dmErr').textContent=e.message;$('#dmStatus').textContent='';}
  };
  $$('[data-dtab]').forEach(b=>b.addEventListener('click',()=>{
    tab=b.dataset.dtab;
    $$('[data-dtab]').forEach(x=>x.classList.toggle('primary',x===b));
    $('#dmFilePane').hidden=tab!=='file';$('#dmPastePane').hidden=tab!=='paste';
  }));
  $$('[data-dview]').forEach(b=>b.addEventListener('click',()=>{
    viewMode=b.dataset.dview;
    $$('[data-dview]').forEach(x=>x.classList.toggle('primary',x===b));
    $('#dmOut').hidden=viewMode!=='raw';$('#dmPreview').hidden=viewMode!=='prev';
  }));
  const drop=$('#dmDrop'),fin=$('#dmFile');
  drop.addEventListener('click',()=>fin.click());
  drop.addEventListener('dragover',e=>{e.preventDefault();drop.classList.add('over');});
  drop.addEventListener('dragleave',()=>drop.classList.remove('over'));
  drop.addEventListener('drop',e=>{e.preventDefault();drop.classList.remove('over');processFile(e.dataTransfer.files[0]);});
  fin.addEventListener('change',()=>processFile(fin.files[0]));
  $('#dmHtmlIn').addEventListener('paste',e=>{
    const html=e.clipboardData?.getData('text/html');
    if(html){e.preventDefault();$('#dmHtmlIn').value=html;convertHtml(html,'clipboard.html');}
  });
  $('#dmHtmlIn').addEventListener('input',()=>convertHtml($('#dmHtmlIn').value,'pasted.html'));
  ['dmClean','dmFront','dmStripMedia'].forEach(id=>$('#'+id).addEventListener('change',()=>{
    if(id==='dmFront'){applyOutput(rawMd,rawInputLen,sourceName);return;}
    if(tab==='paste'&&$('#dmHtmlIn').value)convertHtml($('#dmHtmlIn').value,'pasted.html');
    else if(lastFile)processFile(lastFile);
  }));
  $('#dmSampleHtml').addEventListener('click',()=>{
    $('[data-dtab="paste"]').click();$('#dmHtmlIn').value=SAMPLE_HTML;convertHtml(SAMPLE_HTML,'sample-article.html');
  });
  $('#dmSampleDocx').addEventListener('click',async()=>{
    const blob=await buildSampleDocxBlob();
    await processFile(new File([blob],'sample-spec.docx',{type:'application/vnd.openxmlformats-officedocument.wordprocessingml.document'}));
  });
  $('#dmSamplePdf').addEventListener('click',async()=>{
    const bytes=makeSampleTwoPagePdf();
    await processFile(new File([bytes],'sample-report.pdf',{type:'application/pdf'}));
  });
  $('#dmCopy').addEventListener('click',()=>copyText($('#dmOut').value));
  $('#dmDl').addEventListener('click',()=>download(sourceName+'.md',$('#dmOut').value,'text/markdown'));
  $('#dmSendTok').addEventListener('click',()=>{
    if(!$('#dmOut').value){toast('Convert a document first');return;}
    try{sessionStorage.setItem('wand_tok_in',$('#dmOut').value);}catch{}
    location.href='/tools/llm-token-counter/';
  });
};

/* ---------- v0.6.0: LLM Token Counter & Cost Calculator ---------- */
IMPL['llm-token-counter']=()=>{
  const MODELS=[
    {id:'gpt-4o',name:'GPT-4o',vendor:'OpenAI',fam:'o200k',ctx:128000,inP:2.50,outP:10.00,cacheDisc:0.50},
    {id:'gpt-4o-mini',name:'GPT-4o-mini',vendor:'OpenAI',fam:'o200k',ctx:128000,inP:0.15,outP:0.60,cacheDisc:0.50},
    {id:'o3-mini',name:'o3-mini',vendor:'OpenAI',fam:'o200k',ctx:200000,inP:1.10,outP:4.40,cacheDisc:0.50},
    {id:'claude-sonnet',name:'Claude Sonnet',vendor:'Anthropic',fam:'claude',ctx:200000,inP:3.00,outP:15.00,cacheDisc:0.90},
    {id:'claude-haiku',name:'Claude Haiku',vendor:'Anthropic',fam:'claude',ctx:200000,inP:0.80,outP:4.00,cacheDisc:0.90},
    {id:'claude-opus',name:'Claude Opus',vendor:'Anthropic',fam:'claude',ctx:200000,inP:15.00,outP:75.00,cacheDisc:0.90},
    {id:'gemini-pro',name:'Gemini Pro',vendor:'Google',fam:'gemini',ctx:1000000,inP:1.25,outP:10.00,cacheDisc:0.75},
    {id:'gemini-flash',name:'Gemini Flash',vendor:'Google',fam:'gemini',ctx:1000000,inP:0.30,outP:2.50,cacheDisc:0.75},
    {id:'gemini-lite',name:'Gemini Flash-Lite',vendor:'Google',fam:'gemini',ctx:1000000,inP:0.10,outP:0.40,cacheDisc:0.75},
    {id:'deepseek-v3',name:'DeepSeek-V3',vendor:'DeepSeek',fam:'cl100k',ctx:128000,inP:0.27,outP:1.10,cacheDisc:0.74},
    {id:'deepseek-r1',name:'DeepSeek-R1',vendor:'DeepSeek',fam:'cl100k',ctx:128000,inP:0.55,outP:2.19,cacheDisc:0.74}
  ];
  const SAMPLES={
    en:'Summarize the key architectural decisions behind a local-first browser workbench that executes user-submitted JavaScript inside a null-origin sandboxed iframe with strict CSP headers and zero network access.',
    ts:'export async function runPipeline<T>(steps: Step[], input: T): Promise<T> {\n  let state: unknown = input;\n  for (const step of steps) {\n    state = await step.transform(state, step.params);\n  }\n  return state as T;\n}',
    zh:'請幫我把以下會議紀要整理成重點摘要、待辦事項（含負責人與截止日期），以及下週需要追蹤的風險項目。所有資料皆在瀏覽器本地端計算，不會上傳至任何伺服器。',
    json:'{\n  "model": "gpt-4o",\n  "temperature": 0.2,\n  "messages": [\n    {"role": "system", "content": "Be concise and return valid JSON."},\n    {"role": "user", "content": "List 3 privacy advantages of local-first web apps."}\n  ]\n}'
  };
  let prefill=SAMPLES.en;
  try{const s=sessionStorage.getItem('wand_tok_in');if(s){prefill=s;sessionStorage.removeItem('wand_tok_in');}}catch{}
  box.innerHTML=`
  <div class="btns" style="margin:0 0 8px">
    <button type="button" class="btn btn-sm" data-tsamp="en">Sample: English</button>
    <button type="button" class="btn btn-sm" data-tsamp="ts">Sample: TypeScript</button>
    <button type="button" class="btn btn-sm" data-tsamp="zh">Sample: 繁體中文</button>
    <button type="button" class="btn btn-sm" data-tsamp="json">Sample: JSON</button>
    <label class="btn btn-sm" style="cursor:pointer">📂 Load file<input type="file" id="tkFile" accept=".txt,.md,.json,.csv,.js,.ts,.py,.html,.xml,.yaml,.yml" hidden></label>
    <button type="button" class="btn btn-sm" id="tkClear">Clear</button>
  </div>
  <textarea id="tkIn" style="min-height:150px" spellcheck="false" placeholder="Paste your prompt, document, or code here…">${esc(prefill)}</textarea>
  <div class="row" style="margin-top:12px">
    <div><label class="lbl">Active Tokenizer</label><select id="tkFam">
      <option value="o200k">GPT-4o / o3 (o200k)</option>
      <option value="claude">Claude (Sonnet / Haiku / Opus)</option>
      <option value="gemini">Gemini (Pro / Flash)</option>
      <option value="cl100k">GPT-4 / DeepSeek (cl100k)</option>
    </select></div>
    <div class="narrow"><label class="lbl">Output tokens / call</label><input type="number" id="tkOut" value="500" min="0" max="200000">
      <div class="pill-row"><button type="button" class="btn btn-sm" data-tout="250">250</button><button type="button" class="btn btn-sm" data-tout="1000">1K</button><button type="button" class="btn btn-sm" data-tout="4000">4K</button><button type="button" class="btn btn-sm" data-tout="16000">16K</button></div>
    </div>
    <div class="narrow"><label class="lbl">Requests / Runs</label><input type="number" id="tkRuns" value="1" min="1" max="10000000">
      <div class="pill-row"><button type="button" class="btn btn-sm" data-trun="1">1</button><button type="button" class="btn btn-sm" data-trun="100">100</button><button type="button" class="btn btn-sm" data-trun="1000">1K</button><button type="button" class="btn btn-sm" data-trun="10000">10K</button></div>
    </div>
    <div><label class="lbl">Prompt Cache Hit: <span id="tkCacheLbl">0%</span></label><input type="range" id="tkCache" min="0" max="90" step="5" value="0"></div>
  </div>
  <div class="row" style="margin:14px 0" id="tkKpis"></div>
  <div class="bar-track" title="Context window usage"><div class="bar-fill" id="tkCtxBar"></div></div>
  <p id="tkCtxText" style="color:var(--muted);font-size:13px;margin:4px 0 14px"></p>
  <div style="overflow-x:auto">
    <table class="kv" style="min-width:580px">
      <thead><tr><th style="text-align:left">Model</th><th style="text-align:right">Input Tok</th><th style="text-align:right">$/Call</th><th style="text-align:right" id="tkTotalHead">Total (1×)</th><th style="text-align:right">Context</th></tr></thead>
      <tbody id="tkTable"></tbody>
    </table>
  </div>
  <div class="row" style="margin-top:12px;align-items:end">
    <div><label class="lbl">Custom Model $/1M Input</label><input type="number" id="tkCustIn" value="1.00" step="0.05" min="0"></div>
    <div><label class="lbl">Custom Model $/1M Output</label><input type="number" id="tkCustOut" value="5.00" step="0.05" min="0"></div>
    <div id="tkCustRes" style="font-weight:700;padding-bottom:10px"></div>
  </div>
  <details style="margin-top:14px" open><summary style="cursor:pointer;font-weight:700;color:var(--muted)">Visual Token Breakdown (first 600 chunks)</summary>
    <div class="tok-vis" id="tkVis" style="margin-top:8px"></div>
  </details>
  <p style="color:var(--muted);font-size:12.5px;margin-top:10px">Note: Counts use a fast local BPE-inspired heuristic (~±5% of exact server tokenizers) so zero data leaves your browser. API prices fluctuate — adjust via the Custom Model inputs above if needed.</p>`;

  const fmtUsd=v=>v===0?'$0.00':v<0.0001?'$'+v.toFixed(6):v<0.01?'$'+v.toFixed(4):'$'+v.toFixed(v<10?3:2);
  const update=()=>{
    const text=$('#tkIn').value;
    const est=window.wand.text.estimateTokens(text);
    const fam=$('#tkFam').value;
    const outTok=Math.max(0,Number($('#tkOut').value)||0);
    const runs=Math.max(1,Number($('#tkRuns').value)||1);
    const cachePct=Number($('#tkCache').value)||0;
    $('#tkCacheLbl').textContent=cachePct+'%';
    $('#tkTotalHead').textContent=`Total (${runs.toLocaleString()}×)`;
    const activeTok=est[fam]||0;
    const ctxWin=fam==='gemini'?1000000:fam==='claude'?200000:128000;
    const pct=Math.min(100,(activeTok/ctxWin)*100);
    $('#tkKpis').innerHTML=`
      <div class="tool-box" style="padding:12px 14px"><div class="lbl">Estimated Tokens (${fam})</div><div style="font-size:28px;font-weight:800">${activeTok.toLocaleString()}</div></div>
      <div class="tool-box" style="padding:12px 14px"><div class="lbl">Characters / Words</div><div style="font-size:22px;font-weight:750">${est.chars.toLocaleString()} / ${est.words.toLocaleString()}</div></div>
      <div class="tool-box" style="padding:12px 14px"><div class="lbl">UTF-8 Bytes / Lines</div><div style="font-size:22px;font-weight:750">${est.bytes.toLocaleString()} / ${est.lines.toLocaleString()}</div></div>`;
    $('#tkCtxBar').style.width=pct+'%';
    $('#tkCtxBar').style.background=pct>85?'var(--red)':pct>60?'var(--warn)':'linear-gradient(90deg,var(--accent),var(--violet))';
    $('#tkCtxText').textContent=`${activeTok.toLocaleString()} / ${ctxWin.toLocaleString()} tokens (${pct.toFixed(2)}% of active model context window)`;

    const cFrac=cachePct/100;
    $('#tkTable').innerHTML=MODELS.map(m=>{
      const inT=est[m.fam]||0;
      const effIn=(inT*(1-cFrac))+(inT*cFrac*(1-m.cacheDisc));
      const callCost=(effIn/1e6)*m.inP+(outTok/1e6)*m.outP;
      const totCost=callCost*runs;
      const ctxPct=(inT/m.ctx)*100;
      return `<tr${m.fam===fam?' style="background:rgba(167,139,250,.09)"':''}><td><strong>${m.name}</strong> <small style="color:var(--muted)">${m.vendor} · $${m.inP}/$${m.outP}</small></td><td style="text-align:right;font-family:ui-monospace,monospace">${inT.toLocaleString()}</td><td style="text-align:right;font-family:ui-monospace,monospace">${fmtUsd(callCost)}</td><td style="text-align:right;font-weight:700;font-family:ui-monospace,monospace">${fmtUsd(totCost)}</td><td style="text-align:right;color:${ctxPct>90?'var(--red)':'var(--muted)'}">${ctxPct.toFixed(2)}%</td></tr>`;
    }).join('');
    const custIn=Math.max(0,Number($('#tkCustIn').value)||0),custOut=Math.max(0,Number($('#tkCustOut').value)||0);
    const custCall=(activeTok/1e6)*custIn+(outTok/1e6)*custOut;
    $('#tkCustRes').textContent=`Custom: ${fmtUsd(custCall)} / call · ${fmtUsd(custCall*runs)} total`;
    $('#tkVis').innerHTML=est.segments.slice(0,600).map((sg,i)=>{
      const disp=esc(sg.text).replace(/ /g,'·').replace(/\n/g,'↵\n');
      return `<span class="tok-chip t${i%5}" title="${sg.tokens} est. token(s)">${disp}</span>`;
    }).join('')+(est.segments.length>600?`<span class="badge" style="margin:4px">… +${(est.segments.length-600).toLocaleString()} more chunks</span>`:'');
  };
  ['tkIn','tkFam','tkOut','tkRuns','tkCache','tkCustIn','tkCustOut'].forEach(id=>{
    $('#'+id).addEventListener(id==='tkFam'?'change':'input',update);
  });
  $$('[data-tsamp]').forEach(b=>b.addEventListener('click',()=>{$('#tkIn').value=SAMPLES[b.dataset.tsamp];update();}));
  $$('[data-tout]').forEach(b=>b.addEventListener('click',()=>{$('#tkOut').value=b.dataset.tout;update();}));
  $$('[data-trun]').forEach(b=>b.addEventListener('click',()=>{$('#tkRuns').value=b.dataset.trun;update();}));
  $('#tkClear').addEventListener('click',()=>{$('#tkIn').value='';update();});
  $('#tkFile').addEventListener('change',async e=>{const f=e.target.files[0];if(!f)return;$('#tkIn').value=await f.text();update();});
  update();
};

/* ---------- v0.6.0: PDF to Images (lazy-loaded pdfjs-dist Apache-2.0) ---------- */
IMPL['pdf-to-images']=()=>{
  let pdfBytes=null,pdfName='document',rendered=[];
  box.innerHTML=`
  <div style="margin-bottom:10px"><span class="badge badge-safe">🔒 Local PDF.js (Apache-2.0) · Zero uploads</span></div>
  <div class="drop" id="piDrop">Drop a PDF file here, or click to choose<br><small>Render pages to crisp PNG, JPEG, or WebP images locally</small></div>
  <input type="file" id="piFile" accept="application/pdf,.pdf" hidden>
  <div class="btns" style="margin:10px 0">
    <button type="button" class="btn btn-sm" id="piSample">Load sample 2-page PDF</button>
    <button type="button" class="btn btn-sm" id="piClear">Clear</button>
  </div>
  <div class="row" style="margin-top:8px">
    <div class="narrow"><label class="lbl">Format</label><select id="piFmt"><option value="image/png">PNG (Lossless)</option><option value="image/jpeg">JPEG (Smaller)</option><option value="image/webp">WebP (Modern)</option></select></div>
    <div class="narrow"><label class="lbl">Scale / DPI</label><select id="piScale"><option value="1">1× (72 DPI)</option><option value="2" selected>2× (144 DPI)</option><option value="3">3× (216 DPI)</option></select></div>
    <div class="narrow"><label class="lbl">Quality: <span id="piQLbl">90%</span></label><input type="range" id="piQ" min="60" max="100" value="90"></div>
    <div class="narrow"><label class="lbl">Page Range</label><input type="text" id="piRange" value="all" placeholder="all or 1-3, 5"></div>
  </div>
  <div class="btns" style="margin:12px 0">
    <button type="button" class="btn primary" id="piRender" disabled>Render Pages</button>
    <button type="button" class="btn" id="piZip" disabled>📦 Download all (.zip)</button>
  </div>
  <div class="prog-track" id="piProgWrap" hidden><div class="prog-fill" id="piProg"></div></div>
  <p id="piStatus" style="color:var(--muted);font-size:13.5px;margin:4px 0"></p>
  <p class="err" id="piErr"></p>
  <div class="thumb-grid" id="piGallery"></div>
  <p style="color:var(--muted);font-size:13px;margin-top:14px">Need to combine or split PDFs instead? <a href="/tools/pdf-merge-split/">PDF Merge &amp; Split →</a> · Want clean text for LLMs? <a href="/tools/doc-to-markdown/">Document to Markdown →</a></p>`;

  const loadBytes=(bytes,name)=>{
    pdfBytes=bytes;pdfName=(name||'document').replace(/\.pdf$/i,'');
    rendered.forEach(r=>URL.revokeObjectURL(r.url));rendered=[];
    $('#piGallery').innerHTML='';$('#piZip').disabled=true;$('#piRender').disabled=false;$('#piErr').textContent='';
    $('#piStatus').textContent=`Loaded ${name} (${fmtSize(bytes.byteLength)}). Click “Render Pages” to convert.`;
  };
  const drop=$('#piDrop'),fin=$('#piFile');
  drop.addEventListener('click',()=>fin.click());
  drop.addEventListener('dragover',e=>{e.preventDefault();drop.classList.add('over');});
  drop.addEventListener('dragleave',()=>drop.classList.remove('over'));
  drop.addEventListener('drop',async e=>{e.preventDefault();drop.classList.remove('over');const f=e.dataTransfer.files[0];if(f)loadBytes(new Uint8Array(await f.arrayBuffer()),f.name);});
  fin.addEventListener('change',async()=>{const f=fin.files[0];if(f)loadBytes(new Uint8Array(await f.arrayBuffer()),f.name);});
  $('#piQ').addEventListener('input',()=>{$('#piQLbl').textContent=$('#piQ').value+'%';});
  $('#piSample').addEventListener('click',()=>loadBytes(makeSampleTwoPagePdf(),'sample-report.pdf'));
  $('#piClear').addEventListener('click',()=>{
    pdfBytes=null;rendered.forEach(r=>URL.revokeObjectURL(r.url));rendered=[];
    $('#piGallery').innerHTML='';$('#piRender').disabled=true;$('#piZip').disabled=true;$('#piStatus').textContent='';$('#piErr').textContent='';$('#piProgWrap').hidden=true;
  });
  $('#piRender').addEventListener('click',async()=>{
    if(!pdfBytes)return;
    $('#piErr').textContent='';$('#piGallery').innerHTML='';$('#piZip').disabled=true;$('#piRender').disabled=true;
    $('#piProgWrap').hidden=false;$('#piProg').style.width='5%';$('#piStatus').textContent='Loading PDF.js locally…';
    rendered.forEach(r=>URL.revokeObjectURL(r.url));rendered=[];
    try{
      const lib=await ensurePdfJs();
      const doc=await lib.getDocument({data:pdfBytes.slice()}).promise;
      const pages=parsePageSelection($('#piRange').value,doc.numPages);
      const fmt=$('#piFmt').value,ext=fmt==='image/jpeg'?'jpg':fmt==='image/webp'?'webp':'png';
      const scale=Number($('#piScale').value)||2,qual=Number($('#piQ').value)/100;
      for(let idx=0;idx<pages.length;idx++){
        const pNum=pages[idx];
        $('#piStatus').textContent=`Rendering page ${pNum} (${idx+1}/${pages.length})…`;
        $('#piProg').style.width=Math.round(((idx)/pages.length)*100)+'%';
        const page=await doc.getPage(pNum);
        const vp=page.getViewport({scale});
        const cv=document.createElement('canvas');cv.width=Math.round(vp.width);cv.height=Math.round(vp.height);
        const ctx=cv.getContext('2d');
        ctx.fillStyle='#ffffff';ctx.fillRect(0,0,cv.width,cv.height);
        await page.render({canvasContext:ctx,viewport:vp}).promise;
        const blob=await new Promise(res=>cv.toBlob(res,fmt,qual));
        const url=URL.createObjectURL(blob);
        const fname=`${pdfName}-page-${String(pNum).padStart(String(doc.numPages).length,'0')}.${ext}`;
        rendered.push({name:fname,blob,url,w:cv.width,h:cv.height,page:pNum});
        const card=document.createElement('div');card.className='thumb-card';
        card.innerHTML=`<img src="${url}" alt="Page ${pNum}"><div class="thumb-meta"><strong>Page ${pNum}</strong><small>${cv.width}×${cv.height} · ${fmtSize(blob.size)}</small></div><button type="button" class="btn btn-sm" data-pdl="${idx}">⬇ Download</button>`;
        card.querySelector('[data-pdl]').addEventListener('click',()=>download(fname,blob,fmt));
        $('#piGallery').appendChild(card);
      }
      $('#piProg').style.width='100%';
      $('#piStatus').textContent=`✓ Rendered ${rendered.length} page(s) locally`;
      $('#piZip').disabled=!rendered.length;
    }catch(e){$('#piErr').textContent=e.message;$('#piStatus').textContent='';}
    finally{$('#piRender').disabled=!pdfBytes;}
  });
  $('#piZip').addEventListener('click',async()=>{
    if(!rendered.length)return;
    download(`${pdfName}-pages.zip`,await makeZip(rendered.map(r=>({name:r.name,blob:r.blob}))));
  });
};

/* ---------- v0.11.0: Archive Extractor (ZIP / RAR / 7Z / TAR / TAR.GZ + Password + Bomb Guard) & ZIP Creator ---------- */
IMPL['zip-tool']=()=>{
  const ZIPJS_CDNS=['https://cdn.jsdelivr.net/npm/@zip.js/zip.js@2.7.53/dist/zip.min.js','https://unpkg.com/@zip.js/zip.js@2.7.53/dist/zip.min.js'];
  const LIBARC_BASE='https://cdn.jsdelivr.net/npm/libarchive.js@2.0.2/dist';
  let mode='extract',extEntries=[],queued=[],previewUrl=null,lastBuf=null,lastName='',libArcMod=null;
  const BOMB_TOTAL=512*1024*1024,BOMB_FILE=256*1024*1024;

  const gunzipBytes=async u8=>{
    const ds=new DecompressionStream('gzip');
    const w=ds.writable.getWriter();w.write(u8);w.close();
    const r=ds.readable.getReader();const chunks=[];let total=0;
    for(;;){
      const {done,value}=await r.read();if(done)break;
      total+=value.length;if(total>BOMB_TOTAL)throw new Error('Zip/Gzip-bomb guard: decompressed size exceeds 512 MB safety limit.');
      chunks.push(value);
    }
    const out=new Uint8Array(total);let pos=0;for(const c of chunks){out.set(c,pos);pos+=c.length;}
    return out;
  };
  const parseTarBytes=u8=>{
    const dec=new TextDecoder('utf-8',{fatal:false});
    const entries=[];let off=0,totalUncomp=0;
    const str=(s,l)=>dec.decode(u8.subarray(s,s+l)).replace(/\0.*$/,'').trim();
    while(off+512<=u8.length){
      const name=str(off,100);
      if(!name){off+=512;if(off+512<=u8.length&&!str(off,100))break;continue;}
      const prefix=str(off+345,155);
      const fullName=prefix?prefix+'/'+name:name;
      const sizeOct=str(off+124,12);
      const size=parseInt(sizeOct,8)||0;
      const typeFlag=String.fromCharCode(u8[off+156]||48);
      const dataStart=off+512;
      const isDir=typeFlag==='5'||fullName.endsWith('/');
      const unsafePath=/^(\/|\\|[a-zA-Z]:)/.test(fullName)||fullName.split(/[\\/]/).includes('..');
      const safeName=fullName.replace(/\\/g,'/').split('/').filter(s=>s&&s!=='..'&&s!=='.').join('/')||'entry';
      if(size>BOMB_FILE)throw new Error(`Archive bomb guard: "${fullName}" exceeds 256 MB single-file limit.`);
      totalUncomp+=size;
      if(totalUncomp>BOMB_TOTAL)throw new Error('Archive bomb guard: total uncompressed size exceeds 512 MB limit.');
      const slice=u8.subarray(dataStart,Math.min(u8.length,dataStart+size));
      entries.push({name:fullName,safeName,unsafePath,isDir,methodLabel:'TAR',compSize:size,uncompSize:size,encrypted:false,bytes:async()=>new Uint8Array(slice)});
      off=dataStart+Math.ceil(size/512)*512;
    }
    return {entries,totalComp:u8.length,totalUncomp};
  };
  const makeSampleTarGz=async()=>{
    const enc=new TextEncoder();
    const files=[
      {name:'logs/app-config.json',bytes:enc.encode(JSON.stringify({service:'wandtools',format:'tar.gz',local:true},null,2))},
      {name:'README.txt',bytes:enc.encode('Sample TAR.GZ archive generated & extracted 100% locally in your browser.\n')}
    ];
    const blocks=[];
    for(const f of files){
      const hdr=new Uint8Array(512);
      const put=(o,s)=>{for(let i=0;i<s.length;i++)hdr[o+i]=s.charCodeAt(i);};
      put(0,f.name);put(100,'0000644\0');put(108,'0000000\0');put(116,'0000000\0');
      put(124,f.bytes.length.toString(8).padStart(11,'0')+'\0');
      put(136,Math.floor(Date.now()/1000).toString(8).padStart(11,'0')+'\0');
      put(148,'        ');hdr[156]=48;put(257,'ustar\0');put(263,'00');
      let sum=0;for(let i=0;i<512;i++)sum+=hdr[i];
      put(148,sum.toString(8).padStart(6,'0')+'\0 ');
      blocks.push(hdr);
      const padLen=Math.ceil(f.bytes.length/512)*512;
      const body=new Uint8Array(padLen);body.set(f.bytes);blocks.push(body);
    }
    blocks.push(new Uint8Array(1024));
    const total=blocks.reduce((a,b)=>a+b.length,0);
    const tar=new Uint8Array(total);let pos=0;for(const b of blocks){tar.set(b,pos);pos+=b.length;}
    const cs=new CompressionStream('gzip');const w=cs.writable.getWriter();w.write(tar);w.close();
    const rd=cs.readable.getReader();const gzParts=[];let gzLen=0;
    for(;;){const {done,value}=await rd.read();if(done)break;gzParts.push(value);gzLen+=value.length;}
    const gz=new Uint8Array(gzLen);let p=0;for(const c of gzParts){gz.set(c,p);p+=c.length;}
    return gz;
  };
  const ensureLibArchive=async()=>{
    if(libArcMod)return libArcMod;
    const mod=await import(`${LIBARC_BASE}/libarchive.js`);
    const wTxt=(await fetch(`${LIBARC_BASE}/worker-bundle.js`).then(r=>{if(!r.ok)throw new Error('HTTP '+r.status);return r.text();}))
      .replace(/["']libarchive\.wasm["']/g,JSON.stringify(`${LIBARC_BASE}/libarchive.wasm`));
    const wUrl=URL.createObjectURL(new Blob([wTxt],{type:'text/javascript'}));
    mod.Archive.init({workerUrl:wUrl});
    libArcMod=mod.Archive;
    return libArcMod;
  };

  box.innerHTML=`
  <div style="margin-bottom:10px"><span class="badge badge-safe">🔒 ZIP · RAR · 7Z · TAR · TAR.GZ · Password Support · Zip-Bomb Guard (512 MB cap)</span></div>
  <div class="tab-row">
    <button type="button" class="btn primary btn-sm" data-ztab="extract">📂 Extract Archive (ZIP / RAR / 7Z / TAR)</button>
    <button type="button" class="btn btn-sm" data-ztab="create">📦 Create ZIP</button>
  </div>
  <div id="ztExtPane">
    <div class="drop" id="ztExtDrop">Drop a <strong>.zip</strong>, <strong>.rar</strong>, <strong>.7z</strong>, <strong>.tar</strong>, <strong>.tar.gz</strong>, <strong>.docx</strong>, or <strong>.epub</strong> file here<br><small>Inspect, preview text/images &amp; extract locally — password &amp; zip-bomb protected</small></div>
    <input type="file" id="ztExtFile" accept=".zip,.rar,.7z,.tar,.gz,.tgz,.bz2,.xz,.docx,.epub,.xlsx,.jar,.whl,application/zip" hidden>
    <div class="row" style="margin:10px 0;align-items:end">
      <div class="narrow"><label class="lbl">Archive Password (if encrypted)</label><input type="password" id="ztPwd" placeholder="Optional" autocomplete="off"></div>
      <div class="btns" style="margin:0">
        <button type="button" class="btn btn-sm" id="ztSampleZip">Sample ZIP</button>
        <button type="button" class="btn btn-sm" id="ztSampleTar">Sample TAR.GZ</button>
        <input type="search" id="ztFilter" placeholder="Filter files…" style="max-width:190px;padding:7px 11px;font-size:14px">
        <button type="button" class="btn btn-sm primary" id="ztRepack" disabled>📦 Re-pack as ZIP</button>
      </div>
    </div>
    <p id="ztExtStats" style="color:var(--muted);font-size:13.5px;margin:6px 0"></p>
    <div class="zip-list" id="ztExtList"></div>
    <div id="ztPreview" class="tool-box" style="margin-top:12px;padding:14px" hidden></div>
  </div>
  <div id="ztCrePane" hidden>
    <div class="drop" id="ztCreDrop">Drop multiple files here to pack into a ZIP archive<br><small>Deflate compression via native browser CompressionStream — zero uploads</small></div>
    <input type="file" id="ztCreFiles" multiple hidden>
    <input type="file" id="ztCreDir" webkitdirectory multiple hidden>
    <div class="btns" style="margin:10px 0">
      <button type="button" class="btn btn-sm" id="ztAddDir">📁 Add Folder</button>
      <button type="button" class="btn btn-sm" id="ztCreSample">Load sample files</button>
      <button type="button" class="btn btn-sm" id="ztCreClear">Clear</button>
    </div>
    <div class="row" style="margin:10px 0">
      <div><label class="lbl">Archive filename</label><input type="text" id="ztOutName" value="wandtools-archive.zip"></div>
      <div class="narrow"><label class="lbl">Compression</label><select id="ztComp"><option value="deflate" selected>Deflate (smaller)</option><option value="store">Store (fastest)</option></select></div>
    </div>
    <div class="zip-list" id="ztCreList"></div>
    <div class="btns" style="margin:12px 0">
      <button type="button" class="btn primary" id="ztBuildBtn" disabled>📦 Build &amp; Download ZIP</button>
    </div>
    <p id="ztCreStats" style="color:var(--muted);font-size:13.5px"></p>
  </div>
  <p class="err" id="ztErr"></p>`;

  const clearPreview=()=>{if(previewUrl){URL.revokeObjectURL(previewUrl);previewUrl=null;}$('#ztPreview').hidden=true;$('#ztPreview').innerHTML='';};
  const renderExtList=()=>{
    const q=$('#ztFilter').value.trim().toLowerCase();
    const list=extEntries.filter(e=>!e.isDir&&(!q||e.name.toLowerCase().includes(q)));
    $('#ztRepack').disabled=!list.length;
    $('#ztExtList').innerHTML=list.length?list.map((e,i)=>`
      <div class="zip-row">
        <div style="min-width:0;flex:1">
          <strong style="word-break:break-all;font-size:13.5px">${esc(e.name)}</strong>
          ${e.unsafePath?' <span class="badge badge-warn">Unsafe path sanitized</span>':''}
          ${e.encrypted?' <span class="badge badge-warn">Encrypted</span>':''}
          <div style="color:var(--muted);font-size:12px">${esc(e.methodLabel||(e.method===8?'Deflate':'Store'))} · ${fmtSize(e.compSize)} → ${fmtSize(e.uncompSize)}</div>
        </div>
        <div style="display:flex;gap:6px;flex-shrink:0">
          <button type="button" class="btn btn-sm" data-zprev="${i}">Preview</button>
          <button type="button" class="btn btn-sm primary" data-zdl="${i}">⬇</button>
        </div>
      </div>`).join(''):'<p style="color:var(--muted);font-size:13.5px;margin:8px 0">No files loaded yet.</p>';
    $$('[data-zdl]').forEach(b=>b.addEventListener('click',async()=>{
      const e=list[Number(b.dataset.zdl)];
      try{
        const bytes=await e.bytes();
        download(e.safeName.split('/').pop()||'file',new Blob([bytes]));
      }catch(err){$('#ztErr').textContent=err.message;}
    }));
    $$('[data-zprev]').forEach(b=>b.addEventListener('click',async()=>{
      clearPreview();
      const e=list[Number(b.dataset.zprev)];
      try{
        const bytes=await e.bytes();
        const ext=(e.name.split('.').pop()||'').toLowerCase();
        const pane=$('#ztPreview');pane.hidden=false;
        if(['png','jpg','jpeg','webp','gif','svg','bmp'].includes(ext)){
          const mime=ext==='svg'?'image/svg+xml':ext==='jpg'?'image/jpeg':'image/'+ext;
          previewUrl=URL.createObjectURL(new Blob([bytes],{type:mime}));
          pane.innerHTML=`<div class="demo-head"><strong>${esc(e.name)}</strong><span class="badge">${fmtSize(bytes.length)}</span></div><img src="${previewUrl}" class="preview-img" alt="${esc(e.name)}">`;
        }else if(['txt','md','json','js','ts','css','html','xml','csv','yaml','yml','toml','ini','log','py','sh'].includes(ext)||bytes.length<32768){
          const txt=new TextDecoder('utf-8',{fatal:false}).decode(bytes.subarray(0,20000));
          pane.innerHTML=`<div class="demo-head"><strong>${esc(e.name)}</strong><span class="badge">${fmtSize(bytes.length)}</span></div><div class="out" style="margin-top:8px;max-height:260px;overflow:auto">${esc(txt)}${bytes.length>20000?'\n… (truncated preview)':''}</div>`;
        }else{
          pane.innerHTML=`<strong>${esc(e.name)}</strong><p style="color:var(--muted);margin:6px 0 0">Binary file (${fmtSize(bytes.length)}) — click ⬇ to download.</p>`;
        }
      }catch(err){$('#ztErr').textContent=err.message;}
    }));
  };
  const openArchive=async(buf,name)=>{
    lastBuf=buf;lastName=name;$('#ztErr').textContent='';clearPreview();
    const low=String(name||'').toLowerCase();
    const pwd=$('#ztPwd').value||'';
    try{
      let arc;
      if(low.endsWith('.tar.gz')||low.endsWith('.tgz')){
        $('#ztExtStats').textContent='Decompressing TAR.GZ locally…';
        const tarU8=await gunzipBytes(new Uint8Array(buf));
        arc=parseTarBytes(tarU8);
      }else if(low.endsWith('.tar')){
        arc=parseTarBytes(new Uint8Array(buf));
      }else if(/\.(rar|7z|bz2|xz|cab|iso)$/i.test(low)){
        $('#ztExtStats').textContent=`Loading libarchive.js WASM to unpack ${name}…`;
        const Archive=await ensureLibArchive();
        const fObj=new File([buf],name);
        const inst=await Archive.open(fObj);
        if(pwd&&typeof inst.usePassword==='function')await inst.usePassword(pwd);
        const obj=await inst.extractFiles();
        const flat=[];let totalUncomp=0;
        const walk=(node,prefix='')=>{
          for(const [k,v] of Object.entries(node||{})){
            const full=prefix?prefix+'/'+k:k;
            if(v instanceof File){
              if(v.size>BOMB_FILE)throw new Error(`Archive bomb guard: "${full}" exceeds 256 MB limit.`);
              totalUncomp+=v.size;if(totalUncomp>BOMB_TOTAL)throw new Error('Archive bomb guard: archive exceeds 512 MB limit.');
              const unsafePath=/^(\/|\\|[a-zA-Z]:)/.test(full)||full.split(/[\\/]/).includes('..');
              const safeName=full.replace(/\\/g,'/').split('/').filter(s=>s&&s!=='..'&&s!=='.').join('/')||'entry';
              flat.push({name:full,safeName,unsafePath,isDir:false,methodLabel:low.split('.').pop().toUpperCase(),compSize:v.size,uncompSize:v.size,encrypted:Boolean(pwd),bytes:async()=>new Uint8Array(await v.arrayBuffer())});
            }else if(v&&typeof v==='object')walk(v,full);
          }
        };
        walk(obj);
        arc={entries:flat,totalComp:buf.byteLength,totalUncomp};
      }else{
        arc=readZip(buf);
        // Zip-bomb check before extraction
        if(arc.totalUncomp>BOMB_TOTAL)throw new Error(`Zip-bomb guard: total uncompressed size (${fmtSize(arc.totalUncomp)}) exceeds 512 MB safety limit.`);
        for(const e of arc.entries){
          if(e.uncompSize>BOMB_FILE)throw new Error(`Zip-bomb guard: "${e.name}" (${fmtSize(e.uncompSize)}) exceeds 256 MB limit.`);
          if(e.uncompSize>10*1024*1024&&e.compSize>0&&(e.uncompSize/e.compSize)>100)throw new Error(`Zip-bomb guard: suspicious compression ratio (${Math.round(e.uncompSize/e.compSize)}×) on "${e.name}".`);
        }
        // If encrypted ZIP and password provided, switch to @zip.js/zip.js (AES-256 / ZipCrypto)
        if(arc.entries.some(e=>e.encrypted)){
          if(!pwd)throw new Error('This ZIP is password-protected — enter the password above and re-open.');
          $('#ztExtStats').textContent='Loading zip.js to decrypt password-protected ZIP…';
          const zipLib=await loadExternalScript(ZIPJS_CDNS,()=>window.zip);
          const reader=new zipLib.ZipReader(new zipLib.Uint8ArrayReader(new Uint8Array(buf)),{password:pwd});
          const zEntries=await reader.getEntries();
          arc.entries=zEntries.map(ze=>{
            const unsafePath=/^(\/|\\|[a-zA-Z]:)/.test(ze.filename)||ze.filename.split(/[\\/]/).includes('..');
            const safeName=ze.filename.replace(/\\/g,'/').split('/').filter(s=>s&&s!=='..'&&s!=='.').join('/')||'entry';
            return {
              name:ze.filename,safeName,unsafePath,isDir:ze.directory,methodLabel:'ZIP (Encrypted)',
              compSize:ze.compressedSize,uncompSize:ze.uncompressedSize,encrypted:ze.encrypted,
              bytes:()=>ze.getData(new zipLib.Uint8ArrayWriter(),{password:pwd})
            };
          });
        }
      }
      extEntries=arc.entries;
      const filesOnly=arc.entries.filter(e=>!e.isDir).length;
      const ratio=arc.totalUncomp>0?Math.round((1-arc.totalComp/arc.totalUncomp)*100):0;
      $('#ztExtStats').textContent=`${name}: ${filesOnly} file(s) · Compressed ${fmtSize(arc.totalComp)} / Uncompressed ${fmtSize(arc.totalUncomp)} (${Math.max(0,ratio)}% saved)`;
      renderExtList();
    }catch(e){$('#ztErr').textContent=e.message;extEntries=[];renderExtList();}
  };
  $('#ztPwd').addEventListener('change',()=>{if(lastBuf)openArchive(lastBuf,lastName);});
  $('#ztSampleTar').addEventListener('click',async()=>{
    const gz=await makeSampleTarGz();
    await openArchive(gz.buffer,'sample-logs.tar.gz');
  });
  const renderCreList=()=>{
    $('#ztBuildBtn').disabled=!queued.length;
    $('#ztCreList').innerHTML=queued.length?queued.map((q,i)=>`
      <div class="zip-row">
        <input type="text" data-qpath="${i}" value="${esc(q.path)}" style="flex:1;padding:6px 9px;font-size:13px">
        <span style="color:var(--muted);font-size:12.5px;white-space:nowrap">${fmtSize(q.blob.size)}</span>
        <button type="button" class="btn btn-sm" data-qrm="${i}" aria-label="Remove">✕</button>
      </div>`).join(''):'<p style="color:var(--muted);font-size:13.5px;margin:8px 0">Queue is empty — drop files or add a folder above.</p>';
    $$('[data-qpath]').forEach(inp=>inp.addEventListener('input',()=>{queued[Number(inp.dataset.qpath)].path=inp.value;}));
    $$('[data-qrm]').forEach(b=>b.addEventListener('click',()=>{queued.splice(Number(b.dataset.qrm),1);renderCreList();}));
  };
  const makeSampleFiles=async()=>{
    const enc=new TextEncoder();
    const readme='# WandTools Sample Archive\n\nThis archive was generated and Deflate-compressed 100% locally in your browser.\n'.repeat(12);
    const cfg=JSON.stringify({app:'WandTools',localOnly:true,features:['zip-extract','zip-create','deflate-raw']},null,2);
    const cv=document.createElement('canvas');cv.width=160;cv.height=90;
    const ctx=cv.getContext('2d');ctx.fillStyle='#14101f';ctx.fillRect(0,0,160,90);
    ctx.fillStyle='#f5c542';ctx.font='bold 20px system-ui';ctx.fillText('WandTools',24,52);
    const imgBlob=await new Promise(r=>cv.toBlob(r,'image/png'));
    return [
      {path:'docs/README.md',blob:new Blob([enc.encode(readme)],{type:'text/markdown'})},
      {path:'config.json',blob:new Blob([enc.encode(cfg)],{type:'application/json'})},
      {path:'assets/badge.png',blob:imgBlob}
    ];
  };
  $$('[data-ztab]').forEach(b=>b.addEventListener('click',()=>{
    mode=b.dataset.ztab;
    $$('[data-ztab]').forEach(x=>x.classList.toggle('primary',x===b));
    $('#ztExtPane').hidden=mode!=='extract';$('#ztCrePane').hidden=mode!=='create';$('#ztErr').textContent='';
  }));
  const ed=$('#ztExtDrop'),ef=$('#ztExtFile');
  ed.addEventListener('click',()=>ef.click());
  ed.addEventListener('dragover',e=>{e.preventDefault();ed.classList.add('over');});
  ed.addEventListener('dragleave',()=>ed.classList.remove('over'));
  ed.addEventListener('drop',async e=>{e.preventDefault();ed.classList.remove('over');const f=e.dataTransfer.files[0];if(f)openArchive(await f.arrayBuffer(),f.name);});
  ef.addEventListener('change',async()=>{const f=ef.files[0];if(f)openArchive(await f.arrayBuffer(),f.name);});
  $('#ztFilter').addEventListener('input',renderExtList);
  $('#ztSampleZip').addEventListener('click',async()=>{
    const items=await makeSampleFiles();
    const blob=await makeZip(items.map(i=>({name:i.path,blob:i.blob})),{compress:true});
    await openArchive(await blob.arrayBuffer(),'sample-wandtools.zip');
  });
  $('#ztRepack').addEventListener('click',async()=>{
    const q=$('#ztFilter').value.trim().toLowerCase();
    const list=extEntries.filter(e=>!e.isDir&&(!q||e.name.toLowerCase().includes(q)));
    const packed=[];
    for(const e of list)packed.push({name:e.safeName,bytes:await e.bytes()});
    download('repacked-archive.zip',await makeZip(packed,{compress:true}));
  });
  const cd=$('#ztCreDrop'),cf=$('#ztCreFiles'),cdir=$('#ztCreDir');
  cd.addEventListener('click',()=>cf.click());
  cd.addEventListener('dragover',e=>{e.preventDefault();cd.classList.add('over');});
  cd.addEventListener('dragleave',()=>cd.classList.remove('over'));
  cd.addEventListener('drop',e=>{e.preventDefault();cd.classList.remove('over');for(const f of e.dataTransfer.files)queued.push({path:f.name,blob:f});renderCreList();});
  cf.addEventListener('change',()=>{for(const f of cf.files)queued.push({path:f.name,blob:f});renderCreList();});
  $('#ztAddDir').addEventListener('click',()=>cdir.click());
  cdir.addEventListener('change',()=>{for(const f of cdir.files)queued.push({path:f.webkitRelativePath||f.name,blob:f});renderCreList();});
  $('#ztCreSample').addEventListener('click',async()=>{queued=await makeSampleFiles();renderCreList();});
  $('#ztCreClear').addEventListener('click',()=>{queued=[];renderCreList();$('#ztCreStats').textContent='';});
  $('#ztBuildBtn').addEventListener('click',async()=>{
    if(!queued.length)return;
    $('#ztErr').textContent='';
    const compress=$('#ztComp').value==='deflate';
    const rawTotal=queued.reduce((a,q)=>a+q.blob.size,0);
    const outBlob=await makeZip(queued.map(q=>({name:q.path,blob:q.blob})),{compress});
    const outName=($('#ztOutName').value.trim()||'archive.zip').replace(/(?<!\.zip)$/i,'.zip');
    const saved=rawTotal>0?Math.max(0,Math.round((1-outBlob.size/rawTotal)*100)):0;
    $('#ztCreStats').textContent=`✓ Built ${outName}: ${fmtSize(outBlob.size)} (from ${fmtSize(rawTotal)}, ${saved}% saved, ${compress?'Deflate':'Store'})`;
    download(outName,outBlob,'application/zip');
  });
};

/* ---------- Shared FFmpeg WASM (single-threaded @ffmpeg/core@0.12.10) & Audio/Video helpers ---------- */
const _ffState={worker:null,ready:false,coreBlob:null,wasmBlob:null,loadMs:0};
function ffmpegReset(){
  if(_ffState.worker){_ffState.worker.terminate();_ffState.worker=null;_ffState.ready=false;}
}
async function ffmpegRunJob({inName,outName,data,args,onStatus,onProgress,onLog}){
  const CORE_VER='0.12.10';
  const CORE_BASES=[
    `https://cdn.jsdelivr.net/npm/@ffmpeg/core@${CORE_VER}/dist/umd`,
    `https://unpkg.com/@ffmpeg/core@${CORE_VER}/dist/umd`
  ];
  const WORKER_SRC=`let core=null;
self.onmessage=async ev=>{
  const m=ev.data;
  try{
    if(m.type==='init'){
      importScripts(m.coreURL);
      core=await self.createFFmpegCore({mainScriptUrlOrBlob:m.coreURL+'#'+btoa(JSON.stringify({wasmURL:m.wasmURL}))});
      core.setLogger(({message})=>self.postMessage({type:'log',message}));
      core.setProgress(({progress,time})=>self.postMessage({type:'progress',progress,time}));
      self.postMessage({type:'ready'});
    }else if(m.type==='run'){
      core.FS.writeFile(m.inName,new Uint8Array(m.data));
      const ret=core.exec(...m.args);
      core.reset();
      if(ret!==0){try{core.FS.unlink(m.inName);}catch{}throw new Error('FFmpeg exited with code '+ret);}
      const out=core.FS.readFile(m.outName);
      try{core.FS.unlink(m.inName);}catch{}
      try{core.FS.unlink(m.outName);}catch{}
      const copy=out.slice();
      self.postMessage({type:'done',buffer:copy.buffer},[copy.buffer]);
    }
  }catch(e){self.postMessage({type:'error',error:e&&e.message?e.message:String(e)});}
};`;
  const fetchProg=async(url,lbl,cb)=>{
    const res=await fetch(url);
    if(!res.ok)throw new Error(`HTTP ${res.status} loading ${url}`);
    const total=Number(res.headers.get('content-length'))||0;
    const rd=res.body.getReader();const chunks=[];let got=0;
    for(;;){
      const {done,value}=await rd.read();if(done)break;
      chunks.push(value);got+=value.length;
      cb(total?Math.min(100,Math.round(got/total*100)):50,total?`${lbl} ${Math.round(got/total*100)}% (${fmtSize(got)}/${fmtSize(total)})`:`${lbl} ${fmtSize(got)}…`);
    }
    const merged=new Uint8Array(got);let p=0;for(const c of chunks){merged.set(c,p);p+=c.length;}
    return merged;
  };
  if(!_ffState.worker||!_ffState.ready){
    const t0=performance.now();
    if(!_ffState.coreBlob||!_ffState.wasmBlob){
      let lastErr;
      for(const base of CORE_BASES){
        try{
          const jsB=await fetchProg(`${base}/ffmpeg-core.js`,'Loading FFmpeg JS',(_,m)=>onStatus?.(m));
          const wmB=await fetchProg(`${base}/ffmpeg-core.wasm`,'Loading FFmpeg WASM',(pct,m)=>{onProgress?.(Math.round(5+pct*0.6));onStatus?.(m);});
          _ffState.coreBlob=URL.createObjectURL(new Blob([jsB],{type:'text/javascript'}));
          _ffState.wasmBlob=URL.createObjectURL(new Blob([wmB],{type:'application/wasm'}));
          break;
        }catch(e){lastErr=e;onLog?.('CDN fallback: '+e.message);}
      }
      if(!_ffState.coreBlob||!_ffState.wasmBlob)throw lastErr||new Error('Failed to load FFmpeg WASM core');
    }
    onStatus?.('Initializing FFmpeg Web Worker…');
    ffmpegReset();
    const wUrl=URL.createObjectURL(new Blob([WORKER_SRC],{type:'text/javascript'}));
    const w=new Worker(wUrl);URL.revokeObjectURL(wUrl);
    _ffState.worker=w;
    await new Promise((resolve,reject)=>{
      const onMsg=ev=>{
        const d=ev.data;
        if(d.type==='ready'){_ffState.ready=true;_ffState.loadMs=Math.round(performance.now()-t0);w.removeEventListener('message',onMsg);resolve();}
        else if(d.type==='error'){w.removeEventListener('message',onMsg);reject(new Error(d.error));}
        else if(d.type==='log')onLog?.(d.message);
      };
      w.addEventListener('message',onMsg);
      w.onerror=e=>reject(new Error(e.message||'Worker init failed'));
      w.postMessage({type:'init',coreURL:_ffState.coreBlob,wasmURL:_ffState.wasmBlob});
    });
  }
  const tConv=performance.now();
  const buf=data instanceof ArrayBuffer?data.slice(0):new Uint8Array(data).slice().buffer;
  const outBuf=await new Promise((resolve,reject)=>{
    const w=_ffState.worker;
    const onMsg=ev=>{
      const d=ev.data;
      if(d.type==='log')onLog?.(d.message);
      else if(d.type==='progress'&&Number.isFinite(d.progress)){
        const pct=Math.max(0,Math.min(100,Math.round(d.progress*100)));
        onProgress?.(Math.round(68+pct*0.32));
        onStatus?.(`Processing… ${pct}%`);
      }else if(d.type==='done'){w.removeEventListener('message',onMsg);resolve(d.buffer);}
      else if(d.type==='error'){w.removeEventListener('message',onMsg);reject(new Error(d.error));}
    };
    w.addEventListener('message',onMsg);
    w.postMessage({type:'run',inName,outName,data:buf,args},[buf]);
  });
  return {buffer:outBuf,convMs:Math.round(performance.now()-tConv),loadMs:_ffState.loadMs};
}
async function generateSampleWebmVideo(){
  const cv=document.createElement('canvas');cv.width=320;cv.height=180;
  const ctx=cv.getContext('2d');
  const ac=new (window.AudioContext||window.webkitAudioContext)();
  if(ac.state==='suspended')await ac.resume();
  const dest=ac.createMediaStreamDestination();
  const osc=ac.createOscillator(),gain=ac.createGain();
  osc.type='sine';osc.frequency.setValueAtTime(440,ac.currentTime);osc.frequency.setValueAtTime(660,ac.currentTime+1);
  gain.gain.setValueAtTime(0.18,ac.currentTime);
  osc.connect(gain);gain.connect(dest);osc.start();
  const stream=new MediaStream([...cv.captureStream(15).getVideoTracks(),...dest.stream.getAudioTracks()]);
  const mime=['video/webm;codecs=vp8,opus','video/webm'].find(t=>typeof MediaRecorder!=='undefined'&&MediaRecorder.isTypeSupported(t))||'';
  const rec=mime?new MediaRecorder(stream,{mimeType:mime}):new MediaRecorder(stream);
  const chunks=[];rec.ondataavailable=e=>{if(e.data.size)chunks.push(e.data);};
  const doneP=new Promise(r=>{rec.onstop=r;});
  rec.start();
  let f=0;const iv=setInterval(()=>{
    ctx.fillStyle='#14101f';ctx.fillRect(0,0,320,180);
    ctx.fillStyle='#a78bfa';ctx.fillRect(20+((f*8)%240),120,44,20);
    ctx.fillStyle='#f5c542';ctx.font='bold 20px system-ui';ctx.fillText('WandTools Clip #'+(f+1),56,78);
    f++;
  },66);
  await new Promise(r=>setTimeout(r,2100));
  clearInterval(iv);rec.stop();osc.stop();await doneP;ac.close();
  const blob=new Blob(chunks,{type:'video/webm'});
  return new File([blob],'wandtools-test-2s.webm',{type:'video/webm'});
}
function encodePcmWav(channels,sampleRate){
  const numCh=channels.length,len=channels[0].length,dataLen=len*numCh*2;
  const buf=new ArrayBuffer(44+dataLen),dv=new DataView(buf);
  const wr=(o,s)=>{for(let i=0;i<s.length;i++)dv.setUint8(o+i,s.charCodeAt(i));};
  wr(0,'RIFF');dv.setUint32(4,36+dataLen,true);wr(8,'WAVE');wr(12,'fmt ');
  dv.setUint32(16,16,true);dv.setUint16(20,1,true);dv.setUint16(22,numCh,true);
  dv.setUint32(24,sampleRate,true);dv.setUint32(28,sampleRate*numCh*2,true);
  dv.setUint16(32,numCh*2,true);dv.setUint16(34,16,true);wr(36,'data');dv.setUint32(40,dataLen,true);
  let off=44;
  for(let i=0;i<len;i++){
    for(let c=0;c<numCh;c++){
      const s=Math.max(-1,Math.min(1,channels[c][i]));
      dv.setInt16(off,s<0?s*0x8000:s*0x7FFF,true);off+=2;
    }
  }
  return new Uint8Array(buf);
}

/* ---------- v0.6.0: Video to MP3 / Extract Audio (single-threaded FFmpeg.wasm GPL-2.0+) ---------- */
IMPL['video-to-mp3']=()=>{
  const CORE_VER='0.12.10';
  const CORE_BASES=[
    `https://cdn.jsdelivr.net/npm/@ffmpeg/core@${CORE_VER}/dist/umd`,
    `https://unpkg.com/@ffmpeg/core@${CORE_VER}/dist/umd`
  ];
  const WORKER_CODE=`
let core = null;
self.onmessage = async (ev) => {
  const m = ev.data;
  try {
    if (m.type === 'init') {
      importScripts(m.coreURL);
      core = await self.createFFmpegCore({
        mainScriptUrlOrBlob: m.coreURL + '#' + btoa(JSON.stringify({ wasmURL: m.wasmURL }))
      });
      core.setLogger(({ message }) => self.postMessage({ type: 'log', message }));
      core.setProgress(({ progress, time }) => self.postMessage({ type: 'progress', progress, time }));
      self.postMessage({ type: 'ready' });
    } else if (m.type === 'run') {
      const { inName, outName, data, args } = m;
      core.FS.writeFile(inName, new Uint8Array(data));
      const ret = core.exec(...args);
      core.reset();
      if (ret !== 0) {
        try { core.FS.unlink(inName); } catch {}
        throw new Error('FFmpeg exited with code ' + ret);
      }
      const out = core.FS.readFile(outName);
      try { core.FS.unlink(inName); } catch {}
      try { core.FS.unlink(outName); } catch {}
      const copy = out.slice();
      self.postMessage({ type: 'done', buffer: copy.buffer }, [copy.buffer]);
    }
  } catch (err) {
    self.postMessage({ type: 'error', error: err && err.message ? err.message : String(err) });
  }
};`;

  let worker=null,coreBlobUrl=null,wasmBlobUrl=null,engineReady=false,srcFile=null,outBlobUrl=null;
  let coreLoadMs=0,logLines=[];
  const SOFT_LIMIT=150*1024*1024,HARD_LIMIT=500*1024*1024;

  box.innerHTML=`
  <div style="margin-bottom:10px"><span class="badge badge-safe">🔒 Single-threaded FFmpeg.wasm · Web Worker · Zero uploads</span></div>
  <div class="drop" id="vmDrop">Drop a video or audio file (MP4, MOV, WebM, MKV, AVI…)<br><small>First run downloads the ~31 MB FFmpeg WASM core (~7 MB gzipped) from CDN and caches it in memory</small></div>
  <input type="file" id="vmFile" accept="video/*,audio/*,.mp4,.mov,.webm,.mkv,.avi,.m4a,.wav,.ogg,.flac" hidden>
  <div class="btns" style="margin:10px 0">
    <button type="button" class="btn btn-sm" id="vmGenSample">🎬 Generate 2s Test Video</button>
    <button type="button" class="btn btn-sm" id="vmReset">Cancel / Reset</button>
  </div>
  <div id="vmFileInfo" style="margin:8px 0"></div>
  <div class="row" style="margin-top:8px">
    <div><label class="lbl">Output Format</label><select id="vmFmt">
      <option value="mp3" selected>MP3 (libmp3lame)</option>
      <option value="wav">WAV (Lossless)</option>
      <option value="m4a">M4A (AAC)</option>
      <option value="ogg">OGG (Vorbis)</option>
      <option value="copy">Copy Audio (fastest)</option>
    </select></div>
    <div class="narrow" id="vmBrWrap"><label class="lbl">Bitrate</label><select id="vmBr"><option value="128k">128 kbps</option><option value="192k" selected>192 kbps</option><option value="256k">256 kbps</option><option value="320k">320 kbps</option></select></div>
    <div class="narrow"><label class="lbl">Trim Start (optional)</label><input type="text" id="vmStart" placeholder="00:00"></div>
    <div class="narrow"><label class="lbl">Trim End (optional)</label><input type="text" id="vmEnd" placeholder="00:10"></div>
  </div>
  <div class="btns" style="margin:12px 0">
    <button type="button" class="btn primary" id="vmRun" disabled>🎵 Extract Audio</button>
  </div>
  <div class="prog-track" id="vmProgWrap" hidden><div class="prog-fill" id="vmProg"></div></div>
  <p id="vmStatus" style="color:var(--muted);font-size:13.5px;margin:4px 0"></p>
  <p class="err" id="vmErr"></p>
  <div id="vmOutBox" class="tool-box" style="margin-top:12px;padding:14px" hidden></div>
  <details style="margin-top:12px"><summary style="cursor:pointer;color:var(--muted);font-size:13px;font-weight:600">FFmpeg Engine Log</summary>
    <div class="out" id="vmLog" style="margin-top:6px;max-height:180px;overflow:auto;font-size:12px"></div>
  </details>
  <p style="color:var(--muted);font-size:12.5px;margin-top:10px">Powered locally by single-threaded <code>@ffmpeg/core@${CORE_VER}</code> (<strong>GPL-2.0+</strong>) in an isolated Web Worker — no <code>SharedArrayBuffer</code> required. Recommended file limit: ≤150 MB for MP3 re-encoding (hard cap 500 MB to prevent browser tab OOM). Use “Copy Audio Stream” for large files.</p>`;

  const addLog=line=>{logLines.push(line);if(logLines.length>120)logLines.shift();$('#vmLog').textContent=logLines.join('\n');};
  const setFile=f=>{
    if(!f)return;
    $('#vmErr').textContent='';$('#vmOutBox').hidden=true;
    if(f.size>HARD_LIMIT){
      srcFile=null;$('#vmRun').disabled=true;
      $('#vmFileInfo').innerHTML=`<div class="trust-banner"><strong>File too large (${fmtSize(f.size)})</strong><p>Single-threaded browser WASM has a 500 MB safety limit to avoid crashing the tab. Trim the video first or use a desktop FFmpeg binary.</p></div>`;
      return;
    }
    srcFile=f;$('#vmRun').disabled=false;
    const warn=f.size>SOFT_LIMIT?`<div class="trust-banner" style="margin-top:8px"><strong>Large file warning (${fmtSize(f.size)})</strong><p>Re-encoding over 150 MB can be slow in single-threaded WASM. Consider selecting <em>Copy Audio Stream</em> or setting a short Trim range.</p></div>`:'';
    $('#vmFileInfo').innerHTML=`<span class="badge badge-safe">Selected: ${esc(f.name)} (${fmtSize(f.size)})</span>${warn}`;
  };
  const fetchWithProgress=async(url,label,onPct)=>{
    const res=await fetch(url);
    if(!res.ok)throw new Error(`HTTP ${res.status} loading ${url}`);
    const total=Number(res.headers.get('content-length'))||0;
    const reader=res.body.getReader();const chunks=[];let got=0;
    for(;;){
      const {done,value}=await reader.read();if(done)break;
      chunks.push(value);got+=value.length;
      if(total)onPct(Math.min(100,Math.round(got/total*100)),`${label} ${Math.round(got/total*100)}% (${fmtSize(got)}/${fmtSize(total)})`);
      else onPct(50,`${label} ${fmtSize(got)}…`);
    }
    const merged=new Uint8Array(got);let pos=0;for(const c of chunks){merged.set(c,pos);pos+=c.length;}
    return merged;
  };
  const ensureWorker=async()=>{
    if(worker&&engineReady)return;
    const t0=performance.now();
    $('#vmProgWrap').hidden=false;$('#vmProg').style.width='2%';
    if(!coreBlobUrl||!wasmBlobUrl){
      let lastErr;
      for(const base of CORE_BASES){
        try{
          const jsBytes=await fetchWithProgress(`${base}/ffmpeg-core.js`,'Loading FFmpeg JS',(p,m)=>{$('#vmStatus').textContent=m;});
          const wasmBytes=await fetchWithProgress(`${base}/ffmpeg-core.wasm`,'Loading FFmpeg WASM',(p,m)=>{$('#vmProg').style.width=Math.round(5+p*0.65)+'%';$('#vmStatus').textContent=m;});
          coreBlobUrl=URL.createObjectURL(new Blob([jsBytes],{type:'text/javascript'}));
          wasmBlobUrl=URL.createObjectURL(new Blob([wasmBytes],{type:'application/wasm'}));
          break;
        }catch(e){lastErr=e;addLog('CDN fallback: '+e.message);}
      }
      if(!coreBlobUrl||!wasmBlobUrl)throw lastErr||new Error('Failed to load FFmpeg WASM core');
    }
    $('#vmStatus').textContent='Initializing FFmpeg Web Worker…';
    if(worker){worker.terminate();worker=null;}
    const wUrl=URL.createObjectURL(new Blob([WORKER_CODE],{type:'text/javascript'}));
    worker=new Worker(wUrl);URL.revokeObjectURL(wUrl);
    await new Promise((resolve,reject)=>{
      const onMsg=ev=>{
        const d=ev.data;
        if(d.type==='ready'){engineReady=true;coreLoadMs=Math.round(performance.now()-t0);worker.removeEventListener('message',onMsg);resolve();}
        else if(d.type==='error'){worker.removeEventListener('message',onMsg);reject(new Error(d.error));}
        else if(d.type==='log')addLog(d.message);
      };
      worker.addEventListener('message',onMsg);
      worker.onerror=e=>reject(new Error(e.message||'Worker init failed'));
      worker.postMessage({type:'init',coreURL:coreBlobUrl,wasmURL:wasmBlobUrl});
    });
    $('#vmProg').style.width='72%';
    addLog(`Engine ready in ${(coreLoadMs/1000).toFixed(2)}s`);
  };
  const drop=$('#vmDrop'),fin=$('#vmFile');
  drop.addEventListener('click',()=>fin.click());
  drop.addEventListener('dragover',e=>{e.preventDefault();drop.classList.add('over');});
  drop.addEventListener('dragleave',()=>drop.classList.remove('over'));
  drop.addEventListener('drop',e=>{e.preventDefault();drop.classList.remove('over');setFile(e.dataTransfer.files[0]);});
  fin.addEventListener('change',()=>setFile(fin.files[0]));
  $('#vmFmt').addEventListener('change',()=>{$('#vmBrWrap').hidden=['wav','copy'].includes($('#vmFmt').value);});
  $('#vmReset').addEventListener('click',()=>{
    if(worker){worker.terminate();worker=null;engineReady=false;}
    $('#vmRun').disabled=!srcFile;$('#vmProgWrap').hidden=true;$('#vmStatus').textContent='Reset complete.';$('#vmErr').textContent='';
  });
  $('#vmGenSample').addEventListener('click',async()=>{
    $('#vmErr').textContent='';$('#vmStatus').textContent='Generating 2s WebM test video with chime audio…';
    try{
      const cv=document.createElement('canvas');cv.width=320;cv.height=180;
      const ctx=cv.getContext('2d');
      const ac=new (window.AudioContext||window.webkitAudioContext)();
      if(ac.state==='suspended')await ac.resume();
      const dest=ac.createMediaStreamDestination();
      const osc=ac.createOscillator(),gain=ac.createGain();
      osc.type='sine';osc.frequency.setValueAtTime(440,ac.currentTime);osc.frequency.setValueAtTime(660,ac.currentTime+1);
      gain.gain.setValueAtTime(0.18,ac.currentTime);
      osc.connect(gain);gain.connect(dest);osc.start();
      const stream=new MediaStream([...cv.captureStream(15).getVideoTracks(),...dest.stream.getAudioTracks()]);
      const mime=['video/webm;codecs=vp8,opus','video/webm'].find(t=>typeof MediaRecorder!=='undefined'&&MediaRecorder.isTypeSupported(t))||'';
      const rec=mime?new MediaRecorder(stream,{mimeType:mime}):new MediaRecorder(stream);
      const chunks=[];rec.ondataavailable=e=>{if(e.data.size)chunks.push(e.data);};
      const doneP=new Promise(r=>{rec.onstop=r;});
      rec.start();
      let f=0;const iv=setInterval(()=>{
        ctx.fillStyle='#14101f';ctx.fillRect(0,0,320,180);
        ctx.fillStyle='#a78bfa';ctx.fillRect(20+((f*8)%240),120,40,18);
        ctx.fillStyle='#f5c542';ctx.font='bold 20px system-ui';ctx.fillText('WandTools Test Clip',58,76);
        f++;
      },66);
      await new Promise(r=>setTimeout(r,2100));
      clearInterval(iv);rec.stop();osc.stop();await doneP;ac.close();
      const blob=new Blob(chunks,{type:'video/webm'});
      setFile(new File([blob],'wandtools-test-2s.webm',{type:'video/webm'}));
      $('#vmStatus').textContent=`✓ Generated 2s test video (${fmtSize(blob.size)}). Click “Extract Audio”.`;
    }catch(e){$('#vmErr').textContent='Could not generate test clip: '+e.message;}
  });
  $('#vmRun').addEventListener('click',async()=>{
    if(!srcFile)return;
    $('#vmErr').textContent='';$('#vmOutBox').hidden=true;$('#vmRun').disabled=true;logLines=[];
    const tRun=performance.now();
    try{
      await ensureWorker();
      const fmt=$('#vmFmt').value,br=$('#vmBr').value;
      const start=$('#vmStart').value.trim(),end=$('#vmEnd').value.trim();
      const inExt=(srcFile.name.split('.').pop()||'mp4').replace(/[^a-z0-9]/gi,'')||'mp4';
      const inName='input.'+inExt;
      const ext=fmt==='copy'?'mka':fmt;
      const outName='output.'+ext;
      const args=['-i',inName];
      if(start)args.push('-ss',start);
      if(end)args.push('-to',end);
      args.push('-vn');
      if(fmt==='mp3')args.push('-acodec','libmp3lame','-b:a',br);
      else if(fmt==='wav')args.push('-acodec','pcm_s16le','-ar','44100');
      else if(fmt==='m4a')args.push('-acodec','aac','-b:a',br);
      else if(fmt==='ogg')args.push('-acodec','libvorbis','-b:a',br);
      else args.push('-acodec','copy');
      args.push('-y',outName);
      addLog('ffmpeg '+args.join(' '));
      $('#vmStatus').textContent='Extracting audio locally…';
      const tConv=performance.now();
      const inBuf=await srcFile.arrayBuffer();
      const outBuf=await new Promise((resolve,reject)=>{
        const onMsg=ev=>{
          const d=ev.data;
          if(d.type==='log')addLog(d.message);
          else if(d.type==='progress'&&Number.isFinite(d.progress)){
            const pct=Math.max(0,Math.min(100,Math.round(d.progress*100)));
            $('#vmProg').style.width=Math.round(72+pct*0.28)+'%';
            $('#vmStatus').textContent=`Extracting audio… ${pct}%`;
          }else if(d.type==='done'){worker.removeEventListener('message',onMsg);resolve(d.buffer);}
          else if(d.type==='error'){worker.removeEventListener('message',onMsg);reject(new Error(d.error));}
        };
        worker.addEventListener('message',onMsg);
        worker.postMessage({type:'run',inName,outName,data:inBuf,args},[inBuf]);
      });
      const convMs=Math.round(performance.now()-tConv);
      const totalMs=Math.round(performance.now()-tRun);
      const mimeMap={mp3:'audio/mpeg',wav:'audio/wav',m4a:'audio/mp4',ogg:'audio/ogg',copy:'audio/x-matroska'};
      const blob=new Blob([outBuf],{type:mimeMap[fmt]||'application/octet-stream'});
      if(outBlobUrl)URL.revokeObjectURL(outBlobUrl);
      outBlobUrl=URL.createObjectURL(blob);
      const baseName=srcFile.name.replace(/\.[^.]+$/,'');
      const dlName=`${baseName}.${ext}`;
      $('#vmProg').style.width='100%';
      $('#vmStatus').textContent=`✓ Done in ${(convMs/1000).toFixed(2)}s (total ${(totalMs/1000).toFixed(2)}s, engine load ${(coreLoadMs/1000).toFixed(2)}s)`;
      $('#vmOutBox').hidden=false;
      $('#vmOutBox').innerHTML=`
        <div class="demo-head" style="margin-bottom:8px"><strong>${esc(dlName)}</strong><span class="badge badge-safe">${fmtSize(blob.size)} · ${(convMs/1000).toFixed(2)}s</span></div>
        <audio controls src="${outBlobUrl}" style="width:100%;margin:4px 0 10px"></audio>
        <button type="button" class="btn primary" id="vmDlBtn">⬇ Download ${esc(dlName)}</button>`;
      $('#vmDlBtn').addEventListener('click',()=>download(dlName,blob,blob.type));
    }catch(e){$('#vmErr').textContent=e.message;$('#vmStatus').textContent='';}
    finally{$('#vmRun').disabled=!srcFile;}
  });
};

/* ---------- v0.7.0: Sign PDF & Watermark (pdf-lib MIT + PDF.js Apache-2.0) ---------- */
IMPL['pdf-sign-watermark']=()=>{
  let pdfBytes=null,pdfName='document',pdfDocJs=null,numPages=0,previewPage=1;
  let sigMode='draw',sigUploadedUrl=null,sigDrawn=false;
  let pos={x:0.62,y:0.78,w:0.24};
  let dragSig=false;

  const today=new Date().toISOString().slice(0,10);
  box.innerHTML=`
  <div style="margin-bottom:10px"><span class="badge badge-safe">🔒 Local pdf-lib + PDF.js · Contracts never leave your browser</span></div>
  <div class="drop" id="swDrop">Drop a PDF contract or document here, or click to browse<br><small>Draw or type a signature &amp; stamp English / Chinese watermarks locally</small></div>
  <input type="file" id="swFile" accept="application/pdf,.pdf" hidden>
  <div class="btns" style="margin:10px 0">
    <button type="button" class="btn btn-sm" id="swSample">Load sample contract PDF</button>
  </div>

  <div class="row" style="margin-top:10px;align-items:start">
    <div class="tool-box" style="padding:14px">
      <label style="display:flex;gap:8px;align-items:center;cursor:pointer;font-weight:750;margin-bottom:8px">
        <input type="checkbox" id="swSigOn" checked> ✍ Signature
      </label>
      <div class="tab-row" style="margin-bottom:8px">
        <button type="button" class="btn btn-sm primary" data-smode="draw">Draw</button>
        <button type="button" class="btn btn-sm" data-smode="type">Type</button>
        <button type="button" class="btn btn-sm" data-smode="upload">Upload PNG</button>
      </div>
      <div id="swDrawPane">
        <canvas id="swPad" class="sig-pad" width="380" height="120"></canvas>
        <div class="btns" style="margin:6px 0">
          <select id="swInk" style="max-width:120px"><option value="#111827">Black ink</option><option value="#1e3a8a">Navy blue</option><option value="#991b1b">Dark red</option></select>
          <button type="button" class="btn btn-sm" id="swClearPad">Clear</button>
        </div>
      </div>
      <div id="swTypePane" hidden>
        <input type="text" id="swSigText" placeholder="e.g. John Chan" value="">
        <select id="swSigFont" style="margin-top:6px">
          <option value="italic 42px Georgia, 'Times New Roman', serif">Classic Serif Italic</option>
          <option value="44px 'Brush Script MT', 'Segoe Script', cursive">Cursive Script</option>
          <option value="700 34px system-ui, sans-serif">Clean Sans</option>
        </select>
      </div>
      <div id="swUploadPane" hidden>
        <input type="file" id="swSigImg" accept="image/png,image/jpeg,image/webp">
      </div>
      <div class="row" style="margin-top:8px;align-items:center">
        <label style="display:flex;gap:6px;align-items:center;cursor:pointer;font-size:13.5px"><input type="checkbox" id="swDateOn" checked> Date stamp</label>
        <input type="text" id="swDateTxt" value="${today}" style="max-width:140px;padding:6px 9px;font-size:13px">
      </div>
      <div class="row" style="margin-top:8px">
        <div class="narrow"><label class="lbl">Apply to</label><select id="swSigPages"><option value="current">Current preview page</option><option value="last">Last page</option><option value="all">All pages</option></select></div>
        <div class="narrow"><label class="lbl">Width: <span id="swWLbl">24%</span></label><input type="range" id="swSigW" min="10" max="50" value="24"></div>
      </div>
    </div>

    <div class="tool-box" style="padding:14px">
      <label style="display:flex;gap:8px;align-items:center;cursor:pointer;font-weight:750;margin-bottom:8px">
        <input type="checkbox" id="swWmOn" checked> 💧 Watermark (EN / 中文)
      </label>
      <input type="text" id="swWmText" value="CONFIDENTIAL · DO NOT DISTRIBUTE" placeholder="Watermark text">
      <div class="pill-row" style="margin:6px 0">
        <button type="button" class="btn btn-sm" data-wmp="CONFIDENTIAL">CONFIDENTIAL</button>
        <button type="button" class="btn btn-sm" data-wmp="DRAFT">DRAFT</button>
        <button type="button" class="btn btn-sm" data-wmp="FOR REFERENCE ONLY">REFERENCE</button>
        <button type="button" class="btn btn-sm" data-wmp="僅供複印使用">僅供複印使用</button>
      </div>
      <div class="row" style="margin-top:6px">
        <div class="narrow"><label class="lbl">Layout</label><select id="swWmMode"><option value="tile">Tiled Grid</option><option value="center">Center Diagonal</option></select></div>
        <div class="narrow"><label class="lbl">Color</label><select id="swWmColor"><option value="#6b7280">Gray</option><option value="#dc2626">Red</option><option value="#1d4ed8">Blue</option></select></div>
      </div>
      <div class="row" style="margin-top:6px">
        <div class="narrow"><label class="lbl">Opacity: <span id="swOpLbl">18%</span></label><input type="range" id="swWmOp" min="5" max="60" value="18"></div>
        <div class="narrow"><label class="lbl">Angle: <span id="swAngLbl">-35°</span></label><input type="range" id="swWmAng" min="-55" max="55" value="-35"></div>
      </div>
      <div style="margin-top:6px"><label class="lbl">Watermark Pages</label><input type="text" id="swWmPages" value="all" placeholder="all or 1-2, 4"></div>
    </div>
  </div>

  <div id="swPreviewWrap" hidden style="margin-top:14px">
    <div class="demo-head" style="margin-bottom:8px">
      <strong style="font-size:14px">Live Preview (drag signature box to reposition)</strong>
      <div style="display:flex;gap:6px;align-items:center">
        <button type="button" class="btn btn-sm" id="swPrevPg">‹</button>
        <span id="swPgLbl" style="font-size:13px;color:var(--muted)">Page 1 / 1</span>
        <button type="button" class="btn btn-sm" id="swNextPg">›</button>
      </div>
    </div>
    <div style="text-align:center">
      <div class="sig-stage" id="swStage">
        <canvas id="swPreview"></canvas>
      </div>
    </div>
  </div>

  <div class="btns" style="margin-top:14px">
    <button type="button" class="btn primary" id="swExport" disabled>⬇ Download Signed &amp; Watermarked PDF</button>
  </div>
  <p id="swStatus" style="color:var(--muted);font-size:13.5px;margin:4px 0"></p>
  <p class="err" id="swErr"></p>`;

  // Signature drawing pad
  const pad=$('#swPad'),pCtx=pad.getContext('2d');
  let drawing=false,lastPt=null;
  const padPt=e=>{const r=pad.getBoundingClientRect();return{x:(e.clientX-r.left)*(pad.width/r.width),y:(e.clientY-r.top)*(pad.height/r.height)};};
  pad.addEventListener('pointerdown',e=>{drawing=true;pad.setPointerCapture(e.pointerId);lastPt=padPt(e);});
  pad.addEventListener('pointermove',e=>{
    if(!drawing)return;
    const pt=padPt(e);pCtx.strokeStyle=$('#swInk').value;pCtx.lineWidth=3;pCtx.lineCap='round';pCtx.lineJoin='round';
    pCtx.beginPath();pCtx.moveTo(lastPt.x,lastPt.y);pCtx.lineTo(pt.x,pt.y);pCtx.stroke();
    lastPt=pt;sigDrawn=true;drawOverlay();
  });
  pad.addEventListener('pointerup',()=>{drawing=false;lastPt=null;});
  $('#swClearPad').addEventListener('click',()=>{pCtx.clearRect(0,0,pad.width,pad.height);sigDrawn=false;drawOverlay();});

  const buildSignatureCanvas=()=>{
    if(!$('#swSigOn').checked)return null;
    const dateTxt=$('#swDateOn').checked?$('#swDateTxt').value.trim():'';
    const cv=document.createElement('canvas');cv.width=420;cv.height=dateTxt?165:130;
    const ctx=cv.getContext('2d');
    let hasInk=false;
    if(sigMode==='draw'&&sigDrawn){
      ctx.drawImage(pad,20,5,380,120);hasInk=true;
    }else if(sigMode==='type'){
      const t=$('#swSigText').value.trim();
      if(t){ctx.font=$('#swSigFont').value;ctx.fillStyle=$('#swInk').value;ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(t,210,66);hasInk=true;}
    }else if(sigMode==='upload'&&sigUploadedUrl){
      const img=$('#swUploadPreview');
      if(img&&img.complete&&img.naturalWidth){
        const r=Math.min(380/img.naturalWidth,115/img.naturalHeight);
        const w=img.naturalWidth*r,h=img.naturalHeight*r;
        ctx.drawImage(img,(420-w)/2,(125-h)/2,w,h);hasInk=true;
      }
    }
    if(!hasInk)return null;
    if(dateTxt){
      ctx.font='600 18px ui-monospace, monospace';ctx.fillStyle='#374151';ctx.textAlign='center';ctx.textBaseline='middle';
      ctx.fillText(dateTxt,210,145);
    }
    return cv;
  };
  const buildWatermarkCanvas=(wPx,hPx)=>{
    const txt=$('#swWmText').value.trim();
    if(!$('#swWmOn').checked||!txt)return null;
    const cv=document.createElement('canvas');cv.width=wPx;cv.height=hPx;
    const ctx=cv.getContext('2d');
    ctx.globalAlpha=Math.max(0.05,Math.min(0.6,Number($('#swWmOp').value)/100));
    ctx.fillStyle=$('#swWmColor').value;
    const ang=(Number($('#swWmAng').value)||0)*Math.PI/180;
    const isTile=$('#swWmMode').value==='tile';
    const fs=Math.round(Math.max(14,wPx*(isTile?0.032:0.055)));
    ctx.font=`700 ${fs}px system-ui, -apple-system, "PingFang HK", "Microsoft JhengHei", sans-serif`;
    ctx.textAlign='center';ctx.textBaseline='middle';
    if(isTile){
      const stepX=Math.max(fs*8,ctx.measureText(txt).width+fs*2.4);
      const stepY=fs*5.2;
      ctx.translate(wPx/2,hPx/2);ctx.rotate(ang);
      const span=Math.hypot(wPx,hPx);
      for(let y=-span;y<=span;y+=stepY){
        for(let x=-span;x<=span;x+=stepX)ctx.fillText(txt,x,y);
      }
    }else{
      ctx.translate(wPx/2,hPx/2);ctx.rotate(ang);ctx.fillText(txt,0,0);
    }
    return cv;
  };

  let basePageImg=null;
  const drawOverlay=()=>{
    const cv=$('#swPreview');if(!basePageImg)return;
    const ctx=cv.getContext('2d');
    ctx.clearRect(0,0,cv.width,cv.height);
    ctx.drawImage(basePageImg,0,0,cv.width,cv.height);
    const wmCv=buildWatermarkCanvas(cv.width,cv.height);
    if(wmCv)ctx.drawImage(wmCv,0,0);
    const sigCv=buildSignatureCanvas();
    if(sigCv){
      const sw=cv.width*pos.w,sh=sw*(sigCv.height/sigCv.width);
      const sx=Math.max(0,Math.min(cv.width-sw,pos.x*cv.width));
      const sy=Math.max(0,Math.min(cv.height-sh,pos.y*cv.height));
      pos.x=sx/cv.width;pos.y=sy/cv.height;
      ctx.drawImage(sigCv,sx,sy,sw,sh);
      ctx.save();ctx.strokeStyle='#f5c542';ctx.setLineDash([5,4]);ctx.lineWidth=2;ctx.strokeRect(sx,sy,sw,sh);ctx.restore();
    }
  };
  const renderPreviewPage=async pNum=>{
    if(!pdfDocJs)return;
    previewPage=Math.max(1,Math.min(numPages,pNum));
    $('#swPgLbl').textContent=`Page ${previewPage} / ${numPages}`;
    const page=await pdfDocJs.getPage(previewPage);
    const vp=page.getViewport({scale:1});
    const maxW=Math.min(640,Math.max(300,box.clientWidth-60));
    const scale=maxW/vp.width;
    const svp=page.getViewport({scale});
    const off=document.createElement('canvas');off.width=Math.round(svp.width);off.height=Math.round(svp.height);
    const oCtx=off.getContext('2d');oCtx.fillStyle='#fff';oCtx.fillRect(0,0,off.width,off.height);
    await page.render({canvasContext:oCtx,viewport:svp}).promise;
    basePageImg=off;
    const cv=$('#swPreview');cv.width=off.width;cv.height=off.height;
    drawOverlay();
  };
  const loadPdf=async(bytes,name)=>{
    $('#swErr').textContent='';$('#swStatus').textContent='Loading PDF.js preview…';
    try{
      pdfBytes=bytes;pdfName=(name||'document').replace(/\.pdf$/i,'');
      const lib=await ensurePdfJs();
      pdfDocJs=await lib.getDocument({data:bytes.slice()}).promise;
      numPages=pdfDocJs.numPages;previewPage=1;
      $('#swPreviewWrap').hidden=false;$('#swExport').disabled=false;
      await renderPreviewPage(1);
      $('#swStatus').textContent=`✓ Loaded ${name} (${numPages} page(s), ${fmtSize(bytes.byteLength)})`;
    }catch(e){$('#swErr').textContent=e.message;$('#swStatus').textContent='';}
  };

  // Drag signature directly on PDF preview canvas
  const pcv=$('#swPreview');
  pcv.addEventListener('pointerdown',e=>{if(!basePageImg)return;dragSig=true;pcv.setPointerCapture(e.pointerId);moveSigTo(e);});
  pcv.addEventListener('pointermove',e=>{if(dragSig)moveSigTo(e);});
  pcv.addEventListener('pointerup',()=>{dragSig=false;});
  const moveSigTo=e=>{
    const r=pcv.getBoundingClientRect();
    pos.x=Math.max(0,Math.min(1-pos.w,(e.clientX-r.left)/r.width-pos.w/2));
    pos.y=Math.max(0,Math.min(0.92,(e.clientY-r.top)/r.height-0.04));
    drawOverlay();
  };

  const drop=$('#swDrop'),fin=$('#swFile');
  drop.addEventListener('click',()=>fin.click());
  drop.addEventListener('dragover',e=>{e.preventDefault();drop.classList.add('over');});
  drop.addEventListener('dragleave',()=>drop.classList.remove('over'));
  drop.addEventListener('drop',async e=>{e.preventDefault();drop.classList.remove('over');const f=e.dataTransfer.files[0];if(f)loadPdf(new Uint8Array(await f.arrayBuffer()),f.name);});
  fin.addEventListener('change',async()=>{const f=fin.files[0];if(f)loadPdf(new Uint8Array(await f.arrayBuffer()),f.name);});
  $('#swSample').addEventListener('click',()=>loadPdf(makeSampleTwoPagePdf(),'sample-contract.pdf'));
  $('#swPrevPg').addEventListener('click',()=>renderPreviewPage(previewPage-1));
  $('#swNextPg').addEventListener('click',()=>renderPreviewPage(previewPage+1));
  $$('[data-smode]').forEach(b=>b.addEventListener('click',()=>{
    sigMode=b.dataset.smode;
    $$('[data-smode]').forEach(x=>x.classList.toggle('primary',x===b));
    $('#swDrawPane').hidden=sigMode!=='draw';$('#swTypePane').hidden=sigMode!=='type';$('#swUploadPane').hidden=sigMode!=='upload';
    drawOverlay();
  }));
  $('#swSigImg').addEventListener('change',e=>{
    const f=e.target.files[0];if(!f)return;
    if(sigUploadedUrl)URL.revokeObjectURL(sigUploadedUrl);
    sigUploadedUrl=URL.createObjectURL(f);
    let img=$('#swUploadPreview');
    if(!img){img=document.createElement('img');img.id='swUploadPreview';img.hidden=true;box.appendChild(img);}
    img.onload=drawOverlay;img.src=sigUploadedUrl;
  });
  $$('[data-wmp]').forEach(b=>b.addEventListener('click',()=>{$('#swWmText').value=b.dataset.wmp;drawOverlay();}));
  ['swSigOn','swSigText','swSigFont','swInk','swDateOn','swDateTxt','swSigW','swWmOn','swWmText','swWmMode','swWmColor','swWmOp','swWmAng'].forEach(id=>{
    $('#'+id).addEventListener('input',()=>{
      $('#swWLbl').textContent=$('#swSigW').value+'%';pos.w=Number($('#swSigW').value)/100;
      $('#swOpLbl').textContent=$('#swWmOp').value+'%';
      $('#swAngLbl').textContent=$('#swWmAng').value+'°';
      drawOverlay();
    });
  });

  $('#swExport').addEventListener('click',async()=>{
    if(!pdfBytes)return;
    $('#swErr').textContent='';$('#swStatus').textContent='Loading pdf-lib & embedding signature/watermark…';$('#swExport').disabled=true;
    try{
      const {PDFDocument}=await ensurePdfLib();
      const doc=await PDFDocument.load(pdfBytes);
      const pages=doc.getPages();
      const wmPages=new Set($('#swWmOn').checked?parsePageSelection($('#swWmPages').value,pages.length):[]);
      const sigCv=buildSignatureCanvas();
      let sigPng=null;
      if(sigCv){
        const b=await new Promise(r=>sigCv.toBlob(r,'image/png'));
        sigPng=await doc.embedPng(await b.arrayBuffer());
      }
      const sigTarget=$('#swSigPages').value;
      const sigSet=new Set(sigTarget==='all'?pages.map((_,i)=>i+1):sigTarget==='last'?[pages.length]:[previewPage]);
      const wmPngCache={};
      for(let i=0;i<pages.length;i++){
        const page=pages[i],pNum=i+1;
        const {width,height}=page.getSize();
        if(wmPages.has(pNum)&&$('#swWmText').value.trim()){
          const key=`${Math.round(width)}x${Math.round(height)}`;
          if(!wmPngCache[key]){
            const wc=buildWatermarkCanvas(Math.min(1600,Math.round(width*2)),Math.min(2200,Math.round(height*2)));
            const wb=await new Promise(r=>wc.toBlob(r,'image/png'));
            wmPngCache[key]=await doc.embedPng(await wb.arrayBuffer());
          }
          page.drawImage(wmPngCache[key],{x:0,y:0,width,height});
        }
        if(sigPng&&sigSet.has(pNum)){
          const sw=width*pos.w,sh=sw*(sigCv.height/sigCv.width);
          const x=Math.max(0,Math.min(width-sw,pos.x*width));
          const y=Math.max(0,Math.min(height-sh,height-pos.y*height-sh));
          page.drawImage(sigPng,{x,y,width:sw,height:sh});
        }
      }
      const outBytes=await doc.save();
      const outName=`${pdfName}-signed.pdf`;
      download(outName,new Blob([outBytes],{type:'application/pdf'}),'application/pdf');
      $('#swStatus').textContent=`✓ Exported ${outName} (${fmtSize(outBytes.byteLength)}, ${pages.length} page(s)) locally`;
    }catch(e){$('#swErr').textContent=e.message;$('#swStatus').textContent='';}
    finally{$('#swExport').disabled=!pdfBytes;}
  });
};

/* ---------- v0.7.0: Images to PDF (pdf-lib MIT) ---------- */
IMPL['images-to-pdf']=()=>{
  let items=[]; // {id,name,blob,url,w,h,rot}
  let seq=0;
  box.innerHTML=`
  <div style="margin-bottom:10px"><span class="badge badge-safe">🔒 Local pdf-lib (MIT) · Zero uploads</span></div>
  <div class="drop" id="ipDrop">Drop PNG, JPEG, WebP, or BMP images here, or click to select<br><small>Reorder, rotate, and pack into a single A4, Letter, or fit-to-image PDF</small></div>
  <input type="file" id="ipFile" accept="image/*" multiple hidden>
  <div class="btns" style="margin:10px 0">
    <button type="button" class="btn btn-sm" id="ipSample">Load 3 sample slides</button>
    <button type="button" class="btn btn-sm" id="ipClear">Clear</button>
  </div>
  <div class="row" style="margin:8px 0">
    <div class="narrow"><label class="lbl">Page Size</label><select id="ipSize"><option value="a4" selected>A4 (210×297 mm)</option><option value="letter">US Letter (8.5×11 in)</option><option value="fit">Fit to Image</option></select></div>
    <div class="narrow"><label class="lbl">Orientation</label><select id="ipOrient"><option value="auto" selected>Auto (match image)</option><option value="portrait">Portrait</option><option value="landscape">Landscape</option></select></div>
    <div class="narrow"><label class="lbl">Margin</label><select id="ipMargin"><option value="0">0 pt (Full bleed)</option><option value="24" selected>24 pt (Standard)</option><option value="48">48 pt (Wide)</option></select></div>
    <div><label class="lbl">Output filename</label><input type="text" id="ipName" value="images.pdf"></div>
  </div>
  <div class="thumb-grid" id="ipList"></div>
  <div class="btns" style="margin:14px 0">
    <button type="button" class="btn primary" id="ipBuild" disabled>📄 Build &amp; Download PDF</button>
  </div>
  <p id="ipStatus" style="color:var(--muted);font-size:13.5px;margin:4px 0"></p>
  <p class="err" id="ipErr"></p>
  <p style="color:var(--muted);font-size:13px;margin-top:12px">Related: <a href="/tools/pdf-merge-split/">PDF Merge &amp; Split →</a> · <a href="/tools/pdf-to-images/">PDF to Images →</a> · <a href="/tools/pdf-sign-watermark/">Sign PDF &amp; Watermark →</a></p>`;

  const renderQueue=()=>{
    $('#ipBuild').disabled=!items.length;
    $('#ipList').innerHTML=items.map((it,idx)=>`
      <div class="thumb-card">
        <img src="${it.url}" alt="${esc(it.name)}" style="transform:rotate(${it.rot}deg);aspect-ratio:4/3;object-fit:contain;background:#f8fafc">
        <div class="thumb-meta"><strong style="font-size:12.5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(it.name)}</strong><small>${it.w}×${it.h}px · ${it.rot}°</small></div>
        <div style="display:flex;gap:4px">
          <button type="button" class="btn btn-sm" data-iprot="${idx}" title="Rotate 90°">↻</button>
          <button type="button" class="btn btn-sm" data-ipup="${idx}" ${idx===0?'disabled':''}>↑</button>
          <button type="button" class="btn btn-sm" data-ipdn="${idx}" ${idx===items.length-1?'disabled':''}>↓</button>
          <button type="button" class="btn btn-sm" data-iprm="${idx}" style="margin-left:auto">✕</button>
        </div>
      </div>`).join('');
    $$('[data-iprot]').forEach(b=>b.addEventListener('click',()=>{const it=items[Number(b.dataset.iprot)];it.rot=(it.rot+90)%360;renderQueue();}));
    $$('[data-ipup]').forEach(b=>b.addEventListener('click',()=>{const i=Number(b.dataset.ipup);if(i>0){[items[i-1],items[i]]=[items[i],items[i-1]];renderQueue();}}));
    $$('[data-ipdn]').forEach(b=>b.addEventListener('click',()=>{const i=Number(b.dataset.ipdn);if(i<items.length-1){[items[i+1],items[i]]=[items[i],items[i+1]];renderQueue();}}));
    $$('[data-iprm]').forEach(b=>b.addEventListener('click',()=>{const [it]=items.splice(Number(b.dataset.iprm),1);URL.revokeObjectURL(it.url);renderQueue();}));
  };
  const addFiles=async fileList=>{
    for(const f of fileList){
      if(!f.type.startsWith('image/'))continue;
      const bmp=await createImageBitmap(f);
      const w=bmp.width,h=bmp.height;bmp.close();
      items.push({id:++seq,name:f.name,blob:f,url:URL.createObjectURL(f),w,h,rot:0});
    }
    renderQueue();
  };
  const drop=$('#ipDrop'),fin=$('#ipFile');
  drop.addEventListener('click',()=>fin.click());
  drop.addEventListener('dragover',e=>{e.preventDefault();drop.classList.add('over');});
  drop.addEventListener('dragleave',()=>drop.classList.remove('over'));
  drop.addEventListener('drop',e=>{e.preventDefault();drop.classList.remove('over');addFiles(e.dataTransfer.files);});
  fin.addEventListener('change',()=>addFiles(fin.files));
  $('#ipClear').addEventListener('click',()=>{items.forEach(i=>URL.revokeObjectURL(i.url));items=[];renderQueue();$('#ipStatus').textContent='';});
  $('#ipSample').addEventListener('click',async()=>{
    const defs=[
      ['#14101f','#f5c542','Slide 1: Cover','WandTools Local PDF Pack'],
      ['#1e293b','#38bdf8','Slide 2: Metrics','Zero Uploads · 100% Client-Side'],
      ['#1f2937','#4ade80','Slide 3: Summary','Built with MIT pdf-lib']
    ];
    const files=[];
    for(let i=0;i<defs.length;i++){
      const [bg,fg,t1,t2]=defs[i];
      const cv=document.createElement('canvas');cv.width=800;cv.height=500;
      const ctx=cv.getContext('2d');ctx.fillStyle=bg;ctx.fillRect(0,0,800,500);
      ctx.fillStyle=fg;ctx.font='bold 48px system-ui';ctx.fillText(t1,60,210);
      ctx.fillStyle='#e5e7eb';ctx.font='28px system-ui';ctx.fillText(t2,60,280);
      const b=await new Promise(r=>cv.toBlob(r,'image/png'));
      files.push(new File([b],`sample-slide-${i+1}.png`,{type:'image/png'}));
    }
    await addFiles(files);
  });
  $('#ipBuild').addEventListener('click',async()=>{
    if(!items.length)return;
    $('#ipErr').textContent='';$('#ipStatus').textContent='Building PDF locally…';$('#ipBuild').disabled=true;
    try{
      const {PDFDocument}=await ensurePdfLib();
      const doc=await PDFDocument.create();
      const size=$('#ipSize').value,orient=$('#ipOrient').value,margin=Number($('#ipMargin').value)||0;
      for(let i=0;i<items.length;i++){
        const it=items[i];
        $('#ipStatus').textContent=`Embedding image ${i+1} / ${items.length}…`;
        const bmp=await createImageBitmap(it.blob);
        const rotRad=(it.rot*Math.PI)/180;
        const swap=it.rot%180!==0;
        const cw=swap?bmp.height:bmp.width,ch=swap?bmp.width:bmp.height;
        const cv=document.createElement('canvas');cv.width=cw;cv.height=ch;
        const ctx=cv.getContext('2d');ctx.fillStyle='#ffffff';ctx.fillRect(0,0,cw,ch);
        ctx.translate(cw/2,ch/2);ctx.rotate(rotRad);ctx.drawImage(bmp,-bmp.width/2,-bmp.height/2);
        bmp.close();
        const jpgBlob=await new Promise(r=>cv.toBlob(r,'image/jpeg',0.90));
        const img=await doc.embedJpg(await jpgBlob.arrayBuffer());
        let pw,ph;
        if(size==='fit'){pw=cw+margin*2;ph=ch+margin*2;}
        else{
          const base=size==='letter'?[612,792]:[595.28,841.89];
          const land=orient==='landscape'||(orient==='auto'&&cw>ch);
          pw=land?base[1]:base[0];ph=land?base[0]:base[1];
        }
        const page=doc.addPage([pw,ph]);
        const maxW=pw-margin*2,maxH=ph-margin*2;
        const fit=Math.min(maxW/cw,maxH/ch);
        const dw=cw*fit,dh=ch*fit;
        page.drawImage(img,{x:(pw-dw)/2,y:(ph-dh)/2,width:dw,height:dh});
      }
      const outBytes=await doc.save();
      const outName=($('#ipName').value.trim()||'images.pdf').replace(/(?<!\.pdf)$/i,'.pdf');
      download(outName,new Blob([outBytes],{type:'application/pdf'}),'application/pdf');
      $('#ipStatus').textContent=`✓ Created ${outName} (${items.length} page(s), ${fmtSize(outBytes.byteLength)})`;
    }catch(e){$('#ipErr').textContent=e.message;$('#ipStatus').textContent='';}
    finally{$('#ipBuild').disabled=!items.length;}
  });
};

/* ---------- v0.7.0: Barcode Generator + Printable Labels ---------- */
IMPL['barcode-labels']=()=>{
  const DEFAULTS={code128:'WAND-SKU-0042',ean13:'489123456789',upca:'03600029145',code39:'INV-2026-A',itf:'1234567890'};
  const PRESETS={
    'a4-24':{label:'A4 Sticker (3×8 = 24/page)',pageW:210,pageH:297,cols:3,rows:8,padX:6,padY:12,gapX:2,gapY:0},
    'a4-10':{label:'A4 Medium (2×5 = 10/page)',pageW:210,pageH:297,cols:2,rows:5,padX:8,padY:12,gapX:4,gapY:2},
    'avery-5160':{label:'US Letter / Avery 5160 (3×10 = 30/page)',pageW:215.9,pageH:279.4,cols:3,rows:10,padX:4.8,padY:12.7,gapX:3.2,gapY:0},
    'thermal-50x30':{label:'Thermal Roll (50×30 mm)',pageW:50,pageH:30,cols:1,rows:1,padX:2,padY:2,gapX:0,gapY:0},
    'thermal-100x150':{label:'Thermal Shipping (100×150 mm)',pageW:100,pageH:150,cols:1,rows:1,padX:4,padY:6,gapX:0,gapY:0}
  };
  const SAMPLE_BATCH=`489123456789, Oolong Tea 250g, HK$68, 3
489123456790, Jasmine Green Tea, HK$58, 3
489123456791, Matcha Tin 100g, HK$128, 2
489123456792, Ceramic Teapot, HK$240, 1`;
  let tab='single';
  box.innerHTML=`
  <div class="tab-row">
    <button type="button" class="btn primary btn-sm" data-btab="single">||| Single Barcode</button>
    <button type="button" class="btn btn-sm" data-btab="batch">🏷 Batch Label Sheet &amp; Print</button>
  </div>
  <div id="bcSingle">
    <div class="row">
      <div class="narrow"><label class="lbl">Format</label><select id="bcFmt">
        <option value="code128" selected>Code 128 (ASCII)</option>
        <option value="ean13">EAN-13 (Retail)</option>
        <option value="upca">UPC-A (US Retail)</option>
        <option value="code39">Code 39 (Logistics)</option>
        <option value="itf">ITF (Interleaved 2 of 5)</option>
      </select></div>
      <div><label class="lbl">Value</label><input type="text" id="bcVal" value="WAND-SKU-0042"></div>
    </div>
    <div class="row" style="margin-top:8px">
      <div><label class="lbl">Title (optional)</label><input type="text" id="bcTitle" placeholder="e.g. Oolong Tea 250g"></div>
      <div class="narrow"><label class="lbl">Price / Note</label><input type="text" id="bcSub" placeholder="e.g. HK$68"></div>
      <div class="narrow"><label class="lbl">Bar Width: <span id="bcWLbl">2</span>px</label><input type="range" id="bcW" min="1" max="4" step="0.5" value="2"></div>
      <div class="narrow"><label class="lbl">Height: <span id="bcHLbl">74</span>px</label><input type="range" id="bcH" min="36" max="140" value="74"></div>
    </div>
    <label style="display:flex;gap:7px;align-items:center;margin:10px 0;cursor:pointer"><input type="checkbox" id="bcShowTxt" checked> Show human-readable text</label>
    <p class="err" id="bcErr"></p>
    <div id="bcPrev" style="background:#fff;border:1px solid var(--line);border-radius:12px;padding:18px;text-align:center;overflow-x:auto"></div>
    <div class="btns" style="margin-top:12px">
      <button type="button" class="btn primary" id="bcDlSvg">⬇ Download SVG</button>
      <button type="button" class="btn" id="bcDlPng">⬇ Download PNG (300 DPI)</button>
    </div>
  </div>

  <div id="bcBatch" hidden>
    <div class="btns" style="margin:0 0 8px">
      <button type="button" class="btn btn-sm" id="bcLoadSamp">Load sample merchant SKUs</button>
    </div>
    <label class="lbl">SKU List (<code>Value, Title, Price, Copies</code> — one per line)</label>
    <textarea id="bcLines" style="min-height:115px">${SAMPLE_BATCH}</textarea>
    <div class="row" style="margin-top:10px">
      <div class="narrow"><label class="lbl">Barcode Format</label><select id="bcBFmt">
        <option value="ean13" selected>EAN-13</option><option value="code128">Code 128</option><option value="upca">UPC-A</option><option value="code39">Code 39</option><option value="itf">ITF</option>
      </select></div>
      <div><label class="lbl">Label Sheet Preset</label><select id="bcPreset">${Object.entries(PRESETS).map(([k,p])=>`<option value="${k}">${p.label}</option>`).join('')}</select></div>
    </div>
    <p id="bcBStat" style="color:var(--muted);font-size:13.5px;margin:8px 0"></p>
    <p class="err" id="bcBErr"></p>
    <div class="btns" style="margin:8px 0 12px">
      <button type="button" class="btn primary" id="bcPrint">🖨 Print Labels</button>
      <button type="button" class="btn" id="bcPdf">📄 Download Print-Ready PDF</button>
    </div>
    <div id="bcSheetWrap" class="label-sheet"></div>
  </div>`;

  let lastSvg='';
  const renderSingle=()=>{
    $('#bcErr').textContent='';
    $('#bcWLbl').textContent=$('#bcW').value;$('#bcHLbl').textContent=$('#bcH').value;
    try{
      lastSvg=window.wand.barcode.toSvg($('#bcVal').value,{
        format:$('#bcFmt').value,barWidth:Number($('#bcW').value),height:Number($('#bcH').value),
        showText:$('#bcShowTxt').checked,title:$('#bcTitle').value.trim(),subtitle:$('#bcSub').value.trim()
      });
      $('#bcPrev').innerHTML=lastSvg;
    }catch(e){lastSvg='';$('#bcPrev').innerHTML='';$('#bcErr').textContent=e.message;}
  };
  const parseBatch=()=>{
    const fmt=$('#bcBFmt').value;
    const out=[];const errs=[];
    const lines=$('#bcLines').value.split('\n').map(l=>l.trim()).filter(Boolean);
    for(let i=0;i<lines.length;i++){
      const parts=lines[i].split(',').map(s=>s.trim());
      const val=parts[0],title=parts[1]||'',sub=parts[2]||'',copies=Math.max(1,Math.min(200,Number(parts[3])||1));
      try{
        const svg=window.wand.barcode.toSvg(val,{format:fmt,barWidth:1.6,height:44,quietZone:6,title,subtitle:sub});
        for(let c=0;c<copies;c++)out.push({val,title,sub,svg});
      }catch(e){errs.push(`Line ${i+1}: ${e.message}`);}
    }
    return {labels:out,errs};
  };
  const renderBatch=()=>{
    const p=PRESETS[$('#bcPreset').value];
    const {labels,errs}=parseBatch();
    $('#bcBErr').textContent=errs.slice(0,3).join(' · ');
    const perPage=p.cols*p.rows;
    const pages=Math.max(1,Math.ceil(labels.length/perPage));
    $('#bcBStat').textContent=`${labels.length} label(s) → ${pages} sheet(s) using ${p.label}`;
    $('#bcSheetWrap').style.gridTemplateColumns=`repeat(${p.cols}, minmax(0, 1fr))`;
    $('#bcSheetWrap').innerHTML=labels.slice(0,perPage).map(l=>`<div class="label-cell">${l.svg}</div>`).join('')||'<p style="color:#666;padding:12px">Add SKUs above to preview labels.</p>';
  };
  const svgToCanvas=async(svgStr,scale=3)=>{
    const m=svgStr.match(/viewBox="0 0 (\d+(?:\.\d+)?) (\d+(?:\.\d+)?)"/);
    const w=Math.ceil((m?Number(m[1]):240)*scale),h=Math.ceil((m?Number(m[2]):100)*scale);
    const img=new Image();
    const url=URL.createObjectURL(new Blob([svgStr],{type:'image/svg+xml;charset=utf-8'}));
    await new Promise((res,rej)=>{img.onload=res;img.onerror=rej;img.src=url;});
    const cv=document.createElement('canvas');cv.width=w;cv.height=h;
    const ctx=cv.getContext('2d');ctx.fillStyle='#ffffff';ctx.fillRect(0,0,w,h);ctx.drawImage(img,0,0,w,h);
    URL.revokeObjectURL(url);return cv;
  };
  $$('[data-btab]').forEach(b=>b.addEventListener('click',()=>{
    tab=b.dataset.btab;$$('[data-btab]').forEach(x=>x.classList.toggle('primary',x===b));
    $('#bcSingle').hidden=tab!=='single';$('#bcBatch').hidden=tab!=='batch';
    if(tab==='batch')renderBatch();
  }));
  $('#bcFmt').addEventListener('change',()=>{$('#bcVal').value=DEFAULTS[$('#bcFmt').value];renderSingle();});
  ['bcVal','bcTitle','bcSub','bcW','bcH','bcShowTxt'].forEach(id=>$('#'+id).addEventListener('input',renderSingle));
  $('#bcDlSvg').addEventListener('click',()=>{if(lastSvg)download(`barcode-${$('#bcFmt').value}.svg`,lastSvg,'image/svg+xml');});
  $('#bcDlPng').addEventListener('click',async()=>{
    if(!lastSvg)return;
    const cv=await svgToCanvas(lastSvg,3);
    cv.toBlob(b=>download(`barcode-${$('#bcFmt').value}.png`,b,'image/png'),'image/png');
  });
  $('#bcLoadSamp').addEventListener('click',()=>{$('#bcLines').value=SAMPLE_BATCH;$('#bcBFmt').value='ean13';renderBatch();});
  ['bcLines','bcBFmt','bcPreset'].forEach(id=>$('#'+id).addEventListener('input',renderBatch));
  $('#bcPrint').addEventListener('click',()=>{
    const p=PRESETS[$('#bcPreset').value];
    const {labels}=parseBatch();
    if(!labels.length){toast('No valid labels to print');return;}
    const perPage=p.cols*p.rows;
    const pages=[];for(let i=0;i<labels.length;i+=perPage)pages.push(labels.slice(i,i+perPage));
    const win=window.open('','_blank');
    if(!win){toast('Popup blocked — allow popups or export PDF');return;}
    const html=`<!doctype html><html><head><meta charset="utf-8"><title>WandTools Barcode Labels</title><style>
      @page{size:${p.pageW}mm ${p.pageH}mm;margin:0}*{box-sizing:border-box}body{margin:0;font-family:system-ui,sans-serif}
      .sheet{width:${p.pageW}mm;height:${p.pageH}mm;padding:${p.padY}mm ${p.padX}mm;display:grid;grid-template-columns:repeat(${p.cols},1fr);grid-template-rows:repeat(${p.rows},1fr);column-gap:${p.gapX}mm;row-gap:${p.gapY}mm;page-break-after:always}
      .sheet:last-child{page-break-after:auto}.cell{display:flex;align-items:center;justify-content:center;padding:1mm;overflow:hidden}
      .cell svg{max-width:100%;max-height:100%;width:auto;height:auto}
    </style></head><body>${pages.map(pg=>`<div class="sheet">${pg.map(l=>`<div class="cell">${l.svg}</div>`).join('')}</div>`).join('')}<script>window.onload=()=>window.print();<\/script></body></html>`;
    win.document.write(html);win.document.close();
  });
  $('#bcPdf').addEventListener('click',async()=>{
    const p=PRESETS[$('#bcPreset').value];
    const {labels}=parseBatch();
    if(!labels.length){toast('No valid labels to export');return;}
    $('#bcBStat').textContent='Building print-ready PDF locally…';
    try{
      const {PDFDocument}=await ensurePdfLib();
      const doc=await PDFDocument.create();
      const mm2pt=72/25.4;
      const pw=p.pageW*mm2pt,ph=p.pageH*mm2pt;
      const px=p.padX*mm2pt,py=p.padY*mm2pt,gx=p.gapX*mm2pt,gy=p.gapY*mm2pt;
      const cw=(pw-px*2-gx*(p.cols-1))/p.cols;
      const ch=(ph-py*2-gy*(p.rows-1))/p.rows;
      const perPage=p.cols*p.rows;
      const pngCache={};
      for(let i=0;i<labels.length;i++){
        if(i%perPage===0)doc.addPage([pw,ph]);
        const page=doc.getPages()[doc.getPageCount()-1];
        const l=labels[i];
        if(!pngCache[l.svg]){
          const cv=await svgToCanvas(l.svg,2.5);
          const b=await new Promise(r=>cv.toBlob(r,'image/png'));
          pngCache[l.svg]={img:await doc.embedPng(await b.arrayBuffer()),w:cv.width,h:cv.height};
        }
        const entry=pngCache[l.svg];
        const slot=i%perPage,col=slot%p.cols,row=Math.floor(slot/p.cols);
        const x0=px+col*(cw+gx),yTop=ph-py-row*(ch+gy);
        const fit=Math.min((cw-6)/entry.w,(ch-6)/entry.h);
        const dw=entry.w*fit,dh=entry.h*fit;
        page.drawImage(entry.img,{x:x0+(cw-dw)/2,y:yTop-ch+(ch-dh)/2,width:dw,height:dh});
      }
      const outBytes=await doc.save();
      download('wandtools-barcode-labels.pdf',new Blob([outBytes],{type:'application/pdf'}),'application/pdf');
      $('#bcBStat').textContent=`✓ Downloaded wandtools-barcode-labels.pdf (${doc.getPageCount()} page(s), ${fmtSize(outBytes.byteLength)})`;
    }catch(e){$('#bcBErr').textContent=e.message;}
  });
  renderSingle();
};

/* ---------- v0.7.0: ID Card Watermark & Redactor (HK) ---------- */
IMPL['hk-id-watermark']=()=>{
  const today=new Date().toISOString().slice(0,10);
  const HK_PRESETS=[
    ['租樓 / 業主核實','僅供租樓核實用途 · 複印無效 / FOR TENANCY ONLY'],
    ['銀行開戶 / 按揭','僅供銀行申請用途 · 複印無效 / FOR BANKING ONLY'],
    ['求職 / 入職登記','僅供求職申請用途 · 複印無效 / FOR EMPLOYMENT ONLY'],
    ['電訊 / 寬頻開台','僅供電訊登記用途 · 複印無效 / FOR TELECOM ONLY']
  ];
  let baseCanvas=null,boxes=[],dragStart=null,dragCur=null;
  box.innerHTML=`
  <div style="margin-bottom:10px"><span class="badge badge-safe">🔒 100% 本地處理 · 絕不上傳身份證 · 自動清除 EXIF/GPS</span></div>
  <div class="drop" id="hkDrop">上載身份證相片 / 影印本 (Drop ID photo here)<br><small>PNG / JPG / WebP — 所有水印與遮蔽永久燒錄至像素，無須上傳伺服器</small></div>
  <input type="file" id="hkFile" accept="image/*" hidden>
  <div class="btns" style="margin:10px 0">
    <button type="button" class="btn btn-sm" id="hkMockBtn">🪪 載入模擬樣本身份證 (Load Mock HKID)</button>
  </div>
  <label class="lbl">1. 選擇香港常用用途水印（Purpose Watermark Presets）</label>
  <div class="pill-row" style="margin-bottom:8px">${HK_PRESETS.map(([lbl,txt])=>`<button type="button" class="btn btn-sm" data-hkp="${esc(txt)}">${lbl}</button>`).join('')}</div>
  <div class="row">
    <div style="flex:2"><label class="lbl">水印文字</label><input type="text" id="hkWmTxt" value="${esc(HK_PRESETS[0][1])}"></div>
    <div class="narrow"><label class="lbl">顏色</label><select id="hkColor"><option value="#4b5563">深灰</option><option value="#dc2626">紅色</option><option value="#1d4ed8">藍色</option></select></div>
    <div class="narrow"><label class="lbl">密度</label><select id="hkDens"><option value="dense">密鋪</option><option value="std" selected>標準</option><option value="single">置中單行</option></select></div>
  </div>
  <div class="row" style="margin-top:8px;align-items:center">
    <div class="narrow"><label class="lbl">透明度: <span id="hkOpLbl">28%</span></label><input type="range" id="hkOp" min="10" max="60" value="28"></div>
    <div class="narrow"><label class="lbl">角度: <span id="hkAngLbl">-28°</span></label><input type="range" id="hkAng" min="-50" max="50" value="-28"></div>
    <label style="display:flex;gap:7px;align-items:center;cursor:pointer"><input type="checkbox" id="hkDate" checked> 自動加上今日日期 (${today})</label>
  </div>
  <label class="lbl" style="margin-top:12px">2. 拖曳遮蔽敏感資料（Draw Redaction Boxes）</label>
  <div class="btns" style="margin:6px 0">
    <select id="hkRedactStyle" style="max-width:150px"><option value="black">純黑遮蓋</option><option value="mosaic">馬賽克模糊</option></select>
    <button type="button" class="btn btn-sm" id="hkMaskNum">+ 遮號碼尾數</button>
    <button type="button" class="btn btn-sm" id="hkMaskDob">+ 遮出生日期</button>
    <button type="button" class="btn btn-sm" id="hkMaskFace">+ 遮人像相片</button>
    <button type="button" class="btn btn-sm" id="hkClearMask">清除遮蔽</button>
  </div>
  <div style="text-align:center;margin:10px 0" id="hkStageWrap" hidden>
    <div class="sig-stage"><canvas id="hkCv"></canvas></div>
  </div>
  <div class="checks" style="margin:10px 0;display:flex;gap:18px;flex-wrap:wrap">
    <label><input type="checkbox" id="hkGray"> 黑白影印效果 (Grayscale)</label>
    <label><input type="checkbox" id="hkA4"> A4 白紙置中排版（匯出圖片／PDF）</label>
  </div>
  <div class="btns">
    <button type="button" class="btn primary" id="hkDlPng" disabled>⬇ 下載安全副本 PNG</button>
    <button type="button" class="btn" id="hkDlJpg" disabled>⬇ 下載 JPG</button>
    <button type="button" class="btn" id="hkDlPdf" disabled>📄 匯出 A4 PDF</button>
  </div>
  <p id="hkStatus" style="color:var(--muted);font-size:13.5px;margin-top:6px"></p>`;

  const renderFinal=(forExport=false)=>{
    if(!baseCanvas)return null;
    const W=baseCanvas.width,H=baseCanvas.height;
    const work=document.createElement('canvas');work.width=W;work.height=H;
    const ctx=work.getContext('2d');
    ctx.drawImage(baseCanvas,0,0);
    // Optional grayscale photocopy filter
    if($('#hkGray').checked){
      const imgD=ctx.getImageData(0,0,W,H),d=imgD.data;
      for(let i=0;i<d.length;i+=4){
        const g=Math.min(255,Math.max(0,(0.299*d[i]+0.587*d[i+1]+0.114*d[i+2]-128)*1.12+132));
        d[i]=d[i+1]=d[i+2]=g;
      }
      ctx.putImageData(imgD,0,0);
    }
    // Irreversible redaction boxes
    const style=$('#hkRedactStyle').value;
    const allBoxes=dragStart&&dragCur?[...boxes,{
      x:Math.min(dragStart.x,dragCur.x),y:Math.min(dragStart.y,dragCur.y),
      w:Math.abs(dragCur.x-dragStart.x),h:Math.abs(dragCur.y-dragStart.y)
    }]:boxes;
    for(const b of allBoxes){
      const bx=Math.max(0,Math.round(b.x*W)),by=Math.max(0,Math.round(b.y*H));
      const bw=Math.max(1,Math.min(W-bx,Math.round(b.w*W))),bh=Math.max(1,Math.min(H-by,Math.round(b.h*H)));
      if(style==='mosaic'){
        const blk=Math.max(10,Math.round(Math.min(bw,bh)/4));
        for(let py=by;py<by+bh;py+=blk){
          for(let px=bx;px<bx+bw;px+=blk){
            const s=ctx.getImageData(px,py,1,1).data;
            ctx.fillStyle=`rgb(${s[0]},${s[1]},${s[2]})`;
            ctx.fillRect(px,py,Math.min(blk,bx+bw-px),Math.min(blk,by+bh-py));
          }
        }
      }else{
        ctx.fillStyle='#000000';ctx.fillRect(bx,by,bw,bh);
      }
    }
    // Watermark text
    const baseTxt=$('#hkWmTxt').value.trim();
    const wmTxt=baseTxt+($('#hkDate').checked?`  ${today}`:'');
    if(wmTxt){
      ctx.save();
      ctx.globalAlpha=Number($('#hkOp').value)/100;
      ctx.fillStyle=$('#hkColor').value;
      const dens=$('#hkDens').value;
      const fs=Math.round(Math.max(15,W*(dens==='single'?0.048:0.036)));
      ctx.font=`700 ${fs}px system-ui, "PingFang HK", "Microsoft JhengHei", sans-serif`;
      ctx.textAlign='center';ctx.textBaseline='middle';
      ctx.translate(W/2,H/2);ctx.rotate((Number($('#hkAng').value)||0)*Math.PI/180);
      if(dens==='single'){ctx.fillText(wmTxt,0,0);}
      else{
        const tw=ctx.measureText(wmTxt).width;
        const stepX=Math.max(fs*8,tw+(dens==='dense'?fs*1.2:fs*2.8));
        const stepY=dens==='dense'?fs*2.8:fs*4.6;
        const span=Math.hypot(W,H);
        for(let y=-span;y<=span;y+=stepY)for(let x=-span;x<=span;x+=stepX)ctx.fillText(wmTxt,x,y);
      }
      ctx.restore();
    }
    if(forExport&&$('#hkA4').checked){
      const a4=document.createElement('canvas');a4.width=1240;a4.height=1754;
      const aCtx=a4.getContext('2d');aCtx.fillStyle='#ffffff';aCtx.fillRect(0,0,a4.width,a4.height);
      const fit=Math.min((a4.width-180)/W,(a4.height-240)/H);
      const dw=W*fit,dh=H*fit;
      aCtx.drawImage(work,(a4.width-dw)/2,(a4.height-dh)/2,dw,dh);
      return a4;
    }
    const disp=$('#hkCv');disp.width=W;disp.height=H;disp.getContext('2d').drawImage(work,0,0);
    return work;
  };
  const enableExports=()=>{
    $('#hkStageWrap').hidden=false;
    ['hkDlPng','hkDlJpg','hkDlPdf'].forEach(id=>{$('#'+id).disabled=false;});
    renderFinal(false);
  };
  const loadMockId=()=>{
    const cv=document.createElement('canvas');cv.width=900;cv.height=568;
    const ctx=cv.getContext('2d');
    const grad=ctx.createLinearGradient(0,0,900,568);grad.addColorStop(0,'#e0f2fe');grad.addColorStop(1,'#fae8ff');
    ctx.fillStyle=grad;ctx.fillRect(0,0,900,568);
    ctx.strokeStyle='#64748b';ctx.lineWidth=6;ctx.strokeRect(10,10,880,548);
    ctx.fillStyle='#0f172a';ctx.font='bold 28px system-ui';ctx.fillText('香港特別行政區 · SPECIMEN 模擬樣本',42,66);
    ctx.font='bold 20px system-ui';ctx.fillStyle='#dc2626';ctx.fillText('NOT A REAL ID CARD / 僅供測試',42,102);
    ctx.fillStyle='#cbd5e1';ctx.fillRect(46,150,220,275);
    ctx.fillStyle='#64748b';ctx.font='bold 22px system-ui';ctx.fillText('PHOTO',116,296);
    ctx.fillStyle='#1e293b';ctx.font='bold 34px system-ui';ctx.fillText('CHAN, TAI MAN',310,196);
    ctx.font='28px system-ui';ctx.fillText('陳大文',310,242);
    ctx.font='20px system-ui';ctx.fillStyle='#475569';ctx.fillText('出生日期 Date of Birth',310,310);
    ctx.font='bold 26px ui-monospace,monospace';ctx.fillStyle='#0f172a';ctx.fillText('01-01-1990',310,348);
    ctx.font='bold 42px ui-monospace,monospace';ctx.fillText('Z123456(7)',575,505);
    baseCanvas=cv;boxes=[];enableExports();
    $('#hkStatus').textContent='已載入模擬樣本身份證（SPECIMEN）。可拖曳畫面遮蔽任何區域。';
  };
  const cv=$('#hkCv');
  const cvPt=e=>{const r=cv.getBoundingClientRect();return{x:Math.max(0,Math.min(1,(e.clientX-r.left)/r.width)),y:Math.max(0,Math.min(1,(e.clientY-r.top)/r.height))};};
  cv.addEventListener('pointerdown',e=>{if(!baseCanvas)return;dragStart=cvPt(e);dragCur=dragStart;cv.setPointerCapture(e.pointerId);});
  cv.addEventListener('pointermove',e=>{if(!dragStart)return;dragCur=cvPt(e);renderFinal(false);});
  cv.addEventListener('pointerup',()=>{
    if(dragStart&&dragCur){
      const x=Math.min(dragStart.x,dragCur.x),y=Math.min(dragStart.y,dragCur.y);
      const w=Math.abs(dragCur.x-dragStart.x),h=Math.abs(dragCur.y-dragStart.y);
      if(w>0.02&&h>0.02)boxes.push({x,y,w,h});
    }
    dragStart=null;dragCur=null;renderFinal(false);
  });
  const drop=$('#hkDrop'),fin=$('#hkFile');
  const loadPhoto=async f=>{
    if(!f)return;
    const bmp=await createImageBitmap(f);
    const maxW=1400,sc=bmp.width>maxW?maxW/bmp.width:1;
    const c=document.createElement('canvas');c.width=Math.round(bmp.width*sc);c.height=Math.round(bmp.height*sc);
    c.getContext('2d').drawImage(bmp,0,0,c.width,c.height);bmp.close();
    baseCanvas=c;boxes=[];enableExports();
    $('#hkStatus').textContent=`已載入 ${f.name}（輸出時會自動去除 EXIF/GPS 中繼資料）`;
  };
  drop.addEventListener('click',()=>fin.click());
  drop.addEventListener('dragover',e=>{e.preventDefault();drop.classList.add('over');});
  drop.addEventListener('dragleave',()=>drop.classList.remove('over'));
  drop.addEventListener('drop',e=>{e.preventDefault();drop.classList.remove('over');loadPhoto(e.dataTransfer.files[0]);});
  fin.addEventListener('change',()=>loadPhoto(fin.files[0]));
  $('#hkMockBtn').addEventListener('click',loadMockId);
  $$('[data-hkp]').forEach(b=>b.addEventListener('click',()=>{$('#hkWmTxt').value=b.dataset.hkp;renderFinal(false);}));
  ['hkWmTxt','hkColor','hkDens','hkOp','hkAng','hkDate','hkRedactStyle','hkGray','hkA4'].forEach(id=>{
    $('#'+id).addEventListener('input',()=>{$('#hkOpLbl').textContent=$('#hkOp').value+'%';$('#hkAngLbl').textContent=$('#hkAng').value+'°';renderFinal(false);});
  });
  $('#hkMaskNum').addEventListener('click',()=>{boxes.push({x:0.74,y:0.81,w:0.21,h:0.12});renderFinal(false);});
  $('#hkMaskDob').addEventListener('click',()=>{boxes.push({x:0.33,y:0.55,w:0.24,h:0.10});renderFinal(false);});
  $('#hkMaskFace').addEventListener('click',()=>{boxes.push({x:0.05,y:0.26,w:0.25,h:0.49});renderFinal(false);});
  $('#hkClearMask').addEventListener('click',()=>{boxes=[];renderFinal(false);});
  $('#hkDlPng').addEventListener('click',()=>{const c=renderFinal(true);if(c)c.toBlob(b=>{download('hkid-watermarked.png',b,'image/png');$('#hkStatus').textContent=`✓ 已下載 hkid-watermarked.png (${fmtSize(b.size)})`;},'image/png');});
  $('#hkDlJpg').addEventListener('click',()=>{const c=renderFinal(true);if(c)c.toBlob(b=>{download('hkid-watermarked.jpg',b,'image/jpeg');$('#hkStatus').textContent=`✓ 已下載 hkid-watermarked.jpg (${fmtSize(b.size)})`;},'image/jpeg',0.9);});
  $('#hkDlPdf').addEventListener('click',async()=>{
    const c=renderFinal(true);if(!c)return;
    $('#hkStatus').textContent='匯出 A4 PDF 中…';
    const {PDFDocument}=await ensurePdfLib();
    const doc=await PDFDocument.create();
    const page=doc.addPage([595.28,841.89]);
    const jb=await new Promise(r=>c.toBlob(r,'image/jpeg',0.92));
    const img=await doc.embedJpg(await jb.arrayBuffer());
    const fit=Math.min(515/c.width,760/c.height);
    const dw=c.width*fit,dh=c.height*fit;
    page.drawImage(img,{x:(595.28-dw)/2,y:(841.89-dh)/2,width:dw,height:dh});
    const out=await doc.save();
    download('hkid-watermarked-a4.pdf',new Blob([out],{type:'application/pdf'}),'application/pdf');
    $('#hkStatus').textContent=`✓ 已匯出 hkid-watermarked-a4.pdf (${fmtSize(out.byteLength)})`;
  });
};

/* ---------- v0.7.0: Bank Statement PDF to CSV (PDF.js + pure JS balance check) ---------- */
IMPL['bank-statement-csv']=()=>{
  let state={openingBalance:null,closingBalance:null,transactions:[],rawLines:[]};
  let lastBytes=null,lastName='statement';

  const makeSampleBankPdf=()=>{
    const ps=(x,y,t,sz=10)=>`BT /F1 ${sz} Tf ${x} ${y} Td (${String(t).replace(/\\/g,'\\\\').replace(/\(/g,'\\(').replace(/\)/g,'\\)')}) Tj ET`;
    const p1=[
      ps(45,790,'HARBOUR BANK (HONG KONG) - MONTHLY STATEMENT',15),
      ps(45,770,'Statement Period: 01 Nov 2026 - 30 Nov 2026   Account: 004-123-456789',10),
      ps(45,735,'Date',10),ps(120,735,'Description',10),ps(345,735,'Withdrawal',10),ps(430,735,'Deposit',10),ps(510,735,'Balance',10),
      ps(45,712,'Opening Balance',10),ps(502,712,'25,000.00',10),
      ps(45,688,'02 Nov',10),ps(120,688,'SUPERMARKET CENTRAL HK',10),ps(352,688,'450.50',10),ps(502,688,'24,549.50',10),
      ps(45,664,'05 Nov',10),ps(120,664,'OCTOPUS AUTO ADD VALUE',10),ps(352,664,'500.00',10),ps(502,664,'24,049.50',10),
      ps(45,640,'08 Nov',10),ps(120,640,'MTR CORPORATION LIMITED',10),ps(352,640,'120.00',10),ps(502,640,'23,929.50',10),
      ps(120,626,'MONTHLY PASS REF #8821',9),
      ps(45,600,'15 Nov',10),ps(120,600,'PAYROLL ACME TECHNOLOGY LTD',10),ps(422,600,'32,000.00',10),ps(502,600,'55,929.50',10),
      ps(45,45,'Page 1 of 2',9),
    ].join('\n');
    const p2=[
      ps(45,790,'HARBOUR BANK (HONG KONG) - Continued',13),
      ps(45,755,'Date',10),ps(120,755,'Description',10),ps(345,755,'Withdrawal',10),ps(430,755,'Deposit',10),ps(510,755,'Balance',10),
      ps(45,730,'20 Nov',10),ps(120,730,'RENTAL TRANSFER - FLAT 12B',10),ps(344,730,'16,500.00',10),ps(502,730,'39,429.50',10),
      ps(45,706,'24 Nov',10),ps(120,706,'CLOUD HOSTING INV-202611',10),ps(352,706,'280.00',10),ps(502,706,'39,149.50',10),
      ps(45,682,'29 Nov',10),ps(120,682,'SAVINGS INTEREST CREDIT',10),ps(434,682,'42.10',10),ps(502,682,'39,191.60',10),
      ps(45,652,'Closing Balance',10),ps(502,652,'39,191.60',10),
      ps(45,45,'Page 2 of 2',9),
    ].join('\n');
    return makePdfFromStreams([p1,p2]);
  };

  box.innerHTML=`
  <div style="margin-bottom:10px"><span class="badge badge-safe">🔒 Local PDF.js · Zero financial data leaves your device</span></div>
  <div class="drop" id="bsDrop">Drop a bank statement PDF here (text-based PDF), or click to browse<br><small>Extracts rows by X/Y coordinates, learns Debit/Credit/Balance columns &amp; verifies running balances</small></div>
  <input type="file" id="bsFile" accept="application/pdf,.pdf" hidden>
  <div class="btns" style="margin:10px 0">
    <button type="button" class="btn btn-sm" id="bsSample">Load sample HK Bank Statement PDF (2 pages)</button>
  </div>
  <div class="row" style="margin:8px 0">
    <div><label class="lbl">Bank / Region Format</label><select id="bsProfile">
      <option value="auto" selected>Auto-Detect (Universal)</option>
      <option value="hk">Hong Kong (HSBC / Hang Seng / BOCHK / SCB)</option>
      <option value="us_uk">US / UK Banks</option>
      <option value="eu">European (1.234,56 decimal comma)</option>
    </select></div>
    <div class="narrow"><label class="lbl">Statement Year</label><input type="number" id="bsYear" value="${new Date().getFullYear()}" min="1990" max="2100"></div>
    <div class="narrow"><label class="lbl">PDF Password (if locked)</label><input type="password" id="bsPwd" placeholder="Optional" autocomplete="off"></div>
  </div>
  <p id="bsStatus" style="color:var(--muted);font-size:13.5px;margin:6px 0"></p>
  <p class="err" id="bsErr"></p>
  <div id="bsResults" hidden>
    <div class="row" style="margin:10px 0" id="bsSummary"></div>
    <div id="bsRecon" style="margin-bottom:10px"></div>
    <div class="btns" style="margin:8px 0">
      <button type="button" class="btn primary btn-sm" id="bsDlStd">⬇ Excel CSV (UTF-8 BOM)</button>
      <button type="button" class="btn btn-sm" id="bsDlQb">⬇ QuickBooks / Xero CSV</button>
      <button type="button" class="btn btn-sm" id="bsCopyCsv">Copy CSV</button>
      <button type="button" class="btn btn-sm" id="bsCopyTsv">Copy TSV (Sheets)</button>
      <button type="button" class="btn btn-sm" id="bsAddRow">+ Add Row</button>
    </div>
    <div style="overflow-x:auto">
      <table class="stmt-tbl">
        <thead><tr><th>Date</th><th>Description</th><th style="text-align:right">Debit</th><th style="text-align:right">Credit</th><th style="text-align:right">Balance</th><th>Chk</th><th></th></tr></thead>
        <tbody id="bsBody"></tbody>
      </table>
    </div>
    <details style="margin-top:12px"><summary style="cursor:pointer;color:var(--muted);font-size:13px;font-weight:600">Raw Extracted PDF Lines (for verification)</summary>
      <div class="out" id="bsRaw" style="margin-top:6px;max-height:200px;overflow:auto;font-size:12px"></div>
    </details>
  </div>
  <p style="color:var(--muted);font-size:12.5px;margin-top:12px">Note: Works best on digital (text-based) bank statement PDFs. Because every bank formats statements differently, always check the running-balance badge and review/edit any highlighted rows before importing into accounting software. Scanned PDFs? Try <a href="/tools/image-ocr/">Image to Text (OCR) →</a></p>`;

  const recomputeAndRender=()=>{
    const tx=state.transactions;
    let prev=state.openingBalance;
    let totDr=0,totCr=0,mismatch=0;
    tx.forEach(t=>{
      t.debit=Math.round((Number(t.debit)||0)*100)/100;
      t.credit=Math.round((Number(t.credit)||0)*100)/100;
      totDr+=t.debit;totCr+=t.credit;
      if(t.balance!==null&&t.balance!==''&&Number.isFinite(Number(t.balance))){
        const b=Number(t.balance);t.balance=Math.round(b*100)/100;
        if(prev!==null){
          const exp=Math.round((prev+t.credit-t.debit)*100)/100;
          t.reconciled=Math.abs(exp-b)<=0.02;
          if(!t.reconciled)mismatch++;
        }else t.reconciled=null;
        prev=b;
      }else{t.balance=null;t.reconciled=null;}
    });
    const fmtM=n=>n===null||n===undefined?'—':Number(n).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2});
    $('#bsSummary').innerHTML=`
      <div class="tool-box" style="padding:10px 12px"><div class="lbl">Transactions</div><div style="font-size:22px;font-weight:800">${tx.length}</div></div>
      <div class="tool-box" style="padding:10px 12px"><div class="lbl">Total Debits</div><div style="font-size:20px;font-weight:750;color:var(--red)">${fmtM(totDr)}</div></div>
      <div class="tool-box" style="padding:10px 12px"><div class="lbl">Total Credits</div><div style="font-size:20px;font-weight:750;color:var(--green)">${fmtM(totCr)}</div></div>
      <div class="tool-box" style="padding:10px 12px"><div class="lbl">Open → Close</div><div style="font-size:15px;font-weight:700">${fmtM(state.openingBalance)} → ${fmtM(prev)}</div></div>`;
    $('#bsRecon').innerHTML=mismatch===0&&tx.some(t=>t.reconciled===true)
      ?'<span class="badge badge-safe">✓ All running balances reconciled</span>'
      :mismatch>0?`<span class="badge badge-warn">⚠ ${mismatch} row(s) have a balance mismatch — review amber rows below</span>`
      :'<span class="badge">No opening/running balance detected — verify Debit/Credit manually</span>';
    $('#bsBody').innerHTML=tx.map((t,i)=>`
      <tr class="${t.reconciled===false?'row-warn':''}">
        <td><input type="text" data-bcol="date" data-bi="${i}" value="${esc(t.date||'')}" style="width:98px"></td>
        <td><input type="text" data-bcol="description" data-bi="${i}" value="${esc(t.description||'')}" style="min-width:190px;width:100%"></td>
        <td><input type="text" data-bcol="debit" data-bi="${i}" value="${t.debit?t.debit.toFixed(2):''}" style="width:88px;text-align:right"></td>
        <td><input type="text" data-bcol="credit" data-bi="${i}" value="${t.credit?t.credit.toFixed(2):''}" style="width:88px;text-align:right"></td>
        <td><input type="text" data-bcol="balance" data-bi="${i}" value="${t.balance!==null?t.balance.toFixed(2):''}" style="width:94px;text-align:right"></td>
        <td style="text-align:center;font-weight:700">${t.reconciled===true?'<span style="color:var(--green)">✓</span>':t.reconciled===false?'<span style="color:var(--warn)">!</span>':'—'}</td>
        <td style="white-space:nowrap">
          <button type="button" class="btn btn-sm" data-bswap="${i}" title="Swap Debit/Credit">⇄</button>
          ${i>0?`<button type="button" class="btn btn-sm" data-bmerge="${i}" title="Merge description up">↑</button>`:''}
          <button type="button" class="btn btn-sm" data-bdel="${i}" title="Delete row">✕</button>
        </td>
      </tr>`).join('');
    $$('[data-bcol]').forEach(inp=>inp.addEventListener('change',()=>{
      const i=Number(inp.dataset.bi),col=inp.dataset.bcol,v=inp.value.trim();
      if(col==='debit'||col==='credit')state.transactions[i][col]=Number(v.replace(/,/g,''))||0;
      else if(col==='balance')state.transactions[i].balance=v===''?null:(Number(v.replace(/,/g,'')));
      else state.transactions[i][col]=v;
      recomputeAndRender();
    }));
    $$('[data-bswap]').forEach(b=>b.addEventListener('click',()=>{
      const t=state.transactions[Number(b.dataset.bswap)];
      [t.debit,t.credit]=[t.credit,t.debit];recomputeAndRender();
    }));
    $$('[data-bmerge]').forEach(b=>b.addEventListener('click',()=>{
      const i=Number(b.dataset.bmerge);
      state.transactions[i-1].description=(state.transactions[i-1].description+' '+state.transactions[i].description).trim();
      state.transactions.splice(i,1);recomputeAndRender();
    }));
    $$('[data-bdel]').forEach(b=>b.addEventListener('click',()=>{state.transactions.splice(Number(b.dataset.bdel),1);recomputeAndRender();}));
  };

  const extractPdf=async(bytes,name)=>{
    lastBytes=bytes;lastName=(name||'statement').replace(/\.pdf$/i,'');
    $('#bsErr').textContent='';$('#bsStatus').textContent='Loading PDF.js locally…';$('#bsResults').hidden=true;
    try{
      const lib=await ensurePdfJs();
      const pwd=$('#bsPwd').value||undefined;
      const doc=await lib.getDocument({data:bytes.slice(),password:pwd}).promise;
      const rows=[];const rawLines=[];
      for(let p=1;p<=doc.numPages;p++){
        $('#bsStatus').textContent=`Reading page ${p} / ${doc.numPages}…`;
        const page=await doc.getPage(p);
        const tc=await page.getTextContent();
        const items=tc.items.filter(it=>it.str&&it.str.trim()).map(it=>({
          x:Math.round(it.transform[4]*10)/10,
          y:Math.round(it.transform[5]*10)/10,
          w:Math.round((it.width||0)*10)/10,
          text:it.str.trim()
        }));
        // Group into horizontal rows by Y coordinate
        items.sort((a,b)=>Math.abs(b.y-a.y)>3?b.y-a.y:a.x-b.x);
        const pRows=[];
        for(const it of items){
          const last=pRows[pRows.length-1];
          if(last&&Math.abs(last.y-it.y)<=3.5)last.cells.push({x:it.x,text:it.text,w:it.w});
          else pRows.push({page:p,y:it.y,cells:[{x:it.x,text:it.text,w:it.w}]});
        }
        for(const r of pRows){
          r.cells.sort((a,b)=>a.x-b.x);
          rows.push(r);
          rawLines.push(`[P${p} y=${Math.round(r.y)}] ` + r.cells.map(c=>c.text).join(' | '));
        }
      }
      const parsed=window.wand.bank.parseRows(rows,{profile:$('#bsProfile').value,year:Number($('#bsYear').value)||new Date().getFullYear()});
      state={openingBalance:parsed.openingBalance,closingBalance:parsed.closingBalance,transactions:parsed.transactions,rawLines};
      $('#bsRaw').textContent=rawLines.join('\n');
      $('#bsResults').hidden=false;
      recomputeAndRender();
      $('#bsStatus').textContent=`✓ Parsed ${parsed.transactions.length} transaction(s) from ${doc.numPages} page(s) locally`;
    }catch(e){
      $('#bsErr').textContent=/password/i.test(e.message)?'This PDF is password-protected — enter the password above and re-upload.':e.message;
      $('#bsStatus').textContent='';
    }
  };
  const drop=$('#bsDrop'),fin=$('#bsFile');
  drop.addEventListener('click',()=>fin.click());
  drop.addEventListener('dragover',e=>{e.preventDefault();drop.classList.add('over');});
  drop.addEventListener('dragleave',()=>drop.classList.remove('over'));
  drop.addEventListener('drop',async e=>{e.preventDefault();drop.classList.remove('over');const f=e.dataTransfer.files[0];if(f)extractPdf(new Uint8Array(await f.arrayBuffer()),f.name);});
  fin.addEventListener('change',async()=>{const f=fin.files[0];if(f)extractPdf(new Uint8Array(await f.arrayBuffer()),f.name);});
  $('#bsSample').addEventListener('click',()=>extractPdf(makeSampleBankPdf(),'sample-hk-bank-statement.pdf'));
  ['bsProfile','bsYear'].forEach(id=>$('#'+id).addEventListener('change',()=>{if(lastBytes)extractPdf(lastBytes,lastName+'.pdf');}));
  $('#bsAddRow').addEventListener('click',()=>{state.transactions.push({date:new Date().toISOString().slice(0,10),description:'',debit:0,credit:0,balance:null,reconciled:null});recomputeAndRender();});
  $('#bsDlStd').addEventListener('click',()=>download(`${lastName}.csv`,window.wand.bank.toCsv(state.transactions,{format:'standard',bom:true}),'text/csv;charset=utf-8'));
  $('#bsDlQb').addEventListener('click',()=>download(`${lastName}-quickbooks.csv`,window.wand.bank.toCsv(state.transactions,{format:'quickbooks',bom:true}),'text/csv;charset=utf-8'));
  $('#bsCopyCsv').addEventListener('click',()=>copyText(window.wand.bank.toCsv(state.transactions,{format:'standard',bom:false})));
  $('#bsCopyTsv').addEventListener('click',()=>{
    const lines=['Date\tDescription\tDebit\tCredit\tBalance',...state.transactions.map(t=>`${t.date}\t${String(t.description||'').replace(/\t/g,' ')}\t${t.debit||''}\t${t.credit||''}\t${t.balance??''}`)];
    copyText(lines.join('\n'));
  });
};

/* ---------- v0.8.0: PDF Compressor (Target Size, local PDF.js + pdf-lib) ---------- */
IMPL['pdf-compressor']=()=>{
  let pdfBytes=null,pdfName='document';
  box.innerHTML=`
  <div style="margin-bottom:10px"><span class="badge badge-safe">🔒 Local PDF.js + pdf-lib · No 5MB cap · No daily limit</span></div>
  <div class="drop" id="pcDrop">Drop a PDF file here, or click to browse<br><small>Compress to an exact target KB/MB locally in your browser — zero uploads</small></div>
  <input type="file" id="pcFile" accept="application/pdf,.pdf" hidden>
  <div class="btns" style="margin:10px 0">
    <button type="button" class="btn btn-sm" id="pcSample">Load sample heavy image PDF (~400 KB)</button>
  </div>
  <div id="pcFileMeta" style="margin:6px 0"></div>
  <div class="row" style="margin-top:8px">
    <div><label class="lbl">Compression Mode</label><select id="pcMode">
      <option value="target" selected>Target Size (Auto Quality/DPI)</option>
      <option value="balanced">Balanced (110 DPI · 65% JPEG)</option>
      <option value="high">High Quality (144 DPI · 80% JPEG)</option>
      <option value="small">Smallest (85 DPI · 48% JPEG)</option>
      <option value="lossless">Lossless Cleanup Only (keep vector text)</option>
    </select></div>
    <div class="narrow" id="pcTargetWrap"><label class="lbl">Target Size (KB)</label><input type="number" id="pcTargetKb" value="120" min="15" max="100000">
      <div class="pill-row"><button type="button" class="btn btn-sm" data-pkb="100">100 KB</button><button type="button" class="btn btn-sm" data-pkb="250">250 KB</button><button type="button" class="btn btn-sm" data-pkb="500">500 KB</button><button type="button" class="btn btn-sm" data-pkb="1024">1 MB</button></div>
    </div>
  </div>
  <label style="display:flex;gap:7px;align-items:center;margin:10px 0;cursor:pointer"><input type="checkbox" id="pcGray"> Convert pages to Grayscale (extra 25–40% smaller for scans)</label>
  <div class="btns" style="margin:10px 0">
    <button type="button" class="btn primary" id="pcRun" disabled>🗜 Compress PDF</button>
  </div>
  <div class="prog-track" id="pcProgWrap" hidden><div class="prog-fill" id="pcProg"></div></div>
  <p id="pcStatus" style="color:var(--muted);font-size:13.5px;margin:4px 0"></p>
  <p class="err" id="pcErr"></p>
  <div id="pcResult" class="tool-box" style="margin-top:12px;padding:14px" hidden></div>
  <p style="color:var(--muted);font-size:13px;margin-top:12px">PDF Suite: <a href="/tools/pdf-merge-split/">Merge &amp; Split →</a> · <a href="/tools/pdf-to-images/">PDF to Images →</a> · <a href="/tools/images-to-pdf/">Images to PDF →</a> · <a href="/tools/pdf-sign-watermark/">Sign &amp; Watermark →</a></p>`;

  const setPdf=(bytes,name)=>{
    pdfBytes=bytes;pdfName=(name||'document').replace(/\.pdf$/i,'');
    $('#pcRun').disabled=false;$('#pcErr').textContent='';$('#pcResult').hidden=true;
    $('#pcFileMeta').innerHTML=`<span class="badge badge-safe">Loaded: ${esc(name)} (${fmtSize(bytes.byteLength)})</span>`;
    $('#pcStatus').textContent='Ready to compress.';
  };
  const drop=$('#pcDrop'),fin=$('#pcFile');
  drop.addEventListener('click',()=>fin.click());
  drop.addEventListener('dragover',e=>{e.preventDefault();drop.classList.add('over');});
  drop.addEventListener('dragleave',()=>drop.classList.remove('over'));
  drop.addEventListener('drop',async e=>{e.preventDefault();drop.classList.remove('over');const f=e.dataTransfer.files[0];if(f)setPdf(new Uint8Array(await f.arrayBuffer()),f.name);});
  fin.addEventListener('change',async()=>{const f=fin.files[0];if(f)setPdf(new Uint8Array(await f.arrayBuffer()),f.name);});
  $('#pcMode').addEventListener('change',()=>{$('#pcTargetWrap').hidden=$('#pcMode').value!=='target';});
  $$('[data-pkb]').forEach(b=>b.addEventListener('click',()=>{$('#pcTargetKb').value=b.dataset.pkb;}));

  $('#pcSample').addEventListener('click',async()=>{
    $('#pcStatus').textContent='Generating sample 2-page image-heavy PDF…';$('#pcErr').textContent='';
    try{
      const {PDFDocument}=await ensurePdfLib();
      const doc=await PDFDocument.create();
      for(let p=0;p<2;p++){
        const cv=document.createElement('canvas');cv.width=1000;cv.height=1300;
        const ctx=cv.getContext('2d');
        const gr=ctx.createLinearGradient(0,0,1000,1300);
        gr.addColorStop(0,p===0?'#e0e7ff':'#fef3c7');gr.addColorStop(1,p===0?'#f3e8ff':'#dcfce7');
        ctx.fillStyle=gr;ctx.fillRect(0,0,1000,1300);
        // Add photographic texture / noise so uncompressed PNG is realistically large (~200KB/page)
        for(let i=0;i<1800;i++){
          ctx.fillStyle=`rgba(${(i*37+p*90)%255},${(i*73)%255},${(i*19)%255},0.18)`;
          ctx.fillRect((i*97)%960,(i*131)%1260,34,26);
        }
        ctx.fillStyle='#0f172a';ctx.fillRect(60,80,880,120);
        ctx.fillStyle='#f8fafc';ctx.font='bold 42px system-ui';ctx.fillText(`Sample Scanned Document — Page ${p+1}`,96,154);
        const pngBlob=await new Promise(r=>cv.toBlob(r,'image/png'));
        const img=await doc.embedPng(await pngBlob.arrayBuffer());
        const page=doc.addPage([595.28,841.89]);
        page.drawImage(img,{x:0,y:0,width:595.28,height:841.89});
      }
      const bytes=await doc.save();
      setPdf(bytes,'sample-scanned-doc.pdf');
    }catch(e){$('#pcErr').textContent=e.message;$('#pcStatus').textContent='';}
  });

  const buildRasterPdf=async(canvases,qual,PDFDocument)=>{
    const outDoc=await PDFDocument.create();
    for(const item of canvases){
      const jb=await new Promise(r=>item.cv.toBlob(r,'image/jpeg',qual));
      const img=await outDoc.embedJpg(await jb.arrayBuffer());
      const page=outDoc.addPage([item.pw,item.ph]);
      page.drawImage(img,{x:0,y:0,width:item.pw,height:item.ph});
    }
    return outDoc.save({useObjectStreams:true});
  };
  const renderPagesAtScale=async(pdfDocJs,scale,gray)=>{
    const out=[];
    for(let p=1;p<=pdfDocJs.numPages;p++){
      const page=await pdfDocJs.getPage(p);
      const vp1=page.getViewport({scale:1});
      const vp=page.getViewport({scale});
      const cv=document.createElement('canvas');cv.width=Math.round(vp.width);cv.height=Math.round(vp.height);
      const ctx=cv.getContext('2d');ctx.fillStyle='#ffffff';ctx.fillRect(0,0,cv.width,cv.height);
      await page.render({canvasContext:ctx,viewport:vp}).promise;
      if(gray){
        const id=ctx.getImageData(0,0,cv.width,cv.height),d=id.data;
        for(let i=0;i<d.length;i+=4){const g=0.299*d[i]+0.587*d[i+1]+0.114*d[i+2];d[i]=d[i+1]=d[i+2]=g;}
        ctx.putImageData(id,0,0);
      }
      out.push({cv,pw:vp1.width,ph:vp1.height});
    }
    return out;
  };

  $('#pcRun').addEventListener('click',async()=>{
    if(!pdfBytes)return;
    $('#pcErr').textContent='';$('#pcResult').hidden=true;$('#pcRun').disabled=true;
    $('#pcProgWrap').hidden=false;$('#pcProg').style.width='8%';
    const mode=$('#pcMode').value,gray=$('#pcGray').checked;
    try{
      const {PDFDocument}=await ensurePdfLib();
      let outBytes,note='';
      if(mode==='lossless'){
        $('#pcStatus').textContent='Stripping metadata & re-packing object streams…';
        const doc=await PDFDocument.load(pdfBytes);
        doc.setTitle('');doc.setAuthor('');doc.setSubject('');doc.setKeywords([]);doc.setProducer('');doc.setCreator('');
        outBytes=await doc.save({useObjectStreams:true});
        note='Lossless object-stream cleanup (vector text preserved)';
      }else{
        $('#pcStatus').textContent='Loading PDF.js locally…';
        const lib=await ensurePdfJs();
        const pdfDocJs=await lib.getDocument({data:pdfBytes.slice()}).promise;
        if(mode!=='target'){
          const cfg=mode==='high'?[2.0,0.80,'144 DPI · 80%']:mode==='small'?[1.18,0.48,'85 DPI · 48%']:[1.52,0.65,'110 DPI · 65%'];
          $('#pcProg').style.width='45%';$('#pcStatus').textContent=`Rendering ${pdfDocJs.numPages} page(s) at ${cfg[2]}…`;
          const cvs=await renderPagesAtScale(pdfDocJs,cfg[0],gray);
          $('#pcProg').style.width='82%';$('#pcStatus').textContent='Re-encoding compressed PDF…';
          outBytes=await buildRasterPdf(cvs,cfg[1],PDFDocument);
          note=`Preset ${cfg[2]}${gray?' · Grayscale':''}`;
        }else{
          const targetBytes=Math.max(15,Number($('#pcTargetKb').value)||120)*1024;
          const scales=[1.45,1.05,0.78];
          let best=null,bestInfo='';
          for(let si=0;si<scales.length;si++){
            const sc=scales[si],dpi=Math.round(sc*72);
            $('#pcProg').style.width=Math.round(15+si*26)+'%';
            $('#pcStatus').textContent=`Rendering pages at ${dpi} DPI (attempt ${si+1}/${scales.length})…`;
            const cvs=await renderPagesAtScale(pdfDocJs,sc,gray);
            let lo=0.32,hi=0.88,hit=null;
            for(let step=0;step<4;step++){
              const mid=(lo+hi)/2;
              $('#pcStatus').textContent=`Tuning ${dpi} DPI · ${Math.round(mid*100)}% JPEG quality…`;
              const cand=await buildRasterPdf(cvs,mid,PDFDocument);
              if(!best||cand.byteLength<best.byteLength){best=cand;bestInfo=`${dpi} DPI · ${Math.round(mid*100)}% JPEG`;}
              if(cand.byteLength<=targetBytes){hit=cand;best=cand;bestInfo=`${dpi} DPI · ${Math.round(mid*100)}% JPEG`;lo=mid;}
              else hi=mid;
            }
            if(hit)break;
          }
          outBytes=best;note=`Auto-tuned ${bestInfo}${gray?' · Grayscale':''}`;
        }
      }
      $('#pcProg').style.width='100%';
      const orig=pdfBytes.byteLength,comp=outBytes.byteLength;
      const saved=Math.round((1-comp/orig)*100);
      const targetBytes=mode==='target'?(Number($('#pcTargetKb').value)||120)*1024:null;
      const metTarget=targetBytes?comp<=targetBytes:true;
      const outName=`${pdfName}-compressed.pdf`;
      $('#pcStatus').textContent=`✓ Compressed: ${fmtSize(orig)} → ${fmtSize(comp)} (${saved>=0?saved+'% smaller':Math.abs(saved)+'% larger'})`;
      $('#pcResult').hidden=false;
      $('#pcResult').innerHTML=`
        <div class="demo-head" style="margin-bottom:8px">
          <strong>${esc(outName)}</strong>
          <span class="badge ${metTarget?'badge-safe':'badge-warn'}">${fmtSize(orig)} → ${fmtSize(comp)} (${saved>=0?'-'+saved+'%':'+'+Math.abs(saved)+'%'})</span>
        </div>
        <p style="color:var(--muted);font-size:13px;margin:0 0 10px">${esc(note)}${targetBytes?(metTarget?` · ✓ Under ${$('#pcTargetKb').value} KB target`:` · Closest achievable to ${$('#pcTargetKb').value} KB target`):''}</p>
        <button type="button" class="btn primary" id="pcDlBtn">⬇ Download ${esc(outName)}</button>`;
      $('#pcDlBtn').addEventListener('click',()=>download(outName,new Blob([outBytes],{type:'application/pdf'}),'application/pdf'));
    }catch(e){$('#pcErr').textContent=e.message;$('#pcStatus').textContent='';}
    finally{$('#pcRun').disabled=!pdfBytes;}
  });
};

/* ---------- v0.8.0: Screenshot & Image Redactor (pure Canvas, Ctrl+V paste) ---------- */
IMPL['image-redactor']=()=>{
  let baseCv=null,rects=[],tool='pixelate',dragS=null,dragC=null,fileName='screenshot';
  box.innerHTML=`
  <div style="margin-bottom:10px"><span class="badge badge-safe">🔒 100% Local Canvas · Irreversible pixel redaction · Strips EXIF</span></div>
  <div class="drop" id="irDrop">Drop an image, click to choose, or press <kbd>Ctrl V</kbd> to paste a screenshot<br><small>Pixelate, blur, or black-out API keys, emails &amp; faces before sharing</small></div>
  <input type="file" id="irFile" accept="image/*" hidden>
  <div class="btns" style="margin:10px 0">
    <button type="button" class="btn btn-sm" id="irSample">Load sample screenshot</button>
    <button type="button" class="btn btn-sm" data-irtool="pixelate" id="irTPix">Mosaic / Pixelate</button>
    <button type="button" class="btn btn-sm" data-irtool="blur">Blur</button>
    <button type="button" class="btn btn-sm" data-irtool="black">Solid Black</button>
    <button type="button" class="btn btn-sm" data-irtool="white">Solid White</button>
  </div>
  <div class="row" style="margin:6px 0;align-items:center">
    <div class="narrow"><label class="lbl">Strength: <span id="irStrLbl">16</span>px</label><input type="range" id="irStr" min="6" max="36" value="16"></div>
    <div class="btns" style="margin:0">
      <button type="button" class="btn btn-sm" id="irUndo" disabled>↩ Undo (Ctrl+Z)</button>
      <button type="button" class="btn btn-sm" id="irClear" disabled>Clear All</button>
      <span class="badge" id="irCount">0 redactions</span>
    </div>
  </div>
  <div id="irStageWrap" hidden style="text-align:center;margin:10px 0">
    <div class="sig-stage"><canvas id="irCv"></canvas></div>
  </div>
  <div class="btns" style="margin-top:12px">
    <button type="button" class="btn primary" id="irCopyImg" disabled>📋 Copy Image to Clipboard</button>
    <button type="button" class="btn" id="irDlPng" disabled>⬇ Download PNG</button>
    <button type="button" class="btn" id="irDlJpg" disabled>⬇ Download JPG</button>
  </div>
  <p id="irStatus" style="color:var(--muted);font-size:13.5px;margin-top:4px"></p>`;

  const syncTools=()=>{
    $$('[data-irtool]').forEach(b=>b.classList.toggle('primary',b.dataset.irtool===tool));
  };
  const render=()=>{
    if(!baseCv)return;
    const W=baseCv.width,H=baseCv.height;
    const cv=$('#irCv');cv.width=W;cv.height=H;
    const ctx=cv.getContext('2d');ctx.drawImage(baseCv,0,0);
    const list=dragS&&dragC?[...rects,{
      x:Math.min(dragS.x,dragC.x),y:Math.min(dragS.y,dragC.y),
      w:Math.abs(dragC.x-dragS.x),h:Math.abs(dragC.y-dragS.y),
      kind:tool,str:Number($('#irStr').value)||16,live:true
    }]:rects;
    for(const r of list){
      const bx=Math.max(0,Math.round(r.x*W)),by=Math.max(0,Math.round(r.y*H));
      const bw=Math.max(1,Math.min(W-bx,Math.round(r.w*W))),bh=Math.max(1,Math.min(H-by,Math.round(r.h*H)));
      if(r.kind==='black'){ctx.fillStyle='#000000';ctx.fillRect(bx,by,bw,bh);}
      else if(r.kind==='white'){ctx.fillStyle='#ffffff';ctx.fillRect(bx,by,bw,bh);}
      else if(r.kind==='blur'){
        const tmp=document.createElement('canvas');tmp.width=bw;tmp.height=bh;
        const tCtx=tmp.getContext('2d');tCtx.filter=`blur(${Math.max(4,Math.round(r.str*0.75))}px)`;
        tCtx.drawImage(cv,bx,by,bw,bh,0,0,bw,bh);
        ctx.drawImage(tmp,bx,by);
      }else{
        const blk=Math.max(6,r.str);
        for(let py=by;py<by+bh;py+=blk){
          for(let px=bx;px<bx+bw;px+=blk){
            const s=ctx.getImageData(px,py,1,1).data;
            ctx.fillStyle=`rgb(${s[0]},${s[1]},${s[2]})`;
            ctx.fillRect(px,py,Math.min(blk,bx+bw-px),Math.min(blk,by+bh-py));
          }
        }
      }
      if(r.live){ctx.save();ctx.strokeStyle='#f5c542';ctx.setLineDash([5,4]);ctx.lineWidth=2;ctx.strokeRect(bx,by,bw,bh);ctx.restore();}
    }
    $('#irCount').textContent=`${rects.length} redaction${rects.length===1?'':'s'}`;
    $('#irUndo').disabled=!rects.length;$('#irClear').disabled=!rects.length;
  };
  const setImageCanvas=(cv,name)=>{
    baseCv=cv;rects=[];fileName=(name||'screenshot').replace(/\.[^.]+$/,'');
    $('#irStageWrap').hidden=false;
    ['irCopyImg','irDlPng','irDlJpg'].forEach(id=>{$('#'+id).disabled=false;});
    render();
    $('#irStatus').textContent=`Loaded ${name} (${cv.width}×${cv.height}px). Drag on the image to redact.`;
  };
  const loadFile=async f=>{
    if(!f||!f.type.startsWith('image/'))return;
    const bmp=await createImageBitmap(f);
    const cv=document.createElement('canvas');cv.width=bmp.width;cv.height=bmp.height;
    cv.getContext('2d').drawImage(bmp,0,0);bmp.close();
    setImageCanvas(cv,f.name||'pasted-screenshot.png');
  };
  const cv=$('#irCv');
  const pt=e=>{const r=cv.getBoundingClientRect();return{x:Math.max(0,Math.min(1,(e.clientX-r.left)/r.width)),y:Math.max(0,Math.min(1,(e.clientY-r.top)/r.height))};};
  cv.addEventListener('pointerdown',e=>{if(!baseCv)return;dragS=pt(e);dragC=dragS;cv.setPointerCapture(e.pointerId);});
  cv.addEventListener('pointermove',e=>{if(!dragS)return;dragC=pt(e);render();});
  cv.addEventListener('pointerup',()=>{
    if(dragS&&dragC){
      const x=Math.min(dragS.x,dragC.x),y=Math.min(dragS.y,dragC.y);
      const w=Math.abs(dragC.x-dragS.x),h=Math.abs(dragC.y-dragS.y);
      if(w>0.01&&h>0.01)rects.push({x,y,w,h,kind:tool,str:Number($('#irStr').value)||16});
    }
    dragS=null;dragC=null;render();
  });
  const drop=$('#irDrop'),fin=$('#irFile');
  drop.addEventListener('click',()=>fin.click());
  drop.addEventListener('dragover',e=>{e.preventDefault();drop.classList.add('over');});
  drop.addEventListener('dragleave',()=>drop.classList.remove('over'));
  drop.addEventListener('drop',e=>{e.preventDefault();drop.classList.remove('over');loadFile(e.dataTransfer.files[0]);});
  fin.addEventListener('change',()=>loadFile(fin.files[0]));
  document.addEventListener('paste',e=>{
    if(document.body.dataset.tool!=='image-redactor')return;
    const it=[...(e.clipboardData?.items||[])].find(x=>x.type.startsWith('image/'));
    if(it)loadFile(it.getAsFile());
  });
  document.addEventListener('keydown',e=>{
    if(document.body.dataset.tool==='image-redactor'&&(e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'&&rects.length){
      e.preventDefault();rects.pop();render();
    }
  });
  $$('[data-irtool]').forEach(b=>b.addEventListener('click',()=>{tool=b.dataset.irtool;syncTools();}));
  $('#irStr').addEventListener('input',()=>{$('#irStrLbl').textContent=$('#irStr').value;});
  $('#irUndo').addEventListener('click',()=>{rects.pop();render();});
  $('#irClear').addEventListener('click',()=>{rects=[];render();});
  $('#irSample').addEventListener('click',()=>{
    const c=document.createElement('canvas');c.width=840;c.height=420;
    const ctx=c.getContext('2d');ctx.fillStyle='#0f172a';ctx.fillRect(0,0,840,420);
    ctx.fillStyle='#1e293b';ctx.fillRect(24,24,792,372);
    ctx.fillStyle='#f8fafc';ctx.font='bold 24px system-ui';ctx.fillText('Production API Settings (Sample Screenshot)',52,78);
    ctx.font='18px ui-monospace,monospace';ctx.fillStyle='#94a3b8';
    ctx.fillText('Owner Email:',52,140);ctx.fillStyle='#38bdf8';ctx.fillText('alice.wong@acme-corp.example',210,140);
    ctx.fillStyle='#94a3b8';ctx.fillText('Secret Key:',52,200);ctx.fillStyle='#f5c542';ctx.fillText('sk-live-98a7f1c2e3d4b5a69081726354',210,200);
    ctx.fillStyle='#94a3b8';ctx.fillText('Webhook URL:',52,260);ctx.fillStyle='#4ade80';ctx.fillText('https://hooks.internal/v2/tok_771298',210,260);
    ctx.fillStyle='#94a3b8';ctx.fillText('Phone:',52,320);ctx.fillStyle='#f8fafc';ctx.fillText('+852 9123 4567',210,320);
    setImageCanvas(c,'sample-api-screenshot.png');
  });
  $('#irCopyImg').addEventListener('click',()=>{
    cv.toBlob(async b=>{
      try{await navigator.clipboard.write([new ClipboardItem({'image/png':b})]);toast('Redacted image copied ✓');}
      catch{toast('Clipboard image copy blocked — use Download PNG');}
    },'image/png');
  });
  $('#irDlPng').addEventListener('click',()=>cv.toBlob(b=>{download(`${fileName}-redacted.png`,b,'image/png');$('#irStatus').textContent=`✓ Downloaded ${fileName}-redacted.png (${fmtSize(b.size)})`;},'image/png'));
  $('#irDlJpg').addEventListener('click',()=>cv.toBlob(b=>{download(`${fileName}-redacted.jpg`,b,'image/jpeg');$('#irStatus').textContent=`✓ Downloaded ${fileName}-redacted.jpg (${fmtSize(b.size)})`;},'image/jpeg',0.92));
  syncTools();
};

/* ---------- v0.8.0: Passport & ID Photo Maker (Zero Watermark, 300 DPI + Print Sheet) ---------- */
IMPL['passport-photo']=()=>{
  const SPECS={
    hk:{name:'Hong Kong Passport / HKID (40×50 mm)',wMm:40,hMm:50,wPx:472,hPx:591},
    us:{name:'US Passport / Visa (2×2 in · 51×51 mm)',wMm:51,hMm:51,wPx:600,hPx:600},
    uk:{name:'UK / EU / Schengen / JP / KR (35×45 mm)',wMm:35,hMm:45,wPx:413,hPx:531},
    cn:{name:'China Passport / Visa (33×48 mm)',wMm:33,hMm:48,wPx:390,hPx:567},
    ca:{name:'Canada Passport (50×70 mm)',wMm:50,hMm:70,wPx:591,hPx:827}
  };
  let srcCv=null,panX=0,panY=0,dragP=null;
  box.innerHTML=`
  <div style="margin-bottom:10px"><span class="badge badge-safe">🔒 100% Local · 300 DPI · Zero Watermark · Free 4×6" &amp; A4 Print Sheets</span></div>
  <div class="drop" id="ppDrop">Drop a portrait photo here, or click to select<br><small>Align head to the compliance guide and export exact 300 DPI digital + printable sheets</small></div>
  <input type="file" id="ppFile" accept="image/*" hidden>
  <div class="btns" style="margin:10px 0">
    <button type="button" class="btn btn-sm" id="ppSample">Load sample portrait</button>
  </div>
  <div class="row" style="margin:8px 0">
    <div><label class="lbl">Country / Document Spec</label><select id="ppSpec">${Object.entries(SPECS).map(([k,s])=>`<option value="${k}">${s.name}</option>`).join('')}</select></div>
    <div class="narrow"><label class="lbl">Background Swap</label><select id="ppBg">
      <option value="keep" selected>Keep Original</option>
      <option value="#ffffff">Pure White (#FFF)</option>
      <option value="#dbeafe">Light Blue</option>
      <option value="#e5e7eb">Light Gray</option>
      <option value="#dc2626">Red (China ID)</option>
    </select></div>
    <div class="narrow"><label class="lbl">BG Tolerance: <span id="ppTolLbl">36</span></label><input type="range" id="ppTol" min="10" max="80" value="36"></div>
  </div>
  <div class="row" style="margin:6px 0">
    <div class="narrow"><label class="lbl">Zoom: <span id="ppZmLbl">100%</span></label><input type="range" id="ppZm" min="50" max="260" value="100"></div>
    <div class="narrow"><label class="lbl">Rotate: <span id="ppRotLbl">0°</span></label><input type="range" id="ppRot" min="-15" max="15" step="0.5" value="0"></div>
    <div class="narrow"><label class="lbl">Brightness: <span id="ppBrLbl">100%</span></label><input type="range" id="ppBr" min="75" max="125" value="100"></div>
    <label style="display:flex;gap:7px;align-items:center;cursor:pointer"><input type="checkbox" id="ppGuide" checked> Show head guide</label>
  </div>
  <div id="ppStageWrap" hidden class="row" style="margin-top:12px;align-items:start">
    <div style="text-align:center">
      <div class="lbl">Digital Photo Preview (drag to pan)</div>
      <div class="sig-stage"><canvas id="ppPrev" style="max-height:360px"></canvas></div>
      <div class="btns" style="justify-content:center;margin-top:10px">
        <button type="button" class="btn primary btn-sm" id="ppDlPng">⬇ Digital PNG (300 DPI)</button>
        <button type="button" class="btn btn-sm" id="ppDlJpg">⬇ Digital JPG</button>
      </div>
    </div>
    <div style="text-align:center">
      <div class="demo-head" style="justify-content:center;margin-bottom:4px">
        <span class="lbl" style="margin:0">Print Sheet:</span>
        <select id="ppSheet" style="max-width:210px;padding:4px 8px;font-size:13px">
          <option value="4x6" selected>4×6 inch (102×152 mm)</option>
          <option value="a4">A4 (210×297 mm)</option>
        </select>
      </div>
      <div class="sig-stage"><canvas id="ppSheetPrev" style="max-height:360px"></canvas></div>
      <div class="btns" style="justify-content:center;margin-top:10px">
        <button type="button" class="btn primary btn-sm" id="ppDlSheetJpg">⬇ Print Sheet JPG</button>
        <button type="button" class="btn btn-sm" id="ppDlSheetPdf">📄 Print Sheet PDF</button>
      </div>
    </div>
  </div>
  <p id="ppStatus" style="color:var(--muted);font-size:13.5px;margin-top:8px"></p>
  <p style="color:var(--muted);font-size:12.5px;margin-top:4px">Complex background? Cut out the portrait first with our local <a href="/tools/background-remover/">AI Background Remover →</a></p>`;

  const renderPhotoCanvas=(showGuide=false)=>{
    const sp=SPECS[$('#ppSpec').value];
    const cv=document.createElement('canvas');cv.width=sp.wPx;cv.height=sp.hPx;
    const ctx=cv.getContext('2d');
    const bg=$('#ppBg').value;
    ctx.fillStyle=bg==='keep'?'#ffffff':bg;ctx.fillRect(0,0,cv.width,cv.height);
    if(srcCv){
      const zm=Number($('#ppZm').value)/100;
      const rot=(Number($('#ppRot').value)||0)*Math.PI/180;
      const baseScale=Math.max(cv.width/srcCv.width,cv.height/srcCv.height)*zm;
      const dw=srcCv.width*baseScale,dh=srcCv.height*baseScale;
      ctx.save();
      ctx.filter=`brightness(${$('#ppBr').value}%)`;
      ctx.translate(cv.width/2+panX,cv.height/2+panY);ctx.rotate(rot);
      ctx.drawImage(srcCv,-dw/2,-dh/2,dw,dh);
      ctx.restore();
      // Simple corner-sampled flood background swap when selected
      if(bg!=='keep'){
        const tol=Number($('#ppTol').value)||36;
        const id=ctx.getImageData(0,0,cv.width,cv.height),d=id.data;
        const W=cv.width,H=cv.height;
        const r0=d[0],g0=d[1],b0=d[2];
        const tr=parseInt(bg.slice(1,3),16),tg=parseInt(bg.slice(3,5),16),tb=parseInt(bg.slice(5,7),16);
        const vis=new Uint8Array(W*H),q=[0,W-1,(H-1)*W,H*W-1];
        for(const s of q)vis[s]=1;
        while(q.length){
          const idx=q.pop(),o=idx*4;
          if(Math.abs(d[o]-r0)+Math.abs(d[o+1]-g0)+Math.abs(d[o+2]-b0)>tol*3)continue;
          d[o]=tr;d[o+1]=tg;d[o+2]=tb;
          const x=idx%W,y=(idx-x)/W;
          if(x>0&&!vis[idx-1]){vis[idx-1]=1;q.push(idx-1);}
          if(x+1<W&&!vis[idx+1]){vis[idx+1]=1;q.push(idx+1);}
          if(y>0&&!vis[idx-W]){vis[idx-W]=1;q.push(idx-W);}
          if(y+1<H&&!vis[idx+W]){vis[idx+W]=1;q.push(idx+W);}
        }
        ctx.putImageData(id,0,0);
      }
    }
    if(showGuide){
      ctx.save();
      ctx.strokeStyle='rgba(34,197,94,0.85)';ctx.lineWidth=2;ctx.setLineDash([7,5]);
      // Crown & chin compliance lines
      ctx.beginPath();ctx.moveTo(0,cv.height*0.11);ctx.lineTo(cv.width,cv.height*0.11);ctx.stroke();
      ctx.beginPath();ctx.moveTo(0,cv.height*0.76);ctx.lineTo(cv.width,cv.height*0.76);ctx.stroke();
      // Eye zone band
      ctx.fillStyle='rgba(56,189,248,0.16)';ctx.fillRect(0,cv.height*0.36,cv.width,cv.height*0.12);
      // Head oval
      ctx.strokeStyle='rgba(167,139,250,0.9)';ctx.beginPath();
      ctx.ellipse(cv.width/2,cv.height*0.43,cv.width*0.28,cv.height*0.32,0,0,Math.PI*2);ctx.stroke();
      ctx.restore();
    }
    return cv;
  };
  const renderSheetCanvas=photoCv=>{
    const sp=SPECS[$('#ppSpec').value],sh=$('#ppSheet').value;
    // 300 DPI: 4x6" = 1800x1200 (landscape), A4 = 2480x3508
    const sw=sh==='a4'?2480:1800,shH=sh==='a4'?3508:1200;
    const gap=sh==='a4'?24:0,margin=sh==='a4'?60:0;
    const cols=Math.max(1,Math.floor((sw-margin*2+gap)/(sp.wPx+gap)));
    const rows=Math.max(1,Math.floor((shH-margin*2+gap)/(sp.hPx+gap)));
    const cv=document.createElement('canvas');cv.width=sw;cv.height=shH;
    const ctx=cv.getContext('2d');ctx.fillStyle='#ffffff';ctx.fillRect(0,0,sw,shH);
    const totalW=cols*sp.wPx+(cols-1)*gap,totalH=rows*sp.hPx+(rows-1)*gap;
    const x0=Math.round((sw-totalW)/2),y0=Math.round((shH-totalH)/2);
    for(let r=0;r<rows;r++){
      for(let c=0;c<cols;c++){
        const x=x0+c*(sp.wPx+gap),y=y0+r*(sp.hPx+gap);
        ctx.drawImage(photoCv,x,y,sp.wPx,sp.hPx);
        ctx.strokeStyle='#cbd5e1';ctx.lineWidth=2;ctx.strokeRect(x,y,sp.wPx,sp.hPx);
      }
    }
    return {cv,count:cols*rows,cols,rows,mmW:sh==='a4'?210:152.4,mmH:sh==='a4'?297:101.6};
  };
  const paint=()=>{
    if(!srcCv)return;
    const prev=$('#ppPrev'),clean=renderPhotoCanvas(false),guided=renderPhotoCanvas($('#ppGuide').checked);
    prev.width=guided.width;prev.height=guided.height;prev.getContext('2d').drawImage(guided,0,0);
    const sheet=renderSheetCanvas(clean);
    const spCv=$('#ppSheetPrev');spCv.width=sheet.cv.width;spCv.height=sheet.cv.height;
    spCv.getContext('2d').drawImage(sheet.cv,0,0);
    const sp=SPECS[$('#ppSpec').value];
    $('#ppStatus').textContent=`${sp.name} (${sp.wPx}×${sp.hPx}px @ 300 DPI) · Print sheet packs ${sheet.count} photos (${sheet.cols}×${sheet.rows})`;
  };
  const setSrc=cv=>{srcCv=cv;panX=0;panY=0;$('#ppStageWrap').hidden=false;paint();};
  const loadPhoto=async f=>{
    if(!f||!f.type.startsWith('image/'))return;
    const bmp=await createImageBitmap(f);
    const c=document.createElement('canvas');c.width=bmp.width;c.height=bmp.height;
    c.getContext('2d').drawImage(bmp,0,0);bmp.close();setSrc(c);
  };
  const prev=$('#ppPrev');
  prev.addEventListener('pointerdown',e=>{if(!srcCv)return;dragP={x:e.clientX,y:e.clientY,px:panX,py:panY};prev.setPointerCapture(e.pointerId);});
  prev.addEventListener('pointermove',e=>{if(!dragP)return;const r=prev.getBoundingClientRect();const s=prev.width/r.width;panX=dragP.px+(e.clientX-dragP.x)*s;panY=dragP.py+(e.clientY-dragP.y)*s;paint();});
  prev.addEventListener('pointerup',()=>{dragP=null;});
  const drop=$('#ppDrop'),fin=$('#ppFile');
  drop.addEventListener('click',()=>fin.click());
  drop.addEventListener('dragover',e=>{e.preventDefault();drop.classList.add('over');});
  drop.addEventListener('dragleave',()=>drop.classList.remove('over'));
  drop.addEventListener('drop',e=>{e.preventDefault();drop.classList.remove('over');loadPhoto(e.dataTransfer.files[0]);});
  fin.addEventListener('change',()=>loadPhoto(fin.files[0]));
  ['ppSpec','ppBg','ppTol','ppZm','ppRot','ppBr','ppGuide','ppSheet'].forEach(id=>{
    $('#'+id).addEventListener('input',()=>{
      $('#ppTolLbl').textContent=$('#ppTol').value;$('#ppZmLbl').textContent=$('#ppZm').value+'%';
      $('#ppRotLbl').textContent=$('#ppRot').value+'°';$('#ppBrLbl').textContent=$('#ppBr').value+'%';
      paint();
    });
  });
  $('#ppSample').addEventListener('click',()=>{
    const c=document.createElement('canvas');c.width=640;c.height=800;
    const ctx=c.getContext('2d');ctx.fillStyle='#e2e8f0';ctx.fillRect(0,0,640,800);
    // Shoulders
    ctx.fillStyle='#1e3a8a';ctx.beginPath();ctx.ellipse(320,760,220,170,0,Math.PI,0);ctx.fill();
    // Neck & head
    ctx.fillStyle='#f1c27d';ctx.fillRect(275,490,90,90);
    ctx.beginPath();ctx.ellipse(320,340,130,170,0,0,Math.PI*2);ctx.fill();
    // Hair
    ctx.fillStyle='#1f2937';ctx.beginPath();ctx.ellipse(320,245,134,95,0,Math.PI,0);ctx.fill();
    // Eyes & smile
    ctx.fillStyle='#111827';ctx.beginPath();ctx.arc(270,335,10,0,Math.PI*2);ctx.arc(370,335,10,0,Math.PI*2);ctx.fill();
    ctx.strokeStyle='#7c2d12';ctx.lineWidth=5;ctx.beginPath();ctx.arc(320,400,36,0.15*Math.PI,0.85*Math.PI);ctx.stroke();
    setSrc(c);
  });
  $('#ppDlPng').addEventListener('click',()=>renderPhotoCanvas(false).toBlob(b=>download(`passport-${$('#ppSpec').value}.png`,b,'image/png'),'image/png'));
  $('#ppDlJpg').addEventListener('click',()=>renderPhotoCanvas(false).toBlob(b=>download(`passport-${$('#ppSpec').value}.jpg`,b,'image/jpeg'),'image/jpeg',0.94));
  $('#ppDlSheetJpg').addEventListener('click',()=>{
    const s=renderSheetCanvas(renderPhotoCanvas(false));
    s.cv.toBlob(b=>download(`passport-sheet-${$('#ppSheet').value}.jpg`,b,'image/jpeg'),'image/jpeg',0.95);
  });
  $('#ppDlSheetPdf').addEventListener('click',async()=>{
    const s=renderSheetCanvas(renderPhotoCanvas(false));
    const {PDFDocument}=await ensurePdfLib();
    const doc=await PDFDocument.create();
    const mm2pt=72/25.4;
    const page=doc.addPage([s.mmW*mm2pt,s.mmH*mm2pt]);
    const jb=await new Promise(r=>s.cv.toBlob(r,'image/jpeg',0.95));
    const img=await doc.embedJpg(await jb.arrayBuffer());
    page.drawImage(img,{x:0,y:0,width:s.mmW*mm2pt,height:s.mmH*mm2pt});
    const out=await doc.save();
    download(`passport-sheet-${$('#ppSheet').value}.pdf`,new Blob([out],{type:'application/pdf'}),'application/pdf');
    $('#ppStatus').textContent=`✓ Downloaded passport-sheet-${$('#ppSheet').value}.pdf (${fmtSize(out.byteLength)}, ${s.count} photos)`;
  });
};

/* ---------- v0.8.0: MP3 Cutter & Ringtone Maker (Web Audio + shared FFmpeg WASM) ---------- */
IMPL['mp3-cutter']=()=>{
  let audioBuf=null,fileName='ringtone',startSec=0,endSec=0,peaks=[];
  let ac=null,srcNode=null,playRaf=0,playStartCtx=0,playStartOffset=0,outUrl=null;
  let dragHandle=null; // 'start' | 'end'

  box.innerHTML=`
  <div style="margin-bottom:10px"><span class="badge badge-safe">🔒 Web Audio Waveform + Local FFmpeg WASM · Zero uploads</span></div>
  <div class="drop" id="mcDrop">Drop an audio file (MP3, WAV, M4A, OGG, FLAC, WebM), or click to choose<br><small>Visual waveform trim, fade-in/out &amp; instant WAV / MP3 / iPhone .m4r ringtone export</small></div>
  <input type="file" id="mcFile" accept="audio/*,video/*,.mp3,.wav,.m4a,.ogg,.flac,.webm" hidden>
  <div class="btns" style="margin:10px 0">
    <button type="button" class="btn btn-sm" id="mcSample">🎹 Generate 6s Sample Melody</button>
    <button type="button" class="btn btn-sm" id="mcIphone" disabled>📱 iPhone Ringtone (≤30s)</button>
  </div>
  <div id="mcStage" hidden>
    <div class="wave-wrap"><canvas id="mcWave" class="wave-canvas" width="760" height="140"></canvas></div>
    <p id="mcRangeInfo" style="color:var(--muted);font-size:13px;margin:6px 0 10px"></p>
    <div class="row">
      <div class="narrow"><label class="lbl">Start (sec)</label><input type="number" id="mcStart" step="0.1" min="0" value="0"></div>
      <div class="narrow"><label class="lbl">End (sec)</label><input type="number" id="mcEnd" step="0.1" min="0.1" value="3"></div>
      <div class="narrow"><label class="lbl">Fade In: <span id="mcFiLbl">0.5s</span></label><input type="range" id="mcFi" min="0" max="5" step="0.1" value="0.5"></div>
      <div class="narrow"><label class="lbl">Fade Out: <span id="mcFoLbl">0.5s</span></label><input type="range" id="mcFo" min="0" max="5" step="0.1" value="0.5"></div>
    </div>
    <div class="row" style="margin-top:10px;align-items:end">
      <div><label class="lbl">Export Format</label><select id="mcFmt">
        <option value="m4r">iPhone Ringtone (.m4r · AAC)</option>
        <option value="mp3" selected>MP3 (192 kbps)</option>
        <option value="wav">WAV (Lossless — instant, no WASM)</option>
      </select></div>
      <div class="btns" style="margin:0">
        <button type="button" class="btn" id="mcPlay">▶ Play Selection</button>
        <button type="button" class="btn" id="mcStop" disabled>⏹ Stop</button>
        <button type="button" class="btn primary" id="mcExport">✂ Trim &amp; Export</button>
      </div>
    </div>
  </div>
  <div class="prog-track" id="mcProgWrap" hidden><div class="prog-fill" id="mcProg"></div></div>
  <p id="mcStatus" style="color:var(--muted);font-size:13.5px;margin:6px 0"></p>
  <p class="err" id="mcErr"></p>
  <div id="mcOutBox" class="tool-box" style="margin-top:12px;padding:14px" hidden></div>
  <p style="color:var(--muted);font-size:12.5px;margin-top:10px">Tip: Drag the left/right edges on the waveform to trim. Need to extract audio from a video first? <a href="/tools/video-to-mp3/">Video to MP3 →</a></p>`;

  const stopPlayback=()=>{
    if(srcNode){try{srcNode.stop();}catch{}srcNode=null;}
    if(playRaf){cancelAnimationFrame(playRaf);playRaf=0;}
    $('#mcStop').disabled=true;
    drawWave(-1);
  };
  const drawWave=(playSec=-1)=>{
    if(!audioBuf)return;
    const cv=$('#mcWave'),ctx=cv.getContext('2d'),W=cv.width,H=cv.height;
    ctx.clearRect(0,0,W,H);
    ctx.fillStyle='#14101f';ctx.fillRect(0,0,W,H);
    const dur=audioBuf.duration;
    const x1=(startSec/dur)*W,x2=(endSec/dur)*W;
    ctx.fillStyle='rgba(167,139,250,0.18)';ctx.fillRect(x1,0,Math.max(2,x2-x1),H);
    const mid=H/2;
    for(let i=0;i<peaks.length;i++){
      const x=(i/peaks.length)*W;
      const h=Math.max(2,peaks[i]*(H*0.82));
      ctx.fillStyle=(x>=x1&&x<=x2)?'#f5c542':'#4c4466';
      ctx.fillRect(x,mid-h/2,Math.max(1,W/peaks.length-0.5),h);
    }
    // Start & End trim handles
    ctx.fillStyle='#4ade80';ctx.fillRect(x1-2,0,4,H);
    ctx.fillStyle='#fb7185';ctx.fillRect(x2-2,0,4,H);
    if(playSec>=0&&playSec<=dur){
      const px=(playSec/dur)*W;
      ctx.fillStyle='#ffffff';ctx.fillRect(px-1,0,2,H);
    }
    const selDur=Math.max(0,endSec-startSec);
    $('#mcRangeInfo').textContent=`Total: ${dur.toFixed(2)}s · Selected: ${startSec.toFixed(2)}s – ${endSec.toFixed(2)}s (${selDur.toFixed(2)}s)${selDur>40?' · Note: iPhone .m4r ringtones must be ≤40s':''}`;
  };
  const loadAudioBuffer=async(ab,name)=>{
    stopPlayback();$('#mcErr').textContent='';$('#mcOutBox').hidden=true;
    $('#mcStatus').textContent='Decoding waveform locally…';
    try{
      if(!ac)ac=new (window.AudioContext||window.webkitAudioContext)();
      audioBuf=await ac.decodeAudioData(ab.slice(0));
      fileName=(name||'ringtone').replace(/\.[^.]+$/,'');
      const ch0=audioBuf.getChannelData(0),bins=320,step=Math.max(1,Math.floor(ch0.length/bins));
      peaks=[];
      for(let i=0;i<bins;i++){
        let mx=0;const base=i*step;
        for(let j=0;j<step&&base+j<ch0.length;j++){const v=Math.abs(ch0[base+j]);if(v>mx)mx=v;}
        peaks.push(mx);
      }
      startSec=0;endSec=Math.round(audioBuf.duration*100)/100;
      $('#mcStart').max=audioBuf.duration.toFixed(2);$('#mcEnd').max=audioBuf.duration.toFixed(2);
      $('#mcStart').value=startSec.toFixed(2);$('#mcEnd').value=endSec.toFixed(2);
      $('#mcStage').hidden=false;$('#mcIphone').disabled=false;
      drawWave(-1);
      $('#mcStatus').textContent=`✓ Loaded ${name} (${audioBuf.duration.toFixed(2)}s, ${audioBuf.numberOfChannels}ch, ${audioBuf.sampleRate} Hz)`;
    }catch(e){$('#mcErr').textContent='Could not decode audio: '+e.message;$('#mcStatus').textContent='';}
  };

  // Drag trim handles on waveform
  const wcv=$('#mcWave');
  const secFromEvt=e=>{
    const r=wcv.getBoundingClientRect();
    return Math.max(0,Math.min(audioBuf.duration,((e.clientX-r.left)/r.width)*audioBuf.duration));
  };
  wcv.addEventListener('pointerdown',e=>{
    if(!audioBuf)return;
    const s=secFromEvt(e);
    dragHandle=Math.abs(s-startSec)<=Math.abs(s-endSec)?'start':'end';
    wcv.setPointerCapture(e.pointerId);
    applyDrag(s);
  });
  wcv.addEventListener('pointermove',e=>{if(dragHandle)applyDrag(secFromEvt(e));});
  wcv.addEventListener('pointerup',()=>{dragHandle=null;});
  const applyDrag=s=>{
    if(dragHandle==='start')startSec=Math.min(s,Math.max(0,endSec-0.2));
    else endSec=Math.max(s,Math.min(audioBuf.duration,startSec+0.2));
    $('#mcStart').value=startSec.toFixed(2);$('#mcEnd').value=endSec.toFixed(2);
    drawWave(-1);
  };

  const renderTrimmedWav=()=>{
    const sr=audioBuf.sampleRate,nCh=audioBuf.numberOfChannels;
    const i0=Math.max(0,Math.floor(startSec*sr));
    const i1=Math.min(audioBuf.length,Math.ceil(endSec*sr));
    const len=Math.max(1,i1-i0);
    const fiSmp=Math.min(len/2,Math.round((Number($('#mcFi').value)||0)*sr));
    const foSmp=Math.min(len/2,Math.round((Number($('#mcFo').value)||0)*sr));
    const channels=[];
    for(let c=0;c<nCh;c++){
      const src=audioBuf.getChannelData(c),dst=new Float32Array(len);
      for(let i=0;i<len;i++){
        let g=1;
        if(fiSmp>0&&i<fiSmp)g*=i/fiSmp;
        if(foSmp>0&&i>len-foSmp)g*=(len-i)/foSmp;
        dst[i]=src[i0+i]*g;
      }
      channels.push(dst);
    }
    return encodePcmWav(channels,sr);
  };

  const drop=$('#mcDrop'),fin=$('#mcFile');
  drop.addEventListener('click',()=>fin.click());
  drop.addEventListener('dragover',e=>{e.preventDefault();drop.classList.add('over');});
  drop.addEventListener('dragleave',()=>drop.classList.remove('over'));
  drop.addEventListener('drop',async e=>{e.preventDefault();drop.classList.remove('over');const f=e.dataTransfer.files[0];if(f)loadAudioBuffer(await f.arrayBuffer(),f.name);});
  fin.addEventListener('change',async()=>{const f=fin.files[0];if(f)loadAudioBuffer(await f.arrayBuffer(),f.name);});
  ['mcStart','mcEnd'].forEach(id=>$('#'+id).addEventListener('input',()=>{
    if(!audioBuf)return;
    startSec=Math.max(0,Math.min(audioBuf.duration-0.1,Number($('#mcStart').value)||0));
    endSec=Math.max(startSec+0.1,Math.min(audioBuf.duration,Number($('#mcEnd').value)||audioBuf.duration));
    drawWave(-1);
  }));
  ['mcFi','mcFo'].forEach(id=>$('#'+id).addEventListener('input',()=>{$('#mcFiLbl').textContent=$('#mcFi').value+'s';$('#mcFoLbl').textContent=$('#mcFo').value+'s';}));
  $('#mcIphone').addEventListener('click',()=>{
    if(!audioBuf)return;
    endSec=Math.min(audioBuf.duration,startSec+30);
    $('#mcEnd').value=endSec.toFixed(2);$('#mcFmt').value='m4r';drawWave(-1);
  });
  $('#mcSample').addEventListener('click',async()=>{
    const sr=44100,dur=6,len=sr*dur;
    const ch=new Float32Array(len);
    const notes=[523.25,659.25,783.99,1046.5,783.99,659.25,587.33,739.99,880,1174.66,880,659.25];
    for(let i=0;i<len;i++){
      const t=i/sr,idx=Math.floor(t*2)%notes.length,nt=(t*2)%1;
      const env=Math.min(1,nt*25)*Math.exp(-nt*3.5);
      ch[i]=0.35*env*(Math.sin(2*Math.PI*notes[idx]*t)+0.25*Math.sin(4*Math.PI*notes[idx]*t));
    }
    const wav=encodePcmWav([ch],sr);
    await loadAudioBuffer(wav.buffer,'wandtools-melody-6s.wav');
  });
  $('#mcPlay').addEventListener('click',async()=>{
    if(!audioBuf)return;
    stopPlayback();
    if(!ac)ac=new (window.AudioContext||window.webkitAudioContext)();
    if(ac.state==='suspended')await ac.resume();
    const dur=Math.max(0.1,endSec-startSec);
    const fi=Math.min(dur/2,Number($('#mcFi').value)||0),fo=Math.min(dur/2,Number($('#mcFo').value)||0);
    const gain=ac.createGain();
    const now=ac.currentTime;
    if(fi>0){gain.gain.setValueAtTime(0.001,now);gain.gain.linearRampToValueAtTime(1,now+fi);}
    else gain.gain.setValueAtTime(1,now);
    if(fo>0){gain.gain.setValueAtTime(1,now+dur-fo);gain.gain.linearRampToValueAtTime(0.001,now+dur);}
    srcNode=ac.createBufferSource();srcNode.buffer=audioBuf;
    srcNode.connect(gain);gain.connect(ac.destination);
    srcNode.onended=stopPlayback;
    playStartCtx=now;playStartOffset=startSec;
    srcNode.start(now,startSec,dur);$('#mcStop').disabled=false;
    const tick=()=>{
      if(!srcNode)return;
      const cur=playStartOffset+(ac.currentTime-playStartCtx);
      drawWave(cur);
      playRaf=requestAnimationFrame(tick);
    };
    playRaf=requestAnimationFrame(tick);
  });
  $('#mcStop').addEventListener('click',stopPlayback);

  $('#mcExport').addEventListener('click',async()=>{
    if(!audioBuf)return;
    stopPlayback();$('#mcErr').textContent='';$('#mcOutBox').hidden=true;$('#mcExport').disabled=true;
    const fmt=$('#mcFmt').value;
    try{
      const wavBytes=renderTrimmedWav();
      let outBlob,outName,timingTxt='instant (Web Audio)';
      if(fmt==='wav'){
        outBlob=new Blob([wavBytes],{type:'audio/wav'});
        outName=`${fileName}-trimmed.wav`;
      }else{
        $('#mcProgWrap').hidden=false;$('#mcProg').style.width='5%';
        const isM4r=fmt==='m4r';
        const args=isM4r
          ?['-i','in.wav','-f','ipod','-acodec','aac','-b:a','192k','-y','out.m4r']
          :['-i','in.wav','-acodec','libmp3lame','-b:a','192k','-y','out.mp3'];
        const res=await ffmpegRunJob({
          inName:'in.wav',outName:isM4r?'out.m4r':'out.mp3',data:wavBytes,args,
          onStatus:m=>{$('#mcStatus').textContent=m;},
          onProgress:p=>{$('#mcProg').style.width=p+'%';}
        });
        $('#mcProg').style.width='100%';
        outBlob=new Blob([res.buffer],{type:isM4r?'audio/mp4':'audio/mpeg'});
        outName=`${fileName}-trimmed.${fmt}`;
        timingTxt=`${(res.convMs/1000).toFixed(2)}s (FFmpeg WASM)`;
      }
      if(outUrl)URL.revokeObjectURL(outUrl);
      outUrl=URL.createObjectURL(outBlob);
      $('#mcStatus').textContent=`✓ Exported ${outName} (${fmtSize(outBlob.size)}) in ${timingTxt}`;
      $('#mcOutBox').hidden=false;
      $('#mcOutBox').innerHTML=`
        <div class="demo-head" style="margin-bottom:8px"><strong>${esc(outName)}</strong><span class="badge badge-safe">${fmtSize(outBlob.size)} · ${timingTxt}</span></div>
        <audio controls src="${outUrl}" style="width:100%;margin:4px 0 10px"></audio>
        <button type="button" class="btn primary" id="mcDlBtn">⬇ Download ${esc(outName)}</button>`;
      $('#mcDlBtn').addEventListener('click',()=>download(outName,outBlob,outBlob.type));
    }catch(e){$('#mcErr').textContent=e.message;$('#mcStatus').textContent='';}
    finally{$('#mcExport').disabled=false;}
  });
};

/* ---------- v0.8.0: Video to GIF (2-pass palette FFmpeg WASM, zero watermark) ---------- */
IMPL['video-to-gif']=()=>{
  let srcFile=null,gifUrl=null,logLines=[];
  const HARD_LIMIT=250*1024*1024;
  box.innerHTML=`
  <div style="margin-bottom:10px"><span class="badge badge-safe">🔒 2-Pass Palette FFmpeg.wasm · Zero Watermark · Zero Uploads</span></div>
  <div class="drop" id="vgDrop">Drop a video file (MP4, MOV, WebM, MKV…), or click to choose<br><small>Crisp palettegen + paletteuse animated GIFs locally in your browser</small></div>
  <input type="file" id="vgFile" accept="video/*,.mp4,.mov,.webm,.mkv,.avi" hidden>
  <div class="btns" style="margin:10px 0">
    <button type="button" class="btn btn-sm" id="vgGenSample">🎬 Generate 2s Test Video</button>
    <button type="button" class="btn btn-sm" id="vgReset">Reset Engine</button>
  </div>
  <div id="vgFileInfo" style="margin:6px 0"></div>
  <div class="row" style="margin-top:8px">
    <div class="narrow"><label class="lbl">Start (sec)</label><input type="number" id="vgStart" value="0" min="0" step="0.5"></div>
    <div class="narrow"><label class="lbl">Duration (sec)</label><input type="number" id="vgDur" value="5" min="0.5" max="30" step="0.5"></div>
    <div class="narrow"><label class="lbl">FPS</label><select id="vgFps"><option value="8">8 fps</option><option value="10">10 fps</option><option value="12" selected>12 fps</option><option value="15">15 fps</option><option value="20">20 fps</option></select></div>
    <div class="narrow"><label class="lbl">Width</label><select id="vgWidth"><option value="320">320 px</option><option value="480" selected>480 px</option><option value="640">640 px</option><option value="800">800 px</option></select></div>
  </div>
  <div class="row" style="margin-top:8px">
    <div class="narrow"><label class="lbl">Colors</label><select id="vgColors"><option value="64">64 (smaller)</option><option value="128" selected>128 (balanced)</option><option value="256">256 (max)</option></select></div>
    <div class="narrow"><label class="lbl">Speed</label><select id="vgSpeed"><option value="0.5">0.5× (slow)</option><option value="1" selected>1× (normal)</option><option value="1.5">1.5×</option><option value="2">2× (fast)</option></select></div>
    <div class="narrow"><label class="lbl">Loop</label><select id="vgLoop"><option value="0" selected>Loop Forever</option><option value="1">Play Once</option></select></div>
  </div>
  <div class="btns" style="margin:12px 0">
    <button type="button" class="btn primary" id="vgRun" disabled>🎞 Convert to GIF</button>
  </div>
  <div class="prog-track" id="vgProgWrap" hidden><div class="prog-fill" id="vgProg"></div></div>
  <p id="vgStatus" style="color:var(--muted);font-size:13.5px;margin:4px 0"></p>
  <p class="err" id="vgErr"></p>
  <div id="vgOutBox" class="tool-box" style="margin-top:12px;padding:14px;text-align:center" hidden></div>
  <details style="margin-top:10px"><summary style="cursor:pointer;color:var(--muted);font-size:13px;font-weight:600">FFmpeg Engine Log</summary>
    <div class="out" id="vgLog" style="margin-top:6px;max-height:160px;overflow:auto;font-size:12px"></div>
  </details>`;

  const addLog=m=>{logLines.push(m);if(logLines.length>100)logLines.shift();$('#vgLog').textContent=logLines.join('\n');};
  const setFile=f=>{
    if(!f)return;
    $('#vgErr').textContent='';$('#vgOutBox').hidden=true;
    if(f.size>HARD_LIMIT){srcFile=null;$('#vgRun').disabled=true;$('#vgErr').textContent=`File too large (${fmtSize(f.size)} > 250 MB limit for browser GIF conversion).`;return;}
    srcFile=f;$('#vgRun').disabled=false;
    $('#vgFileInfo').innerHTML=`<span class="badge badge-safe">Selected: ${esc(f.name)} (${fmtSize(f.size)})</span>`;
  };
  const drop=$('#vgDrop'),fin=$('#vgFile');
  drop.addEventListener('click',()=>fin.click());
  drop.addEventListener('dragover',e=>{e.preventDefault();drop.classList.add('over');});
  drop.addEventListener('dragleave',()=>drop.classList.remove('over'));
  drop.addEventListener('drop',e=>{e.preventDefault();drop.classList.remove('over');setFile(e.dataTransfer.files[0]);});
  fin.addEventListener('change',()=>setFile(fin.files[0]));
  $('#vgReset').addEventListener('click',()=>{ffmpegReset();$('#vgProgWrap').hidden=true;$('#vgStatus').textContent='Engine reset.';$('#vgErr').textContent='';});
  $('#vgGenSample').addEventListener('click',async()=>{
    $('#vgStatus').textContent='Generating 2s test video…';$('#vgErr').textContent='';
    try{const f=await generateSampleWebmVideo();setFile(f);$('#vgStatus').textContent=`✓ Generated ${f.name} (${fmtSize(f.size)}). Click “Convert to GIF”.`;}
    catch(e){$('#vgErr').textContent=e.message;}
  });
  $('#vgRun').addEventListener('click',async()=>{
    if(!srcFile)return;
    $('#vgErr').textContent='';$('#vgOutBox').hidden=true;$('#vgRun').disabled=true;logLines=[];
    $('#vgProgWrap').hidden=false;$('#vgProg').style.width='5%';
    try{
      const start=Math.max(0,Number($('#vgStart').value)||0);
      const dur=Math.max(0.5,Math.min(30,Number($('#vgDur').value)||5));
      const fps=Number($('#vgFps').value)||12;
      const w=Number($('#vgWidth').value)||480;
      const colors=Number($('#vgColors').value)||128;
      const speed=Number($('#vgSpeed').value)||1;
      const loop=Number($('#vgLoop').value)||0;
      const inExt=(srcFile.name.split('.').pop()||'mp4').replace(/[^a-z0-9]/gi,'')||'mp4';
      const inName='input.'+inExt;
      const vf=`setpts=PTS/${speed},fps=${fps},scale=${w}:-1:flags=lanczos,split[s0][s1];[s0]palettegen=max_colors=${colors}:stats_mode=diff[p];[s1][p]paletteuse=dither=bayer:bayer_scale=3`;
      const args=['-ss',String(start),'-t',String(dur),'-i',inName,'-vf',vf,'-loop',String(loop),'-y','output.gif'];
      addLog('ffmpeg '+args.join(' '));
      const res=await ffmpegRunJob({
        inName,outName:'output.gif',data:await srcFile.arrayBuffer(),args,
        onStatus:m=>{$('#vgStatus').textContent=m;},
        onProgress:p=>{$('#vgProg').style.width=p+'%';},
        onLog:addLog
      });
      $('#vgProg').style.width='100%';
      const blob=new Blob([res.buffer],{type:'image/gif'});
      if(gifUrl)URL.revokeObjectURL(gifUrl);
      gifUrl=URL.createObjectURL(blob);
      const dlName=srcFile.name.replace(/\.[^.]+$/,'')+'.gif';
      $('#vgStatus').textContent=`✓ Done in ${(res.convMs/1000).toFixed(2)}s (${fmtSize(blob.size)}, ${fps} fps, ${w}px, ${colors} colors)`;
      $('#vgOutBox').hidden=false;
      $('#vgOutBox').innerHTML=`
        <div class="demo-head" style="margin-bottom:8px"><strong>${esc(dlName)}</strong><span class="badge badge-safe">${fmtSize(blob.size)} · ${(res.convMs/1000).toFixed(2)}s</span></div>
        <img id="vgImg" src="${gifUrl}" class="preview-img" alt="Animated GIF preview" style="max-height:360px">
        <div class="btns" style="justify-content:center;margin-top:8px"><button type="button" class="btn primary" id="vgDlBtn">⬇ Download ${esc(dlName)}</button></div>`;
      $('#vgDlBtn').addEventListener('click',()=>download(dlName,blob,'image/gif'));
    }catch(e){$('#vgErr').textContent=e.message;$('#vgStatus').textContent='';}
    finally{$('#vgRun').disabled=!srcFile;}
  });
};

/* ---------- v0.9.0: PDF Compare / Document Diff (PDF.js Apache-2.0) ---------- */
IMPL['pdf-compare']=()=>{
  let pdfA=null,pdfB=null,nameA='doc-v1.pdf',nameB='doc-v2.pdf',lastReportMd='';
  box.innerHTML=`
  <div style="margin-bottom:10px"><span class="badge badge-safe">🔒 Local PDF.js Diff · Contracts never leave your browser · No daily cap</span></div>
  <div class="row">
    <div>
      <div class="drop" id="pdDropA" style="padding:26px 14px">Drop <strong>Original PDF (v1)</strong><br><small id="pdMetaA">Click or drag PDF A</small></div>
      <input type="file" id="pdFileA" accept="application/pdf,.pdf" hidden>
    </div>
    <div>
      <div class="drop" id="pdDropB" style="padding:26px 14px">Drop <strong>Revised PDF (v2)</strong><br><small id="pdMetaB">Click or drag PDF B</small></div>
      <input type="file" id="pdFileB" accept="application/pdf,.pdf" hidden>
    </div>
  </div>
  <div class="btns" style="margin:10px 0">
    <button type="button" class="btn btn-sm" id="pdSample">Load sample Contract v1 vs v2</button>
    <button type="button" class="btn primary" id="pdRun" disabled>⚖ Compare PDFs</button>
    <button type="button" class="btn btn-sm" id="pdCopyMd" hidden>Copy Diff Report (.md)</button>
    <button type="button" class="btn btn-sm" id="pdDlMd" hidden>⬇ Download Report</button>
  </div>
  <p id="pdStatus" style="color:var(--muted);font-size:13.5px;margin:4px 0"></p>
  <p class="err" id="pdErr"></p>
  <div id="pdSummary" class="row" style="margin:10px 0" hidden></div>
  <div id="pdOut"></div>`;

  const extractPages=async bytes=>{
    const lib=await ensurePdfJs();
    const doc=await lib.getDocument({data:bytes.slice()}).promise;
    const pages=[];
    for(let p=1;p<=doc.numPages;p++){
      const page=await doc.getPage(p);
      const tc=await page.getTextContent();
      const items=tc.items.filter(it=>it.str&&it.str.trim()).map(it=>({x:it.transform[4],y:it.transform[5],str:it.str}));
      items.sort((a,b)=>Math.abs(b.y-a.y)>3?b.y-a.y:a.x-b.x);
      const lines=[];
      for(const it of items){
        const last=lines[lines.length-1];
        if(last&&Math.abs(last.y-it.y)<=3.5)last.text+=' '+it.str;
        else lines.push({y:it.y,text:it.str});
      }
      pages.push(lines.map(l=>l.text.replace(/\s+/g,' ').trim()).filter(Boolean).join('\n'));
    }
    return pages;
  };
  const diffWords=(aStr,bStr)=>{
    const a=aStr.split(/(\s+)/).filter(Boolean),b=bStr.split(/(\s+)/).filter(Boolean);
    const n=a.length,m=b.length;
    if(n*m>900000){
      // Fallback line-level diff for huge pages
      return aStr===bStr?[{t:'eq',v:aStr}]:[{t:'del',v:aStr},{t:'add',v:bStr}];
    }
    const dp=Array.from({length:n+1},()=>new Int32Array(m+1));
    for(let i=n-1;i>=0;i--)for(let j=m-1;j>=0;j--)dp[i][j]=a[i]===b[j]?dp[i+1][j+1]+1:Math.max(dp[i+1][j],dp[i][j+1]);
    const ops=[];let i=0,j=0;
    while(i<n&&j<m){
      if(a[i]===b[j]){ops.push({t:'eq',v:a[i]});i++;j++;}
      else if(dp[i+1][j]>=dp[i][j+1]){ops.push({t:'del',v:a[i++]});}
      else{ops.push({t:'add',v:b[j++]});}
    }
    while(i<n)ops.push({t:'del',v:a[i++]});
    while(j<m)ops.push({t:'add',v:b[j++]});
    return ops;
  };
  const syncReady=()=>{$('#pdRun').disabled=!(pdfA&&pdfB);};
  const wireDrop=(dropId,fileId,side)=>{
    const d=$('#'+dropId),f=$('#'+fileId);
    const load=async file=>{
      if(!file)return;
      const b=new Uint8Array(await file.arrayBuffer());
      if(side==='A'){pdfA=b;nameA=file.name;$('#pdMetaA').textContent=`${file.name} (${fmtSize(b.byteLength)})`;}
      else{pdfB=b;nameB=file.name;$('#pdMetaB').textContent=`${file.name} (${fmtSize(b.byteLength)})`;}
      syncReady();
    };
    d.addEventListener('click',()=>f.click());
    d.addEventListener('dragover',e=>{e.preventDefault();d.classList.add('over');});
    d.addEventListener('dragleave',()=>d.classList.remove('over'));
    d.addEventListener('drop',e=>{e.preventDefault();d.classList.remove('over');load(e.dataTransfer.files[0]);});
    f.addEventListener('change',()=>load(f.files[0]));
  };
  wireDrop('pdDropA','pdFileA','A');wireDrop('pdDropB','pdFileB','B');

  $('#pdSample').addEventListener('click',()=>{
    const ps=(x,y,t,sz=11)=>`BT /F1 ${sz} Tf ${x} ${y} Td (${t}) Tj ET`;
    const sA=[
      ps(50,770,'SERVICE AGREEMENT (Version 1.0)',16),
      ps(50,730,'1. Monthly retainer fee shall be HKD 18,000 payable within 30 days.'),
      ps(50,705,'2. Confidentiality obligation remains active for 2 years after termination.'),
      ps(50,680,'3. Either party may terminate with 14 days written notice.'),
      ps(50,655,'4. Governing law: Hong Kong Special Administrative Region.')
    ].join('\n');
    const sB=[
      ps(50,770,'SERVICE AGREEMENT (Version 2.0)',16),
      ps(50,730,'1. Monthly retainer fee shall be HKD 22,500 payable within 15 days.'),
      ps(50,705,'2. Confidentiality obligation remains active for 5 years after termination.'),
      ps(50,680,'3. Either party may terminate with 30 days written notice via email.'),
      ps(50,655,'4. Governing law: Hong Kong Special Administrative Region.')
    ].join('\n');
    pdfA=makePdfFromStreams([sA]);nameA='contract-v1.pdf';$('#pdMetaA').textContent=`${nameA} (${fmtSize(pdfA.byteLength)})`;
    pdfB=makePdfFromStreams([sB]);nameB='contract-v2.pdf';$('#pdMetaB').textContent=`${nameB} (${fmtSize(pdfB.byteLength)})`;
    syncReady();$('#pdRun').click();
  });

  $('#pdRun').addEventListener('click',async()=>{
    if(!pdfA||!pdfB)return;
    $('#pdErr').textContent='';$('#pdOut').innerHTML='';$('#pdStatus').textContent='Extracting text from both PDFs locally…';
    try{
      const [pA,pB]=await Promise.all([extractPages(pdfA),extractPages(pdfB)]);
      const maxP=Math.max(pA.length,pB.length);
      let adds=0,dels=0,changedPages=0;
      const htmlParts=[],mdParts=[`# PDF Diff Report: ${nameA} vs ${nameB}\n`];
      for(let p=0;p<maxP;p++){
        const a=pA[p]||'',b=pB[p]||'';
        const ops=diffWords(a,b);
        const pAdds=ops.filter(o=>o.t==='add'&&o.v.trim()).length;
        const pDels=ops.filter(o=>o.t==='del'&&o.v.trim()).length;
        adds+=pAdds;dels+=pDels;
        const same=pAdds===0&&pDels===0;
        if(!same)changedPages++;
        const rendered=ops.map(o=>o.t==='add'?`<span class="diff-add">${esc(o.v)}</span>`:o.t==='del'?`<span class="diff-del">${esc(o.v)}</span>`:esc(o.v)).join('');
        htmlParts.push(`<div class="tool-box" style="margin-top:10px;padding:14px"><div class="demo-head" style="margin-bottom:8px"><strong>Page ${p+1}</strong><span class="badge ${same?'badge-safe':'badge-warn'}">${same?'Identical':`+${pAdds} added · -${pDels} removed`}</span></div><div class="out" style="white-space:pre-wrap;line-height:1.7">${rendered||'(empty page)'}</div></div>`);
        mdParts.push(`## Page ${p+1} (${same?'Identical':`+${pAdds} / -${pDels}`})\n`+ops.map(o=>o.t==='add'?`[+${o.v}]`:o.t==='del'?`[-${o.v}]`:o.v).join('')+'\n');
      }
      lastReportMd=mdParts.join('\n');
      $('#pdSummary').hidden=false;
      $('#pdSummary').innerHTML=`
        <div class="tool-box" style="padding:10px 12px"><div class="lbl">Pages Compared</div><div style="font-size:22px;font-weight:800">${maxP} (${changedPages} changed)</div></div>
        <div class="tool-box" style="padding:10px 12px"><div class="lbl">Words Added</div><div style="font-size:22px;font-weight:800;color:var(--green)">+${adds}</div></div>
        <div class="tool-box" style="padding:10px 12px"><div class="lbl">Words Removed</div><div style="font-size:22px;font-weight:800;color:var(--red)">-${dels}</div></div>`;
      $('#pdOut').innerHTML=htmlParts.join('');
      $('#pdCopyMd').hidden=false;$('#pdDlMd').hidden=false;
      $('#pdStatus').textContent=`✓ Compared ${maxP} page(s): ${adds} addition(s), ${dels} deletion(s).`;
    }catch(e){$('#pdErr').textContent=e.message;$('#pdStatus').textContent='';}
  });
  $('#pdCopyMd').addEventListener('click',()=>copyText(lastReportMd));
  $('#pdDlMd').addEventListener('click',()=>download('pdf-diff-report.md',lastReportMd,'text/markdown'));
};

/* ---------- v0.9.0: PDF Protect & Unlock (QPDF WASM Apache-2.0 in Blob Worker) ---------- */
IMPL['pdf-protect-unlock']=()=>{
  const QPDF_BASES=[
    'https://cdn.jsdelivr.net/npm/@neslinesli93/qpdf-wasm@0.3.0/dist',
    'https://unpkg.com/@neslinesli93/qpdf-wasm@0.3.0/dist'
  ];
  let qJsBlob=null,qWasmBlob=null,pdfBytes=null,pdfName='document.pdf',mode='protect';

  const runQpdf=async(inputBytes,args)=>{
    if(!qJsBlob||!qWasmBlob){
      let lastErr;
      for(const base of QPDF_BASES){
        try{
          const [jsB,wmB]=await Promise.all([
            fetch(`${base}/qpdf.js`).then(r=>{if(!r.ok)throw new Error('HTTP '+r.status);return r.arrayBuffer();}),
            fetch(`${base}/qpdf.wasm`).then(r=>{if(!r.ok)throw new Error('HTTP '+r.status);return r.arrayBuffer();})
          ]);
          qJsBlob=URL.createObjectURL(new Blob([jsB],{type:'text/javascript'}));
          qWasmBlob=URL.createObjectURL(new Blob([wmB],{type:'application/wasm'}));
          break;
        }catch(e){lastErr=e;}
      }
      if(!qJsBlob)throw lastErr||new Error('Failed to load QPDF WASM');
    }
    const wSrc=`self.onmessage=async ev=>{
      const {jsUrl,wasmUrl,data,args}=ev.data;
      const errs=[];
      try{
        importScripts(jsUrl);
        const mod=await Module({locateFile:()=>wasmUrl,noInitialRun:true,printErr:s=>errs.push(s),print:()=>{}});
        mod.FS.writeFile('/in.pdf',new Uint8Array(data));
        let exitCode=0;
        try{exitCode=mod.callMain(args)||0;}catch(e){if(typeof e.status==='number')exitCode=e.status;else throw e;}
        if(exitCode!==0)throw new Error(errs.filter(Boolean).slice(-2).join(' ')||('QPDF exited with code '+exitCode));
        const out=mod.FS.readFile('/out.pdf');
        const copy=out.slice();
        self.postMessage({ok:true,buffer:copy.buffer},[copy.buffer]);
      }catch(e){self.postMessage({ok:false,error:e&&e.message?e.message:String(e)});}
    };`;
    const wUrl=URL.createObjectURL(new Blob([wSrc],{type:'text/javascript'}));
    const w=new Worker(wUrl);URL.revokeObjectURL(wUrl);
    try{
      const copyIn=inputBytes.slice().buffer;
      return await new Promise((resolve,reject)=>{
        w.onmessage=ev=>{ev.data.ok?resolve(new Uint8Array(ev.data.buffer)):reject(new Error(ev.data.error));};
        w.onerror=e=>reject(new Error(e.message||'QPDF worker failed'));
        w.postMessage({jsUrl:qJsBlob,wasmUrl:qWasmBlob,data:copyIn,args},[copyIn]);
      });
    }finally{w.terminate();}
  };

  box.innerHTML=`
  <div style="margin-bottom:10px"><span class="badge badge-safe">🔒 Local QPDF WASM (355 KB, AES-256) · Passwords never leave your browser</span></div>
  <div class="tab-row">
    <button type="button" class="btn primary btn-sm" data-qtab="protect">🔒 Protect PDF (Add Password)</button>
    <button type="button" class="btn btn-sm" data-qtab="unlock">🔓 Unlock PDF (Remove Known Password)</button>
  </div>
  <div class="drop" id="pqDrop">Drop a PDF file here, or click to choose<br><small>Encrypt with AES-256 or remove a known password locally — no cracking, zero uploads</small></div>
  <input type="file" id="pqFile" accept="application/pdf,.pdf" hidden>
  <div class="btns" style="margin:10px 0">
    <button type="button" class="btn btn-sm" id="pqSample">Load sample PDF</button>
    <span id="pqMeta" style="color:var(--muted);font-size:13px;align-self:center"></span>
  </div>
  <div id="pqProtectFields">
    <div class="row">
      <div><label class="lbl">User Password (required to open)</label><input type="password" id="pqUserPw" placeholder="Enter strong password" autocomplete="new-password"></div>
      <div><label class="lbl">Owner Password (optional, defaults to user pw)</label><input type="password" id="pqOwnerPw" placeholder="Optional permissions password" autocomplete="new-password"></div>
    </div>
    <div class="checks" style="margin:10px 0;display:flex;gap:16px;flex-wrap:wrap">
      <label><input type="checkbox" id="pqNoPrint"> Disable printing</label>
      <label><input type="checkbox" id="pqNoCopy"> Disable text copy/extract</label>
    </div>
  </div>
  <div id="pqUnlockFields" hidden>
    <label class="lbl">Current PDF Password (required — this tool does not crack unknown passwords)</label>
    <input type="password" id="pqUnlockPw" placeholder="Enter the known password for this PDF" autocomplete="off">
  </div>
  <div class="btns" style="margin:12px 0">
    <button type="button" class="btn primary" id="pqRun" disabled>🔒 Protect PDF (AES-256)</button>
  </div>
  <p id="pqStatus" style="color:var(--muted);font-size:13.5px;margin:4px 0"></p>
  <p class="err" id="pqErr"></p>`;

  const setPdf=(b,n)=>{pdfBytes=b;pdfName=n||'document.pdf';$('#pqMeta').textContent=`Loaded: ${pdfName} (${fmtSize(b.byteLength)})`;$('#pqRun').disabled=false;$('#pqErr').textContent='';};
  $$('[data-qtab]').forEach(b=>b.addEventListener('click',()=>{
    mode=b.dataset.qtab;$$('[data-qtab]').forEach(x=>x.classList.toggle('primary',x===b));
    $('#pqProtectFields').hidden=mode!=='protect';$('#pqUnlockFields').hidden=mode!=='unlock';
    $('#pqRun').textContent=mode==='protect'?'🔒 Protect PDF (AES-256)':'🔓 Unlock PDF & Download';
    $('#pqErr').textContent='';
  }));
  const d=$('#pqDrop'),f=$('#pqFile');
  d.addEventListener('click',()=>f.click());
  d.addEventListener('dragover',e=>{e.preventDefault();d.classList.add('over');});
  d.addEventListener('dragleave',()=>d.classList.remove('over'));
  d.addEventListener('drop',async e=>{e.preventDefault();d.classList.remove('over');const fl=e.dataTransfer.files[0];if(fl)setPdf(new Uint8Array(await fl.arrayBuffer()),fl.name);});
  f.addEventListener('change',async()=>{const fl=f.files[0];if(fl)setPdf(new Uint8Array(await fl.arrayBuffer()),fl.name);});
  $('#pqSample').addEventListener('click',()=>setPdf(makeSampleTwoPagePdf(),'sample-statement.pdf'));
  $('#pqRun').addEventListener('click',async()=>{
    if(!pdfBytes)return;
    $('#pqErr').textContent='';$('#pqRun').disabled=true;
    try{
      if(mode==='protect'){
        const upw=$('#pqUserPw').value;
        if(!upw)throw new Error('Enter a password to encrypt the PDF.');
        const opw=$('#pqOwnerPw').value||upw;
        const args=['--encrypt',upw,opw,'256'];
        if($('#pqNoPrint').checked)args.push('--print=none');
        if($('#pqNoCopy').checked)args.push('--extract=n');
        args.push('--','/in.pdf','/out.pdf');
        $('#pqStatus').textContent='Encrypting PDF with AES-256 locally via QPDF WASM…';
        const out=await runQpdf(pdfBytes,args);
        const outName=pdfName.replace(/\.pdf$/i,'')+'-protected.pdf';
        // Also keep encrypted bytes handy if user wants to immediately test Unlock
        pdfBytes=out;pdfName=outName;$('#pqMeta').textContent=`Loaded: ${outName} (${fmtSize(out.byteLength)})`;
        download(outName,new Blob([out],{type:'application/pdf'}),'application/pdf');
        $('#pqStatus').textContent=`✓ Protected ${outName} (${fmtSize(out.byteLength)}, AES-256) locally`;
      }else{
        const pw=$('#pqUnlockPw').value;
        const args=[`--password=${pw}`,'--decrypt','/in.pdf','/out.pdf'];
        $('#pqStatus').textContent='Unlocking PDF locally via QPDF WASM…';
        const out=await runQpdf(pdfBytes,args);
        const outName=pdfName.replace(/(-protected)?\.pdf$/i,'')+'-unlocked.pdf';
        download(outName,new Blob([out],{type:'application/pdf'}),'application/pdf');
        $('#pqStatus').textContent=`✓ Unlocked ${outName} (${fmtSize(out.byteLength)}) locally`;
      }
    }catch(e){$('#pqErr').textContent=e.message;$('#pqStatus').textContent='';}
    finally{$('#pqRun').disabled=!pdfBytes;}
  });
};

/* ---------- v0.9.0: PDF Page Organizer (PDF.js thumbnails + pdf-lib export) ---------- */
IMPL['pdf-page-organizer']=()=>{
  let pdfBytes=null,pdfName='document',pages=[]; // {origIdx, rot, thumbUrl}
  box.innerHTML=`
  <div style="margin-bottom:10px"><span class="badge badge-safe">🔒 Local PDF.js + pdf-lib · Reorder, rotate, duplicate &amp; delete pages</span></div>
  <div class="drop" id="poDrop">Drop a PDF file here, or click to choose<br><small>Visual page thumbnails — reorder, rotate 90°, duplicate, or remove pages locally</small></div>
  <input type="file" id="poFile" accept="application/pdf,.pdf" hidden>
  <div class="btns" style="margin:10px 0">
    <button type="button" class="btn btn-sm" id="poSample">Load sample 4-page PDF</button>
    <button type="button" class="btn btn-sm" id="poRev" disabled>⇄ Reverse Order</button>
    <button type="button" class="btn btn-sm" id="poRotAll" disabled>↻ Rotate All 90°</button>
    <button type="button" class="btn primary" id="poSave" disabled>⬇ Export Organized PDF</button>
  </div>
  <p id="poStatus" style="color:var(--muted);font-size:13.5px;margin:4px 0"></p>
  <p class="err" id="poErr"></p>
  <div class="thumb-grid" id="poGrid"></div>`;

  const renderGrid=()=>{
    const has=pages.length>0;
    $('#poRev').disabled=!has;$('#poRotAll').disabled=!has;$('#poSave').disabled=!has;
    $('#poGrid').innerHTML=pages.map((p,i)=>`
      <div class="thumb-card">
        <img src="${p.thumbUrl}" alt="Page ${p.origIdx+1}" style="transform:rotate(${p.rot}deg)">
        <div class="thumb-meta"><strong>Pos ${i+1}</strong><small>Orig p.${p.origIdx+1} · ${p.rot}°</small></div>
        <div style="display:flex;gap:4px;flex-wrap:wrap">
          <button type="button" class="btn btn-sm" data-pol="${i}" ${i===0?'disabled':''} title="Move left">←</button>
          <button type="button" class="btn btn-sm" data-por="${i}" ${i===pages.length-1?'disabled':''} title="Move right">→</button>
          <button type="button" class="btn btn-sm" data-porot="${i}" title="Rotate 90°">↻</button>
          <button type="button" class="btn btn-sm" data-podup="${i}" title="Duplicate">⧉</button>
          <button type="button" class="btn btn-sm" data-podel="${i}" title="Delete" style="margin-left:auto">✕</button>
        </div>
      </div>`).join('');
    $$('[data-pol]').forEach(b=>b.addEventListener('click',()=>{const i=+b.dataset.pol;[pages[i-1],pages[i]]=[pages[i],pages[i-1]];renderGrid();}));
    $$('[data-por]').forEach(b=>b.addEventListener('click',()=>{const i=+b.dataset.por;[pages[i+1],pages[i]]=[pages[i],pages[i+1]];renderGrid();}));
    $$('[data-porot]').forEach(b=>b.addEventListener('click',()=>{pages[+b.dataset.porot].rot=(pages[+b.dataset.porot].rot+90)%360;renderGrid();}));
    $$('[data-podup]').forEach(b=>b.addEventListener('click',()=>{const i=+b.dataset.podup;pages.splice(i+1,0,{...pages[i]});renderGrid();}));
    $$('[data-podel]').forEach(b=>b.addEventListener('click',()=>{pages.splice(+b.dataset.podel,1);renderGrid();}));
  };
  const loadPdf=async(bytes,name)=>{
    pdfBytes=bytes;pdfName=(name||'document').replace(/\.pdf$/i,'');pages=[];
    $('#poErr').textContent='';$('#poStatus').textContent='Rendering page thumbnails locally…';
    try{
      const lib=await ensurePdfJs();
      const doc=await lib.getDocument({data:bytes.slice()}).promise;
      for(let p=1;p<=doc.numPages;p++){
        const page=await doc.getPage(p);
        const vp=page.getViewport({scale:0.45});
        const cv=document.createElement('canvas');cv.width=Math.round(vp.width);cv.height=Math.round(vp.height);
        const ctx=cv.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,cv.width,cv.height);
        await page.render({canvasContext:ctx,viewport:vp}).promise;
        pages.push({origIdx:p-1,rot:0,thumbUrl:cv.toDataURL('image/jpeg',0.8)});
      }
      renderGrid();
      $('#poStatus').textContent=`✓ Loaded ${doc.numPages} page(s). Reorder, rotate, duplicate, or delete then click Export.`;
    }catch(e){$('#poErr').textContent=e.message;$('#poStatus').textContent='';}
  };
  const d=$('#poDrop'),f=$('#poFile');
  d.addEventListener('click',()=>f.click());
  d.addEventListener('dragover',e=>{e.preventDefault();d.classList.add('over');});
  d.addEventListener('dragleave',()=>d.classList.remove('over'));
  d.addEventListener('drop',async e=>{e.preventDefault();d.classList.remove('over');const fl=e.dataTransfer.files[0];if(fl)loadPdf(new Uint8Array(await fl.arrayBuffer()),fl.name);});
  f.addEventListener('change',async()=>{const fl=f.files[0];if(fl)loadPdf(new Uint8Array(await fl.arrayBuffer()),fl.name);});
  $('#poSample').addEventListener('click',()=>{
    const st=[1,2,3,4].map(n=>`BT /F1 28 Tf 60 720 Td (Sample Document — Page ${n}) Tj /F1 14 Tf 0 -40 Td (Drag, rotate, duplicate, or delete this page.) Tj ET`);
    loadPdf(makePdfFromStreams(st),'sample-4pages.pdf');
  });
  $('#poRev').addEventListener('click',()=>{pages.reverse();renderGrid();});
  $('#poRotAll').addEventListener('click',()=>{pages.forEach(p=>{p.rot=(p.rot+90)%360;});renderGrid();});
  $('#poSave').addEventListener('click',async()=>{
    if(!pdfBytes||!pages.length)return;
    $('#poStatus').textContent='Building organized PDF…';$('#poSave').disabled=true;
    try{
      const {PDFDocument,degrees}=await ensurePdfLib();
      const srcDoc=await PDFDocument.load(pdfBytes);
      const outDoc=await PDFDocument.create();
      for(const p of pages){
        const [cp]=await outDoc.copyPages(srcDoc,[p.origIdx]);
        if(p.rot)cp.setRotation(degrees((cp.getRotation().angle+p.rot)%360));
        outDoc.addPage(cp);
      }
      const out=await outDoc.save();
      const outName=`${pdfName}-organized.pdf`;
      download(outName,new Blob([out],{type:'application/pdf'}),'application/pdf');
      $('#poStatus').textContent=`✓ Exported ${outName} (${pages.length} page(s), ${fmtSize(out.byteLength)})`;
    }catch(e){$('#poErr').textContent=e.message;}
    finally{$('#poSave').disabled=!pages.length;}
  });
};

/* ---------- v0.9.0: SQLite Viewer & SQL Playground (sql.js@1.12.0 MIT) ---------- */
IMPL['sqlite-viewer']=()=>{
  const SQL_VER='1.12.0';
  const SQL_JS_CDNS=[`https://cdn.jsdelivr.net/npm/sql.js@${SQL_VER}/dist/sql-wasm.js`,`https://unpkg.com/sql.js@${SQL_VER}/dist/sql-wasm.js`];
  let SQL=null,db=null,lastRes=null,dbName='database.db';
  const ensureSql=async()=>{
    if(SQL)return SQL;
    const init=await loadExternalScript(SQL_JS_CDNS,()=>window.initSqlJs);
    SQL=await init({locateFile:f=>`https://cdn.jsdelivr.net/npm/sql.js@${SQL_VER}/dist/${f}`});
    return SQL;
  };
  box.innerHTML=`
  <div style="margin-bottom:10px"><span class="badge badge-safe">🔒 Local sql.js (MIT) · Unlimited CSV/JSON export · Zero uploads</span></div>
  <div class="drop" id="sqDrop">Drop a <strong>.db</strong>, <strong>.sqlite</strong>, or <strong>.sqlite3</strong> file here, or click to browse<br><small>Browse tables, run SQL queries &amp; export unlimited rows locally in WebAssembly</small></div>
  <input type="file" id="sqFile" accept=".db,.sqlite,.sqlite3,.db3,application/octet-stream" hidden>
  <div class="btns" style="margin:10px 0">
    <button type="button" class="btn btn-sm" id="sqSample">Load sample e-commerce SQLite DB</button>
    <span id="sqMeta" style="color:var(--muted);font-size:13px;align-self:center"></span>
  </div>
  <div id="sqWorkspace" hidden>
    <div id="sqTables" class="pill-row" style="margin-bottom:10px"></div>
    <label class="lbl">SQL Query (Ctrl+Enter to run)</label>
    <textarea id="sqQuery" class="code-editor" style="min-height:90px">SELECT name, type FROM sqlite_master WHERE type='table';</textarea>
    <div class="btns" style="margin:8px 0">
      <button type="button" class="btn primary btn-sm" id="sqRun">▶ Run SQL</button>
      <button type="button" class="btn btn-sm" id="sqCsv" disabled>⬇ Export CSV (All Rows)</button>
      <button type="button" class="btn btn-sm" id="sqJson" disabled>⬇ Export JSON</button>
    </div>
    <p id="sqStat" style="color:var(--muted);font-size:13px;margin:4px 0"></p>
    <p class="err" id="sqErr"></p>
    <div id="sqOut" style="overflow-x:auto;max-height:420px;overflow-y:auto"></div>
  </div>`;

  const refreshTables=()=>{
    const r=db.exec("SELECT name FROM sqlite_master WHERE type IN ('table','view') AND name NOT LIKE 'sqlite_%' ORDER BY name");
    const names=r[0]?r[0].values.map(v=>v[0]):[];
    $('#sqTables').innerHTML=names.length
      ?names.map(n=>`<button type="button" class="btn btn-sm" data-sqt="${esc(n)}">📋 ${esc(n)}</button>`).join('')
      :'<span style="color:var(--muted);font-size:13px">No user tables found.</span>';
    $$('[data-sqt]').forEach(b=>b.addEventListener('click',()=>{
      $('#sqQuery').value=`SELECT * FROM "${b.dataset.sqt.replace(/"/g,'""')}" LIMIT 100;`;
      runSql();
    }));
  };
  const runSql=()=>{
    if(!db)return;
    $('#sqErr').textContent='';$('#sqCsv').disabled=true;$('#sqJson').disabled=true;lastRes=null;
    const t0=performance.now();
    try{
      const res=db.exec($('#sqQuery').value);
      const ms=Math.round(performance.now()-t0);
      if(!res.length){$('#sqStat').textContent=`✓ Query executed in ${ms}ms (0 rows returned).`;$('#sqOut').innerHTML='';refreshTables();return;}
      lastRes=res[res.length-1];
      const {columns,values}=lastRes;
      $('#sqStat').textContent=`✓ ${values.length.toLocaleString()} row(s) × ${columns.length} col(s) in ${ms}ms`;
      $('#sqCsv').disabled=false;$('#sqJson').disabled=false;
      const show=values.slice(0,500);
      $('#sqOut').innerHTML=`<table class="stmt-tbl"><thead><tr>${columns.map(c=>`<th>${esc(c)}</th>`).join('')}</tr></thead><tbody>${show.map(row=>`<tr>${row.map(v=>`<td>${v===null?'<span style="color:var(--muted)">NULL</span>':esc(String(v).slice(0,240))}</td>`).join('')}</tr>`).join('')}</tbody></table>${values.length>500?`<p style="color:var(--muted);font-size:12.5px">Showing first 500 of ${values.length.toLocaleString()} rows — Export CSV/JSON includes all rows.</p>`:''}`;
      refreshTables();
    }catch(e){$('#sqErr').textContent=e.message;$('#sqStat').textContent='';}
  };
  const openDb=async(u8,name)=>{
    $('#sqErr').textContent='';$('#sqMeta').textContent='Loading sql.js WebAssembly…';
    try{
      const S=await ensureSql();
      if(db)db.close();
      db=u8?new S.Database(u8):new S.Database();
      dbName=name||'database.db';
      $('#sqWorkspace').hidden=false;
      $('#sqMeta').textContent=`Loaded: ${dbName}${u8?` (${fmtSize(u8.byteLength)})`:''}`;
      refreshTables();runSql();
    }catch(e){$('#sqErr').textContent=e.message;$('#sqMeta').textContent='';}
  };
  const d=$('#sqDrop'),f=$('#sqFile');
  d.addEventListener('click',()=>f.click());
  d.addEventListener('dragover',e=>{e.preventDefault();d.classList.add('over');});
  d.addEventListener('dragleave',()=>d.classList.remove('over'));
  d.addEventListener('drop',async e=>{e.preventDefault();d.classList.remove('over');const fl=e.dataTransfer.files[0];if(fl)openDb(new Uint8Array(await fl.arrayBuffer()),fl.name);});
  f.addEventListener('change',async()=>{const fl=f.files[0];if(fl)openDb(new Uint8Array(await fl.arrayBuffer()),fl.name);});
  $('#sqSample').addEventListener('click',async()=>{
    await openDb(null,'sample-shop.sqlite');
    db.run(`CREATE TABLE products(id INTEGER PRIMARY KEY, sku TEXT, name TEXT, category TEXT, price_hkd REAL, stock INTEGER);
      INSERT INTO products VALUES (1,'SKU-001','Oolong Tea 250g','Tea',68.0,42),(2,'SKU-002','Matcha Tin 100g','Tea',128.0,19),(3,'SKU-003','Ceramic Teapot','Ware',240.0,8),(4,'SKU-004','Bamboo Whisk','Ware',95.0,31);
      CREATE TABLE orders(id INTEGER PRIMARY KEY, customer TEXT, product_id INTEGER, qty INTEGER, ordered_at TEXT);
      INSERT INTO orders VALUES (101,'Alice Chan',1,2,'2026-12-01'),(102,'Bob Lee',3,1,'2026-12-03'),(103,'Carol Ho',2,3,'2026-12-05'),(104,'Alice Chan',4,1,'2026-12-08');`);
    refreshTables();
    $('#sqQuery').value='SELECT o.id AS order_id, o.customer, p.name, o.qty, (o.qty * p.price_hkd) AS total_hkd, o.ordered_at\nFROM orders o JOIN products p ON p.id = o.product_id\nORDER BY o.id;';
    runSql();
  });
  $('#sqRun').addEventListener('click',runSql);
  $('#sqQuery').addEventListener('keydown',e=>{if((e.ctrlKey||e.metaKey)&&e.key==='Enter'){e.preventDefault();runSql();}});
  $('#sqCsv').addEventListener('click',()=>{
    if(!lastRes)return;
    const cell=v=>{const s=v===null?'':String(v);return /[",\n\r]/.test(s)?`"${s.replace(/"/g,'""')}"`:s;};
    const csv='\uFEFF'+[lastRes.columns.map(cell).join(','),...lastRes.values.map(r=>r.map(cell).join(','))].join('\r\n');
    download(dbName.replace(/\.[^.]+$/,'')+'-query.csv',csv,'text/csv;charset=utf-8');
  });
  $('#sqJson').addEventListener('click',()=>{
    if(!lastRes)return;
    const rows=lastRes.values.map(r=>Object.fromEntries(lastRes.columns.map((c,i)=>[c,r[i]])));
    download(dbName.replace(/\.[^.]+$/,'')+'-query.json',JSON.stringify(rows,null,2),'application/json');
  });
};

/* ---------- v0.9.0: All-File Metadata Remover (Image / PDF / Office / MP3 / MP4) ---------- */
IMPL['metadata-remover']=()=>{
  let curFile=null,curKind='',cleanBlob=null,cleanName='';
  box.innerHTML=`
  <div style="margin-bottom:10px"><span class="badge badge-safe">🔒 Lossless Local Scrubbing · JPEG/PNG/WebP · PDF · DOCX/XLSX/PPTX · MP3 · MP4</span></div>
  <div class="drop" id="mrDrop">Drop any photo, PDF, Office file (.docx/.xlsx/.pptx), MP3, or MP4/MOV<br><small>Inspects hidden EXIF, GPS, C2PA, Author, ID3 &amp; QuickTime tags — then strips them locally</small></div>
  <input type="file" id="mrFile" accept=".jpg,.jpeg,.png,.webp,.pdf,.docx,.xlsx,.pptx,.mp3,.mp4,.mov,image/*,application/pdf,audio/mpeg,video/mp4" hidden>
  <div class="btns" style="margin:10px 0">
    <button type="button" class="btn btn-sm" id="mrSamplePdf">Sample PDF with metadata</button>
    <button type="button" class="btn btn-sm" id="mrSampleDocx">Sample .docx with Author</button>
  </div>
  <p id="mrStatus" style="color:var(--muted);font-size:13.5px;margin:4px 0"></p>
  <p class="err" id="mrErr"></p>
  <div id="mrTableWrap"></div>
  <div class="btns" style="margin-top:12px">
    <button type="button" class="btn primary" id="mrStrip" disabled>🧹 Strip Metadata &amp; Download Clean File</button>
  </div>`;

  const showTags=(rows,file)=>{
    $('#mrTableWrap').innerHTML=rows.length
      ?`<table class="kv" style="margin-top:10px">${rows.map(([k,v])=>`<tr><td>${esc(k)}</td><td>${esc(String(v))}</td></tr>`).join('')}</table>`
      :`<p style="color:var(--green);font-weight:600;margin-top:8px">✓ No obvious metadata tags detected in ${esc(file.name)}.</p>`;
  };
  const inspectPngChunks=u8=>{
    const dv=new DataView(u8.buffer,u8.byteOffset,u8.byteLength);
    const keep=[u8.subarray(0,8)],found=[];
    const stripTypes=new Set(['tEXt','iTXt','zTXt','eXIf','tIME','caBX','jumb']);
    let p=8;
    while(p+12<=u8.length){
      const len=dv.getUint32(p,false);
      const type=String.fromCharCode(u8[p+4],u8[p+5],u8[p+6],u8[p+7]);
      const end=p+12+len;
      if(end>u8.length)break;
      if(stripTypes.has(type)){
        const preview=new TextDecoder('utf-8',{fatal:false}).decode(u8.subarray(p+8,Math.min(p+8+len,p+88))).replace(/[\x00-\x1f]/g,' ');
        found.push([`PNG chunk ${type}`,`${len} bytes — ${preview.slice(0,70)}`]);
      }else keep.push(u8.subarray(p,end));
      p=end;
    }
    return {found,cleanBytes:new Blob(keep,{type:'image/png'})};
  };
  const inspectMp3Id3=u8=>{
    const found=[];let start=0,end=u8.length;
    if(u8.length>10&&u8[0]===0x49&&u8[1]===0x44&&u8[2]===0x33){ // ID3v2
      const sz=((u8[6]&0x7f)<<21)|((u8[7]&0x7f)<<14)|((u8[8]&0x7f)<<7)|(u8[9]&0x7f);
      start=Math.min(u8.length,10+sz);
      found.push(['ID3v2 Header',`${start} bytes (Artist / Title / Album / Cover art)`]);
    }
    if(end-start>128&&u8[end-128]===0x54&&u8[end-127]===0x41&&u8[end-126]===0x47){ // ID3v1
      end-=128;found.push(['ID3v1 Footer','128 bytes']);
    }
    return {found,cleanBlob:new Blob([u8.subarray(start,end)],{type:'audio/mpeg'})};
  };
  const inspectFile=async f=>{
    if(!f)return;
    curFile=f;cleanBlob=null;$('#mrErr').textContent='';$('#mrStrip').disabled=true;
    const ext=(f.name.split('.').pop()||'').toLowerCase();
    cleanName=f.name.replace(/(\.[^.]+)$/,'-clean$1');
    $('#mrStatus').textContent=`Inspecting ${f.name} (${fmtSize(f.size)})…`;
    try{
      const ab=await f.arrayBuffer(),u8=new Uint8Array(ab);
      const rows=[];
      if(ext==='jpg'||ext==='jpeg'){
        curKind='jpeg';
        const rep=window.wand.exif.parseJpeg(ab);
        if(rep.hasGps)rows.push(['⚠ GPS Location','Present in EXIF']);
        for(const [k,v] of Object.entries(rep.tags||{}))rows.push([k,v]);
        const sTxt=new TextDecoder('latin1').decode(u8.subarray(0,Math.min(u8.length,65536)));
        if(/c2pa|jumb/i.test(sTxt))rows.push(['C2PA / Content Credentials','Detected in APP11/JUMBF']);
        const stripped=window.wand.exif.stripJpeg(ab);
        cleanBlob=new Blob([stripped.bytes],{type:'image/jpeg'});
        rows.push(['Removable Metadata',`${fmtSize(stripped.removedBytes)} (lossless pixel preservation)`]);
      }else if(ext==='png'){
        curKind='png';
        const r=inspectPngChunks(u8);rows.push(...r.found);cleanBlob=r.cleanBytes;
      }else if(ext==='webp'){
        curKind='webp';
        const txt=new TextDecoder('latin1').decode(u8);
        if(txt.includes('EXIF'))rows.push(['WebP EXIF Chunk','Detected']);
        if(txt.includes('XMP '))rows.push(['WebP XMP Chunk','Detected']);
        rows.push(['Method','Re-encode clean WebP on Canvas']);
      }else if(ext==='pdf'){
        curKind='pdf';
        const {PDFDocument}=await ensurePdfLib();
        const doc=await PDFDocument.load(u8,{ignoreEncryption:true});
        for(const [k,v] of [['Title',doc.getTitle()],['Author',doc.getAuthor()],['Subject',doc.getSubject()],['Creator',doc.getCreator()],['Producer',doc.getProducer()],['Keywords',doc.getKeywords()],['Created',doc.getCreationDate()?.toISOString()],['Modified',doc.getModificationDate()?.toISOString()]]){
          if(v)rows.push(['PDF '+k,v]);
        }
      }else if(['docx','xlsx','pptx'].includes(ext)){
        curKind='office';
        const {entries}=readZip(ab);
        const core=entries.find(e=>e.name.toLowerCase()==='docprops/core.xml');
        if(core){
          const xml=new TextDecoder().decode(await core.bytes());
          const grab=(tag,lbl)=>{const m=xml.match(new RegExp(`<[^>]*:?${tag}[^>]*>([^<]+)<`,'i'));if(m)rows.push([lbl,m[1]]);};
          grab('creator','Author / Creator');grab('lastModifiedBy','Last Modified By');grab('title','Title');grab('created','Created Date');grab('modified','Modified Date');
        }
        const app=entries.find(e=>e.name.toLowerCase()==='docprops/app.xml');
        if(app){
          const xml=new TextDecoder().decode(await app.bytes());
          const m=xml.match(/<Company>([^<]+)<\/Company>/i);if(m)rows.push(['Company',m[1]]);
        }
      }else if(ext==='mp3'){
        curKind='mp3';
        const r=inspectMp3Id3(u8);rows.push(...r.found);cleanBlob=r.cleanBlob;
      }else if(ext==='mp4'||ext==='mov'||ext==='m4v'){
        curKind='mp4';
        const sample=new TextDecoder('latin1').decode(u8.subarray(0,Math.min(u8.length,200000)))+new TextDecoder('latin1').decode(u8.subarray(Math.max(0,u8.length-200000)));
        if(/©xyz|location|com\.apple\.quicktime\.location/i.test(sample))rows.push(['⚠ Video GPS Coordinates','Detected in MP4/QuickTime atom']);
        if(/udta|meta/i.test(sample))rows.push(['Container Metadata (udta/meta)','Detected — will strip losslessly via FFmpeg -map_metadata -1 -c copy']);
      }else{throw new Error(`Unsupported file type ".${ext}". Supported: JPG, PNG, WebP, PDF, DOCX, XLSX, PPTX, MP3, MP4, MOV.`);}
      showTags(rows,f);
      $('#mrStrip').disabled=false;
      $('#mrStatus').textContent=`✓ Inspected ${f.name} (${rows.length} metadata item(s) shown). Ready to strip locally.`;
    }catch(e){$('#mrErr').textContent=e.message;$('#mrStatus').textContent='';}
  };

  $('#mrStrip').addEventListener('click',async()=>{
    if(!curFile)return;
    $('#mrErr').textContent='';$('#mrStrip').disabled=true;
    try{
      if(cleanBlob){
        download(cleanName,cleanBlob,cleanBlob.type);
      }else if(curKind==='webp'){
        const bmp=await createImageBitmap(curFile);
        const cv=document.createElement('canvas');cv.width=bmp.width;cv.height=bmp.height;
        cv.getContext('2d').drawImage(bmp,0,0);bmp.close();
        const b=await new Promise(r=>cv.toBlob(r,'image/webp',0.95));
        download(cleanName,b,'image/webp');
      }else if(curKind==='pdf'){
        const {PDFDocument}=await ensurePdfLib();
        const doc=await PDFDocument.load(await curFile.arrayBuffer());
        doc.setTitle('');doc.setAuthor('');doc.setSubject('');doc.setKeywords([]);doc.setProducer('');doc.setCreator('');
        const out=await doc.save({useObjectStreams:true});
        download(cleanName,new Blob([out],{type:'application/pdf'}),'application/pdf');
      }else if(curKind==='office'){
        const {entries}=readZip(await curFile.arrayBuffer());
        const enc=new TextEncoder(),packed=[];
        const blankCore='<?xml version="1.0" encoding="UTF-8" standalone="yes"?><cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"/>';
        for(const e of entries){
          if(e.isDir)continue;
          if(e.name.toLowerCase()==='docprops/core.xml')packed.push({name:e.name,bytes:enc.encode(blankCore)});
          else packed.push({name:e.name,bytes:await e.bytes()});
        }
        download(cleanName,await makeZip(packed,{compress:true}),curFile.type||'application/octet-stream');
      }else if(curKind==='mp4'){
        $('#mrStatus').textContent='Stripping MP4/MOV metadata losslessly via FFmpeg WASM…';
        const ext=(curFile.name.split('.').pop()||'mp4').toLowerCase();
        const res=await ffmpegRunJob({
          inName:'in.'+ext,outName:'out.'+ext,data:await curFile.arrayBuffer(),
          args:['-i','in.'+ext,'-map_metadata','-1','-c','copy','-y','out.'+ext],
          onStatus:m=>{$('#mrStatus').textContent=m;}
        });
        download(cleanName,new Blob([res.buffer],{type:'video/mp4'}),'video/mp4');
      }
      $('#mrStatus').textContent=`✓ Stripped metadata & downloaded ${cleanName} locally`;
    }catch(e){$('#mrErr').textContent=e.message;}
    finally{$('#mrStrip').disabled=false;}
  });
  const d=$('#mrDrop'),f=$('#mrFile');
  d.addEventListener('click',()=>f.click());
  d.addEventListener('dragover',e=>{e.preventDefault();d.classList.add('over');});
  d.addEventListener('dragleave',()=>d.classList.remove('over'));
  d.addEventListener('drop',e=>{e.preventDefault();d.classList.remove('over');inspectFile(e.dataTransfer.files[0]);});
  f.addEventListener('change',()=>inspectFile(f.files[0]));
  $('#mrSamplePdf').addEventListener('click',async()=>{
    const {PDFDocument}=await ensurePdfLib();
    const doc=await PDFDocument.load(makeSampleTwoPagePdf());
    doc.setTitle('Confidential Acquisition Memo');doc.setAuthor('Alice Chan (Internal Legal)');doc.setCreator('Microsoft Word 365');doc.setProducer('Acrobat Pro');
    const b=await doc.save();
    inspectFile(new File([b],'confidential-memo.pdf',{type:'application/pdf'}));
  });
  $('#mrSampleDocx').addEventListener('click',async()=>{
    const enc=new TextEncoder();
    const core='<?xml version="1.0" encoding="UTF-8"?><cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>Salary Sheet</dc:title><dc:creator>John Wong</dc:creator><cp:lastModifiedBy>HR Dept</cp:lastModifiedBy></cp:coreProperties>';
    const baseBlob=await buildSampleDocxBlob();
    const {entries}=readZip(await baseBlob.arrayBuffer());
    const packed=[];for(const e of entries)packed.push({name:e.name,bytes:await e.bytes()});
    packed.push({name:'docProps/core.xml',bytes:enc.encode(core)});
    inspectFile(new File([await makeZip(packed,{compress:true})],'sample-author.docx',{type:'application/vnd.openxmlformats-officedocument.wordprocessingml.document'}));
  });
};

/* ---------- v0.9.0: AI Chat Export Viewer (ChatGPT / Claude / Gemini / Telegram) ---------- */
IMPL['ai-chat-viewer']=()=>{
  let convs=[],activeIdx=0;
  box.innerHTML=`
  <div style="margin-bottom:10px"><span class="badge badge-safe">🔒 100% Local · ChatGPT, Claude, Gemini &amp; Telegram JSON/ZIP · Zero uploads</span></div>
  <div class="drop" id="acDrop">Drop <strong>conversations.json</strong>, a <strong>.zip</strong> export (ChatGPT / Claude), Gemini JSON, or Telegram <strong>result.json</strong><br><small>Full-text search &amp; clean Markdown export — your private chats never leave your browser</small></div>
  <input type="file" id="acFile" accept=".json,.zip,application/json,application/zip" hidden>
  <div class="btns" style="margin:10px 0">
    <button type="button" class="btn btn-sm" id="acSample">Load sample ChatGPT / Claude export</button>
    <input type="search" id="acSearch" placeholder="Search all chats…" style="max-width:260px;padding:7px 11px;font-size:14px">
    <button type="button" class="btn btn-sm primary" id="acExpMd" disabled>⬇ Export Thread (.md)</button>
    <button type="button" class="btn btn-sm" id="acExpZip" disabled>📦 Export All (.zip)</button>
  </div>
  <p id="acStat" style="color:var(--muted);font-size:13.5px;margin:4px 0"></p>
  <p class="err" id="acErr"></p>
  <div id="acLayout" class="row" style="align-items:start;margin-top:10px" hidden>
    <div style="flex:0 0 260px;max-height:460px;overflow:auto;display:flex;flex-direction:column;gap:6px" id="acList"></div>
    <div style="flex:1;min-width:260px;max-height:460px;overflow:auto;background:var(--field);border:1px solid var(--line);border-radius:12px;padding:14px" id="acThread"></div>
  </div>`;

  const parseExportJson=data=>{
    const out=[];
    if(Array.isArray(data)){
      for(const c of data){
        if(c&&c.mapping&&typeof c.mapping==='object'){ // ChatGPT format
          const msgs=Object.values(c.mapping)
            .filter(n=>n&&n.message&&n.message.content&&(n.message.content.parts||n.message.content.text))
            .map(n=>({
              role:n.message.author?.role||'user',
              ts:n.message.create_time||0,
              text:Array.isArray(n.message.content.parts)?n.message.content.parts.filter(p=>typeof p==='string').join('\n'):String(n.message.content.text||'')
            })).filter(m=>m.text.trim()&&m.role!=='system').sort((a,b)=>a.ts-b.ts);
          out.push({title:c.title||'Untitled Chat',source:'ChatGPT',date:c.create_time?new Date(c.create_time*1000).toISOString().slice(0,10):'',messages:msgs});
        }else if(c&&Array.isArray(c.chat_messages)){ // Claude format
          const msgs=c.chat_messages.map(m=>({
            role:m.sender==='human'?'user':'assistant',
            text:m.text||(Array.isArray(m.content)?m.content.map(x=>x.text||'').join('\n'):'')
          })).filter(m=>m.text.trim());
          out.push({title:c.name||'Untitled Claude Chat',source:'Claude',date:String(c.created_at||'').slice(0,10),messages:msgs});
        }else if(c&&Array.isArray(c.messages)){ // Generic / Gemini array
          const msgs=c.messages.map(m=>({role:m.role||m.author||'user',text:typeof m.content==='string'?m.content:JSON.stringify(m.content||m.text||'')})).filter(m=>m.text.trim());
          out.push({title:c.title||'Conversation',source:'JSON',date:c.date||'',messages:msgs});
        }
      }
    }else if(data&&Array.isArray(data.messages)){ // Telegram result.json
      const msgs=data.messages.map(m=>({
        role:m.from||m.actor||'user',
        text:Array.isArray(m.text)?m.text.map(x=>typeof x==='string'?x:(x.text||'')).join(''):String(m.text||'')
      })).filter(m=>m.text.trim());
      out.push({title:data.name||'Telegram Export',source:'Telegram',date:'',messages:msgs});
    }
    return out;
  };
  const convToMd=c=>`# ${c.title}\n\n*Source: ${c.source}${c.date?' · '+c.date:''}*\n\n`+c.messages.map(m=>`### ${m.role.toUpperCase()}\n\n${m.text}`).join('\n\n---\n\n');
  const renderThread=()=>{
    const q=$('#acSearch').value.trim().toLowerCase();
    const filtered=convs.filter(c=>!q||c.title.toLowerCase().includes(q)||c.messages.some(m=>m.text.toLowerCase().includes(q)));
    if(activeIdx>=filtered.length)activeIdx=0;
    $('#acExpMd').disabled=!filtered.length;$('#acExpZip').disabled=!filtered.length;
    $('#acStat').textContent=`Showing ${filtered.length} / ${convs.length} conversation(s)`;
    $('#acList').innerHTML=filtered.map((c,i)=>`<button type="button" class="btn btn-sm ${i===activeIdx?'primary':''}" data-aci="${i}" style="text-align:left;justify-content:flex-start;flex-direction:column;align-items:flex-start;gap:2px"><strong style="font-size:13px">${esc(c.title)}</strong><small style="opacity:.75;font-size:11.5px">${esc(c.source)} · ${c.messages.length} msgs${c.date?' · '+c.date:''}</small></button>`).join('');
    $$('[data-aci]').forEach(b=>b.addEventListener('click',()=>{activeIdx=+b.dataset.aci;renderThread();}));
    const cur=filtered[activeIdx];
    if(!cur){$('#acThread').innerHTML='<p style="color:var(--muted)">No matching conversations.</p>';return;}
    const hl=txt=>{
      const safe=esc(txt);
      if(!q)return safe;
      const re=new RegExp('('+q.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+')','gi');
      return safe.replace(re,'<mark>$1</mark>');
    };
    $('#acThread').innerHTML=`<h3 style="margin:0 0 12px">${esc(cur.title)}</h3>`+cur.messages.map(m=>`
      <div style="margin-bottom:12px;padding:10px 12px;border-radius:10px;background:${m.role==='user'?'var(--panel2)':'var(--panel)'};border:1px solid var(--line)">
        <div style="font-size:11.5px;font-weight:700;text-transform:uppercase;color:${m.role==='user'?'var(--accent)':'var(--violet)'};margin-bottom:4px">${esc(m.role)}</div>
        <div style="white-space:pre-wrap;font-size:14px;line-height:1.55">${hl(m.text)}</div>
      </div>`).join('');
  };
  const openFile=async f=>{
    if(!f)return;
    $('#acErr').textContent='';$('#acStat').textContent=`Reading ${f.name}…`;
    try{
      let jsonTxt='';
      if(f.name.toLowerCase().endsWith('.zip')){
        const {entries}=readZip(await f.arrayBuffer());
        const target=entries.find(e=>/(?:conversations|result)\.json$/i.test(e.name))||entries.find(e=>e.name.toLowerCase().endsWith('.json'));
        if(!target)throw new Error('No conversations.json or .json found inside ZIP');
        jsonTxt=new TextDecoder().decode(await target.bytes());
      }else jsonTxt=await f.text();
      convs=parseExportJson(JSON.parse(jsonTxt));
      if(!convs.length)throw new Error('Could not find conversations in this JSON format.');
      activeIdx=0;$('#acLayout').hidden=false;renderThread();
    }catch(e){$('#acErr').textContent=e.message;$('#acStat').textContent='';}
  };
  const d=$('#acDrop'),f=$('#acFile');
  d.addEventListener('click',()=>f.click());
  d.addEventListener('dragover',e=>{e.preventDefault();d.classList.add('over');});
  d.addEventListener('dragleave',()=>d.classList.remove('over'));
  d.addEventListener('drop',e=>{e.preventDefault();d.classList.remove('over');openFile(e.dataTransfer.files[0]);});
  f.addEventListener('change',()=>openFile(f.files[0]));
  $('#acSearch').addEventListener('input',renderThread);
  $('#acSample').addEventListener('click',()=>{
    convs=[
      {title:'Local-First Architecture Notes',source:'ChatGPT',date:'2026-12-10',messages:[
        {role:'user',text:'Why should browser developer tools avoid server uploads?'},
        {role:'assistant',text:'Three key reasons:\n1. Zero data leakage for JWTs, .env files, and contracts.\n2. Instant latency with offline PWA support.\n3. Near-zero backend cost at scale.'}
      ]},
      {title:'Hong Kong Rent Contract Checklist',source:'Claude',date:'2026-12-14',messages:[
        {role:'user',text:'What should I check before signing a HK tenancy agreement?'},
        {role:'assistant',text:'Verify stamp duty split, break clause notice period (usually 1 month after 12 months), management fee / rates inclusion, and add a purpose watermark to any HKID copy.'}
      ]}
    ];
    activeIdx=0;$('#acLayout').hidden=false;renderThread();
  });
  $('#acExpMd').addEventListener('click',()=>{
    const q=$('#acSearch').value.trim().toLowerCase();
    const filtered=convs.filter(c=>!q||c.title.toLowerCase().includes(q)||c.messages.some(m=>m.text.toLowerCase().includes(q)));
    const cur=filtered[activeIdx];if(!cur)return;
    download(cur.title.toLowerCase().replace(/[^a-z0-9]+/g,'-').slice(0,40)+'.md',convToMd(cur),'text/markdown');
  });
  $('#acExpZip').addEventListener('click',async()=>{
    const enc=new TextEncoder();
    const items=convs.map((c,i)=>({name:`${String(i+1).padStart(3,'0')}-${c.title.toLowerCase().replace(/[^a-z0-9]+/g,'-').slice(0,36)||'chat'}.md`,bytes:enc.encode(convToMd(c))}));
    download('ai-chats-markdown.zip',await makeZip(items,{compress:true}),'application/zip');
  });
};

/* ---------- v0.9.0: Email Header Analyzer (pure JS) ---------- */
IMPL['email-header-analyzer']=()=>{
  const SAMPLE_HDR=`Delivered-To: alice@acme.example
Received: by 2002:a05:6000:1234 with SMTP id x12csp998; Mon, 21 Dec 2026 09:05:14 +0800
Received: from mail-out.suspicious-relay.net ([198.51.100.42]) by mx.acme.example with ESMTPS; Mon, 21 Dec 2026 09:05:09 +0800
Authentication-Results: mx.acme.example; spf=fail smtp.mailfrom=bounce@evil-sender.net; dkim=pass header.d=evil-sender.net; dmarc=fail action=quarantine
Return-Path: <bounce@evil-sender.net>
From: "Payroll Dept" <hr@acme-bank.example>
Reply-To: urgent-claim@free-mail-drop.example
Subject: Action Required: Verify Your Payroll Account
Date: Mon, 21 Dec 2026 09:05:01 +0800
Message-ID: <msg-9812@evil-sender.net>`;
  box.innerHTML=`
  <div style="margin-bottom:10px"><span class="badge badge-safe">🔒 100% Local · SPF / DKIM / DMARC · Hop Trace · Redacted Share Report</span></div>
  <div class="btns" style="margin:0 0 8px">
    <button type="button" class="btn btn-sm" id="ehSample">Load sample phishing header</button>
    <button type="button" class="btn btn-sm" id="ehClear">Clear</button>
    <button type="button" class="btn primary btn-sm" id="ehCopySafe">📋 Copy PII-Redacted Report</button>
  </div>
  <label class="lbl">Paste Raw Email Headers (Gmail → “Show original” / Outlook → “View message details”)</label>
  <textarea id="ehIn" style="min-height:140px" spellcheck="false" placeholder="Paste raw RFC-5322 email headers here…">${esc(SAMPLE_HDR)}</textarea>
  <div id="ehOut" style="margin-top:12px"></div>`;

  let safeReport='';
  const badge=v=>{
    const cls=v==='pass'||v==='bestguesspass'?'badge-safe':v==='fail'||v==='softfail'?'badge-warn':'';
    return `<span class="badge ${cls}">${esc(v.toUpperCase())}</span>`;
  };
  const run=()=>{
    const raw=$('#ehIn').value.trim();
    if(!raw){$('#ehOut').innerHTML='';safeReport='';return;}
    const r=window.wand.text.parseEmailHeaders(raw);
    const safeRaw=window.wand.text.redactPii(raw,{keys:false,cards:false,ids:false}).text;
    safeReport=`Email Header Analysis (Redacted)\nSPF: ${r.auth.spf.toUpperCase()} | DKIM: ${r.auth.dkim.toUpperCase()} | DMARC: ${r.auth.dmarc.toUpperCase()}\nWarnings:\n${r.warnings.length?r.warnings.map(w=>'- '+w).join('\n'):'- None'}\n\nRedacted Headers:\n${safeRaw}`;
    $('#ehOut').innerHTML=`
      <div class="row" style="margin-bottom:10px">
        <div class="tool-box" style="padding:10px 12px"><div class="lbl">SPF</div>${badge(r.auth.spf)}</div>
        <div class="tool-box" style="padding:10px 12px"><div class="lbl">DKIM</div>${badge(r.auth.dkim)}</div>
        <div class="tool-box" style="padding:10px 12px"><div class="lbl">DMARC</div>${badge(r.auth.dmarc)}</div>
        <div class="tool-box" style="padding:10px 12px"><div class="lbl">Hops</div><strong>${r.hops.length}</strong></div>
      </div>
      ${r.warnings.length?`<div class="trust-banner"><strong>⚠ Security &amp; Spoofing Indicators (${r.warnings.length})</strong><ul style="margin:6px 0 0;padding-left:18px">${r.warnings.map(w=>`<li>${esc(w)}</li>`).join('')}</ul></div>`:'<p style="color:var(--green);font-weight:700">✓ No spoofing or auth failures detected.</p>'}
      <table class="kv" style="margin:10px 0">
        <tr><td>Subject</td><td>${esc(r.subject||'—')}</td></tr>
        <tr><td>From</td><td>${esc(r.from||'—')}</td></tr>
        <tr><td>Return-Path</td><td>${esc(r.returnPath||'—')}</td></tr>
        <tr><td>Reply-To</td><td>${esc(r.replyTo||'—')}</td></tr>
        <tr><td>DKIM Domain</td><td>${esc(r.dkimDomain||'—')}</td></tr>
      </table>
      ${r.hops.length?`<h3 style="margin:12px 0 6px;font-size:15px">Hop-by-Hop Routing (Origin → Inbox)</h3><div style="overflow-x:auto"><table class="stmt-tbl"><thead><tr><th>#</th><th>From</th><th>By</th><th>IP</th><th>Delay</th><th>Timestamp</th></tr></thead><tbody>${r.hops.map(h=>`<tr><td>${h.hop}</td><td>${esc(h.from)}</td><td>${esc(h.by)}</td><td><code>${esc(h.ip||'—')}</code></td><td>${h.delaySec===null?'—':h.delaySec+'s'}</td><td>${esc(h.date||'—')}</td></tr>`).join('')}</tbody></table></div>`:''}`;
  };
  $('#ehIn').addEventListener('input',run);
  $('#ehSample').addEventListener('click',()=>{$('#ehIn').value=SAMPLE_HDR;run();});
  $('#ehClear').addEventListener('click',()=>{$('#ehIn').value='';run();});
  $('#ehCopySafe').addEventListener('click',()=>copyText(safeReport));
  run();
};

/* ---------- v0.9.0: .env Converter & Auditor (pure JS) ---------- */
IMPL['env-auditor']=()=>{
  const SAMPLE_ENV=`# App Config
NODE_ENV=production
PORT=3000
DEBUG=true
APP_URL=https://api.wandtools.com
OPENAI_API_KEY=sk-proj-1234567890abcdefghijklmnop
DB_PASSWORD=admin123
REDIS_URL=redis://localhost:6379
GREETING=Hello World Without Quotes`;
  let outTab='example',lastOut={};
  box.innerHTML=`
  <div style="margin-bottom:10px"><span class="badge badge-safe">🔒 100% Local · Your .env secrets never touch a server</span></div>
  <div class="btns" style="margin:0 0 8px">
    <button type="button" class="btn btn-sm" id="evSample">Load sample .env</button>
    <button type="button" class="btn btn-sm" id="evClear">Clear</button>
  </div>
  <div class="row" style="align-items:start">
    <div>
      <label class="lbl">Input .env</label>
      <textarea id="evIn" class="code-editor" style="min-height:220px" spellcheck="false">${esc(SAMPLE_ENV)}</textarea>
    </div>
    <div>
      <div class="tab-row" style="margin-bottom:8px">
        <button type="button" class="btn btn-sm primary" data-evtab="example">.env.example</button>
        <button type="button" class="btn btn-sm" data-evtab="compose">Compose</button>
        <button type="button" class="btn btn-sm" data-evtab="k8sSecret">K8s Secret</button>
        <button type="button" class="btn btn-sm" data-evtab="ghActions">GH Actions</button>
        <button type="button" class="btn btn-sm" data-evtab="json">JSON</button>
      </div>
      <textarea id="evOut" class="code-editor" style="min-height:185px" readonly></textarea>
      <div class="btns" style="margin-top:8px">
        <button type="button" class="btn primary btn-sm" id="evCopy">Copy Output</button>
        <button type="button" class="btn btn-sm" id="evDl">⬇ Download</button>
      </div>
    </div>
  </div>
  <div id="evAudit" style="margin-top:12px"></div>`;

  const paintOut=()=>{$('#evOut').value=lastOut[outTab]||'';};
  const run=()=>{
    const r=window.wand.text.auditEnv($('#evIn').value);
    lastOut=r.outputs;paintOut();
    const high=r.findings.filter(f=>f.sev==='high').length;
    const warn=r.findings.filter(f=>f.sev==='warn').length;
    $('#evAudit').innerHTML=`
      <div class="demo-head" style="margin-bottom:6px">
        <strong>Security &amp; Hygiene Audit (${r.entries.length} keys)</strong>
        <div style="display:flex;gap:6px">
          ${high?`<span class="badge badge-warn">🚨 ${high} High Risk</span>`:'<span class="badge badge-safe">✓ 0 Live Keys</span>'}
          ${warn?`<span class="badge">${warn} Warning(s)</span>`:''}
        </div>
      </div>
      ${r.findings.length?`<div class="zip-list">${r.findings.map(f=>`<div class="zip-row"><span><strong>Line ${f.line}</strong> · ${esc(f.msg)}</span><span class="badge ${f.sev==='high'?'badge-warn':''}">${f.sev.toUpperCase()}</span></div>`).join('')}</div>`:'<p style="color:var(--green);font-size:13.5px">✓ Clean .env — no obvious leaks or syntax warnings.</p>'}`;
  };
  $$('[data-evtab]').forEach(b=>b.addEventListener('click',()=>{
    outTab=b.dataset.evtab;$$('[data-evtab]').forEach(x=>x.classList.toggle('primary',x===b));paintOut();
  }));
  $('#evIn').addEventListener('input',run);
  $('#evSample').addEventListener('click',()=>{$('#evIn').value=SAMPLE_ENV;run();});
  $('#evClear').addEventListener('click',()=>{$('#evIn').value='';run();});
  $('#evCopy').addEventListener('click',()=>copyText($('#evOut').value));
  $('#evDl').addEventListener('click',()=>{
    const names={example:'.env.example',compose:'docker-compose.env.yml',k8sSecret:'k8s-secret.yaml',ghActions:'github-actions-env.yml',json:'env.json'};
    download(names[outTab]||'output.txt',$('#evOut').value);
  });
  run();
};

/* ---------- v0.9.0: URL Cleaner & Tracking Stripper (pure JS) ---------- */
IMPL['url-cleaner']=()=>{
  const SAMPLE_URLS=`https://www.google.com/url?q=https%3A%2F%2Fwandtools.com%2Ftools%2Fpii-redactor%2F%3Futm_source%3Dnewsletter%26utm_medium%3Demail%26fbclid%3DIwAR3abc123&sa=D
https://www.amazon.com/dp/B09V3KXJPB/ref=sr_1_3?qid=1700000000&sr=8-3&keywords=usb+c+cable&tag=aff-20
https://youtu.be/dQw4w9WgXcQ?si=98xYz1234567890&feature=shared
https://l.facebook.com/l.php?u=https%3A%2F%2Fexample.com%2Farticle%3Fgclid%3DCj0KCQiA123%26mc_cid%3D9988`;
  box.innerHTML=`
  <div style="margin-bottom:10px"><span class="badge badge-safe">🔒 100% Local · Strips utm_*, fbclid, gclid, igshid, si &amp; unwraps redirects</span></div>
  <div class="btns" style="margin:0 0 8px">
    <button type="button" class="btn btn-sm" id="ucSample">Load sample tracked URLs</button>
    <button type="button" class="btn btn-sm" id="ucClear">Clear</button>
  </div>
  <div class="row">
    <div><label class="lbl">Dirty URLs (one per line)</label><textarea id="ucIn" style="min-height:170px" spellcheck="false">${esc(SAMPLE_URLS)}</textarea></div>
    <div><label class="lbl">Cleaned URLs</label><textarea id="ucOut" style="min-height:170px" readonly spellcheck="false"></textarea></div>
  </div>
  <div class="demo-head" style="margin:10px 0">
    <div id="ucStats" style="display:flex;gap:6px;flex-wrap:wrap"></div>
    <div class="btns" style="margin:0"><button type="button" class="btn primary btn-sm" id="ucCopy">Copy Cleaned URLs</button></div>
  </div>
  <p style="color:var(--muted);font-size:13px">Also sanitizing logs or emails before sharing? Try <a href="/tools/pii-redactor/">Secret &amp; PII Redactor →</a></p>`;

  const run=()=>{
    const r=window.wand.text.cleanUrls($('#ucIn').value);
    $('#ucOut').value=r.text;
    $('#ucStats').innerHTML=`<span class="badge badge-safe">${r.items.length} URL(s)</span><span class="badge badge-sandbox">${r.totalRemoved} tracking param(s) stripped</span><span class="badge">${r.totalUnwrapped} redirect(s) unwrapped</span>`;
  };
  $('#ucIn').addEventListener('input',run);
  $('#ucSample').addEventListener('click',()=>{$('#ucIn').value=SAMPLE_URLS;run();});
  $('#ucClear').addEventListener('click',()=>{$('#ucIn').value='';run();});
  $('#ucCopy').addEventListener('click',()=>copyText($('#ucOut').value));
  run();
};

/* ---------- v0.9.0: Audio Converter (WAV / FLAC / M4A / OGG / MP3 via FFmpeg WASM) ---------- */
IMPL['audio-converter']=()=>{
  let srcFile=null,outUrl=null;
  box.innerHTML=`
  <div style="margin-bottom:10px"><span class="badge badge-safe">🔒 Local FFmpeg.wasm · Explicit Bitrate &amp; Sample Rate · Zero silent downgrade</span></div>
  <div class="drop" id="auDrop">Drop WAV, FLAC, M4A, OGG, WebM, or MP3 audio file<br><small>Convert locally with exact bitrate control (128–320 kbps) or lossless WAV / FLAC</small></div>
  <input type="file" id="auFile" accept="audio/*,video/*,.wav,.flac,.m4a,.mp3,.ogg,.webm,.aac" hidden>
  <div class="btns" style="margin:10px 0">
    <button type="button" class="btn btn-sm" id="auSample">🎹 Generate 3s Sample WAV</button>
    <span id="auMeta" style="color:var(--muted);font-size:13px;align-self:center"></span>
  </div>
  <div class="row" style="margin-top:8px">
    <div><label class="lbl">Target Format</label><select id="auFmt">
      <option value="mp3" selected>MP3 (libmp3lame)</option>
      <option value="wav">WAV (Lossless 16-bit PCM)</option>
      <option value="flac">FLAC (Lossless Compressed)</option>
      <option value="m4a">M4A (AAC)</option>
      <option value="ogg">OGG (Vorbis)</option>
    </select></div>
    <div class="narrow" id="auBrWrap"><label class="lbl">Bitrate</label><select id="auBr"><option value="128k">128 kbps</option><option value="192k">192 kbps</option><option value="256k">256 kbps</option><option value="320k" selected>320 kbps (Max)</option></select></div>
    <div class="narrow"><label class="lbl">Sample Rate</label><select id="auSr"><option value="keep" selected>Keep Original</option><option value="44100">44.1 kHz</option><option value="48000">48 kHz</option></select></div>
  </div>
  <div class="btns" style="margin:12px 0">
    <button type="button" class="btn primary" id="auRun" disabled>🎵 Convert Audio</button>
  </div>
  <div class="prog-track" id="auProgWrap" hidden><div class="prog-fill" id="auProg"></div></div>
  <p id="auStatus" style="color:var(--muted);font-size:13.5px;margin:4px 0"></p>
  <p class="err" id="auErr"></p>
  <div id="auOut" class="tool-box" style="margin-top:12px;padding:14px" hidden></div>`;

  const setFile=f=>{
    if(!f)return;
    srcFile=f;$('#auRun').disabled=false;$('#auErr').textContent='';$('#auOut').hidden=true;
    $('#auMeta').textContent=`Selected: ${f.name} (${fmtSize(f.size)})`;
  };
  const d=$('#auDrop'),f=$('#auFile');
  d.addEventListener('click',()=>f.click());
  d.addEventListener('dragover',e=>{e.preventDefault();d.classList.add('over');});
  d.addEventListener('dragleave',()=>d.classList.remove('over'));
  d.addEventListener('drop',e=>{e.preventDefault();d.classList.remove('over');setFile(e.dataTransfer.files[0]);});
  f.addEventListener('change',()=>setFile(f.files[0]));
  $('#auFmt').addEventListener('change',()=>{$('#auBrWrap').hidden=['wav','flac'].includes($('#auFmt').value);});
  $('#auSample').addEventListener('click',()=>{
    const sr=44100,len=sr*3,ch=new Float32Array(len);
    for(let i=0;i<len;i++){const t=i/sr;ch[i]=0.3*Math.sin(2*Math.PI*(t<1.5?440:554.37)*t)*Math.exp(-((t%1.5)*1.2));}
    const wav=encodePcmWav([ch],sr);
    setFile(new File([wav],'sample-tone-3s.wav',{type:'audio/wav'}));
  });
  $('#auRun').addEventListener('click',async()=>{
    if(!srcFile)return;
    $('#auErr').textContent='';$('#auOut').hidden=true;$('#auRun').disabled=true;$('#auProgWrap').hidden=false;$('#auProg').style.width='6%';
    try{
      const fmt=$('#auFmt').value,br=$('#auBr').value,sr=$('#auSr').value;
      const inExt=(srcFile.name.split('.').pop()||'wav').replace(/[^a-z0-9]/gi,'')||'wav';
      const args=['-i','in.'+inExt,'-vn'];
      if(sr!=='keep')args.push('-ar',sr);
      if(fmt==='mp3')args.push('-acodec','libmp3lame','-b:a',br);
      else if(fmt==='wav')args.push('-acodec','pcm_s16le');
      else if(fmt==='flac')args.push('-acodec','flac');
      else if(fmt==='m4a')args.push('-acodec','aac','-b:a',br);
      else args.push('-acodec','libvorbis','-b:a',br);
      args.push('-y','out.'+fmt);
      const res=await ffmpegRunJob({
        inName:'in.'+inExt,outName:'out.'+fmt,data:await srcFile.arrayBuffer(),args,
        onStatus:m=>{$('#auStatus').textContent=m;},
        onProgress:p=>{$('#auProg').style.width=p+'%';}
      });
      $('#auProg').style.width='100%';
      const mimeMap={mp3:'audio/mpeg',wav:'audio/wav',flac:'audio/flac',m4a:'audio/mp4',ogg:'audio/ogg'};
      const blob=new Blob([res.buffer],{type:mimeMap[fmt]||'application/octet-stream'});
      if(outUrl)URL.revokeObjectURL(outUrl);outUrl=URL.createObjectURL(blob);
      const dlName=srcFile.name.replace(/\.[^.]+$/,'')+'.'+fmt;
      $('#auStatus').textContent=`✓ Converted ${fmtSize(srcFile.size)} → ${fmtSize(blob.size)} in ${(res.convMs/1000).toFixed(2)}s`;
      $('#auOut').hidden=false;
      $('#auOut').innerHTML=`<div class="demo-head" style="margin-bottom:8px"><strong>${esc(dlName)}</strong><span class="badge badge-safe">${fmtSize(blob.size)} · ${(res.convMs/1000).toFixed(2)}s</span></div><audio controls src="${outUrl}" style="width:100%;margin:4px 0 10px"></audio><button type="button" class="btn primary" id="auDl">⬇ Download ${esc(dlName)}</button>`;
      $('#auDl').addEventListener('click',()=>download(dlName,blob,blob.type));
    }catch(e){$('#auErr').textContent=e.message;$('#auStatus').textContent='';}
    finally{$('#auRun').disabled=!srcFile;}
  });
};

/* ---------- v0.9.0: Video Compressor (Target MB: Discord / Email / WhatsApp) ---------- */
IMPL['video-compressor']=()=>{
  let srcFile=null,srcDur=0,outUrl=null;
  const HARD_LIMIT=350*1024*1024;
  box.innerHTML=`
  <div style="margin-bottom:10px"><span class="badge badge-safe">🔒 Local FFmpeg.wasm · Discord 20MB / Email 25MB / WhatsApp 16MB · Zero watermark</span></div>
  <div class="drop" id="vcDrop">Drop an MP4, MOV, WebM, or MKV video here<br><small>Auto-calculates exact video bitrate to fit your target MB limit locally</small></div>
  <input type="file" id="vcFile" accept="video/*,.mp4,.mov,.webm,.mkv" hidden>
  <div class="btns" style="margin:10px 0">
    <button type="button" class="btn btn-sm" id="vcSample">🎬 Generate 2s Test Video</button>
    <span id="vcMeta" style="color:var(--muted);font-size:13px;align-self:center"></span>
  </div>
  <div class="pill-row" style="margin-bottom:8px">
    <button type="button" class="btn btn-sm" data-vmb="8">Discord Nitro-Free (8 MB)</button>
    <button type="button" class="btn btn-sm" data-vmb="16">WhatsApp (16 MB)</button>
    <button type="button" class="btn btn-sm primary" data-vmb="20">Discord (20 MB)</button>
    <button type="button" class="btn btn-sm" data-vmb="25">Email / Gmail (25 MB)</button>
  </div>
  <div class="row" style="margin-top:6px">
    <div class="narrow"><label class="lbl">Target Size (MB)</label><input type="number" id="vcTargetMb" value="20" min="0.1" max="500" step="0.5"></div>
    <div class="narrow"><label class="lbl">Max Resolution</label><select id="vcRes"><option value="keep">Keep Original</option><option value="720" selected>720p (Recommended)</option><option value="480">480p (Compact)</option></select></div>
    <div class="narrow"><label class="lbl">Audio Bitrate</label><select id="vcAbr"><option value="96">96 kbps</option><option value="128" selected>128 kbps</option><option value="64">64 kbps (Voice)</option></select></div>
  </div>
  <div class="btns" style="margin:12px 0">
    <button type="button" class="btn primary" id="vcRun" disabled>🗜 Compress Video to Target MB</button>
  </div>
  <div class="prog-track" id="vcProgWrap" hidden><div class="prog-fill" id="vcProg"></div></div>
  <p id="vcStatus" style="color:var(--muted);font-size:13.5px;margin:4px 0"></p>
  <p class="err" id="vcErr"></p>
  <div id="vcOut" class="tool-box" style="margin-top:12px;padding:14px" hidden></div>`;

  const setFile=async f=>{
    if(!f)return;
    $('#vcErr').textContent='';$('#vcOut').hidden=true;
    if(f.size>HARD_LIMIT){srcFile=null;$('#vcRun').disabled=true;$('#vcErr').textContent=`File too large (${fmtSize(f.size)} > 350 MB browser WASM limit).`;return;}
    srcFile=f;$('#vcRun').disabled=false;
    // Probe duration natively via <video>
    const u=URL.createObjectURL(f);
    const v=document.createElement('video');v.preload='metadata';
    srcDur=await new Promise(res=>{
      v.onloadedmetadata=()=>{const d=Number.isFinite(v.duration)&&v.duration>0?v.duration:10;URL.revokeObjectURL(u);res(d);};
      v.onerror=()=>{URL.revokeObjectURL(u);res(10);};
      v.src=u;
    });
    $('#vcMeta').textContent=`Selected: ${f.name} (${fmtSize(f.size)}, ~${srcDur.toFixed(1)}s)`;
  };
  $$('[data-vmb]').forEach(b=>b.addEventListener('click',()=>{
    $$('[data-vmb]').forEach(x=>x.classList.toggle('primary',x===b));
    $('#vcTargetMb').value=b.dataset.vmb;
  }));
  const d=$('#vcDrop'),f=$('#vcFile');
  d.addEventListener('click',()=>f.click());
  d.addEventListener('dragover',e=>{e.preventDefault();d.classList.add('over');});
  d.addEventListener('dragleave',()=>d.classList.remove('over'));
  d.addEventListener('drop',e=>{e.preventDefault();d.classList.remove('over');setFile(e.dataTransfer.files[0]);});
  f.addEventListener('change',()=>setFile(f.files[0]));
  $('#vcSample').addEventListener('click',async()=>{
    $('#vcStatus').textContent='Generating 2s test video…';
    try{const fl=await generateSampleWebmVideo();await setFile(fl);$('#vcTargetMb').value='0.2';$('#vcStatus').textContent='✓ Test video ready. Click “Compress Video”.';}
    catch(e){$('#vcErr').textContent=e.message;}
  });
  $('#vcRun').addEventListener('click',async()=>{
    if(!srcFile)return;
    $('#vcErr').textContent='';$('#vcOut').hidden=true;$('#vcRun').disabled=true;$('#vcProgWrap').hidden=false;$('#vcProg').style.width='6%';
    try{
      const targetMb=Math.max(0.1,Number($('#vcTargetMb').value)||20);
      const abr=Number($('#vcAbr').value)||128;
      const dur=Math.max(1,srcDur||10);
      // 92% budget for container overhead
      const totalKbps=(targetMb*1024*8*0.92)/dur;
      const vKbps=Math.max(120,Math.min(8000,Math.round(totalKbps-abr)));
      const inExt=(srcFile.name.split('.').pop()||'mp4').replace(/[^a-z0-9]/gi,'')||'mp4';
      const args=['-i','in.'+inExt];
      const resOpt=$('#vcRes').value;
      if(resOpt!=='keep')args.push('-vf',`scale='min(${resOpt==='720'?1280:854},iw)':-2`);
      args.push('-c:v','libx264','-preset','ultrafast','-b:v',`${vKbps}k`,'-maxrate',`${Math.round(vKbps*1.25)}k`,'-bufsize',`${Math.round(vKbps*2)}k`,'-pix_fmt','yuv420p','-c:a','aac','-b:a',`${abr}k`,'-movflags','+faststart','-y','out.mp4');
      const res=await ffmpegRunJob({
        inName:'in.'+inExt,outName:'out.mp4',data:await srcFile.arrayBuffer(),args,
        onStatus:m=>{$('#vcStatus').textContent=m;},
        onProgress:p=>{$('#vcProg').style.width=p+'%';}
      });
      $('#vcProg').style.width='100%';
      const blob=new Blob([res.buffer],{type:'video/mp4'});
      if(outUrl)URL.revokeObjectURL(outUrl);outUrl=URL.createObjectURL(blob);
      const dlName=srcFile.name.replace(/\.[^.]+$/,'')+`-compressed.mp4`;
      const met=blob.size<=targetMb*1024*1024;
      $('#vcStatus').textContent=`✓ Done in ${(res.convMs/1000).toFixed(2)}s: ${fmtSize(srcFile.size)} → ${fmtSize(blob.size)} (target ${targetMb} MB, ${vKbps}k video)`;
      $('#vcOut').hidden=false;
      $('#vcOut').innerHTML=`<div class="demo-head" style="margin-bottom:8px"><strong>${esc(dlName)}</strong><span class="badge ${met?'badge-safe':'badge-warn'}">${fmtSize(blob.size)} ${met?'✓ Under target':'(closest fit)'}</span></div><video controls src="${outUrl}" style="width:100%;max-height:320px;border-radius:10px;background:#000"></video><div class="btns" style="margin-top:10px"><button type="button" class="btn primary" id="vcDl">⬇ Download ${esc(dlName)}</button></div>`;
      $('#vcDl').addEventListener('click',()=>download(dlName,blob,'video/mp4'));
    }catch(e){$('#vcErr').textContent=e.message;$('#vcStatus').textContent='';}
    finally{$('#vcRun').disabled=!srcFile;}
  });
};

/* ---------- v0.9.0: Video Frame Extractor (100% Native HTML5 Video + Canvas, Zero WASM) ---------- */
IMPL['video-frame-extractor']=()=>{
  let vidUrl=null,frames=[],vidName='video';
  box.innerHTML=`
  <div style="margin-bottom:10px"><span class="badge badge-safe">🔒 100% Native Video + Canvas · Zero WASM download · Full native resolution</span></div>
  <div class="drop" id="vfDrop">Drop an MP4, WebM, or MOV video here, or click to choose<br><small>Scrub frame-by-frame or auto-extract frames every N seconds at full resolution</small></div>
  <input type="file" id="vfFile" accept="video/*" hidden>
  <div class="btns" style="margin:10px 0">
    <button type="button" class="btn btn-sm" id="vfSample">🎬 Generate 2s Test Video</button>
  </div>
  <div id="vfStage" hidden>
    <video id="vfVid" controls playsinline style="width:100%;max-height:340px;border-radius:12px;background:#000"></video>
    <div class="btns" style="margin:10px 0">
      <button type="button" class="btn btn-sm" data-vfstep="-1">-1s</button>
      <button type="button" class="btn btn-sm" data-vfstep="-0.04">-1 frame</button>
      <button type="button" class="btn btn-sm" data-vfstep="0.04">+1 frame</button>
      <button type="button" class="btn btn-sm" data-vfstep="1">+1s</button>
      <button type="button" class="btn primary btn-sm" id="vfSnap">📸 Capture Current Frame</button>
    </div>
    <div class="row" style="margin-top:6px;align-items:end">
      <div class="narrow"><label class="lbl">Format</label><select id="vfFmt"><option value="image/png">PNG (Lossless)</option><option value="image/jpeg">JPEG</option><option value="image/webp">WebP</option></select></div>
      <div class="narrow"><label class="lbl">Auto-Extract Count</label><input type="number" id="vfCount" value="4" min="2" max="40"></div>
      <div class="btns" style="margin:0">
        <button type="button" class="btn btn-sm" id="vfAuto">⚡ Extract Evenly Spaced Frames</button>
        <button type="button" class="btn primary btn-sm" id="vfZip" disabled>📦 Download All (.zip)</button>
      </div>
    </div>
  </div>
  <p id="vfStatus" style="color:var(--muted);font-size:13.5px;margin:6px 0"></p>
  <div class="thumb-grid" id="vfGallery"></div>`;

  const vid=$('#vfVid');
  const captureNow=async()=>{
    if(!vid.videoWidth)return;
    const fmt=$('#vfFmt').value,ext=fmt==='image/jpeg'?'jpg':fmt==='image/webp'?'webp':'png';
    const cv=document.createElement('canvas');cv.width=vid.videoWidth;cv.height=vid.videoHeight;
    cv.getContext('2d').drawImage(vid,0,0,cv.width,cv.height);
    const blob=await new Promise(r=>cv.toBlob(r,fmt,0.94));
    const url=URL.createObjectURL(blob);
    const ts=vid.currentTime.toFixed(2).replace('.','_')+'s';
    const name=`${vidName}-${ts}.${ext}`;
    const idx=frames.push({name,blob,url,w:cv.width,h:cv.height,t:vid.currentTime})-1;
    const card=document.createElement('div');card.className='thumb-card';
    card.innerHTML=`<img src="${url}" alt="${esc(name)}"><div class="thumb-meta"><strong>${vid.currentTime.toFixed(2)}s</strong><small>${cv.width}×${cv.height} · ${fmtSize(blob.size)}</small></div><button type="button" class="btn btn-sm" data-vfdl="${idx}">⬇ Download</button>`;
    card.querySelector('[data-vfdl]').addEventListener('click',()=>download(name,blob,fmt));
    $('#vfGallery').appendChild(card);
    $('#vfZip').disabled=false;
    $('#vfStatus').textContent=`✓ Captured ${frames.length} frame(s) (${cv.width}×${cv.height}px)`;
  };
  const loadVid=f=>{
    if(!f)return;
    if(vidUrl)URL.revokeObjectURL(vidUrl);
    frames.forEach(x=>URL.revokeObjectURL(x.url));frames=[];$('#vfGallery').innerHTML='';$('#vfZip').disabled=true;
    vidUrl=URL.createObjectURL(f);vidName=f.name.replace(/\.[^.]+$/,'');
    vid.src=vidUrl;$('#vfStage').hidden=false;
    vid.onloadedmetadata=()=>{$('#vfStatus').textContent=`Loaded ${f.name} (${vid.videoWidth}×${vid.videoHeight}px${Number.isFinite(vid.duration)?`, ${vid.duration.toFixed(2)}s`:''})`;};
  };
  const d=$('#vfDrop'),f=$('#vfFile');
  d.addEventListener('click',()=>f.click());
  d.addEventListener('dragover',e=>{e.preventDefault();d.classList.add('over');});
  d.addEventListener('dragleave',()=>d.classList.remove('over'));
  d.addEventListener('drop',e=>{e.preventDefault();d.classList.remove('over');loadVid(e.dataTransfer.files[0]);});
  f.addEventListener('change',()=>loadVid(f.files[0]));
  $('#vfSample').addEventListener('click',async()=>{
    $('#vfStatus').textContent='Generating 2s test video…';
    loadVid(await generateSampleWebmVideo());
  });
  $$('[data-vfstep]').forEach(b=>b.addEventListener('click',()=>{
    vid.pause();vid.currentTime=Math.max(0,Math.min(Number.isFinite(vid.duration)?vid.duration:999,vid.currentTime+Number(b.dataset.vfstep)));
  }));
  $('#vfSnap').addEventListener('click',captureNow);
  $('#vfAuto').addEventListener('click',async()=>{
    const n=Math.max(2,Math.min(40,Number($('#vfCount').value)||4));
    const dur=Number.isFinite(vid.duration)&&vid.duration>0?vid.duration:2;
    vid.pause();
    for(let i=0;i<n;i++){
      const target=(dur*i)/Math.max(1,n-1)*0.96;
      await new Promise(res=>{
        const done=()=>{vid.removeEventListener('seeked',done);res();};
        vid.addEventListener('seeked',done);
        vid.currentTime=target;
        setTimeout(done,500);
      });
      await captureNow();
    }
  });
  $('#vfZip').addEventListener('click',async()=>{if(frames.length)download(`${vidName}-frames.zip`,await makeZip(frames.map(x=>({name:x.name,blob:x.blob}))));});
};

/* ---------- v0.9.0: Subtitle Converter (SRT / VTT / ASS + Shift + FPS Drift) ---------- */
IMPL['subtitle-converter']=()=>{
  const SAMPLE_SRT=`1
00:00:01,000 --> 00:00:04,200
<i>Welcome to WandTools.</i>
Everything runs locally in your browser.

2
00:00:05,000 --> 00:00:08,500
Shift timestamps or fix 23.976 ↔ 25 fps drift instantly.`;
  box.innerHTML=`
  <div style="margin-bottom:10px"><span class="badge badge-safe">🔒 100% Pure JS · SRT ⇄ WebVTT ⇄ ASS ⇄ Plain Text · Time Shift &amp; FPS Sync</span></div>
  <div class="btns" style="margin:0 0 8px">
    <label class="btn btn-sm" style="cursor:pointer">📂 Load .srt / .vtt / .ass<input type="file" id="sbFile" accept=".srt,.vtt,.ass,.ssa,.txt" hidden></label>
    <button type="button" class="btn btn-sm" id="sbSample">Load sample SRT</button>
    <button type="button" class="btn btn-sm" id="sbClear">Clear</button>
  </div>
  <div class="row" style="margin:8px 0">
    <div class="narrow"><label class="lbl">Target Format</label><select id="sbTarget"><option value="vtt" selected>WebVTT (.vtt)</option><option value="srt">SubRip (.srt)</option><option value="ass">ASS / SSA (.ass)</option><option value="txt">Plain Transcript (.txt)</option></select></div>
    <div class="narrow"><label class="lbl">Time Shift (ms)</label><input type="number" id="sbShift" value="0" step="100" placeholder="e.g. +1500 or -500"></div>
    <div><label class="lbl">FPS Drift Correction</label><select id="sbFps">
      <option value="0,0" selected>None (Keep original timing)</option>
      <option value="23.976,25">23.976 → 25.000 fps (NTSC to PAL)</option>
      <option value="25,23.976">25.000 → 23.976 fps (PAL to NTSC)</option>
      <option value="24,25">24.000 → 25.000 fps</option>
      <option value="29.97,23.976">29.97 → 23.976 fps</option>
    </select></div>
    <label style="display:flex;gap:7px;align-items:center;cursor:pointer"><input type="checkbox" id="sbStrip"> Strip HTML / ASS tags</label>
  </div>
  <div class="row">
    <div><label class="lbl">Input Subtitles</label><textarea id="sbIn" style="min-height:190px" spellcheck="false">${esc(SAMPLE_SRT)}</textarea></div>
    <div><label class="lbl">Converted Output</label><textarea id="sbOut" style="min-height:190px" readonly spellcheck="false"></textarea></div>
  </div>
  <div class="demo-head" style="margin-top:10px">
    <span id="sbStat" style="color:var(--muted);font-size:13.5px"></span>
    <div class="btns" style="margin:0">
      <button type="button" class="btn primary btn-sm" id="sbCopy">Copy Output</button>
      <button type="button" class="btn btn-sm" id="sbDl">⬇ Download</button>
    </div>
  </div>`;

  let srcName='subtitles';
  const run=()=>{
    const [f1,f2]=$('#sbFps').value.split(',').map(Number);
    const r=window.wand.text.convertSubtitles($('#sbIn').value,{
      target:$('#sbTarget').value,shiftMs:Number($('#sbShift').value)||0,
      fromFps:f1,toFps:f2,stripTags:$('#sbStrip').checked
    });
    $('#sbOut').value=r.output;
    $('#sbStat').textContent=r.count?`Detected ${r.detected.toUpperCase()} → ${$('#sbTarget').value.toUpperCase()} (${r.count} cue(s))`:'Paste or load a subtitle file.';
  };
  ['sbIn','sbTarget','sbShift','sbFps','sbStrip'].forEach(id=>$('#'+id).addEventListener('input',run));
  $('#sbFile').addEventListener('change',async e=>{const fl=e.target.files[0];if(!fl)return;srcName=fl.name.replace(/\.[^.]+$/,'');$('#sbIn').value=await fl.text();run();});
  $('#sbSample').addEventListener('click',()=>{$('#sbIn').value=SAMPLE_SRT;run();});
  $('#sbClear').addEventListener('click',()=>{$('#sbIn').value='';run();});
  $('#sbCopy').addEventListener('click',()=>copyText($('#sbOut').value));
  $('#sbDl').addEventListener('click',()=>download(`${srcName}.${$('#sbTarget').value}`,$('#sbOut').value));
  run();
};

/* ---------- v0.9.0: Long Screenshot Stitcher + 9-Grid Social Splitter (Canvas) ---------- */
IMPL['image-stitcher-grid']=()=>{
  let tab='stitch',stitchImgs=[],gridImg=null,gridTiles=[];
  box.innerHTML=`
  <div class="tab-row">
    <button type="button" class="btn primary btn-sm" data-sgtab="stitch">📜 Long Screenshot Stitcher</button>
    <button type="button" class="btn btn-sm" data-sgtab="grid">⊞ 9-Grid Splitter (九宮格切圖)</button>
  </div>
  <div id="sgStitchPane">
    <div class="drop" id="sgDrop">Drop multiple screenshots here to stitch together<br><small>Vertical or Horizontal stitching with optional overlap trim &amp; gap</small></div>
    <input type="file" id="sgFiles" accept="image/*" multiple hidden>
    <div class="btns" style="margin:10px 0">
      <button type="button" class="btn btn-sm" id="sgSample">Load 3 sample chat screenshots</button>
      <button type="button" class="btn btn-sm" id="sgClear">Clear</button>
    </div>
    <div class="row" style="margin:8px 0">
      <div class="narrow"><label class="lbl">Direction</label><select id="sgDir"><option value="v" selected>Vertical (Top → Bottom)</option><option value="h">Horizontal (Left → Right)</option></select></div>
      <div class="narrow"><label class="lbl">Gap (px)</label><input type="number" id="sgGap" value="0" min="0" max="60"></div>
      <div class="narrow"><label class="lbl">Top Overlap Crop (px)</label><input type="number" id="sgOverlap" value="0" min="0" max="300"></div>
    </div>
    <div id="sgPrevWrap" hidden style="text-align:center;margin:10px 0">
      <canvas id="sgCv" style="max-width:100%;max-height:420px;border-radius:10px;border:1px solid var(--line)"></canvas>
      <div class="btns" style="justify-content:center;margin-top:10px">
        <button type="button" class="btn primary" id="sgDlPng">⬇ Download Stitched PNG</button>
        <button type="button" class="btn" id="sgDlJpg">⬇ Download JPG</button>
      </div>
    </div>
  </div>
  <div id="sgGridPane" hidden>
    <div class="drop" id="grDrop">Drop a photo to split into a 3×3 (九宮格), 3×2, or 2×2 grid<br><small>Auto-centers and exports crisp numbered tiles as a ZIP</small></div>
    <input type="file" id="grFile" accept="image/*" hidden>
    <div class="btns" style="margin:10px 0">
      <button type="button" class="btn btn-sm" id="grSample">Load sample photo</button>
    </div>
    <div class="row" style="margin:8px 0">
      <div class="narrow"><label class="lbl">Grid Layout</label><select id="grLayout"><option value="3x3" selected>3×3 (九宮格 · 9 tiles)</option><option value="3x2">3×2 (6 tiles)</option><option value="3x1">3×1 (Instagram Banner)</option><option value="2x2">2×2 (4 tiles)</option></select></div>
      <div class="narrow"><label class="lbl">Format</label><select id="grFmt"><option value="image/png">PNG</option><option value="image/jpeg">JPEG</option></select></div>
    </div>
    <div id="grTiles" style="display:grid;gap:6px;max-width:460px;margin:10px auto"></div>
    <div class="btns" style="justify-content:center;margin-top:10px">
      <button type="button" class="btn primary" id="grZip" disabled>📦 Download All Tiles (.zip)</button>
    </div>
  </div>
  <p id="sgStat" style="color:var(--muted);font-size:13.5px;margin-top:6px"></p>`;

  const renderStitch=()=>{
    if(!stitchImgs.length){$('#sgPrevWrap').hidden=true;return;}
    const dir=$('#sgDir').value,gap=Math.max(0,Number($('#sgGap').value)||0),ov=Math.max(0,Number($('#sgOverlap').value)||0);
    const cv=$('#sgCv'),ctx=cv.getContext('2d');
    if(dir==='v'){
      const targetW=Math.max(...stitchImgs.map(i=>i.width));
      const scaled=stitchImgs.map((im,idx)=>{
        const s=targetW/im.width,cropTop=idx>0?Math.min(im.height-10,ov):0;
        return {im,cropTop,sh:Math.round((im.height-cropTop)*s)};
      });
      const totalH=scaled.reduce((a,x)=>a+x.sh,0)+gap*(scaled.length-1);
      cv.width=targetW;cv.height=totalH;ctx.fillStyle='#ffffff';ctx.fillRect(0,0,cv.width,cv.height);
      let y=0;
      for(const x of scaled){ctx.drawImage(x.im,0,x.cropTop,x.im.width,x.im.height-x.cropTop,0,y,targetW,x.sh);y+=x.sh+gap;}
    }else{
      const targetH=Math.max(...stitchImgs.map(i=>i.height));
      const scaled=stitchImgs.map(im=>({im,sw:Math.round(im.width*(targetH/im.height))}));
      const totalW=scaled.reduce((a,x)=>a+x.sw,0)+gap*(scaled.length-1);
      cv.width=totalW;cv.height=targetH;ctx.fillStyle='#ffffff';ctx.fillRect(0,0,cv.width,cv.height);
      let x=0;
      for(const item of scaled){ctx.drawImage(item.im,0,0,item.im.width,item.im.height,x,0,item.sw,targetH);x+=item.sw+gap;}
    }
    $('#sgPrevWrap').hidden=false;
    $('#sgStat').textContent=`✓ Stitched ${stitchImgs.length} image(s) → ${cv.width}×${cv.height}px`;
  };
  const renderGrid=async()=>{
    if(!gridImg)return;
    const [cols,rows]=$('#grLayout').value.split('x').map(Number);
    const fmt=$('#grFmt').value,ext=fmt==='image/jpeg'?'jpg':'png';
    const ratio=cols/rows;
    let sw=gridImg.width,sh=gridImg.height,sx=0,sy=0;
    if(sw/sh>ratio){sw=Math.round(sh*ratio);sx=Math.round((gridImg.width-sw)/2);}
    else{sh=Math.round(sw/ratio);sy=Math.round((gridImg.height-sh)/2);}
    const tw=Math.floor(sw/cols),th=Math.floor(sh/rows);
    gridTiles.forEach(t=>URL.revokeObjectURL(t.url));gridTiles=[];
    const wrap=$('#grTiles');wrap.style.gridTemplateColumns=`repeat(${cols}, 1fr)`;wrap.innerHTML='';
    let n=1;
    for(let r=0;r<rows;r++){
      for(let c=0;c<cols;c++){
        const tc=document.createElement('canvas');tc.width=tw;tc.height=th;
        tc.getContext('2d').drawImage(gridImg,sx+c*tw,sy+r*th,tw,th,0,0,tw,th);
        const blob=await new Promise(res=>tc.toBlob(res,fmt,0.94));
        const url=URL.createObjectURL(blob);
        const name=`grid-${String(n).padStart(2,'0')}-r${r+1}c${c+1}.${ext}`;
        gridTiles.push({name,blob,url});
        const img=document.createElement('img');img.src=url;img.alt=name;img.style.cssText='width:100%;display:block;border-radius:6px;border:1px solid var(--line)';
        wrap.appendChild(img);n++;
      }
    }
    $('#grZip').disabled=false;
    $('#sgStat').textContent=`✓ Split into ${gridTiles.length} tiles (${tw}×${th}px each)`;
  };
  $$('[data-sgtab]').forEach(b=>b.addEventListener('click',()=>{
    tab=b.dataset.sgtab;$$('[data-sgtab]').forEach(x=>x.classList.toggle('primary',x===b));
    $('#sgStitchPane').hidden=tab!=='stitch';$('#sgGridPane').hidden=tab!=='grid';
  }));
  const addStitchFiles=async fls=>{for(const f of fls){if(f.type.startsWith('image/'))stitchImgs.push(await createImageBitmap(f));}renderStitch();};
  const sd=$('#sgDrop'),sf=$('#sgFiles');
  sd.addEventListener('click',()=>sf.click());
  sd.addEventListener('dragover',e=>{e.preventDefault();sd.classList.add('over');});
  sd.addEventListener('dragleave',()=>sd.classList.remove('over'));
  sd.addEventListener('drop',e=>{e.preventDefault();sd.classList.remove('over');addStitchFiles(e.dataTransfer.files);});
  sf.addEventListener('change',()=>addStitchFiles(sf.files));
  ['sgDir','sgGap','sgOverlap'].forEach(id=>$('#'+id).addEventListener('input',renderStitch));
  $('#sgClear').addEventListener('click',()=>{stitchImgs=[];renderStitch();$('#sgStat').textContent='';});
  $('#sgSample').addEventListener('click',async()=>{
    stitchImgs=[];
    for(let i=1;i<=3;i++){
      const c=document.createElement('canvas');c.width=480;c.height=160;
      const ctx=c.getContext('2d');ctx.fillStyle=i%2?'#1e1b4b':'#172554';ctx.fillRect(0,0,480,160);
      ctx.fillStyle='#f5c542';ctx.font='bold 22px system-ui';ctx.fillText(`Chat Screenshot Part ${i}`,32,68);
      ctx.fillStyle='#cbd5e1';ctx.font='16px system-ui';ctx.fillText('Stitched seamlessly on local Canvas.',32,110);
      stitchImgs.push(await createImageBitmap(c));
    }
    renderStitch();
  });
  $('#sgDlPng').addEventListener('click',()=>$('#sgCv').toBlob(b=>download('stitched-screenshot.png',b,'image/png'),'image/png'));
  $('#sgDlJpg').addEventListener('click',()=>$('#sgCv').toBlob(b=>download('stitched-screenshot.jpg',b,'image/jpeg'),'image/jpeg',0.93));
  const gd=$('#grDrop'),gf=$('#grFile');
  const setGridFile=async f=>{if(!f||!f.type.startsWith('image/'))return;gridImg=await createImageBitmap(f);renderGrid();};
  gd.addEventListener('click',()=>gf.click());
  gd.addEventListener('dragover',e=>{e.preventDefault();gd.classList.add('over');});
  gd.addEventListener('dragleave',()=>gd.classList.remove('over'));
  gd.addEventListener('drop',e=>{e.preventDefault();gd.classList.remove('over');setGridFile(e.dataTransfer.files[0]);});
  gf.addEventListener('change',()=>setGridFile(gf.files[0]));
  ['grLayout','grFmt'].forEach(id=>$('#'+id).addEventListener('change',renderGrid));
  $('#grSample').addEventListener('click',async()=>{
    const c=document.createElement('canvas');c.width=600;c.height=600;
    const ctx=c.getContext('2d');
    const g=ctx.createLinearGradient(0,0,600,600);g.addColorStop(0,'#4f46e5');g.addColorStop(0.5,'#db2777');g.addColorStop(1,'#f59e0b');
    ctx.fillStyle=g;ctx.fillRect(0,0,600,600);
    ctx.fillStyle='#fff';ctx.font='bold 56px system-ui';ctx.textAlign='center';ctx.fillText('WANDTOOLS',300,290);
    ctx.font='28px system-ui';ctx.fillText('9-Grid Photo Sample',300,348);
    gridImg=await createImageBitmap(c);renderGrid();
  });
  $('#grZip').addEventListener('click',async()=>{if(gridTiles.length)download(`grid-${$('#grLayout').value}.zip`,await makeZip(gridTiles.map(t=>({name:t.name,blob:t.blob}))));});
};

/* ---------- v0.9.0: Batch Image Watermark (Text or Logo PNG + ZIP) ---------- */
IMPL['batch-image-watermark']=()=>{
  let files=[],logoBmp=null;
  box.innerHTML=`
  <div style="margin-bottom:10px"><span class="badge badge-safe">🔒 100% Local Canvas + ZIP · Text or Logo PNG across unlimited product photos</span></div>
  <div class="drop" id="bwDrop">Drop multiple product or portfolio images here, or click to select<br><small>Applies text or PNG logo watermark across the entire batch and downloads a ZIP</small></div>
  <input type="file" id="bwFiles" accept="image/*" multiple hidden>
  <div class="btns" style="margin:10px 0">
    <button type="button" class="btn btn-sm" id="bwSample">Load 3 sample product photos</button>
    <label class="btn btn-sm" style="cursor:pointer">🖼 Optional Logo PNG<input type="file" id="bwLogo" accept="image/*" hidden></label>
    <button type="button" class="btn btn-sm" id="bwClear">Clear</button>
  </div>
  <div class="row" style="margin:8px 0">
    <div style="flex:2"><label class="lbl">Watermark Text (used when no logo)</label><input type="text" id="bwTxt" value="© WandTools Studio"></div>
    <div class="narrow"><label class="lbl">Position</label><select id="bwPos"><option value="br" selected>Bottom-Right</option><option value="bl">Bottom-Left</option><option value="tr">Top-Right</option><option value="center">Center</option><option value="tile">Tiled Grid</option></select></div>
    <div class="narrow"><label class="lbl">Color</label><input type="color" id="bwCol" value="#ffffff"></div>
    <div class="narrow"><label class="lbl">Format</label><select id="bwFmt"><option value="image/jpeg">JPEG</option><option value="image/png">PNG</option><option value="image/webp">WebP</option></select></div>
  </div>
  <div class="row" style="margin:6px 0">
    <div class="narrow"><label class="lbl">Opacity: <span id="bwOpL">45%</span></label><input type="range" id="bwOp" min="10" max="90" value="45"></div>
    <div class="narrow"><label class="lbl">Scale: <span id="bwScL">5%</span></label><input type="range" id="bwSc" min="2" max="18" value="5"></div>
    <div class="narrow"><label class="lbl">Angle: <span id="bwAnL">0°</span></label><input type="range" id="bwAn" min="-45" max="45" value="0"></div>
  </div>
  <div id="bwPrevWrap" hidden style="text-align:center;margin:10px 0">
    <canvas id="bwPrev" style="max-width:100%;max-height:340px;border-radius:10px;border:1px solid var(--line)"></canvas>
  </div>
  <div class="btns" style="margin:10px 0">
    <button type="button" class="btn primary" id="bwRun" disabled>📦 Apply to All &amp; Download ZIP</button>
  </div>
  <p id="bwStat" style="color:var(--muted);font-size:13.5px;margin:4px 0"></p>`;

  const stampCanvas=bmp=>{
    const cv=document.createElement('canvas');cv.width=bmp.width;cv.height=bmp.height;
    const ctx=cv.getContext('2d');ctx.drawImage(bmp,0,0);
    const pos=$('#bwPos').value,op=Number($('#bwOp').value)/100,sc=Number($('#bwSc').value)/100,ang=(Number($('#bwAn').value)||0)*Math.PI/180;
    const pad=Math.round(Math.min(cv.width,cv.height)*0.04);
    ctx.save();ctx.globalAlpha=op;
    const drawMark=(cx,cy)=>{
      ctx.save();ctx.translate(cx,cy);ctx.rotate(ang);
      if(logoBmp){
        const lw=Math.max(24,cv.width*sc*3),lh=lw*(logoBmp.height/logoBmp.width);
        ctx.drawImage(logoBmp,-lw/2,-lh/2,lw,lh);
      }else{
        const fs=Math.max(14,Math.round(cv.width*sc));
        ctx.font=`700 ${fs}px system-ui, "PingFang HK", sans-serif`;
        ctx.fillStyle=$('#bwCol').value;ctx.shadowColor='rgba(0,0,0,0.45)';ctx.shadowBlur=4;
        ctx.textAlign='center';ctx.textBaseline='middle';
        ctx.fillText($('#bwTxt').value.trim()||'© Watermark',0,0);
      }
      ctx.restore();
    };
    if(pos==='tile'){
      const stepX=Math.max(120,cv.width*0.32),stepY=Math.max(90,cv.height*0.26);
      for(let y=stepY/2;y<cv.height;y+=stepY)for(let x=stepX/2;x<cv.width;x+=stepX)drawMark(x,y);
    }else if(pos==='center')drawMark(cv.width/2,cv.height/2);
    else if(pos==='tr')drawMark(cv.width-pad-cv.width*0.14,pad+cv.height*0.06);
    else if(pos==='bl')drawMark(pad+cv.width*0.14,cv.height-pad-cv.height*0.06);
    else drawMark(cv.width-pad-cv.width*0.14,cv.height-pad-cv.height*0.06);
    ctx.restore();return cv;
  };
  const paintPrev=()=>{
    if(!files.length){$('#bwPrevWrap').hidden=true;$('#bwRun').disabled=true;return;}
    const out=stampCanvas(files[0].bmp);
    const p=$('#bwPrev');p.width=out.width;p.height=out.height;p.getContext('2d').drawImage(out,0,0);
    $('#bwPrevWrap').hidden=false;$('#bwRun').disabled=false;
    $('#bwStat').textContent=`${files.length} image(s) queued (previewing: ${files[0].name})`;
  };
  const addFiles=async fls=>{
    for(const f of fls){if(f.type.startsWith('image/'))files.push({name:f.name,bmp:await createImageBitmap(f)});}
    paintPrev();
  };
  const d=$('#bwDrop'),f=$('#bwFiles');
  d.addEventListener('click',()=>f.click());
  d.addEventListener('dragover',e=>{e.preventDefault();d.classList.add('over');});
  d.addEventListener('dragleave',()=>d.classList.remove('over'));
  d.addEventListener('drop',e=>{e.preventDefault();d.classList.remove('over');addFiles(e.dataTransfer.files);});
  f.addEventListener('change',()=>addFiles(f.files));
  $('#bwLogo').addEventListener('change',async e=>{const lf=e.target.files[0];if(lf){logoBmp=await createImageBitmap(lf);paintPrev();}});
  ['bwTxt','bwPos','bwCol','bwOp','bwSc','bwAn'].forEach(id=>$('#'+id).addEventListener('input',()=>{
    $('#bwOpL').textContent=$('#bwOp').value+'%';$('#bwScL').textContent=$('#bwSc').value+'%';$('#bwAnL').textContent=$('#bwAn').value+'°';
    paintPrev();
  }));
  $('#bwClear').addEventListener('click',()=>{files=[];logoBmp=null;paintPrev();$('#bwStat').textContent='';});
  $('#bwSample').addEventListener('click',async()=>{
    files=[];
    const cols=[['#1e293b','Product Shot A'],['#312e81','Product Shot B'],['#064e3b','Product Shot C']];
    for(let i=0;i<cols.length;i++){
      const c=document.createElement('canvas');c.width=640;c.height=420;
      const ctx=c.getContext('2d');ctx.fillStyle=cols[i][0];ctx.fillRect(0,0,640,420);
      ctx.fillStyle='#f8fafc';ctx.font='bold 34px system-ui';ctx.fillText(cols[i][1],46,210);
      files.push({name:`product-${i+1}.png`,bmp:await createImageBitmap(c)});
    }
    paintPrev();
  });
  $('#bwRun').addEventListener('click',async()=>{
    if(!files.length)return;
    const fmt=$('#bwFmt').value,ext=fmt==='image/jpeg'?'jpg':fmt==='image/webp'?'webp':'png';
    const entries=[];
    for(let i=0;i<files.length;i++){
      $('#bwStat').textContent=`Watermarking ${i+1} / ${files.length}…`;
      const cv=stampCanvas(files[i].bmp);
      const blob=await new Promise(r=>cv.toBlob(r,fmt,0.92));
      entries.push({name:files[i].name.replace(/\.[^.]+$/,'')+'-wm.'+ext,blob});
    }
    const zip=await makeZip(entries);
    download('wandtools-watermarked.zip',zip,'application/zip');
    $('#bwStat').textContent=`✓ Watermarked ${entries.length} image(s) → wandtools-watermarked.zip (${fmtSize(zip.size)})`;
  });
};

/* ---------- v0.10.0: PDF Redactor (True Flatten — Text Permanently Destroyed) ---------- */
IMPL['pdf-redactor']=()=>{
  let pdfBytes=null,pdfName='document',pdfDocJs=null,numPages=0,curPage=1;
  let boxesByPage={}; // { [pageNum]: [{x,y,w,h,auto?}] } normalized 0..1 top-left
  let basePageCanvas=null,dragS=null,dragC=null;

  box.innerHTML=`
  <div style="margin-bottom:10px"><span class="badge badge-safe">🔒 True Flatten Redaction · Unlimited Pages · Redacted text is permanently destroyed</span></div>
  <div class="drop" id="prDrop">Drop a PDF here, or click to choose<br><small>Auto-detects emails, phones, cards, HKID/SSN &amp; custom keywords, or draw manual boxes</small></div>
  <input type="file" id="prFile" accept="application/pdf,.pdf" hidden>
  <div class="btns" style="margin:10px 0">
    <button type="button" class="btn btn-sm" id="prSample">Load sample PII Contract PDF</button>
  </div>
  <div id="prControls" hidden>
    <div class="tool-box" style="padding:12px 14px;margin-bottom:12px">
      <div class="lbl" style="margin-bottom:6px">Auto-Find Sensitive Info Across All Pages</div>
      <div class="checks" style="display:flex;gap:14px;flex-wrap:wrap;margin-bottom:8px">
        <label><input type="checkbox" id="prEmails" checked> Emails</label>
        <label><input type="checkbox" id="prPhones" checked> Phones</label>
        <label><input type="checkbox" id="prCards" checked> Credit Cards</label>
        <label><input type="checkbox" id="prIds" checked> HKID / SSN</label>
        <label><input type="checkbox" id="prKeys" checked> API Keys / JWTs</label>
      </div>
      <div class="row" style="align-items:end">
        <div><label class="lbl">Custom Keywords (comma-separated, optional)</label><input type="text" id="prKw" placeholder="e.g. Project Orion, Alice Chan, 18,000"></div>
        <div class="btns" style="margin:0">
          <button type="button" class="btn primary btn-sm" id="prAutoBtn">🔍 Auto-Find &amp; Mark</button>
          <button type="button" class="btn btn-sm" id="prUndo">↩ Undo Box</button>
          <button type="button" class="btn btn-sm" id="prClearPg">Clear Page</button>
        </div>
      </div>
    </div>
    <div class="demo-head" style="margin-bottom:8px">
      <strong style="font-size:13.5px">Drag on page to draw extra redaction boxes <span id="prCount" class="badge">0 boxes</span></strong>
      <div style="display:flex;gap:6px;align-items:center">
        <button type="button" class="btn btn-sm" id="prPrev">‹</button>
        <span id="prPgLbl" style="font-size:13px;color:var(--muted)">Page 1 / 1</span>
        <button type="button" class="btn btn-sm" id="prNext">›</button>
      </div>
    </div>
    <div style="text-align:center"><div class="sig-stage"><canvas id="prCv"></canvas></div></div>
    <div class="row" style="margin-top:12px;align-items:center">
      <label style="display:flex;gap:7px;align-items:center;cursor:pointer"><input type="checkbox" id="prFlatAll"> Flatten ALL pages (default: flatten marked pages only)</label>
      <div class="btns" style="margin:0;justify-content:flex-end">
        <button type="button" class="btn primary" id="prExport">█ Flatten &amp; Download Redacted PDF</button>
      </div>
    </div>
  </div>
  <p id="prStatus" style="color:var(--muted);font-size:13.5px;margin:6px 0"></p>
  <p class="err" id="prErr"></p>`;

  const totalBoxes=()=>Object.values(boxesByPage).reduce((a,b)=>a+b.length,0);
  const drawOverlay=()=>{
    if(!basePageCanvas)return;
    const cv=$('#prCv');cv.width=basePageCanvas.width;cv.height=basePageCanvas.height;
    const ctx=cv.getContext('2d');ctx.drawImage(basePageCanvas,0,0);
    const list=[...(boxesByPage[curPage]||[])];
    if(dragS&&dragC)list.push({x:Math.min(dragS.x,dragC.x),y:Math.min(dragS.y,dragC.y),w:Math.abs(dragC.x-dragS.x),h:Math.abs(dragC.y-dragS.y),live:true});
    for(const b of list){
      const rx=b.x*cv.width,ry=b.y*cv.height,rw=b.w*cv.width,rh=b.h*cv.height;
      ctx.fillStyle=b.live?'rgba(0,0,0,0.75)':'#000000';
      ctx.fillRect(rx,ry,rw,rh);
      if(b.live){ctx.strokeStyle='#f5c542';ctx.lineWidth=2;ctx.strokeRect(rx,ry,rw,rh);}
    }
    $('#prCount').textContent=`${totalBoxes()} box(es) total · ${(boxesByPage[curPage]||[]).length} on p.${curPage}`;
  };
  const renderPage=async pNum=>{
    if(!pdfDocJs)return;
    curPage=Math.max(1,Math.min(numPages,pNum));
    $('#prPgLbl').textContent=`Page ${curPage} / ${numPages}`;
    const page=await pdfDocJs.getPage(curPage);
    const vp1=page.getViewport({scale:1});
    const maxW=Math.min(680,Math.max(300,box.clientWidth-60));
    const vp=page.getViewport({scale:maxW/vp1.width});
    const off=document.createElement('canvas');off.width=Math.round(vp.width);off.height=Math.round(vp.height);
    const oCtx=off.getContext('2d');oCtx.fillStyle='#ffffff';oCtx.fillRect(0,0,off.width,off.height);
    await page.render({canvasContext:oCtx,viewport:vp}).promise;
    basePageCanvas=off;drawOverlay();
  };
  const loadPdf=async(bytes,name)=>{
    $('#prErr').textContent='';$('#prStatus').textContent='Loading PDF.js preview…';
    try{
      pdfBytes=bytes;pdfName=(name||'document').replace(/\.pdf$/i,'');boxesByPage={};
      const lib=await ensurePdfJs();
      pdfDocJs=await lib.getDocument({data:bytes.slice()}).promise;
      numPages=pdfDocJs.numPages;curPage=1;
      $('#prControls').hidden=false;
      await renderPage(1);
      $('#prStatus').textContent=`✓ Loaded ${name} (${numPages} page(s), ${fmtSize(bytes.byteLength)}). Click Auto-Find or drag boxes.`;
    }catch(e){$('#prErr').textContent=e.message;$('#prStatus').textContent='';}
  };

  const cv=$('#prCv');
  const pt=e=>{const r=cv.getBoundingClientRect();return{x:Math.max(0,Math.min(1,(e.clientX-r.left)/r.width)),y:Math.max(0,Math.min(1,(e.clientY-r.top)/r.height))};};
  cv.addEventListener('pointerdown',e=>{if(!basePageCanvas)return;dragS=pt(e);dragC=dragS;cv.setPointerCapture(e.pointerId);});
  cv.addEventListener('pointermove',e=>{if(dragS){dragC=pt(e);drawOverlay();}});
  cv.addEventListener('pointerup',()=>{
    if(dragS&&dragC){
      const x=Math.min(dragS.x,dragC.x),y=Math.min(dragS.y,dragC.y),w=Math.abs(dragC.x-dragS.x),h=Math.abs(dragC.y-dragS.y);
      if(w>0.008&&h>0.008){(boxesByPage[curPage]=boxesByPage[curPage]||[]).push({x,y,w,h});}
    }
    dragS=null;dragC=null;drawOverlay();
  });

  $('#prAutoBtn').addEventListener('click',async()=>{
    if(!pdfDocJs)return;
    $('#prStatus').textContent='Scanning all pages for sensitive patterns…';
    const opts={emails:$('#prEmails').checked,phones:$('#prPhones').checked,cards:$('#prCards').checked,ids:$('#prIds').checked,keys:$('#prKeys').checked,ips:false};
    const kws=$('#prKw').value.split(',').map(s=>s.trim().toLowerCase()).filter(Boolean);
    let hits=0;
    for(let p=1;p<=numPages;p++){
      const page=await pdfDocJs.getPage(p);
      const vp=page.getViewport({scale:1});
      const tc=await page.getTextContent();
      for(const it of tc.items){
        const str=String(it.str||'');
        if(!str.trim())continue;
        const piiHit=window.wand.text.redactPii(str,opts).total>0;
        const kwHit=kws.some(k=>str.toLowerCase().includes(k));
        if(piiHit||kwHit){
          const x=it.transform[4]/vp.width;
          const h=Math.max(10,Math.abs(it.transform[3]||it.height||12));
          const y=(vp.height-it.transform[5]-h*0.92)/vp.height;
          const w=Math.max(20,(it.width||str.length*h*0.55))/vp.width;
          (boxesByPage[p]=boxesByPage[p]||[]).push({
            x:Math.max(0,x-0.004),y:Math.max(0,y-0.003),
            w:Math.min(1-Math.max(0,x-0.004),w+0.008),h:Math.min(1,(h*1.25)/vp.height),auto:true
          });
          hits++;
        }
      }
    }
    drawOverlay();
    $('#prStatus').textContent=`✓ Auto-Find marked ${hits} sensitive text box(es) across ${numPages} page(s).`;
  });

  $('#prExport').addEventListener('click',async()=>{
    if(!pdfBytes||!pdfDocJs)return;
    $('#prErr').textContent='';$('#prExport').disabled=true;$('#prStatus').textContent='Flattening redacted pages to pixels so text is truly gone…';
    try{
      const {PDFDocument}=await ensurePdfLib();
      const srcDoc=await PDFDocument.load(pdfBytes);
      const outDoc=await PDFDocument.create();
      const flatAll=$('#prFlatAll').checked;
      let flatCount=0;
      for(let p=1;p<=numPages;p++){
        const pageBoxes=boxesByPage[p]||[];
        if(flatAll||pageBoxes.length>0){
          flatCount++;
          const page=await pdfDocJs.getPage(p);
          const vp1=page.getViewport({scale:1});
          const vp=page.getViewport({scale:2}); // 144 DPI crisp flatten
          const c=document.createElement('canvas');c.width=Math.round(vp.width);c.height=Math.round(vp.height);
          const ctx=c.getContext('2d');ctx.fillStyle='#ffffff';ctx.fillRect(0,0,c.width,c.height);
          await page.render({canvasContext:ctx,viewport:vp}).promise;
          ctx.fillStyle='#000000';
          for(const b of pageBoxes)ctx.fillRect(b.x*c.width,b.y*c.height,b.w*c.width,b.h*c.height);
          const jb=await new Promise(r=>c.toBlob(r,'image/jpeg',0.92));
          const img=await outDoc.embedJpg(await jb.arrayBuffer());
          const np=outDoc.addPage([vp1.width,vp1.height]);
          np.drawImage(img,{x:0,y:0,width:vp1.width,height:vp1.height});
        }else{
          const [cp]=await outDoc.copyPages(srcDoc,[p-1]);
          outDoc.addPage(cp);
        }
      }
      const out=await outDoc.save({useObjectStreams:true});
      const outName=`${pdfName}-redacted.pdf`;
      download(outName,new Blob([out],{type:'application/pdf'}),'application/pdf');
      $('#prStatus').textContent=`✓ Exported ${outName} (${fmtSize(out.byteLength)}, ${flatCount} page(s) flattened — underlying text permanently removed)`;
    }catch(e){$('#prErr').textContent=e.message;$('#prStatus').textContent='';}
    finally{$('#prExport').disabled=false;}
  });

  const d=$('#prDrop'),f=$('#prFile');
  d.addEventListener('click',()=>f.click());
  d.addEventListener('dragover',e=>{e.preventDefault();d.classList.add('over');});
  d.addEventListener('dragleave',()=>d.classList.remove('over'));
  d.addEventListener('drop',async e=>{e.preventDefault();d.classList.remove('over');const fl=e.dataTransfer.files[0];if(fl)loadPdf(new Uint8Array(await fl.arrayBuffer()),fl.name);});
  f.addEventListener('change',async()=>{const fl=f.files[0];if(fl)loadPdf(new Uint8Array(await fl.arrayBuffer()),fl.name);});
  $('#prPrev').addEventListener('click',()=>renderPage(curPage-1));
  $('#prNext').addEventListener('click',()=>renderPage(curPage+1));
  $('#prUndo').addEventListener('click',()=>{if(boxesByPage[curPage]?.length){boxesByPage[curPage].pop();drawOverlay();}});
  $('#prClearPg').addEventListener('click',()=>{boxesByPage[curPage]=[];drawOverlay();});
  $('#prSample').addEventListener('click',()=>{
    const ps=(x,y,t,sz=11)=>`BT /F1 ${sz} Tf ${x} ${y} Td (${t}) Tj ET`;
    const s=[
      ps(50,765,'TENANCY & CLIENT VERIFICATION FORM',16),
      ps(50,725,'Tenant Name: Alice Chan'),
      ps(50,700,'Email:'),ps(110,700,'alice.chan@acme-hk.example'),
      ps(50,675,'Phone:'),ps(110,675,'+852 9123 4567'),
      ps(50,650,'HKID:'),ps(110,650,'Z123456(7)'),
      ps(50,625,'API Token:'),ps(130,625,'sk-proj-98a7f1c2e3d4b5a690817263'),
      ps(50,590,'Property: Flat 12B, Harbour View Tower, Hong Kong')
    ].join('\n');
    loadPdf(makePdfFromStreams([s]),'sample-pii-form.pdf');
  });
};

/* ---------- v0.10.0: CSV / Excel (.xlsx) Merger & Dedupe (pure JS, unlimited rows) ---------- */
IMPL['csv-excel-merger']=()=>{
  let sources=[]; // {name, headers, rows: Record<string,string>[]}
  let mergedHeaders=[],mergedRows=[];

  const parseCsvText=(txt,delim=',')=>{
    const rows=[];let row=[],cur='',inQ=false;
    const s=String(txt||'').replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n');
    for(let i=0;i<s.length;i++){
      const c=s[i];
      if(inQ){
        if(c==='"'&&s[i+1]==='"'){cur+='"';i++;}
        else if(c==='"')inQ=false;
        else cur+=c;
      }else{
        if(c==='"')inQ=true;
        else if(c===delim){row.push(cur);cur='';}
        else if(c==='\n'){row.push(cur);rows.push(row);row=[];cur='';}
        else cur+=c;
      }
    }
    if(cur.length||row.length){row.push(cur);rows.push(row);}
    const clean=rows.filter(r=>r.some(c=>String(c).trim()!==''));
    if(!clean.length)return {headers:[],rows:[]};
    const headers=clean[0].map((h,i)=>String(h||'').trim()||`Column_${i+1}`);
    const objs=clean.slice(1).map(r=>Object.fromEntries(headers.map((h,i)=>[h,r[i]??''])));
    return {headers,rows:objs};
  };
  const parseXlsxBuffer=async ab=>{
    const {entries}=readZip(ab);
    const dec=new TextDecoder(),parser=new DOMParser();
    const ssEntry=entries.find(e=>e.name.toLowerCase()==='xl/sharedstrings.xml');
    const shared=[];
    if(ssEntry){
      const ssDoc=parser.parseFromString(dec.decode(await ssEntry.bytes()),'application/xml');
      for(const si of [...ssDoc.getElementsByTagName('si')])shared.push([...si.getElementsByTagName('t')].map(t=>t.textContent||'').join(''));
    }
    const shEntry=entries.find(e=>/^xl\/worksheets\/sheet1\.xml$/i.test(e.name))||entries.find(e=>/^xl\/worksheets\/sheet\d+\.xml$/i.test(e.name));
    if(!shEntry)throw new Error('No worksheet found in .xlsx file');
    const shDoc=parser.parseFromString(dec.decode(await shEntry.bytes()),'application/xml');
    const colIdx=ref=>{const m=String(ref||'').match(/^([A-Z]+)/i);if(!m)return 0;let n=0;for(const ch of m[1].toUpperCase())n=n*26+(ch.charCodeAt(0)-64);return n-1;};
    const grid=[];
    for(const rEl of [...shDoc.getElementsByTagName('row')]){
      const arr=[];
      for(const cEl of [...rEl.getElementsByTagName('c')]){
        const idx=colIdx(cEl.getAttribute('r'));
        const t=cEl.getAttribute('t');
        const vEl=cEl.getElementsByTagName('v')[0];
        let val=vEl?vEl.textContent:'';
        if(t==='s')val=shared[Number(val)]??'';
        else if(t==='inlineStr')val=[...cEl.getElementsByTagName('t')].map(x=>x.textContent||'').join('');
        arr[idx]=val;
      }
      if(arr.some(x=>x!==undefined&&String(x).trim()!==''))grid.push(arr);
    }
    if(!grid.length)return {headers:[],rows:[]};
    const headers=grid[0].map((h,i)=>String(h||'').trim()||`Column_${i+1}`);
    const objs=grid.slice(1).map(r=>Object.fromEntries(headers.map((h,i)=>[h,r[i]??''])));
    return {headers,rows:objs};
  };

  box.innerHTML=`
  <div style="margin-bottom:10px"><span class="badge badge-safe">🔒 100% Local · Aligns CSV / TSV / .xlsx by Header · Unlimited Row Export</span></div>
  <div class="drop" id="cmDrop">Drop multiple <strong>.csv</strong>, <strong>.tsv</strong>, or <strong>.xlsx</strong> files here<br><small>Aligns mismatched column orders by header name, removes duplicates &amp; exports unlimited rows</small></div>
  <input type="file" id="cmFiles" accept=".csv,.tsv,.xlsx,text/csv" multiple hidden>
  <div class="btns" style="margin:10px 0">
    <button type="button" class="btn btn-sm" id="cmSample">Load 3 sample customer CSVs (with duplicates)</button>
    <button type="button" class="btn btn-sm" id="cmClear">Clear</button>
  </div>
  <div id="cmFileList" class="pill-row" style="margin-bottom:10px"></div>
  <div id="cmStage" hidden>
    <div class="row" style="margin-bottom:10px">
      <div><label class="lbl">Deduplicate By</label><select id="cmKey"><option value="__all__">Entire Row (exact duplicate)</option></select></div>
      <div class="narrow"><label class="lbl">Keep</label><select id="cmKeep"><option value="first" selected>First occurrence</option><option value="last">Last occurrence</option></select></div>
      <label style="display:flex;gap:7px;align-items:center;cursor:pointer"><input type="checkbox" id="cmCi" checked> Case-insensitive key</label>
      <label style="display:flex;gap:7px;align-items:center;cursor:pointer"><input type="checkbox" id="cmSrcCol"> Add <code>_source_file</code> col</label>
    </div>
    <div id="cmStats" class="row" style="margin-bottom:10px"></div>
    <div class="btns" style="margin:8px 0">
      <button type="button" class="btn primary btn-sm" id="cmDlCsv">⬇ Download Merged CSV (Excel UTF-8)</button>
      <button type="button" class="btn btn-sm" id="cmDlJson">⬇ Download JSON</button>
      <button type="button" class="btn btn-sm" id="cmCopy">Copy CSV</button>
    </div>
    <div id="cmPrev" style="overflow-x:auto;max-height:360px;overflow-y:auto"></div>
  </div>
  <p class="err" id="cmErr"></p>`;

  const recompute=()=>{
    if(!sources.length){$('#cmStage').hidden=true;$('#cmFileList').innerHTML='';return;}
    $('#cmFileList').innerHTML=sources.map((s,i)=>`<span class="badge">${esc(s.name)} (${s.rows.length} rows) <button type="button" data-cmrm="${i}" style="border:0;background:none;color:inherit;cursor:pointer;padding:0 2px">✕</button></span>`).join('');
    $$('[data-cmrm]').forEach(b=>b.addEventListener('click',()=>{sources.splice(+b.dataset.cmrm,1);syncKeys();recompute();}));
    const addSrc=$('#cmSrcCol').checked;
    const canonMap=new Map(),cols=[];
    for(const s of sources){
      for(const h of s.headers){
        const k=h.toLowerCase();
        if(!canonMap.has(k)){canonMap.set(k,h);cols.push(h);}
      }
    }
    if(addSrc&&!canonMap.has('_source_file'))cols.push('_source_file');
    const all=[];
    for(const s of sources){
      for(const r of s.rows){
        const obj={};
        for(const c of cols)obj[c]='';
        for(const [k,v] of Object.entries(r)){const ch=canonMap.get(k.toLowerCase());if(ch)obj[ch]=String(v??'');}
        if(addSrc)obj._source_file=s.name;
        all.push(obj);
      }
    }
    const keyCol=$('#cmKey').value,ci=$('#cmCi').checked,keepLast=$('#cmKeep').value==='last';
    const keyOf=row=>{
      const raw=keyCol==='__all__'?cols.filter(c=>c!=='_source_file').map(c=>row[c]).join('\u0001'):String(row[keyCol]??'').trim();
      return ci?raw.toLowerCase():raw;
    };
    const seen=new Map();
    if(keepLast){
      for(let i=all.length-1;i>=0;i--){const k=keyOf(all[i]);if(!seen.has(k))seen.set(k,all[i]);}
      mergedRows=[...seen.values()].reverse();
    }else{
      for(const r of all){const k=keyOf(r);if(!seen.has(k))seen.set(k,r);}
      mergedRows=[...seen.values()];
    }
    mergedHeaders=cols;
    const dupes=all.length-mergedRows.length;
    $('#cmStage').hidden=false;
    $('#cmStats').innerHTML=`
      <div class="tool-box" style="padding:10px 12px"><div class="lbl">Input Rows</div><div style="font-size:20px;font-weight:800">${all.length.toLocaleString()}</div></div>
      <div class="tool-box" style="padding:10px 12px"><div class="lbl">Duplicates Removed</div><div style="font-size:20px;font-weight:800;color:var(--warn)">${dupes.toLocaleString()}</div></div>
      <div class="tool-box" style="padding:10px 12px"><div class="lbl">Merged Unique Rows</div><div style="font-size:20px;font-weight:800;color:var(--green)">${mergedRows.length.toLocaleString()}</div></div>
      <div class="tool-box" style="padding:10px 12px"><div class="lbl">Aligned Columns</div><div style="font-size:20px;font-weight:800">${cols.length}</div></div>`;
    const show=mergedRows.slice(0,200);
    $('#cmPrev').innerHTML=`<table class="stmt-tbl"><thead><tr>${cols.map(c=>`<th>${esc(c)}</th>`).join('')}</tr></thead><tbody>${show.map(r=>`<tr>${cols.map(c=>`<td>${esc(r[c])}</td>`).join('')}</tr>`).join('')}</tbody></table>${mergedRows.length>200?`<p style="color:var(--muted);font-size:12.5px">Showing first 200 of ${mergedRows.length.toLocaleString()} rows — Export includes all rows.</p>`:''}`;
  };
  const syncKeys=()=>{
    const cur=$('#cmKey').value;
    const set=new Map();
    for(const s of sources)for(const h of s.headers)if(!set.has(h.toLowerCase()))set.set(h.toLowerCase(),h);
    $('#cmKey').innerHTML='<option value="__all__">Entire Row (exact duplicate)</option>'+[...set.values()].map(h=>`<option value="${esc(h)}">Column: ${esc(h)}</option>`).join('');
    if([...set.values()].includes(cur))$('#cmKey').value=cur;
    else if(set.has('email'))$('#cmKey').value=set.get('email');
  };
  const addFiles=async fls=>{
    $('#cmErr').textContent='';
    try{
      for(const f of fls){
        const ext=(f.name.split('.').pop()||'').toLowerCase();
        const parsed=ext==='xlsx'?await parseXlsxBuffer(await f.arrayBuffer()):parseCsvText(await f.text(),ext==='tsv'?'\t':',');
        sources.push({name:f.name,...parsed});
      }
      syncKeys();recompute();
    }catch(e){$('#cmErr').textContent=e.message;}
  };
  const toCsv=(bom=true)=>{
    const cell=v=>{const s=String(v??'');return /[",\n\r]/.test(s)?`"${s.replace(/"/g,'""')}"`:s;};
    return (bom?'\uFEFF':'')+[mergedHeaders.map(cell).join(','),...mergedRows.map(r=>mergedHeaders.map(c=>cell(r[c])).join(','))].join('\r\n');
  };
  const d=$('#cmDrop'),f=$('#cmFiles');
  d.addEventListener('click',()=>f.click());
  d.addEventListener('dragover',e=>{e.preventDefault();d.classList.add('over');});
  d.addEventListener('dragleave',()=>d.classList.remove('over'));
  d.addEventListener('drop',e=>{e.preventDefault();d.classList.remove('over');addFiles(e.dataTransfer.files);});
  f.addEventListener('change',()=>addFiles(f.files));
  ['cmKey','cmKeep','cmCi','cmSrcCol'].forEach(id=>$('#'+id).addEventListener('change',recompute));
  $('#cmClear').addEventListener('click',()=>{sources=[];recompute();});
  $('#cmSample').addEventListener('click',()=>{
    sources=[
      {name:'leads-q1.csv',...parseCsvText('Name,Email,City\nAlice Chan,alice@acme.hk,Hong Kong\nBob Lee,bob@beta.io,Taipei\nCarol Ho,carol@gamma.co,Singapore')},
      {name:'leads-q2.csv',...parseCsvText('email,Name,Plan\nALICE@ACME.HK,Alice Chan,Pro\ndavid@delta.dev,David Wong,Starter')},
      {name:'leads-event.csv',...parseCsvText('Name,Email,City,Plan\nBob Lee,bob@beta.io,Taipei,Enterprise\nEva Ng,eva@omega.hk,Hong Kong,Pro')}
    ];
    syncKeys();recompute();
  });
  $('#cmDlCsv').addEventListener('click',()=>download('merged-deduped.csv',toCsv(true),'text/csv;charset=utf-8'));
  $('#cmDlJson').addEventListener('click',()=>download('merged-deduped.json',JSON.stringify(mergedRows,null,2),'application/json'));
  $('#cmCopy').addEventListener('click',()=>copyText(toCsv(false)));
};

/* ---------- v0.10.0: Webcam, Mic & Speaker Test (+ Dead-Pixel Screen Check) ---------- */
IMPL['av-hardware-test']=()=>{
  let camStream=null,micStream=null,micAc=null,micRaf=0,rec=null,recChunks=[],recUrl=null,spkAc=null;
  box.innerHTML=`
  <div style="margin-bottom:10px"><span class="badge badge-safe">🔒 100% Local Hardware Check · Nothing is recorded to any server</span></div>
  <div class="row" style="align-items:start">
    <div class="tool-box" style="padding:14px">
      <div class="demo-head" style="margin-bottom:8px"><strong>📷 1. Webcam Test</strong><span id="avCamInfo" class="badge">Idle</span></div>
      <div class="btns" style="margin:6px 0">
        <button type="button" class="btn primary btn-sm" id="avCamStart">Start Camera</button>
        <button type="button" class="btn btn-sm" id="avCamStop" disabled>Stop</button>
        <label style="display:flex;gap:5px;align-items:center;font-size:13px;cursor:pointer"><input type="checkbox" id="avMirror" checked> Mirror</label>
        <button type="button" class="btn btn-sm" id="avSnap" disabled>📸 Snapshot</button>
      </div>
      <video id="avVid" autoplay playsinline muted style="width:100%;max-height:240px;border-radius:10px;background:#0f172a;transform:scaleX(-1)"></video>
      <p class="err" id="avCamErr"></p>
    </div>

    <div class="tool-box" style="padding:14px">
      <div class="demo-head" style="margin-bottom:8px"><strong>🎙 2. Microphone Test</strong><span id="avMicInfo" class="badge">Idle</span></div>
      <div class="btns" style="margin:6px 0">
        <button type="button" class="btn primary btn-sm" id="avMicStart">Start Mic</button>
        <button type="button" class="btn btn-sm" id="avMicStop" disabled>Stop</button>
        <button type="button" class="btn btn-sm" id="avMicRec" disabled>⏺ Record 5s Playback</button>
      </div>
      <canvas id="avVu" width="420" height="72" style="width:100%;height:72px;border-radius:10px;background:#14101f;border:1px solid var(--line)"></canvas>
      <audio id="avMicPlay" controls hidden style="width:100%;margin-top:8px"></audio>
      <p class="err" id="avMicErr"></p>
    </div>
  </div>

  <div class="row" style="margin-top:12px;align-items:start">
    <div class="tool-box" style="padding:14px">
      <div class="demo-head" style="margin-bottom:8px"><strong>🔊 3. Speaker &amp; Stereo L/R Test</strong><span id="avSpkInfo" class="badge">Ready</span></div>
      <div class="btns" style="margin:6px 0">
        <button type="button" class="btn primary btn-sm" id="avLeft">◀ Left Channel</button>
        <button type="button" class="btn primary btn-sm" id="avRight">Right Channel ▶</button>
        <button type="button" class="btn btn-sm" id="avBoth">◀ Both L+R ▶</button>
        <button type="button" class="btn btn-sm" id="avSweep">〰 Freq Sweep</button>
      </div>
      <p style="color:var(--muted);font-size:12.5px;margin:4px 0 0">Uses Web Audio <code>StereoPannerNode</code> to isolate left &amp; right channels — works without microphone permissions.</p>
    </div>

    <div class="tool-box" style="padding:14px">
      <div class="demo-head" style="margin-bottom:8px"><strong>🖥 4. Screen Dead-Pixel Test</strong><span class="badge">6 Colors</span></div>
      <div class="btns" style="margin:6px 0">
        <button type="button" class="btn primary btn-sm" id="avPixelStart">Start Fullscreen Color Check</button>
      </div>
      <p style="color:var(--muted);font-size:12.5px;margin:4px 0 0">Cycles pure Red, Green, Blue, White, Black, and Gray fullscreen. Click or press <kbd>Space</kbd> to advance, <kbd>Esc</kbd> to exit.</p>
    </div>
  </div>`;

  const stopCam=()=>{
    if(camStream){camStream.getTracks().forEach(t=>t.stop());camStream=null;}
    $('#avVid').srcObject=null;$('#avCamStop').disabled=true;$('#avSnap').disabled=true;$('#avCamInfo').textContent='Stopped';
  };
  const stopMic=()=>{
    if(micRaf){cancelAnimationFrame(micRaf);micRaf=0;}
    if(micStream){micStream.getTracks().forEach(t=>t.stop());micStream=null;}
    if(micAc){try{micAc.close();}catch{}micAc=null;}
    $('#avMicStop').disabled=true;$('#avMicRec').disabled=true;$('#avMicInfo').textContent='Stopped';
  };
  window.addEventListener('beforeunload',()=>{stopCam();stopMic();});
  $('#avMirror').addEventListener('change',()=>{$('#avVid').style.transform=$('#avMirror').checked?'scaleX(-1)':'none';});
  $('#avCamStart').addEventListener('click',async()=>{
    $('#avCamErr').textContent='';stopCam();
    try{
      camStream=await navigator.mediaDevices.getUserMedia({video:{width:{ideal:1280},height:{ideal:720}},audio:false});
      const v=$('#avVid');v.srcObject=camStream;
      const s=camStream.getVideoTracks()[0]?.getSettings()||{};
      $('#avCamInfo').textContent=`Live · ${s.width||'?'}×${s.height||'?'} ${s.frameRate?Math.round(s.frameRate)+'fps':''}`;
      $('#avCamStop').disabled=false;$('#avSnap').disabled=false;
    }catch(e){$('#avCamErr').textContent='Camera unavailable or permission denied: '+e.message;}
  });
  $('#avCamStop').addEventListener('click',stopCam);
  $('#avSnap').addEventListener('click',()=>{
    const v=$('#avVid');if(!v.videoWidth)return;
    const c=document.createElement('canvas');c.width=v.videoWidth;c.height=v.videoHeight;
    const ctx=c.getContext('2d');
    if($('#avMirror').checked){ctx.translate(c.width,0);ctx.scale(-1,1);}
    ctx.drawImage(v,0,0);
    c.toBlob(b=>download('webcam-test.png',b,'image/png'),'image/png');
  });

  $('#avMicStart').addEventListener('click',async()=>{
    $('#avMicErr').textContent='';stopMic();
    try{
      micStream=await navigator.mediaDevices.getUserMedia({audio:true,video:false});
      micAc=new (window.AudioContext||window.webkitAudioContext)();
      const src=micAc.createMediaStreamSource(micStream);
      const an=micAc.createAnalyser();an.fftSize=512;src.connect(an);
      const data=new Uint8Array(an.frequencyBinCount);
      const cv=$('#avVu'),ctx=cv.getContext('2d');
      $('#avMicStop').disabled=false;$('#avMicRec').disabled=false;$('#avMicInfo').textContent='Listening…';
      const draw=()=>{
        if(!micStream)return;
        an.getByteTimeDomainData(data);
        let rms=0;for(let i=0;i<data.length;i++){const x=(data[i]-128)/128;rms+=x*x;}
        rms=Math.sqrt(rms/data.length);
        const pct=Math.min(100,Math.round(rms*260));
        $('#avMicInfo').textContent=`Level: ${pct}%`;
        ctx.fillStyle='#14101f';ctx.fillRect(0,0,cv.width,cv.height);
        ctx.fillStyle=pct>75?'#fb7185':pct>30?'#4ade80':'#a78bfa';
        ctx.fillRect(0,cv.height-12,cv.width*(pct/100),12);
        ctx.strokeStyle='#f5c542';ctx.lineWidth=2;ctx.beginPath();
        for(let i=0;i<data.length;i++){const x=(i/data.length)*cv.width,y=(data[i]/255)*(cv.height-14);i?ctx.lineTo(x,y):ctx.moveTo(x,y);}
        ctx.stroke();
        micRaf=requestAnimationFrame(draw);
      };
      draw();
    }catch(e){$('#avMicErr').textContent='Microphone unavailable or permission denied: '+e.message;}
  });
  $('#avMicStop').addEventListener('click',stopMic);
  $('#avMicRec').addEventListener('click',()=>{
    if(!micStream)return;
    recChunks=[];rec=new MediaRecorder(micStream);
    rec.ondataavailable=e=>{if(e.data.size)recChunks.push(e.data);};
    rec.onstop=()=>{
      if(recUrl)URL.revokeObjectURL(recUrl);
      recUrl=URL.createObjectURL(new Blob(recChunks,{type:rec.mimeType||'audio/webm'}));
      const a=$('#avMicPlay');a.src=recUrl;a.hidden=false;a.play().catch(()=>{});
      $('#avMicRec').disabled=false;$('#avMicRec').textContent='⏺ Record 5s Playback';
    };
    rec.start();$('#avMicRec').disabled=true;$('#avMicRec').textContent='Recording 5s…';
    setTimeout(()=>{if(rec&&rec.state==='recording')rec.stop();},5000);
  });

  let spkTimer=0;
  const playTone=async(pan,freqStart,freqEnd,dur,label)=>{
    if(!spkAc)spkAc=new (window.AudioContext||window.webkitAudioContext)();
    if(spkAc.state==='suspended')await spkAc.resume();
    const osc=spkAc.createOscillator(),gain=spkAc.createGain(),panner=spkAc.createStereoPanner();
    panner.pan.value=pan;osc.type='sine';
    const now=spkAc.currentTime;
    osc.frequency.setValueAtTime(freqStart,now);
    if(freqEnd!==freqStart)osc.frequency.exponentialRampToValueAtTime(freqEnd,now+dur);
    gain.gain.setValueAtTime(0.001,now);gain.gain.linearRampToValueAtTime(0.22,now+0.04);
    gain.gain.setValueAtTime(0.22,now+dur-0.08);gain.gain.linearRampToValueAtTime(0.001,now+dur);
    osc.connect(gain);gain.connect(panner);panner.connect(spkAc.destination);
    osc.start(now);osc.stop(now+dur);
    clearTimeout(spkTimer);
    $('#avSpkInfo').textContent=`Playing: ${label}`;
    spkTimer=setTimeout(()=>{$('#avSpkInfo').textContent='Ready';},dur*1000+50);
  };
  $('#avLeft').addEventListener('click',()=>playTone(-1,440,440,0.8,'Left channel'));
  $('#avRight').addEventListener('click',()=>playTone(1,554.37,554.37,0.8,'Right channel'));
  $('#avBoth').addEventListener('click',()=>playTone(0,523.25,523.25,0.8,'Both L+R'));
  $('#avSweep').addEventListener('click',()=>playTone(0,200,2000,1.4,'200Hz → 2kHz sweep'));

  $('#avPixelStart').addEventListener('click',()=>{
    const colors=[['#ff0000','Red'],['#00ff00','Green'],['#0000ff','Blue'],['#ffffff','White'],['#000000','Black'],['#808080','Gray']];
    let idx=0;
    const ov=document.createElement('div');
    ov.id='avPixelOverlay';
    ov.style.cssText='position:fixed;inset:0;z-index:9999;cursor:pointer;display:flex;align-items:flex-end;justify-content:center;padding:24px';
    const hint=document.createElement('span');
    hint.style.cssText='background:rgba(0,0,0,.6);color:#fff;padding:6px 14px;border-radius:999px;font:600 13px system-ui';
    ov.appendChild(hint);
    const paint=()=>{ov.style.background=colors[idx][0];hint.textContent=`${colors[idx][1]} (${idx+1}/${colors.length}) — Click / Space next · Esc exit`;};
    const close=()=>{document.removeEventListener('keydown',onKey);if(document.fullscreenElement)document.exitFullscreen().catch(()=>{});ov.remove();};
    const next=()=>{idx=(idx+1)%colors.length;paint();};
    const onKey=e=>{if(e.key==='Escape')close();else if(e.key===' '||e.key==='ArrowRight'){e.preventDefault();next();}};
    ov.addEventListener('click',next);
    document.addEventListener('keydown',onKey);
    document.body.appendChild(ov);paint();
    ov.requestFullscreen?.().catch(()=>{});
  });
};

/* ---------- v0.10.0: QR Code Scanner (Safe, Camera / Screenshot / Ctrl+V, jsQR fallback) ---------- */
IMPL['qr-scanner']=()=>{
  const JSQR_CDNS=['https://cdn.jsdelivr.net/npm/jsqr@1.4.0/dist/jsQR.min.js','https://unpkg.com/jsqr@1.4.0/dist/jsQR.js'];
  let camStream=null,scanTimer=0;
  box.innerHTML=`
  <div style="margin-bottom:10px"><span class="badge badge-safe">🔒 100% Local · Never auto-opens URLs · Classifies Wi-Fi, vCard, OTP &amp; Links</span></div>
  <div class="drop" id="qsDrop">Drop a QR image, click to choose, or press <kbd>Ctrl V</kbd> to paste a screenshot<br><small>Decodes locally using native BarcodeDetector or jsQR (Apache-2.0)</small></div>
  <input type="file" id="qsFile" accept="image/*" hidden>
  <div class="btns" style="margin:10px 0">
    <button type="button" class="btn btn-sm" id="qsSample">Generate &amp; scan sample Wi-Fi QR</button>
    <button type="button" class="btn btn-sm" id="qsCamStart">📷 Scan with Camera</button>
    <button type="button" class="btn btn-sm" id="qsCamStop" hidden>Stop Camera</button>
  </div>
  <video id="qsVid" autoplay playsinline muted hidden style="width:100%;max-height:300px;border-radius:12px;background:#000;margin-bottom:10px"></video>
  <p id="qsStatus" style="color:var(--muted);font-size:13.5px;margin:4px 0"></p>
  <p class="err" id="qsErr"></p>
  <div id="qsOut"></div>`;

  const classifyQr=raw=>{
    const s=String(raw||'').trim();
    if(/^https?:\/\//i.test(s)){
      let host='',warn='';
      try{
        const u=new URL(s);host=u.hostname;
        if(u.protocol==='http:')warn='Unencrypted HTTP link.';
        if(/xn--/i.test(host))warn='Punycode/IDN domain detected — inspect carefully for lookalike spoofing.';
        if(/^(bit\.ly|tinyurl\.com|t\.co|rb\.gy|short\.io)$/i.test(host))warn='URL shortener — destination hidden until opened.';
      }catch{}
      return {kind:'URL',badge:'badge-sandbox',fields:[['Domain',host||'—'],['Full URL',s]],warn,openUrl:s};
    }
    if(/^WIFI:/i.test(s)){
      const pick=k=>{const m=s.match(new RegExp(k+':([^;\\\\]*(?:\\\\.[^;\\\\]*)*);','i'));return m?m[1].replace(/\\([\\;,:"])/g,'$1'):'';};
      const ssid=pick('S'),pass=pick('P'),sec=pick('T')||'WPA';
      return {kind:'Wi-Fi Network',badge:'badge-safe',fields:[['Network (SSID)',ssid||'—'],['Security',sec],['Password',pass||'(none)']],copyExtra:pass};
    }
    if(/^BEGIN:VCARD/i.test(s)){
      const grab=k=>{const m=s.match(new RegExp('^'+k+'[^:]*:(.+)$','im'));return m?m[1].trim():'';};
      return {kind:'vCard Contact',badge:'badge-safe',fields:[['Name',grab('FN')||grab('N')||'—'],['Phone',grab('TEL')||'—'],['Email',grab('EMAIL')||'—'],['Org',grab('ORG')||'—']]};
    }
    if(/^otpauth:\/\//i.test(s)){
      let issuer='',acct='';
      try{const u=new URL(s);issuer=u.searchParams.get('issuer')||'';acct=decodeURIComponent(u.pathname.replace(/^\/+/,''));}catch{}
      return {kind:'2FA / OTP Seed',badge:'badge-warn',fields:[['Account',acct||'—'],['Issuer',issuer||'—']],warn:'Contains a secret 2FA seed — do not share this QR code!'};
    }
    if(/^mailto:/i.test(s))return {kind:'Email',badge:'badge-safe',fields:[['Address',s.replace(/^mailto:/i,'')]]};
    if(/^tel:/i.test(s))return {kind:'Phone',badge:'badge-safe',fields:[['Number',s.replace(/^tel:/i,'')]]};
    return {kind:'Plain Text',badge:'',fields:[['Content',s]]};
  };
  const renderResult=raw=>{
    const info=classifyQr(raw);
    $('#qsOut').innerHTML=`
      <div class="tool-box" style="padding:14px;margin-top:10px">
        <div class="demo-head" style="margin-bottom:8px"><strong>Decoded QR Payload</strong><span class="badge ${info.badge}">${esc(info.kind)}</span></div>
        ${info.warn?`<div class="trust-banner" style="margin:6px 0 10px"><strong>⚠ Safety Check</strong><p style="margin:2px 0 0">${esc(info.warn)}</p></div>`:''}
        <table class="kv">${info.fields.map(([k,v])=>`<tr><td>${esc(k)}</td><td style="word-break:break-all">${esc(v)}</td></tr>`).join('')}</table>
        <details style="margin-top:8px"><summary style="cursor:pointer;color:var(--muted);font-size:12.5px">Raw Payload</summary><div class="out" style="margin-top:4px;font-size:12.5px">${esc(raw)}</div></details>
        <div class="btns" style="margin-top:10px">
          <button type="button" class="btn primary btn-sm" id="qsCopyRaw">Copy Payload</button>
          ${info.copyExtra?`<button type="button" class="btn btn-sm" id="qsCopyPw">Copy Wi-Fi Password</button>`:''}
          ${info.openUrl?`<a class="btn btn-sm" href="${esc(info.openUrl)}" target="_blank" rel="noopener noreferrer">Open URL Manually ↗</a>`:''}
        </div>
      </div>`;
    $('#qsCopyRaw').addEventListener('click',()=>copyText(raw));
    $('#qsCopyPw')?.addEventListener('click',()=>copyText(info.copyExtra));
  };
  const decodeCanvas=async cv=>{
    if('BarcodeDetector' in window){
      try{
        const det=new window.BarcodeDetector({formats:['qr_code']});
        const hits=await det.detect(cv);
        if(hits&&hits.length&&hits[0].rawValue)return hits[0].rawValue;
      }catch{}
    }
    const jsQR=await loadExternalScript(JSQR_CDNS,()=>window.jsQR);
    const id=cv.getContext('2d').getImageData(0,0,cv.width,cv.height);
    const res=jsQR(id.data,id.width,id.height,{inversionAttempts:'attemptBoth'});
    return res?res.data:null;
  };
  const scanImageBlob=async blob=>{
    if(!blob)return;
    $('#qsErr').textContent='';$('#qsStatus').textContent='Decoding QR code locally…';
    try{
      const bmp=await createImageBitmap(blob);
      const cv=document.createElement('canvas');cv.width=bmp.width;cv.height=bmp.height;
      cv.getContext('2d').drawImage(bmp,0,0);bmp.close();
      const val=await decodeCanvas(cv);
      if(!val)throw new Error('No QR code found in this image. Try cropping closer or increasing contrast.');
      $('#qsStatus').textContent='✓ QR code decoded locally (never auto-opened).';
      renderResult(val);
    }catch(e){$('#qsErr').textContent=e.message;$('#qsStatus').textContent='';}
  };
  const stopCam=()=>{
    if(scanTimer){clearInterval(scanTimer);scanTimer=0;}
    if(camStream){camStream.getTracks().forEach(t=>t.stop());camStream=null;}
    $('#qsVid').hidden=true;$('#qsCamStop').hidden=true;$('#qsCamStart').hidden=false;
  };
  window.addEventListener('beforeunload',stopCam);
  $('#qsCamStart').addEventListener('click',async()=>{
    $('#qsErr').textContent='';
    try{
      camStream=await navigator.mediaDevices.getUserMedia({video:{facingMode:'environment'},audio:false});
      const v=$('#qsVid');v.srcObject=camStream;v.hidden=false;$('#qsCamStart').hidden=true;$('#qsCamStop').hidden=false;
      $('#qsStatus').textContent='Scanning camera feed locally…';
      scanTimer=setInterval(async()=>{
        if(!v.videoWidth)return;
        const c=document.createElement('canvas');c.width=v.videoWidth;c.height=v.videoHeight;
        c.getContext('2d').drawImage(v,0,0);
        const val=await decodeCanvas(c).catch(()=>null);
        if(val){stopCam();$('#qsStatus').textContent='✓ QR code scanned from camera!';renderResult(val);}
      },300);
    }catch(e){$('#qsErr').textContent='Camera unavailable: '+e.message;}
  });
  $('#qsCamStop').addEventListener('click',stopCam);
  const d=$('#qsDrop'),f=$('#qsFile');
  d.addEventListener('click',()=>f.click());
  d.addEventListener('dragover',e=>{e.preventDefault();d.classList.add('over');});
  d.addEventListener('dragleave',()=>d.classList.remove('over'));
  d.addEventListener('drop',e=>{e.preventDefault();d.classList.remove('over');scanImageBlob(e.dataTransfer.files[0]);});
  f.addEventListener('change',()=>scanImageBlob(f.files[0]));
  document.addEventListener('paste',e=>{
    if(document.body.dataset.tool!=='qr-scanner')return;
    const it=[...(e.clipboardData?.items||[])].find(x=>x.type.startsWith('image/'));
    if(it)scanImageBlob(it.getAsFile());
  });
  $('#qsSample').addEventListener('click',()=>{
    const cv=window.wand.qr.toCanvas('WIFI:T:WPA;S:WandTools-Guest;P:LocalFirst2026;;',320);
    cv.toBlob(b=>scanImageBlob(b),'image/png');
  });
};

/* ---------- v0.10.0: HTML to Markdown (Safe Rich-Paste for LLMs, zero script execution) ---------- */
IMPL['html-to-markdown']=()=>{
  const SAMPLE=`<nav><a href="/">Skip Nav</a></nav>
<article>
  <h1>Quarterly Engineering Update</h1>
  <p>Pasting from <strong>Word</strong>, <em>Google Docs</em>, or web articles converts cleanly to <a href="https://wandtools.com">GFM Markdown</a> — scripts are <strong>never executed</strong>.</p>
  <script>alert('XSS blocked')</script>
  <table><thead><tr><th>Metric</th><th>Value</th></tr></thead><tbody><tr><td>Latency</td><td>0 ms (local)</td></tr><tr><td>Uploads</td><td>0 bytes</td></tr></tbody></table>
  <pre><code class="language-ts">export const localOnly = true;</code></pre>
</article>
<footer>Unsubscribe</footer>`;
  let view='raw';
  box.innerHTML=`
  <div style="margin-bottom:10px"><span class="badge badge-safe">🔒 Sandboxed Paste · Never executes &lt;script&gt; or onerror handlers · Zero uploads</span></div>
  <div class="btns" style="margin:0 0 8px">
    <button type="button" class="btn btn-sm" id="hmSample">Load sample HTML</button>
    <button type="button" class="btn btn-sm" id="hmClear">Clear</button>
    <label style="display:flex;gap:6px;align-items:center;font-size:13.5px;cursor:pointer"><input type="checkbox" id="hmClean" checked> Strip nav / footer / scripts</label>
    <label style="display:flex;gap:6px;align-items:center;font-size:13.5px;cursor:pointer"><input type="checkbox" id="hmNoLinks"> Compact (strip links &amp; images)</label>
  </div>
  <div class="row" style="align-items:start">
    <div>
      <label class="lbl">Paste Rich Text (from Word/Docs/Web) or Raw HTML</label>
      <textarea id="hmIn" style="min-height:220px" spellcheck="false" placeholder="Press Ctrl+V to paste formatted text from Word, Google Docs, or any webpage — or paste raw HTML…">${esc(SAMPLE)}</textarea>
    </div>
    <div>
      <div class="demo-head" style="margin-bottom:4px">
        <label class="lbl" style="margin:0">Clean GFM Markdown</label>
        <div class="btns" style="margin:0">
          <button type="button" class="btn btn-sm primary" data-hmv="raw">Markdown</button>
          <button type="button" class="btn btn-sm" data-hmv="prev">Preview</button>
        </div>
      </div>
      <textarea id="hmOut" style="min-height:220px" readonly spellcheck="false"></textarea>
      <div id="hmPrev" class="md-preview" style="min-height:220px" hidden></div>
    </div>
  </div>
  <div class="demo-head" style="margin-top:10px">
    <div id="hmStats" style="display:flex;gap:6px;flex-wrap:wrap"></div>
    <div class="btns" style="margin:0">
      <button type="button" class="btn primary btn-sm" id="hmCopy">Copy Markdown</button>
      <button type="button" class="btn btn-sm" id="hmDl">⬇ Download .md</button>
      <button type="button" class="btn btn-sm" id="hmTok">Token Counter →</button>
    </div>
  </div>
  <p style="color:var(--muted);font-size:13px;margin-top:8px">Need to convert <code>.docx</code> or <code>.pdf</code> files too? <a href="/tools/doc-to-markdown/">Document to Markdown for LLMs →</a></p>`;

  const run=()=>{
    const html=$('#hmIn').value;
    const md=window.wand.text.htmlToMarkdown(html,{
      stripBoilerplate:$('#hmClean').checked,
      stripLinks:$('#hmNoLinks').checked,
      stripImages:$('#hmNoLinks').checked
    });
    $('#hmOut').value=md;
    $('#hmPrev').innerHTML=simpleMdPreview(md);
    const inEst=window.wand.text.estimateTokens(html).o200k;
    const outEst=window.wand.text.estimateTokens(md).o200k;
    const saved=inEst>outEst?Math.round((1-outEst/inEst)*100):0;
    $('#hmStats').innerHTML=md
      ?`<span class="badge badge-safe">~${outEst.toLocaleString()} tokens (o200k)</span>`+(saved>0?`<span class="badge badge-sandbox">Saved ${saved}% tokens vs raw HTML (~${inEst.toLocaleString()} → ~${outEst.toLocaleString()})</span>`:'')
      :'';
  };
  $('#hmIn').addEventListener('paste',e=>{
    const html=e.clipboardData?.getData('text/html');
    if(html){e.preventDefault();$('#hmIn').value=html;run();}
  });
  ['hmIn','hmClean','hmNoLinks'].forEach(id=>$('#'+id).addEventListener('input',run));
  $$('[data-hmv]').forEach(b=>b.addEventListener('click',()=>{
    view=b.dataset.hmv;$$('[data-hmv]').forEach(x=>x.classList.toggle('primary',x===b));
    $('#hmOut').hidden=view!=='raw';$('#hmPrev').hidden=view!=='prev';
  }));
  $('#hmSample').addEventListener('click',()=>{$('#hmIn').value=SAMPLE;run();});
  $('#hmClear').addEventListener('click',()=>{$('#hmIn').value='';run();});
  $('#hmCopy').addEventListener('click',()=>copyText($('#hmOut').value));
  $('#hmDl').addEventListener('click',()=>download('converted.md',$('#hmOut').value,'text/markdown'));
  $('#hmTok').addEventListener('click',()=>{
    try{sessionStorage.setItem('wand_tok_in',$('#hmOut').value);}catch{}
    location.href='/tools/llm-token-counter/';
  });
  run();
};

/* ---------- v0.11.0: Vertical Video Maker (16:9 → 9:16 / 4:5 / 1:1 via FFmpeg WASM) ---------- */
IMPL['vertical-video-maker']=()=>{
  let srcFile=null,outUrl=null;
  const PRESETS={
    '9x16':{w:720,h:1280,label:'9:16 TikTok / Reels / Shorts (720×1280)'},
    '9x16hd':{w:1080,h:1920,label:'9:16 Full HD (1080×1920)'},
    '4x5':{w:720,h:900,label:'4:5 Instagram Feed (720×900)'},
    '1x1':{w:720,h:720,label:'1:1 Square Social (720×720)'}
  };
  box.innerHTML=`
  <div style="margin-bottom:10px"><span class="badge badge-safe">🔒 Local FFmpeg.wasm · 9:16 / 4:5 / 1:1 · Blurred Fill or Crop · Zero Watermark</span></div>
  <div class="drop" id="vvDrop">Drop a landscape 16:9 video (MP4, MOV, WebM, MKV…), or click to choose<br><small>Convert to vertical TikTok / Reels / Shorts with blurred background fill or center crop</small></div>
  <input type="file" id="vvFile" accept="video/*,.mp4,.mov,.webm,.mkv" hidden>
  <div class="btns" style="margin:10px 0">
    <button type="button" class="btn btn-sm" id="vvSample">🎬 Generate 2s 16:9 Test Video</button>
    <span id="vvMeta" style="color:var(--muted);font-size:13px;align-self:center"></span>
  </div>
  <div class="row" style="margin-top:8px">
    <div><label class="lbl">Target Aspect Ratio</label><select id="vvRatio">${Object.entries(PRESETS).map(([k,p])=>`<option value="${k}">${p.label}</option>`).join('')}</select></div>
    <div><label class="lbl">Framing Mode</label><select id="vvFit">
      <option value="blur" selected>Blurred Background Fill (模糊填邊)</option>
      <option value="crop">Center Crop (置中裁切滿版)</option>
      <option value="pad">Solid Color Bars (純色填邊)</option>
    </select></div>
    <div class="narrow" id="vvPadColWrap" hidden><label class="lbl">Bar Color</label><input type="color" id="vvPadCol" value="#14101f"></div>
  </div>
  <div class="btns" style="margin:12px 0">
    <button type="button" class="btn primary" id="vvRun" disabled>📱 Convert to Vertical MP4</button>
  </div>
  <div class="prog-track" id="vvProgWrap" hidden><div class="prog-fill" id="vvProg"></div></div>
  <p id="vvStatus" style="color:var(--muted);font-size:13.5px;margin:4px 0"></p>
  <p class="err" id="vvErr"></p>
  <div id="vvOut" class="tool-box" style="margin-top:12px;padding:14px;text-align:center" hidden></div>`;

  const setFile=f=>{
    if(!f)return;
    srcFile=f;$('#vvRun').disabled=false;$('#vvErr').textContent='';$('#vvOut').hidden=true;
    $('#vvMeta').textContent=`Selected: ${f.name} (${fmtSize(f.size)})`;
  };
  const d=$('#vvDrop'),f=$('#vvFile');
  d.addEventListener('click',()=>f.click());
  d.addEventListener('dragover',e=>{e.preventDefault();d.classList.add('over');});
  d.addEventListener('dragleave',()=>d.classList.remove('over'));
  d.addEventListener('drop',e=>{e.preventDefault();d.classList.remove('over');setFile(e.dataTransfer.files[0]);});
  f.addEventListener('change',()=>setFile(f.files[0]));
  $('#vvFit').addEventListener('change',()=>{$('#vvPadColWrap').hidden=$('#vvFit').value!=='pad';});
  $('#vvSample').addEventListener('click',async()=>{
    $('#vvStatus').textContent='Generating 2s 16:9 test video…';
    try{const fl=await generateSampleWebmVideo();setFile(fl);$('#vvStatus').textContent='✓ 16:9 test video ready. Click “Convert to Vertical MP4”.';}
    catch(e){$('#vvErr').textContent=e.message;}
  });
  $('#vvRun').addEventListener('click',async()=>{
    if(!srcFile)return;
    $('#vvErr').textContent='';$('#vvOut').hidden=true;$('#vvRun').disabled=true;$('#vvProgWrap').hidden=false;$('#vvProg').style.width='6%';
    try{
      const p=PRESETS[$('#vvRatio').value],fit=$('#vvFit').value;
      const inExt=(srcFile.name.split('.').pop()||'mp4').replace(/[^a-z0-9]/gi,'')||'mp4';
      let vf='';
      if(fit==='blur')vf=`split[bg][fg];[bg]scale=${p.w}:${p.h}:force_original_aspect_ratio=increase,crop=${p.w}:${p.h},boxblur=16:2[bgb];[fg]scale=${p.w}:${p.h}:force_original_aspect_ratio=decrease[fgs];[bgb][fgs]overlay=(W-w)/2:(H-h)/2`;
      else if(fit==='crop')vf=`scale=${p.w}:${p.h}:force_original_aspect_ratio=increase,crop=${p.w}:${p.h}`;
      else vf=`scale=${p.w}:${p.h}:force_original_aspect_ratio=decrease,pad=${p.w}:${p.h}:(ow-iw)/2:(oh-ih)/2:color=${$('#vvPadCol').value}`;
      const args=['-i','in.'+inExt,'-vf',vf,'-c:v','libx264','-preset','ultrafast','-crf','23','-pix_fmt','yuv420p','-c:a','aac','-b:a','128k','-movflags','+faststart','-y','out.mp4'];
      const res=await ffmpegRunJob({
        inName:'in.'+inExt,outName:'out.mp4',data:await srcFile.arrayBuffer(),args,
        onStatus:m=>{$('#vvStatus').textContent=m;},
        onProgress:pct=>{$('#vvProg').style.width=pct+'%';}
      });
      $('#vvProg').style.width='100%';
      const blob=new Blob([res.buffer],{type:'video/mp4'});
      if(outUrl)URL.revokeObjectURL(outUrl);outUrl=URL.createObjectURL(blob);
      const dlName=srcFile.name.replace(/\.[^.]+$/,'')+`-${$('#vvRatio').value}.mp4`;
      $('#vvStatus').textContent=`✓ Done in ${(res.convMs/1000).toFixed(2)}s (${p.w}×${p.h}, ${fmtSize(blob.size)}, zero watermark)`;
      $('#vvOut').hidden=false;
      $('#vvOut').innerHTML=`<div class="demo-head" style="margin-bottom:8px"><strong>${esc(dlName)}</strong><span class="badge badge-safe">${p.w}×${p.h} · ${fmtSize(blob.size)} · ${(res.convMs/1000).toFixed(2)}s</span></div><video controls src="${outUrl}" style="max-width:100%;max-height:380px;border-radius:10px;background:#000"></video><div class="btns" style="justify-content:center;margin-top:10px"><button type="button" class="btn primary" id="vvDl">⬇ Download ${esc(dlName)}</button></div>`;
      $('#vvDl').addEventListener('click',()=>download(dlName,blob,'video/mp4'));
    }catch(e){$('#vvErr').textContent=e.message;$('#vvStatus').textContent='';}
    finally{$('#vvRun').disabled=!srcFile;}
  });
};

/* ---------- v0.11.0: PNG to SVG Vectorizer (imagetracerjs Public Domain, unlimited) ---------- */
IMPL['png-to-svg']=()=>{
  const TRACER_CDNS=['https://cdn.jsdelivr.net/npm/imagetracerjs@1.2.6/imagetracer_v1.2.6.min.js','https://unpkg.com/imagetracerjs@1.2.6/imagetracer_v1.2.6.min.js'];
  let srcCv=null,lastSvg='',fileName='vector';
  box.innerHTML=`
  <div style="margin-bottom:10px"><span class="badge badge-safe">🔒 100% Local Vector Tracing · Unlimited Free · Zero Uploads</span></div>
  <div class="drop" id="psDrop">Drop a PNG, JPG, or WebP logo/icon, click to choose, or press <kbd>Ctrl V</kbd><br><small>Traces raster pixels into clean editable multi-color SVG paths locally</small></div>
  <input type="file" id="psFile" accept="image/*" hidden>
  <div class="btns" style="margin:10px 0">
    <button type="button" class="btn btn-sm" id="psSample">Load sample geometric logo</button>
  </div>
  <div id="psStage" hidden>
    <div class="row" style="margin:8px 0">
      <div class="narrow"><label class="lbl">Preset</label><select id="psPreset">
        <option value="logo" selected>Flat Logo / Icon (8 colors)</option>
        <option value="detail">Detailed (16 colors)</option>
        <option value="poster">Posterized (4 colors)</option>
        <option value="bw">Black &amp; White (2 colors)</option>
      </select></div>
      <div class="narrow"><label class="lbl">Colors: <span id="psColL">8</span></label><input type="range" id="psCol" min="2" max="32" value="8"></div>
      <div class="narrow"><label class="lbl">Smoothness: <span id="psSmL">1.0</span></label><input type="range" id="psSm" min="0.2" max="4" step="0.2" value="1"></div>
      <div class="narrow"><label class="lbl">Despeckle: <span id="psDsL">8</span></label><input type="range" id="psDs" min="0" max="32" value="8"></div>
    </div>
    <div class="btns" style="margin:8px 0">
      <button type="button" class="btn primary btn-sm" id="psTrace">✦ Vectorize to SVG</button>
      <button type="button" class="btn btn-sm" id="psCopy" disabled>Copy SVG Code</button>
      <button type="button" class="btn btn-sm" id="psDl" disabled>⬇ Download .svg</button>
    </div>
    <p id="psStat" style="color:var(--muted);font-size:13.5px;margin:4px 0"></p>
    <p class="err" id="psErr"></p>
    <div class="row" style="margin-top:10px;align-items:start">
      <div class="tool-box" style="padding:12px;text-align:center"><div class="lbl">Original Raster</div><canvas id="psOrig" style="max-width:100%;max-height:300px;border-radius:8px;background:repeating-conic-gradient(var(--chk1) 0% 25%,var(--chk2) 0% 50%) 0 0/18px 18px"></canvas></div>
      <div class="tool-box" style="padding:12px;text-align:center"><div class="lbl">Vectorized SVG</div><div id="psSvgOut" style="background:repeating-conic-gradient(var(--chk1) 0% 25%,var(--chk2) 0% 50%) 0 0/18px 18px;border-radius:8px;padding:8px;overflow:auto;max-height:316px"></div></div>
    </div>
  </div>`;

  const traceNow=async()=>{
    if(!srcCv)return;
    $('#psErr').textContent='';$('#psStat').textContent='Tracing vector paths locally…';
    try{
      const IT=await loadExternalScript(TRACER_CDNS,()=>window.ImageTracer);
      const t0=performance.now();
      const id=srcCv.getContext('2d').getImageData(0,0,srcCv.width,srcCv.height);
      const sm=Number($('#psSm').value)||1;
      const svg=IT.imagedataToSVG(id,{
        numberofcolors:Number($('#psCol').value)||8,
        ltres:sm,qtres:sm,pathomit:Number($('#psDs').value)||8,
        roundcoords:1,viewbox:true,desc:false
      });
      lastSvg=svg;
      const paths=(svg.match(/<path\b/g)||[]).length;
      $('#psSvgOut').innerHTML=svg;
      const svgEl=$('#psSvgOut svg');if(svgEl){svgEl.style.maxWidth='100%';svgEl.style.height='auto';svgEl.style.maxHeight='296px';}
      $('#psCopy').disabled=false;$('#psDl').disabled=false;
      $('#psStat').textContent=`✓ Vectorized in ${Math.round(performance.now()-t0)}ms · ${paths} SVG path(s) · ${fmtSize(svg.length)}`;
    }catch(e){$('#psErr').textContent=e.message;$('#psStat').textContent='';}
  };
  const setRaster=(cv,name)=>{
    srcCv=cv;fileName=(name||'vector').replace(/\.[^.]+$/,'');
    const o=$('#psOrig');o.width=cv.width;o.height=cv.height;o.getContext('2d').drawImage(cv,0,0);
    $('#psStage').hidden=false;traceNow();
  };
  const loadFile=async f=>{
    if(!f||!f.type.startsWith('image/'))return;
    const bmp=await createImageBitmap(f);
    const s=Math.min(1,768/Math.max(bmp.width,bmp.height));
    const c=document.createElement('canvas');c.width=Math.round(bmp.width*s);c.height=Math.round(bmp.height*s);
    c.getContext('2d').drawImage(bmp,0,0,c.width,c.height);bmp.close();
    setRaster(c,f.name);
  };
  const d=$('#psDrop'),f=$('#psFile');
  d.addEventListener('click',()=>f.click());
  d.addEventListener('dragover',e=>{e.preventDefault();d.classList.add('over');});
  d.addEventListener('dragleave',()=>d.classList.remove('over'));
  d.addEventListener('drop',e=>{e.preventDefault();d.classList.remove('over');loadFile(e.dataTransfer.files[0]);});
  f.addEventListener('change',()=>loadFile(f.files[0]));
  document.addEventListener('paste',e=>{
    if(document.body.dataset.tool!=='png-to-svg')return;
    const it=[...(e.clipboardData?.items||[])].find(x=>x.type.startsWith('image/'));
    if(it)loadFile(it.getAsFile());
  });
  $('#psPreset').addEventListener('change',()=>{
    const map={logo:[8,1,8],detail:[16,0.6,4],poster:[4,1.6,12],bw:[2,1.2,10]};
    const [c,s,ds]=map[$('#psPreset').value];
    $('#psCol').value=c;$('#psSm').value=s;$('#psDs').value=ds;
    $('#psColL').textContent=c;$('#psSmL').textContent=s;$('#psDsL').textContent=ds;
    traceNow();
  });
  ['psCol','psSm','psDs'].forEach(id=>$('#'+id).addEventListener('input',()=>{
    $('#psColL').textContent=$('#psCol').value;$('#psSmL').textContent=$('#psSm').value;$('#psDsL').textContent=$('#psDs').value;
  }));
  $('#psTrace').addEventListener('click',traceNow);
  $('#psCopy').addEventListener('click',()=>copyText(lastSvg));
  $('#psDl').addEventListener('click',()=>download(`${fileName}.svg`,lastSvg,'image/svg+xml'));
  $('#psSample').addEventListener('click',()=>{
    const c=document.createElement('canvas');c.width=360;c.height=360;
    const ctx=c.getContext('2d');ctx.fillStyle='#141024';ctx.fillRect(0,0,360,360);
    ctx.strokeStyle='#f5c542';ctx.lineWidth=30;ctx.lineCap='round';ctx.beginPath();ctx.moveTo(85,275);ctx.lineTo(225,135);ctx.stroke();
    ctx.fillStyle='#a78bfa';ctx.beginPath();ctx.moveTo(265,55);ctx.lineTo(282,95);ctx.lineTo(322,112);ctx.lineTo(282,129);ctx.lineTo(265,169);ctx.lineTo(248,129);ctx.lineTo(208,112);ctx.lineTo(248,95);ctx.closePath();ctx.fill();
    ctx.fillStyle='#ffffff';ctx.beginPath();ctx.arc(265,112,16,0,Math.PI*2);ctx.fill();
    setRaster(c,'wandtools-logo.png');
  });
};

/* ---------- v0.11.0: PDF Annotator (Highlight / Pen / Sticky Notes — Non-Destructive) ---------- */
IMPL['pdf-annotator']=()=>{
  let pdfBytes=null,pdfName='document',pdfDocJs=null,numPages=0,curPage=1,basePageCv=null;
  let tool='highlight',annotsByPage={}; // { [p]: [{type:'highlight'|'pen'|'note', ...}] }
  let dragS=null,dragC=null,penPts=null;

  box.innerHTML=`
  <div style="margin-bottom:10px"><span class="badge badge-safe">🔒 Non-Destructive PDF Annotations · Original text stays 100% selectable · Zero uploads</span></div>
  <div class="drop" id="paDrop">Drop a PDF here, or click to choose<br><small>Add translucent highlights, freehand pen ink &amp; sticky notes locally</small></div>
  <input type="file" id="paFile" accept="application/pdf,.pdf" hidden>
  <div class="btns" style="margin:10px 0">
    <button type="button" class="btn btn-sm" id="paSample">Load sample 2-page PDF</button>
  </div>
  <div id="paStage" hidden>
    <div class="btns" style="margin:8px 0">
      <button type="button" class="btn btn-sm primary" data-patool="highlight">🖍 Highlight</button>
      <button type="button" class="btn btn-sm" data-patool="pen">✏ Freehand Pen</button>
      <button type="button" class="btn btn-sm" data-patool="note">📌 Sticky Note</button>
      <select id="paCol" style="max-width:130px;padding:6px 8px;font-size:13px">
        <option value="#facc15" selected>Yellow</option><option value="#4ade80">Green</option>
        <option value="#f472b6">Pink</option><option value="#38bdf8">Blue</option>
        <option value="#ef4444">Red</option><option value="#111827">Black</option>
      </select>
      <button type="button" class="btn btn-sm" id="paUndo">↩ Undo</button>
      <button type="button" class="btn btn-sm" id="paClear">Clear Page</button>
    </div>
    <div id="paNoteBar" hidden style="margin:6px 0">
      <label class="lbl">Sticky Note Text (click anywhere on the PDF page to place)</label>
      <input type="text" id="paNoteTxt" value="Check this clause before signing">
    </div>
    <div class="demo-head" style="margin:8px 0">
      <span id="paCount" class="badge">0 annotations</span>
      <div style="display:flex;gap:6px;align-items:center">
        <button type="button" class="btn btn-sm" id="paPrev">‹</button>
        <span id="paPgLbl" style="font-size:13px;color:var(--muted)">Page 1 / 1</span>
        <button type="button" class="btn btn-sm" id="paNext">›</button>
      </div>
    </div>
    <div style="text-align:center"><div class="sig-stage"><canvas id="paCv"></canvas></div></div>
    <div id="paNotesList" style="margin-top:10px"></div>
    <div class="btns" style="margin-top:12px">
      <button type="button" class="btn primary" id="paExport">⬇ Download Annotated PDF</button>
    </div>
  </div>
  <p id="paStatus" style="color:var(--muted);font-size:13.5px;margin:6px 0"></p>
  <p class="err" id="paErr"></p>`;

  const hexRgb=h=>[parseInt(h.slice(1,3),16)/255,parseInt(h.slice(3,5),16)/255,parseInt(h.slice(5,7),16)/255];
  const drawOverlay=()=>{
    if(!basePageCv)return;
    const cv=$('#paCv');cv.width=basePageCv.width;cv.height=basePageCv.height;
    const ctx=cv.getContext('2d');ctx.drawImage(basePageCv,0,0);
    const list=[...(annotsByPage[curPage]||[])];
    if(tool==='highlight'&&dragS&&dragC)list.push({type:'highlight',x:Math.min(dragS.x,dragC.x),y:Math.min(dragS.y,dragC.y),w:Math.abs(dragC.x-dragS.x),h:Math.abs(dragC.y-dragS.y),color:$('#paCol').value});
    if(tool==='pen'&&penPts&&penPts.length>1)list.push({type:'pen',pts:penPts,color:$('#paCol').value});
    let noteNum=0;
    for(const a of list){
      ctx.save();
      if(a.type==='highlight'){
        ctx.globalAlpha=0.38;ctx.fillStyle=a.color;
        ctx.fillRect(a.x*cv.width,a.y*cv.height,a.w*cv.width,a.h*cv.height);
      }else if(a.type==='pen'&&a.pts.length>1){
        ctx.strokeStyle=a.color;ctx.lineWidth=3;ctx.lineCap='round';ctx.lineJoin='round';
        ctx.beginPath();
        a.pts.forEach((p,i)=>i?ctx.lineTo(p.x*cv.width,p.y*cv.height):ctx.moveTo(p.x*cv.width,p.y*cv.height));
        ctx.stroke();
      }else if(a.type==='note'){
        noteNum++;
        const nx=a.x*cv.width,ny=a.y*cv.height;
        ctx.fillStyle='#fef08a';ctx.strokeStyle='#ca8a04';ctx.lineWidth=2;
        ctx.fillRect(nx,ny,160,44);ctx.strokeRect(nx,ny,160,44);
        ctx.fillStyle='#1e293b';ctx.font='bold 12px system-ui';ctx.fillText(`#${noteNum} Note`,nx+8,ny+16);
        ctx.font='11px system-ui';ctx.fillText(String(a.text||'').slice(0,22),nx+8,ny+33);
      }
      ctx.restore();
    }
    const tot=Object.values(annotsByPage).reduce((s,arr)=>s+arr.length,0);
    $('#paCount').textContent=`${tot} annotation(s) · ${(annotsByPage[curPage]||[]).length} on p.${curPage}`;
    const notes=(annotsByPage[curPage]||[]).filter(a=>a.type==='note');
    $('#paNotesList').innerHTML=notes.length?`<div class="zip-list">${notes.map((n,i)=>`<div class="zip-row"><span>📌 <strong>Note #${i+1} (p.${curPage}):</strong> ${esc(n.text)}</span></div>`).join('')}</div>`:'';
  };
  const renderPage=async pNum=>{
    if(!pdfDocJs)return;
    curPage=Math.max(1,Math.min(numPages,pNum));
    $('#paPgLbl').textContent=`Page ${curPage} / ${numPages}`;
    const page=await pdfDocJs.getPage(curPage);
    const vp1=page.getViewport({scale:1});
    const maxW=Math.min(680,Math.max(300,box.clientWidth-60));
    const vp=page.getViewport({scale:maxW/vp1.width});
    const off=document.createElement('canvas');off.width=Math.round(vp.width);off.height=Math.round(vp.height);
    const oCtx=off.getContext('2d');oCtx.fillStyle='#fff';oCtx.fillRect(0,0,off.width,off.height);
    await page.render({canvasContext:oCtx,viewport:vp}).promise;
    basePageCv=off;drawOverlay();
  };
  const loadPdf=async(bytes,name)=>{
    $('#paErr').textContent='';$('#paStatus').textContent='Loading PDF.js preview…';
    try{
      pdfBytes=bytes;pdfName=(name||'document').replace(/\.pdf$/i,'');annotsByPage={};
      const lib=await ensurePdfJs();
      pdfDocJs=await lib.getDocument({data:bytes.slice()}).promise;
      numPages=pdfDocJs.numPages;curPage=1;$('#paStage').hidden=false;
      await renderPage(1);
      $('#paStatus').textContent=`✓ Loaded ${name} (${numPages} page(s)). Choose Highlight, Pen, or Sticky Note.`;
    }catch(e){$('#paErr').textContent=e.message;$('#paStatus').textContent='';}
  };
  const cv=$('#paCv');
  const pt=e=>{const r=cv.getBoundingClientRect();return{x:Math.max(0,Math.min(1,(e.clientX-r.left)/r.width)),y:Math.max(0,Math.min(1,(e.clientY-r.top)/r.height))};};
  cv.addEventListener('pointerdown',e=>{
    if(!basePageCv)return;
    const p=pt(e);
    if(tool==='note'){
      const txt=$('#paNoteTxt').value.trim()||'Note';
      (annotsByPage[curPage]=annotsByPage[curPage]||[]).push({type:'note',x:Math.min(0.74,p.x),y:Math.min(0.92,p.y),text:txt});
      drawOverlay();return;
    }
    cv.setPointerCapture(e.pointerId);
    if(tool==='highlight'){dragS=p;dragC=p;}
    else if(tool==='pen'){penPts=[p];}
  });
  cv.addEventListener('pointermove',e=>{
    if(tool==='highlight'&&dragS){dragC=pt(e);drawOverlay();}
    else if(tool==='pen'&&penPts){penPts.push(pt(e));drawOverlay();}
  });
  cv.addEventListener('pointerup',()=>{
    if(tool==='highlight'&&dragS&&dragC){
      const x=Math.min(dragS.x,dragC.x),y=Math.min(dragS.y,dragC.y),w=Math.abs(dragC.x-dragS.x),h=Math.abs(dragC.y-dragS.y);
      if(w>0.01&&h>0.008)(annotsByPage[curPage]=annotsByPage[curPage]||[]).push({type:'highlight',x,y,w,h,color:$('#paCol').value});
    }else if(tool==='pen'&&penPts&&penPts.length>1){
      (annotsByPage[curPage]=annotsByPage[curPage]||[]).push({type:'pen',pts:penPts,color:$('#paCol').value});
    }
    dragS=null;dragC=null;penPts=null;drawOverlay();
  });

  $('#paExport').addEventListener('click',async()=>{
    if(!pdfBytes)return;
    $('#paErr').textContent='';$('#paExport').disabled=true;$('#paStatus').textContent='Embedding non-destructive vector annotations via pdf-lib…';
    try{
      const {PDFDocument,rgb}=await ensurePdfLib();
      const doc=await PDFDocument.load(pdfBytes);
      const pages=doc.getPages();
      for(let i=0;i<pages.length;i++){
        const pNum=i+1,list=annotsByPage[pNum]||[];
        if(!list.length)continue;
        const page=pages[i],{width,height}=page.getSize();
        // Vector translucent highlights directly on original page (original text remains 100% untouched & selectable!)
        for(const a of list.filter(x=>x.type==='highlight')){
          const [r,g,b]=hexRgb(a.color);
          page.drawRectangle({x:a.x*width,y:height-(a.y+a.h)*height,width:a.w*width,height:a.h*height,color:rgb(r,g,b),opacity:0.35});
        }
        // Pen strokes & sticky notes (supports CJK notes too!) rendered on transparent overlay PNG
        const overlayItems=list.filter(x=>x.type==='pen'||x.type==='note');
        if(overlayItems.length){
          const oc=document.createElement('canvas');oc.width=Math.round(width*2);oc.height=Math.round(height*2);
          const ctx=oc.getContext('2d');let nIdx=0;
          for(const a of overlayItems){
            if(a.type==='pen'&&a.pts.length>1){
              ctx.strokeStyle=a.color;ctx.lineWidth=4;ctx.lineCap='round';ctx.lineJoin='round';
              ctx.beginPath();
              a.pts.forEach((p,k)=>k?ctx.lineTo(p.x*oc.width,p.y*oc.height):ctx.moveTo(p.x*oc.width,p.y*oc.height));
              ctx.stroke();
            }else if(a.type==='note'){
              nIdx++;
              const nx=a.x*oc.width,ny=a.y*oc.height;
              ctx.fillStyle='#fef08a';ctx.strokeStyle='#ca8a04';ctx.lineWidth=3;
              ctx.fillRect(nx,ny,300,82);ctx.strokeRect(nx,ny,300,82);
              ctx.fillStyle='#1e293b';ctx.font='bold 22px system-ui,"PingFang HK",sans-serif';ctx.fillText(`#${nIdx} Note`,nx+14,ny+30);
              ctx.font='20px system-ui,"PingFang HK",sans-serif';ctx.fillText(String(a.text||'').slice(0,24),nx+14,ny+62);
            }
          }
          const pb=await new Promise(r=>oc.toBlob(r,'image/png'));
          const img=await doc.embedPng(await pb.arrayBuffer());
          page.drawImage(img,{x:0,y:0,width,height});
        }
      }
      const out=await doc.save();
      const outName=`${pdfName}-annotated.pdf`;
      download(outName,new Blob([out],{type:'application/pdf'}),'application/pdf');
      $('#paStatus').textContent=`✓ Exported ${outName} (${fmtSize(out.byteLength)} — original PDF text preserved & selectable)`;
    }catch(e){$('#paErr').textContent=e.message;$('#paStatus').textContent='';}
    finally{$('#paExport').disabled=false;}
  });

  $$('[data-patool]').forEach(b=>b.addEventListener('click',()=>{
    tool=b.dataset.patool;$$('[data-patool]').forEach(x=>x.classList.toggle('primary',x===b));
    $('#paNoteBar').hidden=tool!=='note';
  }));
  const d=$('#paDrop'),f=$('#paFile');
  d.addEventListener('click',()=>f.click());
  d.addEventListener('dragover',e=>{e.preventDefault();d.classList.add('over');});
  d.addEventListener('dragleave',()=>d.classList.remove('over'));
  d.addEventListener('drop',async e=>{e.preventDefault();d.classList.remove('over');const fl=e.dataTransfer.files[0];if(fl)loadPdf(new Uint8Array(await fl.arrayBuffer()),fl.name);});
  f.addEventListener('change',async()=>{const fl=f.files[0];if(fl)loadPdf(new Uint8Array(await fl.arrayBuffer()),fl.name);});
  $('#paPrev').addEventListener('click',()=>renderPage(curPage-1));
  $('#paNext').addEventListener('click',()=>renderPage(curPage+1));
  $('#paUndo').addEventListener('click',()=>{if(annotsByPage[curPage]?.length){annotsByPage[curPage].pop();drawOverlay();}});
  $('#paClear').addEventListener('click',()=>{annotsByPage[curPage]=[];drawOverlay();});
  $('#paSample').addEventListener('click',()=>loadPdf(makeSampleTwoPagePdf(),'sample-review.pdf'));
};

/* ---------- v0.11.0: Invoice Extractor to CSV / Excel (Batch Digital PDFs, unlimited pages) ---------- */
IMPL['invoice-extractor']=()=>{
  let rows=[]; // [{file,vendor,invoiceNumber,invoiceDate,dueDate,currency,subtotal,tax,total,mathOk,pages,raw}]
  box.innerHTML=`
  <div style="margin-bottom:10px"><span class="badge badge-safe">🔒 Local PDF.js · Unlimited Invoices &amp; Pages · Automatic Subtotal + Tax = Total Check</span></div>
  <div class="drop" id="ieDrop">Drop one or multiple digital PDF invoices here, or click to select<br><small>Batch-extracts vendor, invoice #, dates, currency, subtotal, tax &amp; grand total locally</small></div>
  <input type="file" id="ieFiles" accept="application/pdf,.pdf" multiple hidden>
  <div class="btns" style="margin:10px 0">
    <button type="button" class="btn btn-sm" id="ieSample">Load 3 sample PDF invoices (HKD / USD / EUR)</button>
    <button type="button" class="btn btn-sm" id="ieClear">Clear</button>
  </div>
  <p id="ieStatus" style="color:var(--muted);font-size:13.5px;margin:4px 0"></p>
  <p class="err" id="ieErr"></p>
  <div id="ieResults" hidden>
    <div id="ieSummary" class="row" style="margin:10px 0"></div>
    <div class="btns" style="margin:8px 0">
      <button type="button" class="btn primary btn-sm" id="ieDlCsv">⬇ Download Excel CSV (UTF-8 BOM)</button>
      <button type="button" class="btn btn-sm" id="ieDlJson">⬇ Download JSON</button>
      <button type="button" class="btn btn-sm" id="ieCopyTsv">Copy TSV (Sheets)</button>
    </div>
    <div style="overflow-x:auto">
      <table class="stmt-tbl">
        <thead><tr><th>File</th><th>Vendor</th><th>Invoice #</th><th>Date</th><th>Curr</th><th style="text-align:right">Subtotal</th><th style="text-align:right">Tax</th><th style="text-align:right">Total</th><th>Math</th><th></th></tr></thead>
        <tbody id="ieBody"></tbody>
      </table>
    </div>
  </div>`;

  const recompute=()=>{
    if(!rows.length){$('#ieResults').hidden=true;return;}
    $('#ieResults').hidden=false;
    const byCurr={};let okCnt=0,misCnt=0,totPages=0;
    rows.forEach(r=>{
      totPages+=r.pages||1;
      if(r.subtotal!==null&&r.total!==null){
        r.mathOk=Math.abs((Number(r.subtotal)+(Number(r.tax)||0))-Number(r.total))<=0.02;
      }else r.mathOk=null;
      if(r.mathOk===true)okCnt++;else if(r.mathOk===false)misCnt++;
      if(r.total!==null)byCurr[r.currency]=(byCurr[r.currency]||0)+Number(r.total);
    });
    const sumStr=Object.entries(byCurr).map(([c,v])=>`${c} ${v.toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2})}`).join(' · ')||'—';
    $('#ieSummary').innerHTML=`
      <div class="tool-box" style="padding:10px 12px"><div class="lbl">Invoices / Pages</div><div style="font-size:20px;font-weight:800">${rows.length} / ${totPages}p</div></div>
      <div class="tool-box" style="padding:10px 12px;flex:2"><div class="lbl">Total Sum by Currency</div><div style="font-size:17px;font-weight:800;color:var(--accent)">${esc(sumStr)}</div></div>
      <div class="tool-box" style="padding:10px 12px"><div class="lbl">Math Check</div><div style="font-size:15px;font-weight:750;color:${misCnt?'var(--warn)':'var(--green)'}">${misCnt?`⚠ ${misCnt} mismatch`:`✓ ${okCnt} verified`}</div></div>`;
    $('#ieBody').innerHTML=rows.map((r,i)=>`
      <tr class="${r.mathOk===false?'row-warn':''}">
        <td style="font-size:12px;color:var(--muted);max-width:120px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap" title="${esc(r.file)}">${esc(r.file)}</td>
        <td><input type="text" data-ic="vendor" data-ii="${i}" value="${esc(r.vendor)}" style="min-width:130px"></td>
        <td><input type="text" data-ic="invoiceNumber" data-ii="${i}" value="${esc(r.invoiceNumber)}" style="width:108px"></td>
        <td><input type="text" data-ic="invoiceDate" data-ii="${i}" value="${esc(r.invoiceDate)}" style="width:96px"></td>
        <td><input type="text" data-ic="currency" data-ii="${i}" value="${esc(r.currency)}" style="width:54px"></td>
        <td><input type="text" data-ic="subtotal" data-ii="${i}" value="${r.subtotal!==null?Number(r.subtotal).toFixed(2):''}" style="width:82px;text-align:right"></td>
        <td><input type="text" data-ic="tax" data-ii="${i}" value="${r.tax!==null?Number(r.tax).toFixed(2):''}" style="width:72px;text-align:right"></td>
        <td><input type="text" data-ic="total" data-ii="${i}" value="${r.total!==null?Number(r.total).toFixed(2):''}" style="width:84px;text-align:right;font-weight:700"></td>
        <td style="text-align:center;font-weight:700">${r.mathOk===true?'<span style="color:var(--green)">✓</span>':r.mathOk===false?'<span style="color:var(--warn)">!</span>':'—'}</td>
        <td><button type="button" class="btn btn-sm" data-idel="${i}">✕</button></td>
      </tr>`).join('');
    $$('[data-ic]').forEach(inp=>inp.addEventListener('change',()=>{
      const i=+inp.dataset.ii,col=inp.dataset.ic,v=inp.value.trim();
      if(['subtotal','tax','total'].includes(col))rows[i][col]=v===''?null:Number(v.replace(/,/g,''));
      else rows[i][col]=v;
      recompute();
    }));
    $$('[data-idel]').forEach(b=>b.addEventListener('click',()=>{rows.splice(+b.dataset.idel,1);recompute();}));
  };
  const processFiles=async fileList=>{
    $('#ieErr').textContent='';$('#ieStatus').textContent='Loading PDF.js locally…';
    try{
      const lib=await ensurePdfJs();
      let done=0;
      for(const f of fileList){
        if(!f.name.toLowerCase().endsWith('.pdf'))continue;
        $('#ieStatus').textContent=`Extracting ${f.name} (${++done}/${fileList.length})…`;
        const doc=await lib.getDocument({data:new Uint8Array(await f.arrayBuffer())}).promise;
        let fullText='';
        for(let p=1;p<=doc.numPages;p++){
          const page=await doc.getPage(p);
          const tc=await page.getTextContent();
          const items=tc.items.filter(it=>it.str&&it.str.trim()).map(it=>({x:it.transform[4],y:it.transform[5],str:it.str}));
          items.sort((a,b)=>Math.abs(b.y-a.y)>3?b.y-a.y:a.x-b.x);
          const ls=[];
          for(const it of items){
            const last=ls[ls.length-1];
            if(last&&Math.abs(last.y-it.y)<=3.5)last.text+=' '+it.str;
            else ls.push({y:it.y,text:it.str});
          }
          fullText+=ls.map(l=>l.text).join('\n')+'\n';
        }
        const parsed=window.wand.bank.parseInvoice(fullText,f.name);
        rows.push({...parsed,pages:doc.numPages,raw:fullText});
      }
      recompute();
      $('#ieStatus').textContent=`✓ Extracted ${rows.length} invoice(s) locally.`;
    }catch(e){$('#ieErr').textContent=e.message;$('#ieStatus').textContent='';}
  };
  const d=$('#ieDrop'),f=$('#ieFiles');
  d.addEventListener('click',()=>f.click());
  d.addEventListener('dragover',e=>{e.preventDefault();d.classList.add('over');});
  d.addEventListener('dragleave',()=>d.classList.remove('over'));
  d.addEventListener('drop',e=>{e.preventDefault();d.classList.remove('over');processFiles(e.dataTransfer.files);});
  f.addEventListener('change',()=>processFiles(f.files));
  $('#ieClear').addEventListener('click',()=>{rows=[];recompute();$('#ieStatus').textContent='';});
  $('#ieSample').addEventListener('click',async()=>{
    const ps=(x,y,t,sz=11)=>`BT /F1 ${sz} Tf ${x} ${y} Td (${t}) Tj ET`;
    const mk=(fname,vendor,invNo,date,due,curr,sub,tax,tot)=>new File([makePdfFromStreams([[
      ps(50,770,'TAX INVOICE',16),
      ps(50,740,`From: ${vendor}`),
      ps(50,715,`Invoice No: ${invNo}`),
      ps(50,690,`Invoice Date: ${date}   Due Date: ${due}`),
      ps(50,650,`Subtotal: ${curr} ${sub}`),
      ps(50,625,`Tax: ${curr} ${tax}`),
      ps(50,595,`Total Due: ${curr} ${tot}`,13)
    ].join('\n')])],fname,{type:'application/pdf'});
    rows=[];
    await processFiles([
      mk('inv-harbour-cloud.pdf','Harbour Cloud HK Ltd','INV-2026-101','2026-12-01','2026-12-31','HKD','12,000.00','0.00','12,000.00'),
      mk('inv-acme-saas.pdf','Acme SaaS Inc','INV-2026-204','2026-12-08','2027-01-07','USD','1,500.00','120.00','1,620.00'),
      mk('inv-berlin-design.pdf','Berlin Design GmbH','INV-2026-309','2026-12-15','2027-01-14','EUR','2,000.00','380.00','2,380.00')
    ]);
  });
  $('#ieDlCsv').addEventListener('click',()=>download('invoices-extracted.csv',window.wand.bank.invoicesToCsv(rows,{bom:true}),'text/csv;charset=utf-8'));
  $('#ieDlJson').addEventListener('click',()=>download('invoices-extracted.json',JSON.stringify(rows.map(({raw,...r})=>r),null,2),'application/json'));
  $('#ieCopyTsv').addEventListener('click',()=>{
    const ls=['File\tVendor\tInvoice#\tDate\tCurrency\tSubtotal\tTax\tTotal',...rows.map(r=>`${r.file}\t${r.vendor}\t${r.invoiceNumber}\t${r.invoiceDate}\t${r.currency}\t${r.subtotal??''}\t${r.tax??''}\t${r.total??''}`)];
    copyText(ls.join('\n'));
  });
};

/* ---------- pipeline builder ---------- */
IMPL['pipeline-builder']=()=>{
  const TEXT_BLOCKS={...window.wand.blocks.text,
    'custom-js':{name:'Custom JS (sandboxed)',multiline:true,
      param:{label:'Async JS body — receives (input, params, wand)',
             def:'const clean = await wand.run("trim", input);\nreturn params.upper ? clean.toUpperCase() : clean;'},
      fn:(t,p,opts)=>window.wand.sandbox.runCode(p,t,opts)}};
  const IMG_BLOCKS=window.wand.blocks.image;
  const PRESETS={
    text:[
      ['🧹 Clean a list',[{id:'trim'},{id:'remove-empty'},{id:'dedupe'},{id:'sort-az'}],[]],
      ['🔗 Text → QR Card (Cross-Modal)',[{id:'trim'},{id:'text-to-qr',param:'280'},{id:'border',param:'20 | #ffffff'},{id:'round-corners',param:'24'}],[]],
      ['📧 Harvest emails',[{id:'extract-emails'},{id:'lower'},{id:'dedupe'},{id:'sort-az'}],[]],
      ['🔐 YAML → Minified JSON + SHA-256',[{id:'yaml-to-json'},{id:'json-minify'},{id:'sha256'}],[]],
      ['🛡 Sanitize Logs (Redact PII)',[{id:'redact-pii',param:'label'}],[]],
      ['🔍 JSON → JSONPath Extract',[{id:'jsonpath',param:'$..email'}],[]],
      ['🎛 Sandboxed JS + UI Control',[{id:'custom-js',param:'const lines = (await wand.run("trim", input)).split("\\n").filter(Boolean);\nreturn lines.map(l => (params.prefix || "- ") + (params.upper ? l.toUpperCase() : l)).join("\\n");'}],[{key:'prefix',label:'Line prefix',type:'text',default:'• '},{key:'upper',label:'UPPERCASE lines',type:'toggle',default:true}]],
    ],
    image:[
      ['🧑 Portrait cutout (AI)',[{id:'bg-remove-ai'},{id:'resize',param:'1200'}],[]],
      ['🛍 Product shot + Watermark',[{id:'bg-remove-solid',param:'42'},{id:'resize',param:'1200'},{id:'watermark',param:'wandtools.com | 35 | corner'}],[]],
      ['📱 Social square',[{id:'crop-square'},{id:'resize',param:'1080'},{id:'saturate',param:'130'}],[]],
      ['📐 Image → Metadata JSON (Cross-Modal)',[{id:'resize',param:'1200'},{id:'img-info'},{id:'json-format'}],[]],
    ],
  };
  let mode='text',chain=[],controls=[],ctrlState={},imgFiles=[],imgCanvases=[],awaitingApproval=false,blockCat='All';
  const CAT_OF=id=>{if(id==='custom-js')return'Script';
    if(/^(trim|remove-empty|dedupe|sort-az|sort-za|reverse-lines|upper|lower|title|slug-lines|strip-invisible|reverse-text|find-replace|prefix-suffix|word-count|grep)$/.test(id))return'Text';
    if(/^(base64|url-|gzip|gunzip|aes|sha256|hmac|rot13|html-escape|redact-pii)/.test(id))return'Encode & Crypto';
    if(/^(json|yaml|sql|jwt)/.test(id))return'Data';if(/^extract-/.test(id))return'Extract';
    if(id==='text-to-qr'||id==='img-info')return'Convert';
    if(/^(resize|crop-square|rotate-90|flip-h|border|round-corners)$/.test(id))return'Transform';
    if(/^(grayscale|invert|blur|brightness|contrast|saturate)$/.test(id))return'Adjust';
    if(/^(bg-remove|watermark)/.test(id))return'Cutout & Brand';return'Other';};
  box.innerHTML=`
  <div class="btns" role="tablist">
    <button class="btn primary" id="modeText">🧱 Text → Pipeline</button>
    <button class="btn" id="modeImage">🖼 Image / Batch Pipeline</button>
    <span class="badge badge-sandbox" style="margin-left:auto">🔒 Zero-Trust Sandbox · Cross-Modal Typed I/O</span>
  </div>
  <div id="trustBanner" class="trust-banner" hidden>
    <strong>⚠ Shared recipe contains custom JavaScript</strong>
    <p>Inspect the code block(s) below before running. Execution happens inside a network-blocked, null-origin <code>&lt;iframe sandbox="allow-scripts"&gt;</code> with a 2.5s timeout.</p>
    <button type="button" class="btn primary" id="approveCodeBtn">▶ Approve &amp; run in sandbox</button>
  </div>
  <label class="lbl">Start from an example</label>
  <div id="presetRow" class="btns"></div>
  <div id="textIn">
    <label class="lbl">Input text</label>
    <textarea id="pipeIn" placeholder="Paste text, then stack blocks below…">  Banana
apple
Banana

 cherry
Apple </textarea>
  </div>
  <div id="imageIn" hidden>
    <div class="drop" id="pipeDrop">Drop one or multiple images, or click to choose<br><small>Batch-processed locally — never uploaded · Download all as ZIP</small></div>
    <input type="file" id="pipeFile" accept="image/*" multiple hidden>
  </div>
  <details style="margin:14px 0;background:var(--field);border:1px solid var(--line);border-radius:12px;padding:12px 14px" id="ctrlDesigner">
    <summary style="cursor:pointer;font-weight:700;color:var(--text)">🎛 Declarative UI Controls (<span id="ctrlCount">0</span>) — bind safely to <code>params.&lt;key&gt;</code> in Custom JS</summary>
    <div class="row" style="margin-top:12px">
      <div class="narrow"><label class="lbl">Key</label><input type="text" id="cKey" placeholder="prefix"></div>
      <div><label class="lbl">Label</label><input type="text" id="cLabel" placeholder="Line prefix"></div>
      <div class="narrow"><label class="lbl">Type</label><select id="cType"><option value="text">Text</option><option value="number">Number</option><option value="range">Range slider</option><option value="toggle">Toggle</option><option value="select">Select (a,b,c)</option></select></div>
      <div class="narrow"><label class="lbl">Default / Options</label><input type="text" id="cDef" placeholder="• "></div>
      <div style="flex:0 0 auto"><button type="button" class="btn primary" id="addCtrlBtn">＋ Add control</button></div>
    </div>
    <div id="ctrlLiveWrap" style="margin-top:12px"></div>
  </details>
  <label class="lbl" style="margin-top:14px">Add next block <span id="pipeTypeBadge" class="badge">Current type: text</span></label>
  <div class="block-picker"><div class="block-picker-head"><div class="chips" id="blockCats"></div><input type="search" id="blockFilter" placeholder="Filter blocks…" aria-label="Filter blocks"></div><div id="blockPalette" class="block-grid"></div></div>
  <label class="lbl">Your pipeline (runs top → bottom)</label>
  <div id="chain"></div>
  <p class="err" id="pipeErr"></p>
  <label class="lbl">Result</label>
  <div id="pipeOutWrap"><div class="out" id="pipeOut"></div></div>
  <div class="row" id="imgOutOpts" hidden>
    <div class="narrow"><label class="lbl">Output format</label><select id="outFmt">
      <option value="image/png">PNG</option><option value="image/jpeg">JPEG</option>
      <option value="image/webp">WebP</option></select></div>
    <div><label class="lbl">Quality: <span id="outQVal">90</span>%</label>
      <input type="range" id="outQ" min="10" max="100" value="90"></div>
  </div>
  <div class="btns">
    <button class="btn primary" id="pipeCopy">Copy result</button>
    <button class="btn primary" id="pipeDownload" hidden>⬇ Download image</button>
    <button class="btn" id="pipeZip" hidden>📦 Download batch (.zip)</button>
    <button class="btn" id="pipeShare">🔗 Copy stateless link</button>
    <button class="btn" id="pipeEmbed">&lt;/&gt; Embed</button>
    <button class="btn" id="pipeExportHtml">⬇ Export Standalone HTML</button>
    <button class="btn" id="pipeSave">★ Save recipe</button>
    <button class="btn" id="pipePublish">🚀 Publish to Community</button>
    <button class="btn" id="pipeClear">Clear blocks</button>
  </div>
  <div id="savedRow" class="btns"></div>`;

  const registryForType=t=>t==='image'?IMG_BLOCKS:TEXT_BLOCKS;
  const blockDef=(id,curType)=>registryForType(curType)[id]||TEXT_BLOCKS[id]||IMG_BLOCKS[id];
  const currentTailType=()=>{
    let cur=mode;
    for(const step of chain){
      if(step.id==='custom-js'){cur='text';continue;}
      const def=registryForType(cur)[step.id];
      if(def&&def.outputType)cur=def.outputType;
      else if(cur==='json')cur='text';
    }
    return cur;
  };

  const renderControls=()=>{
    $('#ctrlCount').textContent=controls.length;
    const wrap=$('#ctrlLiveWrap');
    if(!controls.length){wrap.innerHTML='<small style="color:var(--muted)">No controls yet. Add one above to generate live UI inputs passed into <code>params</code>.</small>';return;}
    wrap.innerHTML=`<div class="row" style="align-items:center">${controls.map((c,i)=>{
      const val=ctrlState[c.key]??c.default;
      const inputHtml=c.type==='toggle'
        ?`<label style="display:flex;gap:8px;align-items:center;cursor:pointer"><input type="checkbox" data-pctrl="${esc(c.key)}" ${val?'checked':''}> ${esc(c.label)}</label>`
        :c.type==='select'
        ?`<label class="lbl">${esc(c.label)} (<code>params.${esc(c.key)}</code>)</label><select data-pctrl="${esc(c.key)}">${(c.options||[]).map(o=>`<option value="${esc(o)}" ${o===val?'selected':''}>${esc(o)}</option>`).join('')}</select>`
        :c.type==='range'
        ?`<label class="lbl">${esc(c.label)}: <span data-prval="${esc(c.key)}">${esc(val)}</span></label><input type="range" data-pctrl="${esc(c.key)}" min="${c.min??0}" max="${c.max??100}" value="${esc(val)}">`
        :`<label class="lbl">${esc(c.label)} (<code>params.${esc(c.key)}</code>)</label><input type="${c.type==='number'?'number':'text'}" data-pctrl="${esc(c.key)}" value="${esc(val??'')}">`;
      return `<div style="background:var(--well);border:1px solid var(--line);border-radius:10px;padding:10px;display:flex;gap:8px;align-items:center"><div style="flex:1">${inputHtml}</div><button type="button" class="btn" data-del-ctrl="${i}" style="padding:5px 9px" aria-label="Remove control">✕</button></div>`;
    }).join('')}</div>`;
    $$('#ctrlLiveWrap [data-del-ctrl]').forEach(b=>b.addEventListener('click',()=>{
      const removed=controls.splice(+b.dataset.delCtrl,1)[0];
      if(removed)delete ctrlState[removed.key];
      renderControls();if(!awaitingApproval)run();
    }));
    $$('#ctrlLiveWrap [data-pctrl]').forEach(el=>{
      const key=el.dataset.pctrl;
      const onChg=()=>{
        ctrlState[key]=el.type==='checkbox'?el.checked:(el.type==='number'||el.type==='range'?Number(el.value):el.value);
        const rv=$(`[data-prval="${key}"]`);if(rv)rv.textContent=el.value;
        if(!awaitingApproval)run();
      };
      el.addEventListener(el.type==='checkbox'||el.tagName==='SELECT'?'change':'input',onChg);
    });
  };
  $('#addCtrlBtn').addEventListener('click',()=>{
    const key=$('#cKey').value.trim().replace(/[^a-zA-Z0-9_-]/g,'');
    const type=$('#cType').value;
    const label=$('#cLabel').value.trim()||key;
    const rawDef=$('#cDef').value.trim();
    if(!key||!/^[a-zA-Z_]/.test(key)){toast('Key must start with a letter (e.g. prefix)');return;}
    const def={key,label,type};
    if(type==='toggle')def.default=rawDef.toLowerCase()!=='false'&&rawDef!=='0';
    else if(type==='number'||type==='range'){def.default=Number(rawDef)||0;if(type==='range'){def.min=0;def.max=100;}}
    else if(type==='select'){def.options=rawDef?rawDef.split(',').map(s=>s.trim()).filter(Boolean):['A','B'];def.default=def.options[0];}
    else def.default=rawDef;
    controls=controls.filter(c=>c.key!==key);
    controls.push(def);
    ctrlState[key]=def.default;
    $('#cKey').value='';$('#cLabel').value='';$('#cDef').value='';
    renderControls();run();
  });

  const renderPresets=()=>{
    $('#presetRow').innerHTML=PRESETS[mode].map(([name],i)=>`<button class="btn btn-sm" data-preset="${i}">${name}</button>`).join('');
    $$('#presetRow [data-preset]').forEach(b=>b.addEventListener('click',()=>{
      awaitingApproval=false;$('#trustBanner').hidden=true;
      const [,steps,ctrls]=PRESETS[mode][+b.dataset.preset];
      chain=steps.map(s=>({id:s.id,param:s.param??''}));
      controls=(ctrls||[]).map(c=>({...c}));
      ctrlState={};controls.forEach(c=>{ctrlState[c.key]=c.default;});
      if(controls.length)$('#ctrlDesigner').open=true;
      renderControls();renderPalette();renderChain();run();
    }));
  };
  const renderPalette=()=>{
    const tail=currentTailType();
    $('#pipeTypeBadge').textContent='Next input type: '+tail;
    const reg=registryForType(tail);
    const entries=Object.entries(reg);
    const cats=['All',...new Set(entries.map(([id])=>CAT_OF(id)))];
    if(!cats.includes(blockCat))blockCat='All';
    const q=$('#blockFilter').value.trim().toLowerCase();
    const counts={All:entries.length};
    entries.forEach(([id])=>{const c=CAT_OF(id);counts[c]=(counts[c]||0)+1;});
    $('#blockCats').innerHTML=cats.map(c=>`<button type="button" class="chip ${c===blockCat?'on':''}" data-bcat="${esc(c)}">${esc(c)}<span class="chip-n">${counts[c]}</span></button>`).join('');
    const shown=entries.filter(([id,b])=>(blockCat==='All'||CAT_OF(id)===blockCat)&&(!q||(b.name+' '+id).toLowerCase().includes(q)));
    $('#blockPalette').innerHTML=shown.length?shown.map(([id,b])=>`<button class="btn btn-sm" data-add="${id}">＋ ${esc(b.name)}</button>`).join(''):'<small style="color:var(--muted)">No blocks match.</small>';
    $$('#blockCats [data-bcat]').forEach(c=>c.addEventListener('click',()=>{blockCat=c.dataset.bcat;renderPalette();}));
    $$('#blockPalette [data-add]').forEach(b=>b.addEventListener('click',()=>{
      awaitingApproval=false;$('#trustBanner').hidden=true;
      const def=reg[b.dataset.add];
      chain.push({id:b.dataset.add,param:def.param?.def||''});
      renderPalette();renderChain();run();
    }));
  };
  const renderChain=()=>{
    let cur=mode;
    $('#chain').innerHTML=chain.length?chain.map((step,i)=>{
      const b=blockDef(step.id,cur)||{name:step.id};
      const outTag=b.outputType&&b.outputType!==cur?` <span class="badge badge-warn">→ ${b.outputType}</span>`:'';
      if(step.id==='custom-js')cur='text';
      else if(b.outputType)cur=b.outputType;
      const paramField=b.param?(b.multiline
        ?`<div style="flex:1 0 100%;margin-top:8px"><textarea class="code-editor" data-param="${i}" spellcheck="false" aria-label="${esc(b.param.label)}" placeholder="${esc(b.param.label)}">${esc(step.param)}</textarea><small style="color:var(--muted)">Available inside sandbox: <code>input</code>, <code>params</code>, <code>await wand.run(id, text, param)</code>, <code>await wand.pipe(steps, text)</code></small></div>`
        :`<div style="flex:2;min-width:150px"><input type="text" data-param="${i}" value="${esc(step.param)}" aria-label="${esc(b.param.label)}" placeholder="${esc(b.param.label)}"></div>`):'';
      return `<div class="row" style="align-items:center;margin:7px 0;background:var(--field);border:1px solid var(--line);border-radius:12px;padding:9px 12px">
        <div style="flex:0 0 30px;font-weight:800;color:var(--accent)">${i+1}</div>
        <div style="flex:2;min-width:140px"><strong>${esc(b.name)}</strong>${step.id==='custom-js'?' <span class="badge badge-sandbox">Sandboxed</span>':''}${outTag}</div>
        ${b.multiline?'':paramField}
        <div style="flex:0 0 auto;display:flex;gap:5px">
          <button class="btn" data-up="${i}" ${i===0?'disabled':''} aria-label="Move up">↑</button>
          <button class="btn" data-down="${i}" ${i===chain.length-1?'disabled':''} aria-label="Move down">↓</button>
          <button class="btn" data-del="${i}" aria-label="Remove block">✕</button>
        </div>
        ${b.multiline?paramField:''}
      </div>`;
    }).join(''):'<p style="color:var(--muted)">No blocks yet — click a primitive above, or pick a preset.</p>';
    $$('#chain [data-param]').forEach(inp=>inp.addEventListener('input',()=>{
      chain[+inp.dataset.param].param=inp.value;if(!awaitingApproval)run();}));
    $$('#chain [data-del]').forEach(b=>b.addEventListener('click',()=>{
      chain.splice(+b.dataset.del,1);renderPalette();renderChain();if(!awaitingApproval)run();}));
    $$('#chain [data-up]').forEach(b=>b.addEventListener('click',()=>{
      const i=+b.dataset.up;[chain[i-1],chain[i]]=[chain[i],chain[i-1]];renderPalette();renderChain();if(!awaitingApproval)run();}));
    $$('#chain [data-down]').forEach(b=>b.addEventListener('click',()=>{
      const i=+b.dataset.down;[chain[i+1],chain[i]]=[chain[i],chain[i+1]];renderPalette();renderChain();if(!awaitingApproval)run();}));
  };

  let finalCanvases=[],runSeq=0;
  const run=async()=>{
    if(awaitingApproval){
      $('#pipeOutWrap').innerHTML='<div class="out">Paused — inspect the shared JS code above and click “Approve &amp; run in sandbox”.</div>';
      return;
    }
    const my=++runSeq;
    const err=$('#pipeErr');err.textContent='';
    finalCanvases=[];
    try{
      if(mode==='text'){
        const res=await window.wand.pipeline.run(chain,window.wand.io.create('text',$('#pipeIn').value),{params:ctrlState});
        if(my!==runSeq)return;
        if(res.type==='image'){
          finalCanvases=[{name:'wand-output',canvas:res.data}];
          $('#imgOutOpts').hidden=false;$('#pipeDownload').hidden=false;$('#pipeCopy').hidden=true;$('#pipeZip').hidden=true;
          $('#pipeOutWrap').innerHTML=`<img src="${res.data.toDataURL('image/png')}" style="max-width:100%;border-radius:12px;border:1px solid var(--line);background:repeating-conic-gradient(var(--chk1) 0% 25%,var(--chk2) 0% 50%) 0 0/20px 20px" alt="Cross-modal pipeline image"><p style="color:var(--muted)">Cross-modal output: ${res.data.width} × ${res.data.height}px</p>`;
        }else{
          $('#imgOutOpts').hidden=true;$('#pipeDownload').hidden=true;$('#pipeCopy').hidden=false;$('#pipeZip').hidden=true;
          $('#pipeOutWrap').innerHTML='<div class="out" id="pipeOut"></div>';
          $('#pipeOut').textContent=res.type==='json'?JSON.stringify(res.data,null,2):String(res.data);
        }
      }else{
        if(!imgCanvases.length){$('#pipeOutWrap').innerHTML='<div class="out">Drop one or multiple images above to run the pipeline.</div>';return;}
        if(chain.some(s=>IMG_BLOCKS[s.id]?.async))
          $('#pipeOutWrap').innerHTML='<div class="out">Running AI locally on your device… (first use caches the MediaPipe model; your photo is never uploaded)</div>';
        const results=[];
        for(const item of imgCanvases){
          const res=await window.wand.pipeline.run(chain,window.wand.io.create('image',item.canvas),{params:ctrlState});
          if(my!==runSeq)return;
          results.push({name:item.name,res});
        }
        const first=results[0].res;
        if(first.type!=='image'){
          $('#imgOutOpts').hidden=true;$('#pipeDownload').hidden=true;$('#pipeZip').hidden=true;$('#pipeCopy').hidden=false;
          $('#pipeOutWrap').innerHTML='<div class="out" id="pipeOut"></div>';
          $('#pipeOut').textContent=results.length===1
            ?(first.type==='json'?JSON.stringify(first.data,null,2):String(first.data))
            :JSON.stringify(results.map(r=>({file:r.name,output:r.res.data})),null,2);
          return;
        }
        finalCanvases=results.map(r=>({name:r.name,canvas:r.res.data}));
        $('#imgOutOpts').hidden=false;$('#pipeDownload').hidden=false;$('#pipeCopy').hidden=true;
        $('#pipeZip').hidden=finalCanvases.length<2;
        if(finalCanvases.length===1){
          const c=finalCanvases[0].canvas;
          $('#pipeOutWrap').innerHTML=`<img src="${c.toDataURL('image/png')}" style="max-width:100%;border-radius:12px;border:1px solid var(--line);background:repeating-conic-gradient(var(--chk1) 0% 25%,var(--chk2) 0% 50%) 0 0/22px 22px" alt="Pipeline result"><p style="color:var(--muted)">${c.width} × ${c.height}px</p>`;
        }else{
          $('#pipeOutWrap').innerHTML=`<p style="color:var(--muted);margin-top:0">Batch complete: <strong>${finalCanvases.length} images</strong> processed locally.</p><div style="display:flex;gap:10px;flex-wrap:wrap">${finalCanvases.map(x=>`<figure style="margin:0;text-align:center"><img src="${x.canvas.toDataURL('image/png')}" style="max-width:150px;max-height:120px;border-radius:8px;border:1px solid var(--line);background:repeating-conic-gradient(var(--chk1) 0% 25%,var(--chk2) 0% 50%) 0 0/16px 16px" alt="${esc(x.name)}"><figcaption style="color:var(--muted);font-size:12px">${esc(x.name)} (${x.canvas.width}×${x.canvas.height})</figcaption></figure>`).join('')}</div>`;
        }
      }
    }catch(e){if(my===runSeq)err.textContent='Block failed: '+e.message;}
  };

  const setMode=m=>{
    mode=m;chain=[];controls=[];ctrlState={};awaitingApproval=false;$('#trustBanner').hidden=true;
    $('#modeText').classList.toggle('primary',m==='text');
    $('#modeImage').classList.toggle('primary',m==='image');
    $('#textIn').hidden=m!=='text';$('#imageIn').hidden=m!=='image';
    $('#imgOutOpts').hidden=m!=='image';
    $('#pipeCopy').hidden=m!=='text';$('#pipeDownload').hidden=m!=='image';$('#pipeZip').hidden=true;
    renderControls();renderPresets();renderPalette();renderChain();run();
  };
  $('#approveCodeBtn').addEventListener('click',()=>{awaitingApproval=false;$('#trustBanner').hidden=true;run();});
  $('#modeText').addEventListener('click',()=>setMode('text'));
  $('#modeImage').addEventListener('click',()=>setMode('image'));
  $('#pipeIn').addEventListener('input',run);
  $('#blockFilter').addEventListener('input',renderPalette);

  const drop=$('#pipeDrop'),fileIn=$('#pipeFile');
  drop.addEventListener('click',()=>fileIn.click());
  drop.addEventListener('dragover',e=>{e.preventDefault();drop.classList.add('over');});
  drop.addEventListener('dragleave',()=>drop.classList.remove('over'));
  const loadImgs=async fileList=>{
    const arr=[...(fileList||[])].filter(f=>f.type.startsWith('image/'));
    if(!arr.length)return;
    imgFiles=arr;imgCanvases=[];
    for(const f of arr){
      const bmp=await createImageBitmap(f);
      const scale=Math.min(1,2048/Math.max(bmp.width,bmp.height));
      const c=document.createElement('canvas');
      c.width=Math.round(bmp.width*scale);c.height=Math.round(bmp.height*scale);
      c.getContext('2d').drawImage(bmp,0,0,c.width,c.height);
      imgCanvases.push({name:f.name,canvas:c});
    }
    drop.innerHTML=arr.length===1
      ?`${esc(arr[0].name)} · ${imgCanvases[0].canvas.width}×${imgCanvases[0].canvas.height}<br><small>Click or drop more images for batch mode</small>`
      :`<strong>${arr.length} images queued</strong> for batch pipeline<br><small>Click or drop to replace selection</small>`;
    run();
  };
  drop.addEventListener('drop',e=>{e.preventDefault();drop.classList.remove('over');loadImgs(e.dataTransfer.files);});
  fileIn.addEventListener('change',()=>loadImgs(fileIn.files));
  $('#outQ').addEventListener('input',e=>$('#outQVal').textContent=e.target.value);
  $('#pipeCopy').addEventListener('click',()=>copyText($('#pipeOut')?.textContent||''));

  const canvasToBlob=(c,fmt,q)=>new Promise(res=>{
    let src=c;
    if(fmt==='image/jpeg'){const o=document.createElement('canvas');o.width=c.width;o.height=c.height;
      const x=o.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,o.width,o.height);x.drawImage(c,0,0);src=o;}
    src.toBlob(res,fmt,q);
  });
  $('#pipeDownload').addEventListener('click',async()=>{
    if(!finalCanvases.length)return;
    const fmt=$('#outFmt').value,ext=fmt.split('/')[1].replace('jpeg','jpg');
    const b=await canvasToBlob(finalCanvases[0].canvas,fmt,+$('#outQ').value/100);
    download(finalCanvases[0].name.replace(/\.\w+$/,'')+'-pipeline.'+ext,b);
  });
  $('#pipeZip').addEventListener('click',async()=>{
    if(!finalCanvases.length)return;
    const fmt=$('#outFmt').value,ext=fmt.split('/')[1].replace('jpeg','jpg'),q=+$('#outQ').value/100;
    const entries=[];
    for(let i=0;i<finalCanvases.length;i++){
      const item=finalCanvases[i];
      const blob=await canvasToBlob(item.canvas,fmt,q);
      entries.push({name:`${item.name.replace(/\.\w+$/,'')}-${i+1}.${ext}`,blob});
    }
    download('wandtools-batch.zip',await makeZip(entries));
    toast(`Downloaded ${entries.length} images in ZIP 📦`);
  });
  $('#pipeClear').addEventListener('click',()=>{chain=[];awaitingApproval=false;$('#trustBanner').hidden=true;renderPalette();renderChain();run();});
  const recipe=()=>({mode,chain,...(controls.length?{controls}:{})});
  $('#pipeShare').addEventListener('click',async()=>{
    const encoded=await window.wand.manifest.encodeLink(recipe());
    const url=location.origin+location.pathname+'#r='+encoded;
    copyText(url);
    if(url.length>2400)toast('Copied ✓ (Long URL — consider exporting Standalone HTML)');
  });
  $('#pipeEmbed').addEventListener('click',async()=>{
    if(!chain.length){toast('Add at least one block first');return;}
    const manifest={manifestVersion:1,name:'WandTools Custom Micro-App',author:'you',
      description:'Embedded local-first pipeline from WandTools.',
      inputType:mode,outputType:currentTailType(),blocks:chain,
      ...(controls.length?{controls}:{}),
      ...(mode==='text'?{sampleInput:$('#pipeIn').value}:{})};
    const enc=await window.wand.manifest.encodeLink(manifest);
    copyText(buildEmbedSnippet('#tool='+enc));
    toast('Copied <iframe> embed snippet </>');
  });
  $('#pipeExportHtml').addEventListener('click',async()=>{
    if(!chain.length){toast('Add at least one block first');return;}
    const outType=currentTailType();
    const manifest={manifestVersion:1,name:'WandTools Custom Micro-App',author:'you',
      description:'Exported offline micro-app from WandTools Pipeline Builder.',
      inputType:mode,outputType:outType,blocks:chain,
      ...(controls.length?{controls}:{}),
      ...(mode==='text'?{sampleInput:$('#pipeIn').value}:{})};
    try{await exportStandaloneMicroApp(manifest);}catch(e){toast('Export failed: '+e.message);}
  });
  $('#pipePublish').addEventListener('click',async()=>{
    if(!chain.length){toast('Add at least one block first');return;}
    const enc=await window.wand.manifest.encodeLink({mode,outputType:currentTailType(),chain,controls,sampleInput:mode==='text'?$('#pipeIn').value:''});
    location.href='/community/#draft='+enc;
  });
  const renderSaved=()=>{
    const saved=store.get('recipes',[]);
    $('#savedRow').innerHTML=saved.map((r,i)=>
      `<button class="btn" data-saved="${i}">★ ${esc(r.name)}</button>`).join('');
    $$('#savedRow [data-saved]').forEach(b=>b.addEventListener('click',()=>{
      const r=saved[+b.dataset.saved];setMode(r.mode);
      chain=(r.chain||[]).slice();
      controls=(r.controls||[]).map(c=>({...c}));
      ctrlState={};controls.forEach(c=>{ctrlState[c.key]=c.default;});
      renderControls();renderPalette();renderChain();run();
    }));
  };
  $('#pipeSave').addEventListener('click',()=>{
    if(!chain.length){toast('Add some blocks first');return;}
    const name=prompt('Recipe name:',chain.map(s=>(TEXT_BLOCKS[s.id]||IMG_BLOCKS[s.id]||{name:s.id}).name).join(' → ').slice(0,60));
    if(!name)return;
    const saved=store.get('recipes',[]);saved.unshift({name,...recipe()});
    store.set('recipes',saved.slice(0,12));renderSaved();toast('Recipe saved ★');
  });

  const m=location.hash.match(/#r=([\w.-]+)/);
  if(m){
    (async()=>{
      try{
        const r=await window.wand.manifest.decodeLink(m[1]);
        setMode(r.mode==='image'?'image':'text');
        chain=(r.chain||[]).slice();
        controls=(r.controls||[]).map(c=>({...c}));
        ctrlState={};controls.forEach(c=>{ctrlState[c.key]=c.default;});
        if(controls.length)$('#ctrlDesigner').open=true;
        if(window.wand.manifest.hasCustomCode(r)){
          awaitingApproval=true;
          $('#trustBanner').hidden=false;
        }
        renderControls();renderPalette();renderChain();run();renderSaved();
        return;
      }catch{}
      setMode('text');
      chain=PRESETS.text[0][1].map(s=>({...s}));
      renderPalette();renderChain();run();renderSaved();
    })();
    return;
  }
  setMode('text');
  chain=PRESETS.text[0][1].map(s=>({...s}));
  renderPalette();renderChain();run();renderSaved();
};


/* ---------- Trials / Community / SDK pages ---------- */
const PAGES={};

PAGES['trials']=()=>{
  const mount=$('#trialsApp');if(!mount)return;
  const sampleJwt=
    window.wand.util.toBase64Url(b64enc(JSON.stringify({alg:'HS256',typ:'JWT'})))+'.'+
    window.wand.util.toBase64Url(b64enc(JSON.stringify({sub:'dev_42',role:'maintainer',org:'wandtools'})))+'.sig';
  const LEVELS=[
    {id:'clean-list',num:1,title:'1 · First Steps',type:'text',par:4,
     desc:'A messy list. Trim whitespace, drop empties and duplicates, sort A–Z.',
     input:'  Banana\napple\nBanana\n\n cherry\nApple ',
     solution:[{id:'trim'},{id:'remove-empty'},{id:'dedupe'},{id:'sort-az'}],
     allowed:['trim','remove-empty','dedupe','sort-az','sort-za','lower','upper']},
    {id:'slug-titles',num:2,title:'2 · Slug Factory',type:'text',par:3,
     desc:'Turn titles into URL slugs, one per line, no duplicates.',
     input:'Hello World!\n10 Best Tools for Local-First Devs\nHello World!',
     solution:[{id:'trim'},{id:'slug-lines'},{id:'dedupe'}],
     allowed:['trim','slug-lines','dedupe','lower','sort-az','remove-empty']},
    {id:'json-rescue',num:3,title:'3 · JSON Rescue',type:'text',par:1,
     desc:'One block. Pretty-print this minified JSON.',
     input:'{"wand":{"tools":40,"clientSide":true},"trials":["state-one","state-two"]}',
     solution:[{id:'json-format'}],
     allowed:['json-format','json-minify','trim','base64-enc']},
    {id:'secret',num:4,title:'4 · The Secret Message',type:'text',par:3,
     desc:'Layers: encoded, then rotated. Recover the plain sentence in lowercase.',
     input:b64enc('GUR JNAQ PUBBFRF GUR JVMNEQ'),
     solution:[{id:'base64-dec'},{id:'rot13'},{id:'lower'}],
     allowed:['base64-dec','base64-enc','rot13','lower','upper','reverse-text','url-dec']},
    {id:'emails',num:5,title:'5 · Email Harvest',type:'text',par:4,
     desc:'Pull every email out of the noise, lowercase, unique, sorted A–Z.',
     input:'Contact Alice@Example.com, bob@test.org or alice@example.com. CC: Carol@WandTools.com!',
     solution:[{id:'extract-emails'},{id:'lower'},{id:'dedupe'},{id:'sort-az'}],
     allowed:['extract-emails','extract-urls','lower','dedupe','sort-az','trim']},
    {id:'log-numbers',num:6,title:'6 · Log Miner',type:'text',par:2,
     desc:'Extract the numbers from this log, then remove duplicates.',
     input:'req 200 in 45ms; req 404 in 12ms; req 200 in 45ms; cache 98%',
     solution:[{id:'extract-numbers'},{id:'dedupe'}],
     allowed:['extract-numbers','extract-emails','dedupe','sort-az','trim','remove-empty']},
    {id:'wrap-list',num:7,title:'7 · Markdown List',type:'text',par:2,
     desc:'Clean the list and wrap each line as a Markdown bullet. (Wrap param: "- |")',
     input:'  wand\nsdk\n  trials ',
     solution:[{id:'trim'},{id:'prefix-suffix',param:'- |'}],
     allowed:['trim','prefix-suffix','upper','sort-az','dedupe']},
    {id:'hash-it',num:8,title:'8 · Fingerprint',type:'text',par:2,
     desc:'Trim the passphrase, then fingerprint it with SHA-256.',
     input:'  open sesame  ',
     solution:[{id:'trim'},{id:'sha256'}],
     allowed:['trim','sha256','base64-enc','lower','rot13']},
    {id:'visual-gray',num:9,title:'9 · Visual: Monochrome',type:'image',par:1,
     desc:'Recreate the target image. Pixel similarity of 99% or more passes.',
     draw:(x,w,h)=>{const g=x.createLinearGradient(0,0,w,h);g.addColorStop(0,'#f59e0b');g.addColorStop(1,'#8b5cf6');
       x.fillStyle=g;x.fillRect(0,0,w,h);x.fillStyle='#0ea5e9';x.beginPath();x.arc(w*0.68,h*0.38,52,0,7);x.fill();
       x.fillStyle='#e11d48';x.fillRect(w*0.12,h*0.55,110,70);},
     solution:[{id:'grayscale'}],
     allowed:['grayscale','invert','blur','brightness','contrast','saturate','flip-h','rotate-90']},
    {id:'visual-square',num:10,title:'10 · Visual: Square Pop',type:'image',par:2,
     desc:'Square crop, then boost saturation. 99% similarity passes.',
     draw:(x,w,h)=>{x.fillStyle='#134e4a';x.fillRect(0,0,w,h);x.fillStyle='#facc15';
       x.beginPath();x.arc(w/2,h/2,86,0,7);x.fill();x.fillStyle='#f472b6';
       x.beginPath();x.arc(w/2,h/2,44,0,7);x.fill();},
     solution:[{id:'crop-square'},{id:'saturate',param:'150'}],
     allowed:['crop-square','saturate','grayscale','contrast','brightness','resize','border','round-corners']},
    {id:'script-jwt',num:11,title:'11 · Script: JWT Claims',type:'script',parChars:110,
     desc:'Code Golf! Decode the JWT with await wand.run("jwt-payload", input) and return "sub (role)".',
     input:sampleJwt,
     target:'dev_42 (maintainer)',
     starter:'const p = JSON.parse(await wand.run("jwt-payload", input));\nreturn `${p.sub} (${p.role})`;',
     hint:'Call await wand.run("jwt-payload", input), JSON.parse() it, then format `${p.sub} (${p.role})`.'},
    {id:'script-csv-golf',num:12,title:'12 · Code Golf: CSV → Bullets',type:'script',parChars:95,
     desc:'Turn CSV rows (skip header) into "- Name: Score" lines in as few characters as possible.',
     input:'name,score\nAda,98\nLinus,95\nGrace,100',
     target:'- Ada: 98\n- Linus: 95\n- Grace: 100',
     starter:'return input.split("\\n").slice(1).map(l => {\n  const [n, s] = l.split(",");\n  return `- ${n}: ${s}`;\n}).join("\\n");',
     hint:'Split lines, drop index 0 with .slice(1), and replace "," with ": " prefixed by "- ".'},
  ];
  let progress=store.get('trials',{});
  let current=null,chain=[],targetText='',inputCanvas=null,targetCanvas=null,trialFilter='all';
  const todayStr=new Date().toISOString().slice(0,10);
  const dailySeed=[...todayStr].reduce((a,c)=>a*31+c.charCodeAt(0),7);
  const dailyLevel=LEVELS[Math.abs(dailySeed)%LEVELS.length];
  mount.innerHTML=`
  <div class="home-demo" style="margin:18px 0">
    <div class="demo-head">
      <div><span class="badge badge-warn">🔥 Daily Trial · ${todayStr}</span> <strong style="margin-left:8px">${esc(dailyLevel.title)}</strong></div>
      <button type="button" class="btn primary" id="playDailyBtn">▶ Play Today's Trial</button>
    </div>
    <p style="color:var(--muted);margin:8px 0 0">${esc(dailyLevel.desc)}</p>
  </div>
  <div id="trialStats" class="stats" style="margin:18px 0"></div>
  <div class="chips" id="trialFilter"><button type="button" class="chip on" data-tf="all">All</button><button type="button" class="chip" data-tf="text">Text</button><button type="button" class="chip" data-tf="image">Image</button><button type="button" class="chip" data-tf="script">JS Golf</button></div>
  <div id="levelGrid" class="grid" style="margin:18px 0"></div>
  <div id="playArea"></div>
  <section class="tool-box" style="margin-top:34px">
    <h2 style="margin-top:0">🧩 Create &amp; Share a Custom Puzzle (Stateless Link)</h2>
    <p style="color:var(--muted)">Design your own “State one → State two” block or JS Code Golf challenge and send a compressed link to friends, X, or Hacker News.</p>
    <div class="row">
      <div><label class="lbl">Puzzle title</label><input type="text" id="cpTitle" placeholder="e.g. Extract & Hash Domain"></div>
      <div class="narrow"><label class="lbl">Mode</label><select id="cpType"><option value="script">JS Code Golf (sandboxed)</option><option value="text">Block Puzzle (text)</option></select></div>
      <div class="narrow"><label class="lbl">Par (chars or blocks)</label><input type="number" id="cpPar" value="80" min="1"></div>
    </div>
    <label class="lbl" style="margin-top:10px">Prompt / Description</label>
    <input type="text" id="cpDesc" placeholder="Transform input into target in as few chars or blocks as possible.">
    <div class="row" style="margin-top:10px">
      <div><label class="lbl">State one · Input</label><textarea id="cpIn" style="min-height:80px" spellcheck="false">  https://WandTools.com/trials/  </textarea></div>
      <div><label class="lbl">State two · Target output</label><textarea id="cpOut" style="min-height:80px" spellcheck="false">wandtools.com</textarea></div>
    </div>
    <div class="btns">
      <button type="button" class="btn primary" id="cpGenBtn">🔗 Generate &amp; copy puzzle link</button>
      <button type="button" class="btn" id="cpPlayBtn">▶ Test my puzzle</button>
    </div>
    <p class="err" id="cpErr"></p>
    <div class="out" id="cpLinkOut" hidden></div>
  </section>`;
  $('#playDailyBtn').addEventListener('click',()=>openLevel(dailyLevel));
  $$('#trialFilter [data-tf]').forEach(ch=>ch.addEventListener('click',()=>{
    $$('#trialFilter [data-tf]').forEach(x=>x.classList.remove('on'));ch.classList.add('on');trialFilter=ch.dataset.tf;renderLevels();
  }));
  const buildCustomPuzzle=()=>{
    const title=$('#cpTitle').value.trim()||'Custom Community Puzzle';
    const type=$('#cpType').value;
    const par=Math.max(1,+$('#cpPar').value||3);
    const desc=$('#cpDesc').value.trim()||'Transform state one into state two.';
    const input=$('#cpIn').value,target=$('#cpOut').value;
    if(!input||!target)throw new Error('Both Input and Target output are required.');
    return type==='script'
      ?{id:'custom-'+Date.now(),num:'★',title:'★ '+title,type:'script',parChars:par,desc,input,target,starter:'// Transform input -> target\nreturn input.trim();',hint:'Experiment with string methods or await wand.run(blockId, input).'}
      :{id:'custom-'+Date.now(),num:'★',title:'★ '+title,type:'text',par,desc,input,target,solution:[],allowed:Object.keys(window.wand.blocks.text).filter(k=>k!=='text-to-qr')};
  };
  $('#cpGenBtn').addEventListener('click',async()=>{
    $('#cpErr').textContent='';
    try{
      const p=buildCustomPuzzle();
      const enc=await window.wand.manifest.encodeLink(p);
      const url=location.origin+'/trials/#puzzle='+enc;
      $('#cpLinkOut').hidden=false;$('#cpLinkOut').textContent=url;
      copyText(url);toast('Puzzle link copied 🔗');
    }catch(e){$('#cpErr').textContent=e.message;}
  });
  $('#cpPlayBtn').addEventListener('click',()=>{
    $('#cpErr').textContent='';
    try{openLevel(buildCustomPuzzle());}catch(e){$('#cpErr').textContent=e.message;}
  });
  const stars=n=>'★★★'.slice(0,n)+'☆☆☆'.slice(0,3-n);
  const renderStats=()=>{
    const cleared=Object.keys(progress).length;
    const totalStars=Object.values(progress).reduce((a,b)=>a+b,0);
    $('#trialStats').innerHTML=`
      <div class="stat"><b>${cleared} / ${LEVELS.length}</b><span>Trials cleared</span></div>
      <div class="stat"><b>${totalStars} / ${LEVELS.length*3}</b><span>Stars earned</span></div>
      <div class="stat"><b>3 Modes</b><span>Text · Image · JS Golf</span></div>`;
  };
  const renderLevels=()=>{
    renderStats();
    $('#levelGrid').innerHTML=LEVELS.map((l,i)=>({l,i})).filter(x=>trialFilter==='all'||x.l.type===trialFilter).map(({l,i})=>`
      <a class="card" href="#" data-level="${i}">
        <span class="card-icon">${l.type==='image'?'🖼':l.type==='script'?'⌨':'🧩'}</span>
        <span class="card-body"><strong>${esc(l.title)}</strong><small>${esc(l.desc)}</small>
        <small style="color:var(--accent)">${progress[l.id]?stars(progress[l.id])+' cleared':(l.type==='script'?`JS Golf · par ≤${l.parChars} chars`:`Par ${l.par} block${l.par===1?'':'s'}`)}</small></span>
      </a>`).join('');
    $$('#levelGrid [data-level]').forEach(a=>a.addEventListener('click',e=>{
      e.preventDefault();openLevel(LEVELS[+a.dataset.level]);}));
  };
  const blocksOf=l=>l.type==='image'?window.wand.blocks.image:window.wand.blocks.text;
  async function openLevel(level){
    current=level;chain=[];
    const area=$('#playArea');
    if(level.type==='script'){
      targetText=level.target;
      area.innerHTML=`
      <h2>${esc(level.title)} <span class="badge badge-sandbox">🔒 Sandboxed JS Golf</span></h2>
      <p style="color:var(--muted)">${esc(level.desc)} 3★ par: ≤ ${level.parChars} chars.</p>
      <div class="row"><div><label class="lbl">State one · Input</label><div class="out">${esc(level.input)}</div></div>
      <div><label class="lbl">State two · Target</label><div class="out">${esc(targetText)}</div></div></div>
      <div id="trialTools" style="margin-top:16px">
        <label class="lbl">Your sandboxed JS (<span id="charCount">0</span> chars · par ≤ ${level.parChars})</label>
        <textarea id="trialCode" class="code-editor" spellcheck="false" placeholder="Write async JS body receiving (input, params, wand)…"></textarea>
        <div class="btns">
          <button class="btn primary" id="trialCheck">▶ Run in sandbox &amp; check</button>
          <button class="btn" id="trialStarter">Load starter</button>
          <button class="btn" id="trialHint">Hint</button>
        </div>
        <div id="trialResult"></div>
      </div>`;
      const codeEl=$('#trialCode'),cnt=$('#charCount');
      const syncCount=()=>{cnt.textContent=codeEl.value.trim().length;};
      codeEl.addEventListener('input',syncCount);
      $('#trialStarter').addEventListener('click',()=>{codeEl.value=level.starter;syncCount();});
      $('#trialHint').addEventListener('click',()=>{$('#trialResult').innerHTML=`<p style="color:var(--muted)">💡 ${esc(level.hint)}</p>`;});
      $('#trialCheck').addEventListener('click',checkScript);
      syncCount();
      area.scrollIntoView({behavior:'smooth',block:'start'});
      return;
    }
    if(level.type==='text'){
      targetText=level.target!==undefined?level.target:await window.wand.pipeline.runText(level.solution,level.input);
      area.innerHTML=`
      <h2>${esc(level.title)}</h2><p style="color:var(--muted)">${esc(level.desc)} Par: ${level.par} block${level.par===1?'':'s'}.</p>
      <div class="row"><div><label class="lbl">State one · Input</label><div class="out">${esc(level.input)}</div></div>
      <div><label class="lbl">State two · Target</label><div class="out">${esc(targetText)}</div></div></div>
      <div id="trialTools"></div>`;
    }else{
      inputCanvas=document.createElement('canvas');inputCanvas.width=360;inputCanvas.height=270;
      level.draw(inputCanvas.getContext('2d'),360,270);
      targetCanvas=await window.wand.pipeline.runImage(level.solution,inputCanvas);
      area.innerHTML=`
      <h2>${esc(level.title)}</h2><p style="color:var(--muted)">${esc(level.desc)} Par: ${level.par} block${level.par===1?'':'s'}.</p>
      <div class="row"><div><label class="lbl">State one · Input</label><br>
        <img src="${inputCanvas.toDataURL()}" style="max-width:100%;border-radius:12px;border:1px solid var(--line)" alt="Trial input"></div>
      <div><label class="lbl">State two · Target</label><br>
        <img src="${targetCanvas.toDataURL()}" style="max-width:100%;border-radius:12px;border:1px solid var(--line)" alt="Trial target"></div></div>
      <div id="trialTools"></div>`;
    }
    renderTools();
    area.scrollIntoView({behavior:'smooth',block:'start'});
  }
  function renderTools(){
    const level=current,blocks=blocksOf(level);
    $('#trialTools').innerHTML=`
    <label class="lbl" style="margin-top:18px">Your blocks</label>
    <div class="btns">${level.allowed.map(id=>`<button class="btn" data-add="${id}">＋ ${esc(blocks[id].name)}</button>`).join('')}</div>
    <div id="trialChain">${chain.length?chain.map((s,i)=>`
      <div class="row" style="align-items:center;margin:7px 0;background:var(--field);border:1px solid var(--line);border-radius:12px;padding:9px 12px">
        <div style="flex:0 0 30px;font-weight:800;color:var(--accent)">${i+1}</div>
        <div style="flex:2;min-width:140px"><strong>${esc(blocks[s.id].name)}</strong></div>
        ${blocks[s.id].param?`<div style="flex:2;min-width:140px"><input type="text" data-param="${i}" value="${esc(s.param||blocks[s.id].param.def)}" placeholder="${esc(blocks[s.id].param.label)}"></div>`:''}
        <div style="flex:0 0 auto"><button class="btn" data-del="${i}">✕</button></div>
      </div>`).join(''):'<p style="color:var(--muted)">Stack some blocks…</p>'}</div>
    <div class="btns"><button class="btn primary" id="trialCheck">▶ Run &amp; check</button>
    <button class="btn" id="trialHint">Hint</button></div>
    <div id="trialResult"></div>`;
    $$('#trialTools [data-add]').forEach(b=>b.addEventListener('click',()=>{
      chain.push({id:b.dataset.add,param:blocks[b.dataset.add].param?.def||''});renderTools();}));
    $$('#trialTools [data-del]').forEach(b=>b.addEventListener('click',()=>{
      chain.splice(+b.dataset.del,1);renderTools();}));
    $$('#trialTools [data-param]').forEach(inp=>inp.addEventListener('input',()=>{
      chain[+inp.dataset.param].param=inp.value;}));
    $('#trialHint').addEventListener('click',()=>{
      if(!current.solution||!current.solution.length){$('#trialResult').innerHTML=`<p style="color:var(--muted)">Community puzzle — try combining primitives until output matches state two!</p>`;return;}
      $('#trialResult').innerHTML=`<p style="color:var(--muted)">Try starting with: <strong>${esc(blocks[current.solution[0].id].name)}</strong>. Full solution uses ${current.solution.length} block${current.solution.length>1?'s':''}.</p>`;});
    $('#trialCheck').addEventListener('click',check);
  }
  async function checkScript(){
    const level=current,out=$('#trialResult'),code=$('#trialCode').value.trim();
    if(!code){out.innerHTML='<p class="err">Write some JS first (or click “Load starter”).</p>';return;}
    try{
      const result=await window.wand.sandbox.runCode(code,level.input);
      const pass=result===targetText;
      const detail=`<label class="lbl">Your output</label><div class="out">${esc(result)||'(empty)'}</div>`;
      if(pass){
        const chars=code.length;
        const earned=chars<=level.parChars?3:chars<=level.parChars+40?2:1;
        progress[level.id]=Math.max(progress[level.id]||0,earned);
        store.set('trials',progress);renderLevels();
        const link='/tools/pipeline-builder/#r='+await window.wand.manifest.encodeLink({mode:'text',chain:[{id:'custom-js',param:code}]});
        const cardText=`WandTools Trial #${level.num} (${level.title.split('·')[1].trim()}) · ${stars(earned)} · ${chars} chars (par ${level.parChars})\nhttps://wandtools.com/trials/`;
        out.innerHTML=`<div class="out" style="border-color:var(--green)"><span class="ok">🎉 Cleared! ${stars(earned)}</span>
          ${chars} chars used (par ≤ ${level.parChars}).
          <div class="btns" style="margin:10px 0 0">
            <a class="btn primary" href="${link}">Open in Pipeline Builder →</a>
            <button type="button" class="btn" id="copyTrialCard">📋 Copy share card</button>
          </div></div>`+detail;
        $('#copyTrialCard').addEventListener('click',()=>copyText(cardText));
      }else{
        out.innerHTML=`<div class="out" style="border-color:var(--red)">Not yet — output doesn't match state two.</div>`+detail;
      }
    }catch(e){out.innerHTML=`<p class="err">Sandbox error: ${esc(e.message)}</p>`;}
  }
  function similarity(a,b){
    const S=64,ca=document.createElement('canvas'),cb=document.createElement('canvas');
    ca.width=ca.height=cb.width=cb.height=S;
    ca.getContext('2d').drawImage(a,0,0,S,S);cb.getContext('2d').drawImage(b,0,0,S,S);
    const da=ca.getContext('2d').getImageData(0,0,S,S).data,db=cb.getContext('2d').getImageData(0,0,S,S).data;
    let diff=0;for(let i=0;i<da.length;i+=4)
      diff+=Math.abs(da[i]-db[i])+Math.abs(da[i+1]-db[i+1])+Math.abs(da[i+2]-db[i+2]);
    return Math.max(0,100-(diff/(S*S*3*255))*100);
  }
  async function check(){
    const level=current,out=$('#trialResult');
    try{
      let pass=false,detail='';
      if(level.type==='text'){
        const result=await window.wand.pipeline.runText(chain,level.input);
        pass=result===targetText;
        detail=`<label class="lbl">Your output</label><div class="out">${esc(result)||'(empty)'}</div>`;
      }else{
        const result=await window.wand.pipeline.runImage(chain,inputCanvas);
        const sim=similarity(result,targetCanvas);
        pass=sim>=99;
        detail=`<label class="lbl">Your output · ${sim.toFixed(2)}% similar</label><br>
          <img src="${result.toDataURL()}" style="max-width:100%;border-radius:12px;border:1px solid var(--line)" alt="Your result">`;
      }
      if(pass){
        const earned=chain.length<=level.par?3:chain.length<=level.par+1?2:1;
        progress[level.id]=Math.max(progress[level.id]||0,earned);
        store.set('trials',progress);renderLevels();
        const link='/tools/pipeline-builder/#r='+await window.wand.manifest.encodeLink({mode:level.type,chain});
        const cardText=`WandTools Trial #${level.num} · ${stars(earned)} · ${chain.length}/${level.par} blocks\nhttps://wandtools.com/trials/`;
        out.innerHTML=`<div class="out" style="border-color:var(--green)"><span class="ok">🎉 Cleared! ${stars(earned)}</span>
          ${chain.length} block${chain.length>1?'s':''} used (par ${level.par}).
          <div class="btns" style="margin:10px 0 0">
            <a class="btn primary" href="${link}">Open in Pipeline Builder →</a>
            <button type="button" class="btn" id="copyTrialCard">📋 Copy share card</button>
          </div></div>`+detail;
        $('#copyTrialCard').addEventListener('click',()=>copyText(cardText));
      }else{
        out.innerHTML=`<div class="out" style="border-color:var(--red)">Not yet — output doesn't match state two. Adjust the stack and run again.</div>`+detail;
      }
    }catch(e){out.innerHTML=`<p class="err">Block failed: ${esc(e.message)}</p>`;}
  }
  renderLevels();
  const pm=location.hash.match(/#puzzle=([\w.-]+)/);
  if(pm){
    window.wand.manifest.decodeLink(pm[1]).then(p=>{
      if(p&&p.input&&p.target!==undefined)openLevel(p);
    }).catch(()=>{});
  }
};

PAGES['community']=()=>{
  const mount=$('#communityApp');if(!mount)return;
  const sampleJwt=
    window.wand.util.toBase64Url(b64enc(JSON.stringify({alg:'HS256',typ:'JWT'})))+'.'+
    window.wand.util.toBase64Url(b64enc(JSON.stringify({sub:'usr_981',email:'alice@acme.dev',role:'admin',exp:1900000000})))+'.sig';
  const SEED=[
    {manifestVersion:1,name:'🧹 List Cleaner',author:'wandtools',description:'Trim whitespace, drop blanks & duplicates, sort A–Z.',tags:['text','cleanup'],inputType:'text',outputType:'text',
     sampleInput:'  zeta\nalpha\n\nbeta\nalpha ',
     blocks:[{id:'trim'},{id:'remove-empty'},{id:'dedupe'},{id:'sort-az'}]},
    {manifestVersion:1,name:'🔑 JWT Payload Inspector',author:'wandtools',description:'Decode a JWT payload into indented JSON locally — token never leaves your tab.',tags:['dev','security','jwt'],inputType:'text',outputType:'json',
     sampleInput:sampleJwt,
     blocks:[{id:'trim'},{id:'jwt-payload'}]},
    {manifestVersion:1,name:'🛡 Log Secret & PII Scrubber',author:'wandtools',description:'Redact API keys, JWTs, emails, phones, credit cards, and IDs locally before sharing logs.',tags:['security','logs','pii'],inputType:'text',outputType:'text',
     sampleInput:'INFO user=alice@acme.dev key=sk-proj-abc123def456ghi789 ip=10.0.0.8 phone=+852 9123 4567',
     blocks:[{id:'redact-pii',param:'label'}]},
    {manifestVersion:1,name:'🔍 API JSONPath Extractor',author:'wandtools',description:'Pull nested fields (e.g. $..email) out of any JSON response locally.',tags:['dev','json','jsonpath'],inputType:'text',outputType:'text',
     sampleInput:'{"team":[{"name":"Ada","email":"ada@acme.dev"},{"name":"Linus","email":"linus@acme.dev"}]}',
     blocks:[{id:'jsonpath',param:'$..email'}]},
    {manifestVersion:1,name:'🗜 Gzip → Base64 Payload',author:'wandtools',description:'Compress JSON or text with Gzip and Base64-encode locally (CyberChef-style).',tags:['dev','compression','cyberchef'],inputType:'text',outputType:'text',
     sampleInput:'{"event":"deploy","zeroUploads":true,"primitives":51}',
     blocks:[{id:'json-minify'},{id:'gzip-b64'}]},
    {manifestVersion:1,name:'📧 Email Harvester',author:'wandtools',description:'Extract unique sorted emails from logs, notes, or HTML.',tags:['text','extract'],inputType:'text',outputType:'text',
     sampleInput:'Reach Alice@Acme.dev, ops@wandtools.com, or alice@acme.dev today.',
     blocks:[{id:'extract-emails'},{id:'lower'},{id:'dedupe'},{id:'sort-az'}]},
    {manifestVersion:1,name:'🌐 Unique IPv4 Extractor',author:'wandtools',description:'Pull unique sorted IPv4 addresses out of nginx or firewall logs.',tags:['dev','ops','logs'],inputType:'text',outputType:'text',
     sampleInput:'WARN 192.168.1.10 timeout\nERR 10.0.0.5 refused\nWARN 192.168.1.10 retry\nINFO 203.0.113.42 ok',
     blocks:[{id:'extract-ips'},{id:'dedupe'},{id:'sort-az'}]},
    {manifestVersion:1,name:'📊 CSV Column Picker',author:'wandtools',description:'Extract and deduplicate any column from CSV with declarative UI controls (Sandboxed JS).',tags:['dev','csv','sandbox'],inputType:'text',outputType:'text',
     sampleInput:'name,email,plan\nAda,ada@acme.dev,pro\nLinus,linus@acme.dev,free\nGrace,grace@acme.dev,pro',
     controls:[
       {key:'col',label:'Column index (0-based)',type:'number',default:1,min:0,max:20},
       {key:'skipHeader',label:'Skip header row',type:'toggle',default:true},
       {key:'dedupe',label:'Remove duplicates',type:'toggle',default:true},
     ],
     code:'const idx = Number(params.col || 0);\nlet rows = input.trim().split(/\\r?\\n/);\nif (params.skipHeader) rows = rows.slice(1);\nlet vals = rows.map(r => (r.split(",")[idx] || "").trim()).filter(Boolean);\nif (params.dedupe) vals = [...new Set(vals)];\nreturn vals.join("\\n");'},
    {manifestVersion:1,name:'🔐 .env Key Sorter & Redactor',author:'wandtools',description:'Sort .env variables alphabetically and optionally redact secret values before sharing in Slack.',tags:['dev','security','sandbox'],inputType:'text',outputType:'text',
     sampleInput:'STRIPE_SECRET=sk_live_12345\nAPP_ENV=production\nDATABASE_URL=postgres://user:pass@host/db\n# comment',
     controls:[
       {key:'redact',label:'Redact values to ***',type:'toggle',default:true},
       {key:'keepComments',label:'Keep # comments',type:'toggle',default:false},
     ],
     code:'const lines = input.split(/\\r?\\n/).map(l => l.trim()).filter(Boolean);\nconst kept = lines.filter(l => params.keepComments || !l.startsWith("#"));\nconst out = kept.map(l => {\n  if (!params.redact || l.startsWith("#") || !l.includes("=")) return l;\n  return l.slice(0, l.indexOf("=") + 1) + "***";\n});\nreturn out.sort((a,b) => a.localeCompare(b)).join("\\n");'},
    {manifestVersion:1,name:'🚨 Log Error Filter',author:'wandtools',description:'Keep only lines containing ERROR and remove duplicates.',tags:['dev','logs'],inputType:'text',outputType:'text',
     sampleInput:'INFO started server\nERROR db timeout\nWARN slow query\nERROR db timeout\nERROR auth failed',
     blocks:[{id:'grep',param:'ERROR'},{id:'dedupe'}]},
    {manifestVersion:1,name:'🔗 SEO Slug List Maker',author:'wandtools',description:'Batch-convert article titles into clean, unique URL slugs.',tags:['text','seo'],inputType:'text',outputType:'text',
     sampleInput:'Local-First Web Apps in 2026!\nZero-Trust Sandboxes Explained\nLocal-First Web Apps in 2026!',
     blocks:[{id:'trim'},{id:'remove-empty'},{id:'slug-lines'},{id:'dedupe'}]},
    {manifestVersion:1,name:'📦 Minify JSON → Base64',author:'wandtools',description:'Compact JSON and encode to Base64 for config headers or env vars.',tags:['dev','json'],inputType:'text',outputType:'text',
     sampleInput:'{\n  "feature": "sandbox",\n  "enabled": true\n}',
     blocks:[{id:'json-minify'},{id:'base64-enc'}]},
    {manifestVersion:1,name:'📝 Markdown URL Audit',author:'wandtools',description:'Extract every HTTP(S) URL from Markdown, deduplicate, and format as a bullet checklist.',tags:['text','markdown'],inputType:'text',outputType:'text',
     sampleInput:'Docs at https://wandtools.com/sdk/ and https://example.org/guide (see https://wandtools.com/sdk/).',
     blocks:[{id:'extract-urls'},{id:'dedupe'},{id:'sort-az'},{id:'prefix-suffix',param:'- [ ] |'}]},
    {manifestVersion:1,name:'🛍 Product Shot Prep',author:'wandtools',description:'Remove a solid studio backdrop, resize to 1200px, and add a clean white border.',tags:['image','ecommerce'],inputType:'image',outputType:'image',
     blocks:[{id:'bg-remove-solid',param:'42'},{id:'resize',param:'1200'},{id:'border',param:'24 | #ffffff'}]},
    {manifestVersion:1,name:'🧑 Portrait Cutout (AI)',author:'wandtools',description:'On-device AI portrait segmentation, then resize for web avatars.',tags:['image','ai'],inputType:'image',outputType:'image',
     blocks:[{id:'bg-remove-ai'},{id:'resize',param:'1200'}]},
  ];
  const mine=store.get('recipes',[]).map(r=>({manifestVersion:1,name:'★ '+r.name,author:'you (local)',
    description:'Saved from your Pipeline Builder.',tags:[r.mode],inputType:r.mode,outputType:r.mode,blocks:r.chain}));

  mount.innerHTML=`
  <div class="row" style="margin:20px 0 12px;align-items:center">
    <div class="hero-search" style="flex:2;max-width:none"><input id="hubSearch" type="search" placeholder="Search micro-apps by name, tag, or block…" aria-label="Search micro-apps"></div>
    <div class="chips" id="hubChips" style="margin:0;flex:0 0 auto">
      <button type="button" class="chip on" data-filter="all">All</button>
      <button type="button" class="chip" data-filter="text">Text</button>
      <button type="button" class="chip" data-filter="image">Image</button>
      <button type="button" class="chip" data-filter="sandbox">Sandboxed JS</button>
    </div>
  </div>
  <div id="hubRunner" hidden></div>
  <div class="grid" id="hubGrid"></div>
  <section class="tool-box" id="aiBuilder" style="margin-top:34px">
    <h2 style="margin-top:0">✨ AI Micro-App Builder (Zero-Upload)</h2>
    <p style="color:var(--muted)">Describe the tool you want. AI only generates a portable <strong>Manifest JSON</strong> — your real files and sensitive inputs still run 100% locally inside WandTools' null-origin sandbox.</p>
    <label class="lbl" for="aiGoal">Describe your micro-app</label>
    <textarea id="aiGoal" style="min-height:82px" placeholder="e.g. Filter CSV rows where column 2 > minPrice, extract unique emails, add a minPrice number control"></textarea>
    <div class="btns">
      <button type="button" class="btn primary" id="aiCopyPrompt">📋 Copy AI Prompt for ChatGPT / Claude / Gemini</button>
    </div>
    <details id="aiPromptPreview" style="margin-bottom:12px">
      <summary style="cursor:pointer;color:var(--muted);font-weight:600">Preview generated AI prompt</summary>
      <div class="out" id="aiPromptOut" style="margin-top:8px;font-size:12.5px"></div>
    </details>
    <details id="aiByok" style="margin:12px 0;background:var(--field);border:1px solid var(--line);border-radius:12px;padding:12px 14px">
      <summary style="cursor:pointer;font-weight:700;color:var(--text)">⚡ Optional: Generate directly with your own API key (BYOK — stays in your browser)</summary>
      <div class="row" style="margin-top:12px">
        <div class="narrow"><label class="lbl">Provider</label><select id="aiProv"><option value="gemini">Gemini 2.5 Flash (generativelanguage.googleapis.com)</option><option value="openai">OpenAI gpt-4o-mini (api.openai.com)</option></select></div>
        <div><label class="lbl">API Key</label><input type="password" id="aiKey" placeholder="Paste Gemini or OpenAI API key" autocomplete="off"></div>
      </div>
      <div class="checks"><label><input type="checkbox" id="aiRemember"> Remember API key in localStorage on this device</label></div>
      <div class="btns"><button type="button" class="btn primary" id="aiGenBtn">✨ Generate directly</button></div>
    </details>
    <label class="lbl" for="aiJsonIn">Paste Manifest JSON from AI (or edit below)</label>
    <textarea id="aiJsonIn" class="code-editor" spellcheck="false" placeholder='{"manifestVersion":1,"name":"...","inputType":"text","outputType":"text","blocks":[...]}'></textarea>
    <div class="btns"><button type="button" class="btn primary" id="aiLoadBtn">▶ Load &amp; Run Manifest</button></div>
    <p class="err" id="aiErr"></p>
  </section>
  <section class="tool-box" id="pubSection" style="margin-top:24px">
    <h2 style="margin-top:0">Publish a Micro-App (Stateless Link)</h2>
    <p style="color:var(--muted)">Build a pipeline in the <a href="/tools/pipeline-builder/">Pipeline Builder</a>, click <strong>Save recipe</strong> or <strong>Publish to Community</strong>, and generate a portable compressed link. No account needed — the full manifest travels inside the URL hash.</p>
    <div class="row">
      <div><label class="lbl">Tool name</label><input type="text" id="pubName" placeholder="e.g. Stripe Webhook Cleaner"></div>
      <div><label class="lbl">Author</label><input type="text" id="pubAuthor" placeholder="your handle"></div>
      <div><label class="lbl">Tags (comma separated)</label><input type="text" id="pubTags" placeholder="dev, logs, security"></div>
    </div>
    <label class="lbl" style="margin-top:12px">Description</label>
    <input type="text" id="pubDesc" placeholder="What problem does this micro-app solve?">
    <label class="lbl" style="margin-top:12px">Based on saved recipe</label>
    <select id="pubRecipe"></select>
    <div class="btns"><button class="btn primary" id="pubBtn">Publish &amp; copy stateless link</button></div>
    <p class="err" id="pubErr"></p>
    <div class="out" id="pubOut" hidden></div>
  </section>`;

  let all=[...mine,...SEED],filter='all',draftRecipe=null;
  const refreshRecipeSelect=()=>{
    const recs=store.get('recipes',[]);
    const opts=[];
    if(draftRecipe)opts.push(`<option value="__draft__">✨ Imported from Pipeline Builder (${draftRecipe.mode}, ${draftRecipe.chain.length} blocks)</option>`);
    recs.forEach((r,i)=>opts.push(`<option value="${i}">${esc(r.name)} (${r.mode}, ${r.chain.length} blocks)</option>`));
    $('#pubRecipe').innerHTML=opts.join('')||'<option value="">— save a recipe in Pipeline Builder first —</option>';
  };
  const forkLink=async t=>{
    const chain=t.blocks&&t.blocks.length?t.blocks:[{id:'custom-js',param:t.code||''}];
    return '/tools/pipeline-builder/#r='+await window.wand.manifest.encodeLink({mode:t.inputType==='image'?'image':'text',chain,...(t.controls?.length?{controls:t.controls}:{})});
  };

  function openRunner(tool,{requireApproval=false}={}){
    const panel=$('#hubRunner');
    const isJs=window.wand.manifest.hasCustomCode(tool);
    if(tool.inputType==='image'){
      forkLink(tool).then(url=>{location.href=url;});
      return;
    }
    const ctrlState={};
    (tool.controls||[]).forEach(c=>{ctrlState[c.key]=c.default;});
    const renderCtrl=c=>{
      if(c.type==='toggle')return `<label style="display:flex;gap:8px;align-items:center;cursor:pointer"><input type="checkbox" data-ctrl="${esc(c.key)}" ${c.default?'checked':''}> ${esc(c.label)}</label>`;
      if(c.type==='select')return `<div><label class="lbl">${esc(c.label)}</label><select data-ctrl="${esc(c.key)}">${(c.options||[]).map(o=>`<option value="${esc(o)}" ${o===c.default?'selected':''}>${esc(o)}</option>`).join('')}</select></div>`;
      if(c.type==='range')return `<div><label class="lbl">${esc(c.label)}: <span data-rval="${esc(c.key)}">${esc(c.default)}</span></label><input type="range" data-ctrl="${esc(c.key)}" min="${c.min??0}" max="${c.max??100}" value="${esc(c.default)}"></div>`;
      return `<div class="narrow"><label class="lbl">${esc(c.label)}</label><input type="${c.type==='number'?'number':'text'}" data-ctrl="${esc(c.key)}" value="${esc(c.default??'')}" ${c.min!=null?`min="${c.min}"`:''} ${c.max!=null?`max="${c.max}"`:''}></div>`;
    };
    let approved=!requireApproval||!isJs;
    panel.hidden=false;
    panel.innerHTML=`
    <div class="runner-panel">
      <div class="demo-head">
        <div><strong style="font-size:20px">${esc(tool.name)}</strong> <span style="color:var(--muted);font-size:14px">by ${esc(tool.author||'anonymous')}</span></div>
        <div style="display:flex;gap:8px;align-items:center">
          <span class="badge ${isJs?'badge-sandbox':'badge-safe'}">${isJs?'🔒 Sandboxed JS · Zero Network':'✓ Official Blocks Only'}</span>
          <button type="button" class="btn" id="closeRunner" style="padding:5px 11px">✕ Close</button>
        </div>
      </div>
      <p style="color:var(--muted);margin:6px 0 12px">${esc(tool.description||'')}</p>
      ${!approved?`<div class="trust-banner" id="runnerTrust"><strong>⚠ External link contains custom JS</strong><p>Review the source code below before running inside the null-origin CSP sandbox.</p><button type="button" class="btn primary" id="approveRunnerBtn">▶ Approve &amp; run</button></div>`:''}
      ${(tool.controls||[]).length?`<div class="row" id="runnerCtrls" style="margin-bottom:14px;align-items:center">${tool.controls.map(renderCtrl).join('')}</div>`:''}
      <div class="row">
        <div><label class="lbl">Input</label><textarea id="runnerIn" style="min-height:110px" spellcheck="false">${esc(tool.sampleInput||'')}</textarea></div>
        <div><label class="lbl">Output</label><div class="out" id="runnerOut" style="min-height:110px"></div></div>
      </div>
      <p class="err" id="runnerErr"></p>
      <div class="btns">
        <button type="button" class="btn primary" id="runnerCopy">Copy output</button>
        <button type="button" class="btn" id="runnerFork">🍴 Fork in Workbench</button>
        <button type="button" class="btn" id="runnerExport">⬇ Export Standalone HTML</button>
        <button type="button" class="btn" id="runnerShare">🔗 Copy stateless link</button>
        <button type="button" class="btn" id="runnerEmbed">&lt;/&gt; Embed</button>
      </div>
      <details style="margin-top:8px"><summary style="cursor:pointer;color:var(--muted);font-weight:600">Inspect Manifest &amp; Source</summary>
        <div class="out" style="margin-top:8px;font-size:13px">${esc(JSON.stringify(tool,null,2))}</div>
      </details>
    </div>`;
    let seq=0;
    const exec=async()=>{
      if(!approved){$('#runnerOut').textContent='Paused — review source and click “Approve & run”.';return;}
      const my=++seq;$('#runnerErr').textContent='';
      try{
        let out;
        if(tool.code&&tool.code.trim()){
          out=await window.wand.sandbox.runCode(tool.code,$('#runnerIn').value,{params:ctrlState});
        }else{
          out=await window.wand.pipeline.runText(tool.blocks,$('#runnerIn').value,{params:ctrlState});
        }
        if(my===seq)$('#runnerOut').textContent=out;
      }catch(e){if(my===seq)$('#runnerErr').textContent=e.message;}
    };
    $('#closeRunner').addEventListener('click',()=>{panel.hidden=true;});
    $('#approveRunnerBtn')?.addEventListener('click',()=>{approved=true;$('#runnerTrust').remove();exec();});
    $('#runnerIn').addEventListener('input',exec);
    $$('#runnerCtrls [data-ctrl]').forEach(el=>{
      const key=el.dataset.ctrl;
      const update=()=>{
        ctrlState[key]=el.type==='checkbox'?el.checked:(el.type==='number'||el.type==='range'?Number(el.value):el.value);
        const rv=$(`[data-rval="${key}"]`);if(rv)rv.textContent=el.value;
        exec();
      };
      el.addEventListener(el.type==='checkbox'||el.tagName==='SELECT'?'change':'input',update);
    });
    $('#runnerCopy').addEventListener('click',()=>copyText($('#runnerOut').textContent));
    $('#runnerFork').addEventListener('click',async()=>{location.href=await forkLink(tool);});
    $('#runnerExport').addEventListener('click',async()=>{try{await exportStandaloneMicroApp(tool);}catch(e){toast('Export failed: '+e.message);}});
    $('#runnerShare').addEventListener('click',async()=>copyText(location.origin+'/community/#tool='+await window.wand.manifest.encodeLink(tool)));
    $('#runnerEmbed').addEventListener('click',async()=>{
      const enc=await window.wand.manifest.encodeLink(tool);
      copyText(buildEmbedSnippet('#tool='+enc));
      toast('Copied <iframe> embed snippet </>');
    });
    exec();
    panel.scrollIntoView({behavior:'smooth',block:'start'});
  }

  const render=q=>{
    const query=(q||'').toLowerCase();
    const list=all.filter(t=>{
      const isJs=window.wand.manifest.hasCustomCode(t);
      if(filter==='text'&&t.inputType==='image')return false;
      if(filter==='image'&&t.inputType!=='image')return false;
      if(filter==='sandbox'&&!isJs)return false;
      return !query||(t.name+' '+(t.description||'')+' '+(t.tags||[]).join(' ')).toLowerCase().includes(query);
    });
    $('#hubGrid').innerHTML=list.map((t,idx)=>{
      const isJs=window.wand.manifest.hasCustomCode(t);
      const summary=t.blocks&&t.blocks.length
        ?t.blocks.map(b=>esc((window.wand.blocks[t.inputType==='image'?'image':'text'][b.id]||{}).name||b.id)).join(' → ')
        :`Sandboxed JS${(t.controls||[]).length?` · ${t.controls.length} UI controls`:''}`;
      return `
      <div class="card app-card">
        <strong>${esc(t.name)}</strong>
        <small class="app-desc">${esc(t.description||'')}</small>
        <div class="pill-row"><span class="badge ${isJs?'badge-sandbox':'badge-safe'}">${isJs?'Sandboxed JS':'Official Blocks'}</span>${(t.controls||[]).length?`<span class="badge">${t.controls.length} UI controls</span>`:''}</div>
        <small>by ${esc(t.author||'anonymous')} · ${(t.tags||[]).map(x=>'#'+esc(x)).join(' ')}</small>
        <small class="app-chain">${summary}</small>
        <div class="app-actions">
          <button type="button" class="btn primary btn-sm" data-run="${idx}">${t.inputType==='image'?'▶ Open in Builder':'▶ Run inline'}</button>
          <button type="button" class="btn btn-sm" data-fork="${idx}">🍴 Fork</button>
          <button type="button" class="btn btn-sm" data-share="${idx}">🔗 Share</button>
        </div>
      </div>`;
    }).join('')||'<p class="empty">No micro-apps match that filter.</p>';
    $$('#hubGrid [data-run]').forEach(b=>b.addEventListener('click',()=>openRunner(list[+b.dataset.run])));
    $$('#hubGrid [data-fork]').forEach(b=>b.addEventListener('click',async()=>{location.href=await forkLink(list[+b.dataset.fork]);}));
    $$('#hubGrid [data-share]').forEach(b=>b.addEventListener('click',async()=>{
      const enc=await window.wand.manifest.encodeLink(list[+b.dataset.share]);
      copyText(location.origin+'/community/#tool='+enc);
    }));
  };

  $('#hubSearch').addEventListener('input',e=>render(e.target.value));
  $$('#hubChips .chip').forEach(ch=>ch.addEventListener('click',()=>{
    $$('#hubChips .chip').forEach(x=>x.classList.remove('on'));ch.classList.add('on');filter=ch.dataset.filter;render($('#hubSearch').value);
  }));

  // AI Micro-App Builder (Prompt mode + optional BYOK direct generation)
  const buildAiPrompt=goal=>{
    const blockIds=Object.keys(window.wand.blocks.text).join(', ');
    return `You are a WandTools Micro-App Architect. Return ONLY raw valid JSON (no markdown fences, no prose) matching Manifest v1:
{
  "manifestVersion": 1,
  "name": "Short Title",
  "author": "ai-architect",
  "description": "One-sentence summary",
  "tags": ["dev", "text"],
  "inputType": "text",
  "outputType": "text",
  "sampleInput": "realistic multi-line sample input",
  "controls": [
    {"key": "minVal", "label": "Minimum value", "type": "number", "default": 10}
  ],
  "blocks": [{"id": "trim"}],
  "code": "// optional async JS body receiving (input, params, wand); omit blocks if using code, or use blocks only"
}
Rules:
- Allowed control types in controls[]: "text", "number", "range" (with min/max), "select" (with options[]), "toggle".
- Valid official text block IDs for blocks[]: ${blockIds}.
- Inside "code" (sandboxed, no fetch/network), you have: input (string), params (object matching control keys), and await wand.run(blockId, text, param).
- Prefer official blocks[] when sufficient; use "code" + "controls" when custom logic or UI sliders/toggles are needed.

User request:
${goal||'Clean and deduplicate a list of items, adding a toggle to sort A-Z vs Z-A.'}`;
  };
  const savedAiKey=store.get('ai_byok',null);
  if(savedAiKey){$('#aiProv').value=savedAiKey.prov||'gemini';$('#aiKey').value=savedAiKey.key||'';$('#aiRemember').checked=true;}
  $('#aiCopyPrompt').addEventListener('click',()=>{
    const p=buildAiPrompt($('#aiGoal').value.trim());
    $('#aiPromptOut').textContent=p;
    $('#aiPromptPreview').open=true;
    copyText(p);
    toast('AI prompt copied — paste into ChatGPT / Claude / Gemini');
  });
  $('#aiLoadBtn').addEventListener('click',()=>{
    $('#aiErr').textContent='';
    try{
      const raw=$('#aiJsonIn').value.trim().replace(/^```(?:json)?\s*/i,'').replace(/\s*```$/,'');
      if(!raw)throw new Error('Paste the Manifest JSON generated by your AI first.');
      const m=JSON.parse(raw);
      const errs=window.wand.manifest.validate(m);
      if(errs.length)throw new Error('Invalid manifest: '+errs.join('; '));
      all=[m,...all];
      render($('#hubSearch').value);
      openRunner(m,{requireApproval:window.wand.manifest.hasCustomCode(m)});
      toast('Loaded AI Micro-App ✓');
    }catch(e){$('#aiErr').textContent=e.message;}
  });
  $('#aiGenBtn').addEventListener('click',async()=>{
    $('#aiErr').textContent='';
    const prov=$('#aiProv').value,key=$('#aiKey').value.trim(),goal=$('#aiGoal').value.trim();
    if(!goal){$('#aiErr').textContent='Describe the micro-app you want first.';return;}
    if(!key){$('#aiErr').textContent='Paste your Gemini or OpenAI API key first (or use Copy AI Prompt for free).';return;}
    if($('#aiRemember').checked)store.set('ai_byok',{prov,key});else store.set('ai_byok',null);
    const btn=$('#aiGenBtn'),oldTxt=btn.textContent;btn.disabled=true;btn.textContent='Generating…';
    try{
      const prompt=buildAiPrompt(goal);
      let text='';
      if(prov==='gemini'){
        const res=await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(key)}`,{
          method:'POST',headers:{'Content-Type':'application/json'},
          body:JSON.stringify({contents:[{parts:[{text:prompt}]}],generationConfig:{responseMimeType:'application/json'}})
        });
        const data=await res.json();
        if(!res.ok)throw new Error(data.error?.message||'Gemini API error '+res.status);
        text=data.candidates?.[0]?.content?.parts?.[0]?.text||'';
      }else{
        const res=await fetch('https://api.openai.com/v1/chat/completions',{
          method:'POST',headers:{'Content-Type':'application/json','Authorization':'Bearer '+key},
          body:JSON.stringify({model:'gpt-4o-mini',response_format:{type:'json_object'},messages:[{role:'user',content:prompt}]})
        });
        const data=await res.json();
        if(!res.ok)throw new Error(data.error?.message||'OpenAI API error '+res.status);
        text=data.choices?.[0]?.message?.content||'';
      }
      if(!text)throw new Error('Model returned an empty response.');
      $('#aiJsonIn').value=text.trim();
      $('#aiLoadBtn').click();
    }catch(e){$('#aiErr').textContent=e.message;}
    finally{btn.disabled=false;btn.textContent=oldTxt;}
  });

  $('#pubBtn').addEventListener('click',async()=>{
    const recs=store.get('recipes',[]),val=$('#pubRecipe').value;
    const err=$('#pubErr');err.textContent='';
    const r=val==='__draft__'?draftRecipe:(val!==''?recs[+val]:null);
    if(!r){err.textContent='Save a recipe in the Pipeline Builder first (or click “Publish to Community” there).';return;}
    const manifest={manifestVersion:1,name:$('#pubName').value.trim()||r.name||'Untitled Micro-App',
      author:$('#pubAuthor').value.trim()||'anonymous',description:$('#pubDesc').value.trim()||'Built with WandTools.',
      tags:$('#pubTags').value.split(',').map(s=>s.trim()).filter(Boolean),
      inputType:r.mode,outputType:r.outputType||r.mode,blocks:r.chain,
      ...(r.controls?.length?{controls:r.controls}:{}),
      ...(r.sampleInput?{sampleInput:r.sampleInput}:{})};
    const errors=window.wand.manifest.validate(manifest);
    if(errors.length){err.textContent='Invalid manifest: '+errors.join('; ');return;}
    const link=location.origin+'/community/#tool='+await window.wand.manifest.encodeLink(manifest);
    const out=$('#pubOut');out.hidden=false;
    out.textContent=link+'\n\nManifest:\n'+JSON.stringify(manifest,null,2);
    copyText(link);toast('Stateless link copied 🔗');
  });

  // Handle #tool= (shared micro-app) and #draft= (sent from Pipeline Builder)
  (async()=>{
    const tm=location.hash.match(/#tool=([\w.-]+)/);
    const dm=location.hash.match(/#draft=([\w.-]+)/);
    if(tm){
      try{
        const imported=await window.wand.manifest.decodeLink(tm[1]);
        if(!window.wand.manifest.validate(imported).length){
          all=[imported,...all];
          render('');
          openRunner(imported,{requireApproval:true});
          refreshRecipeSelect();
          return;
        }
      }catch{}
    }
    if(dm){
      try{
        draftRecipe=await window.wand.manifest.decodeLink(dm[1]);
        refreshRecipeSelect();
        render('');
        $('#pubSection').scrollIntoView({behavior:'smooth'});
        $('#pubName').focus();
        return;
      }catch{}
    }
    refreshRecipeSelect();
    render('');
  })();
};

PAGES['sdk']=()=>{
  const mount=$('#sdkApp');if(!mount)return;
  const textBlocks=Object.entries(window.wand.blocks.text);
  const imgBlocks=Object.entries(window.wand.blocks.image);
  mount.innerHTML=`
  <section class="tool-about">
  <h2>Install</h2>
  <p>Install from npm (includes full TypeScript <code>.d.ts</code> definitions) or drop in one browser script tag — zero dependencies.</p>
  <div class="out">npm install wand-sdk

# or direct browser script tag:
&lt;script src="https://wandtools.com/assets/wand-sdk.js"&gt;&lt;/script&gt;</div>
  <div class="btns">
    <a class="btn primary" href="https://www.npmjs.com/package/wand-sdk" target="_blank" rel="noopener">📦 View wand-sdk on npm</a>
    <a class="btn" href="https://github.com/lingzidi/wandtools" target="_blank" rel="noopener noreferrer">★ View on GitHub</a>
    <a class="btn" href="/assets/wand-sdk.js" download>⬇ Download wand-sdk.js (v${window.wand.version}, MIT)</a>
  </div>

  <h2>1. Unified Typed I/O &amp; Pipelines</h2>
  <div class="out">// Classic text &amp; image pipelines
const clean = await wand.pipeline.runText(
  [{id:'trim'}, {id:'dedupe'}, {id:'sort-az'}],
  messyList
);

// Unified typed I/O envelope (text | json | bytes | image | file[])
const env = wand.io.create('text', '{"ok":true}');
const asJson = wand.io.coerce(env, 'json');
const out = await wand.pipeline.run([{id:'json-minify'}, {id:'sha256'}], asJson);</div>
  <p><strong>${textBlocks.length} text primitives:</strong> ${textBlocks.map(([id])=>`<code>${id}</code>`).join(' · ')}</p>
  <p><strong>${imgBlocks.length} image primitives:</strong> ${imgBlocks.map(([id])=>`<code>${id}</code>`).join(' · ')}</p>

  <h2>2. Zero-Trust Defense-in-Depth Sandbox</h2>
  <p>Model: <code>${esc(window.wand.sandbox.model)}</code> — custom JS runs inside a <strong>null-origin <code>&lt;iframe sandbox="allow-scripts"&gt;</code></strong> (no <code>allow-same-origin</code>), locked by CSP <code>default-src 'none'; connect-src 'none'</code>, inside an isolated Blob Web Worker with network/storage APIs deleted, a ${window.wand.sandbox.defaultTimeoutMs}ms hard timeout, and a ${Math.round(window.wand.sandbox.defaultMaxOutputBytes/1024)}KB output cap. Scripts can call whitelisted local primitives via RPC (<code>await wand.run(...)</code>).</p>
  <div class="out">const out = await wand.sandbox.runCode(
  'const t = await wand.run("trim", input); return await wand.run("sha256", t);',
  '  secret-token  ',
  { timeoutMs: 2500, params: { mode: 'strict' } }
);</div>
  <div class="tool-box" style="margin-top:14px">
    <label class="lbl">Live Sandbox Security Probe (try breaking it right here)</label>
    <div class="btns" style="margin-top:6px">
      <button type="button" class="btn primary" id="probeNet">🛡 Test fetch() exfiltration</button>
      <button type="button" class="btn" id="probeLoop">⏱ Test while(true) DoS</button>
      <button type="button" class="btn" id="probeRpc">✅ Test whitelisted wand.run()</button>
    </div>
    <div class="out" id="probeOut">Click a probe above to verify sandbox isolation live in your browser.</div>
  </div>

  <h2>3. Declarative Manifest &amp; Compressed Stateless Links</h2>
  <div class="out">{
  "manifestVersion": 1,
  "name": "CSV Column Picker",
  "author": "you",
  "description": "Extract and deduplicate any CSV column",
  "tags": ["dev", "csv"],
  "inputType": "text",
  "outputType": "text",
  "controls": [
    {"key": "col", "label": "Column index", "type": "number", "default": 1, "min": 0}
  ],
  "code": "return input.split('\\n').map(r => r.split(',')[params.col]).join('\\n');"
}</div>
  <p>Validate with <code>wand.manifest.validate(m)</code> and pack into a deflate-compressed URL hash with <code>await wand.manifest.encodeLink(m)</code> / <code>decodeLink(hash)</code>.</p>

  <h2>4. Open-Core Licensing</h2>
  <p><strong>wand-sdk.js is MIT-licensed.</strong> Audit it, embed it in commercial software, fork it, or contribute new primitives with zero friction. The <strong>wandtools.com platform</strong> (Workbench site, Trials, Community) is licensed under <strong>AGPL-3.0</strong> so developers can self-host and audit every line while preventing closed-source SaaS clones.</p>
  </section>`;

  const pOut=$('#probeOut');
  $('#probeNet').addEventListener('click',async()=>{
    pOut.textContent='Running fetch("https://example.com") inside null-origin CSP sandbox…';
    try{
      const r=await window.wand.sandbox.runCode('return await fetch("https://example.com").then(r=>r.text());','');
      pOut.textContent='UNEXPECTED SUCCESS: '+r;
    }catch(e){pOut.textContent='✓ BLOCKED by sandbox: '+e.message;}
  });
  $('#probeLoop').addEventListener('click',async()=>{
    pOut.textContent='Running while(true){} with 800ms timeout…';
    try{
      await window.wand.sandbox.runCode('while(true){}','',{timeoutMs:800});
    }catch(e){pOut.textContent='✓ TERMINATED by watchdog: '+e.message;}
  });
  $('#probeRpc').addEventListener('click',async()=>{
    pOut.textContent='Running whitelisted wand.run("sha256") inside sandbox…';
    try{
      const r=await window.wand.sandbox.runCode('const c = await wand.run("trim", input); return "sha256(" + c + ") = " + await wand.run("sha256", c);','  hello-hn  ');
      pOut.textContent='✓ ALLOWED RPC result:\n'+r;
    }catch(e){pOut.textContent='Error: '+e.message;}
  });
};

PAGES['embed']=async()=>{
  const mount=$('#embedApp');if(!mount)return;
  const tm=location.hash.match(/#tool=([\w.-]+)/);
  const rm=location.hash.match(/#r=([\w.-]+)/);
  let manifest=null,rawHash=tm?tm[1]:'';
  try{
    if(tm){manifest=await window.wand.manifest.decodeLink(tm[1]);}
    else if(rm){
      const r=await window.wand.manifest.decodeLink(rm[1]);
      manifest={manifestVersion:1,name:'WandTools Pipeline',author:'community',
        description:'Embedded local-first pipeline.',
        inputType:r.mode==='image'?'image':'text',
        outputType:r.outputType||(r.mode==='image'?'image':'text'),
        blocks:r.chain||[],
        ...(r.controls?.length?{controls:r.controls}:{}),
        ...(r.sampleInput?{sampleInput:r.sampleInput}:{})};
      rawHash=await window.wand.manifest.encodeLink(manifest);
    }
  }catch{}
  const errs=manifest?window.wand.manifest.validate(manifest):['Provide a #tool=... or #r=... payload in the URL hash.'];
  if(errs.length){
    mount.innerHTML=`<div class="embed-card"><strong>Invalid or missing WandTools embed</strong><p class="err">${esc(errs.join('; '))}</p><div class="embed-foot"><span>⚡ 100% local · Zero uploads</span><a href="${location.origin}/community/" target="_blank" rel="noopener">Browse WandTools Community →</a></div></div>`;
    return;
  }
  const isJs=window.wand.manifest.hasCustomCode(manifest);
  const isImg=manifest.inputType==='image';
  const ctrlState={};
  (manifest.controls||[]).forEach(c=>{ctrlState[c.key]=c.default;});
  const renderCtrl=c=>{
    if(c.type==='toggle')return `<label style="display:flex;gap:8px;align-items:center;cursor:pointer"><input type="checkbox" data-ectrl="${esc(c.key)}" ${c.default?'checked':''}> ${esc(c.label)}</label>`;
    if(c.type==='select')return `<div><label class="lbl">${esc(c.label)}</label><select data-ectrl="${esc(c.key)}">${(c.options||[]).map(o=>`<option value="${esc(o)}" ${o===c.default?'selected':''}>${esc(o)}</option>`).join('')}</select></div>`;
    if(c.type==='range')return `<div><label class="lbl">${esc(c.label)}: <span data-erval="${esc(c.key)}">${esc(c.default)}</span></label><input type="range" data-ectrl="${esc(c.key)}" min="${c.min??0}" max="${c.max??100}" value="${esc(c.default)}"></div>`;
    return `<div class="narrow"><label class="lbl">${esc(c.label)}</label><input type="${c.type==='number'?'number':'text'}" data-ectrl="${esc(c.key)}" value="${esc(c.default??'')}" ${c.min!=null?`min="${c.min}"`:''} ${c.max!=null?`max="${c.max}"`:''}></div>`;
  };
  let approved=!isJs,imgCanvas=null,lastCanvas=null,seq=0;
  mount.innerHTML=`
  <div class="embed-card">
    <div class="demo-head">
      <strong style="font-size:18px">${esc(manifest.name)}</strong>
      <span class="badge ${isJs?'badge-sandbox':'badge-safe'}">${isJs?'🔒 Sandboxed JS · Zero Network':'✓ Official Blocks'}</span>
    </div>
    ${manifest.description?`<p style="color:var(--muted);margin:4px 0 10px;font-size:14px">${esc(manifest.description)}</p>`:''}
    ${!approved?`<div class="trust-banner" id="embedTrust"><strong>⚠ Embedded tool uses custom JS</strong><p>Review source below before running inside the null-origin CSP sandbox.</p><button type="button" class="btn primary btn-sm" id="embedApproveBtn">▶ Run in sandbox</button></div>`:''}
    ${(manifest.controls||[]).length?`<div class="row" id="embedCtrls" style="margin-bottom:10px;align-items:center">${manifest.controls.map(renderCtrl).join('')}</div>`:''}
    <div class="row">
      <div>${isImg
        ?'<label class="lbl">Image input</label><input type="file" id="embedImgIn" accept="image/*">'
        :`<label class="lbl">Input</label><textarea id="embedIn" style="min-height:96px" spellcheck="false">${esc(manifest.sampleInput||'')}</textarea>`}</div>
      <div><label class="lbl">Output</label><div id="embedOutWrap"><div class="out" id="embedOut" style="min-height:96px"></div></div></div>
    </div>
    <p class="err" id="embedErr"></p>
    <div class="btns" style="margin:10px 0 6px">
      <button type="button" class="btn primary btn-sm" id="embedCopy">Copy output</button>
      <button type="button" class="btn btn-sm" id="embedDl" hidden>⬇ Download image</button>
    </div>
    <details style="margin-top:6px"><summary style="cursor:pointer;color:var(--muted);font-size:13px;font-weight:600">Inspect Source</summary>
      <div class="out" style="margin-top:6px;font-size:12px">${esc(JSON.stringify(manifest,null,2))}</div>
    </details>
    <div class="embed-foot">
      <span>⚡ 100% local · Zero uploads</span>
      <a href="${location.origin}/community/#tool=${esc(rawHash)}" target="_blank" rel="noopener">Open / Fork on WandTools →</a>
    </div>
  </div>`;

  const exec=async()=>{
    if(!approved){$('#embedOut').textContent='Paused — click “Run in sandbox” above to execute custom JS.';return;}
    const my=++seq;$('#embedErr').textContent='';
    try{
      let res;
      if(manifest.code&&manifest.code.trim()){
        res=window.wand.io.create('text',await window.wand.sandbox.runCode(manifest.code,$('#embedIn').value,{params:ctrlState}));
      }else if(isImg){
        if(!imgCanvas){$('#embedOut').textContent='Choose an image above to run.';return;}
        res=await window.wand.pipeline.run(manifest.blocks,window.wand.io.create('image',imgCanvas),{params:ctrlState});
      }else{
        res=await window.wand.pipeline.run(manifest.blocks,window.wand.io.create('text',$('#embedIn').value),{params:ctrlState});
      }
      if(my!==seq)return;
      if(res.type==='image'){
        lastCanvas=res.data;$('#embedDl').hidden=false;$('#embedCopy').hidden=true;
        $('#embedOutWrap').innerHTML=`<img src="${res.data.toDataURL('image/png')}" style="max-width:100%;border-radius:10px;border:1px solid var(--line)" alt="Embed output">`;
      }else{
        lastCanvas=null;$('#embedDl').hidden=true;$('#embedCopy').hidden=false;
        $('#embedOutWrap').innerHTML='<div class="out" id="embedOut" style="min-height:96px"></div>';
        $('#embedOut').textContent=res.type==='json'?JSON.stringify(res.data,null,2):String(res.data);
      }
    }catch(e){if(my===seq)$('#embedErr').textContent=e.message;}
  };
  $('#embedApproveBtn')?.addEventListener('click',()=>{approved=true;$('#embedTrust').remove();exec();});
  $('#embedIn')?.addEventListener('input',exec);
  $('#embedImgIn')?.addEventListener('change',async e=>{
    const f=e.target.files[0];if(!f)return;
    const bmp=await createImageBitmap(f);
    imgCanvas=document.createElement('canvas');imgCanvas.width=bmp.width;imgCanvas.height=bmp.height;
    imgCanvas.getContext('2d').drawImage(bmp,0,0);exec();
  });
  $$('#embedCtrls [data-ectrl]').forEach(el=>{
    const key=el.dataset.ectrl;
    const upd=()=>{
      ctrlState[key]=el.type==='checkbox'?el.checked:(el.type==='number'||el.type==='range'?Number(el.value):el.value);
      const rv=$(`[data-erval="${key}"]`);if(rv)rv.textContent=el.value;
      exec();
    };
    el.addEventListener(el.type==='checkbox'||el.tagName==='SELECT'?'change':'input',upd);
  });
  $('#embedCopy').addEventListener('click',()=>copyText($('#embedOut')?.textContent||''));
  $('#embedDl').addEventListener('click',()=>{if(lastCanvas)lastCanvas.toBlob(b=>download('wand-embed.png',b),'image/png');});
  exec();
};


IMPL['text-to-url']=()=>{
  window.addEventListener('hashchange',()=>location.reload());
  const hash=location.hash;
  const payloadMatch=hash.match(/#([de])=([\w.\-]+)/);
  const renderShared=(data)=>{
    box.innerHTML=`
    <p style="color:var(--muted);margin-top:0">📩 Someone shared this text with you via link. It was decoded locally — it never touched a server.</p>
    ${data.title?`<h2 style="margin:6px 0 12px">${esc(data.title)}</h2>`:''}
    <div class="out" id="sharedText" style="font-family:inherit;font-size:16px;line-height:1.7"></div>
    <div class="btns">
      <button class="btn primary" id="copyShared">Copy text</button>
      <button class="btn" id="dlShared">Download .txt</button>
      <a class="btn" href="/tools/text-to-url/" style="text-decoration:none">✍ Create your own link</a>
    </div>`;
    $('#sharedText').textContent=data.text;
    $('#copyShared').addEventListener('click',()=>copyText(data.text));
    $('#dlShared').addEventListener('click',()=>download((data.title||'shared-text')+'.txt',data.text));
  };
  if(payloadMatch){
    const[,kind,payload]=payloadMatch;
    if(kind==='d'){
      box.innerHTML='<p style="color:var(--muted)">Decoding shared text…</p>';
      (async()=>{
        // Capped decompression: a crafted link must not gzip-bomb the tab.
        const bytes=Uint8Array.from(atob(window.wand.util.fromBase64Url(payload)),c=>c.charCodeAt(0));
        const ds=new DecompressionStream('gzip');
        const w=ds.writable.getWriter(); w.write(bytes); w.close();
        const reader=ds.readable.getReader(); const chunks=[]; let total=0;
        for(;;){const{done,value}=await reader.read(); if(done)break;
          total+=value.length; if(total>2*1024*1024)throw new Error('too large');
          chunks.push(value);}
        const buf=new Uint8Array(total); let off=0;
        for(const c of chunks){buf.set(c,off);off+=c.length;}
        return new TextDecoder().decode(buf);
      })()
        .then(json=>{const d=JSON.parse(json);
          if(typeof d.text!=='string'||d.text.length>1024*1024)throw new Error('bad payload');
          renderShared({title:typeof d.title==='string'?d.title.slice(0,200):'',text:d.text});})
        .catch(()=>{box.innerHTML='<p class="err">This share link is damaged or truncated — ask the sender to copy the full link.</p>';});
      return;
    }
    box.innerHTML=`
    <p style="color:var(--muted);margin-top:0">🔒 This shared text is password-encrypted (AES-256-GCM). Enter the password the sender gave you — decryption happens in your browser.</p>
    <div class="row"><div><label class="lbl">Password</label>
    <input type="password" id="unlockPw" autocomplete="off"></div></div>
    <div class="btns"><button class="btn primary" id="unlockBtn">Unlock</button></div>
    <p class="err" id="unlockErr"></p>`;
    const unlock=async()=>{
      try{
        const json=await window.wand.crypto.decryptAesGcm(payload,$('#unlockPw').value);
        const d=JSON.parse(json);
        if(typeof d.text!=='string'||d.text.length>1024*1024)throw new Error('Bad payload');
        renderShared({title:typeof d.title==='string'?d.title.slice(0,200):'',text:d.text});
      }catch(e){$('#unlockErr').textContent=e.message;}
    };
    $('#unlockBtn').addEventListener('click',unlock);
    $('#unlockPw').addEventListener('keydown',e=>{if(e.key==='Enter')unlock();});
    return;
  }
  box.innerHTML=`
  <label class="lbl">Title (optional)</label>
  <input type="text" id="shareTitle" placeholder="e.g. Meeting notes 12/17">
  <label class="lbl" style="margin-top:14px">Text to share</label>
  <textarea id="shareText" style="min-height:190px" placeholder="Paste or type anything — notes, a poem, instructions, a long message…">Hello! This text was never uploaded to any server — it is compressed inside the link itself.
Whoever opens the link decodes and reads it right in their own browser.</textarea>
  <div class="row" style="margin-top:12px">
    <div><label class="lbl">Password (optional, AES-256-GCM)</label>
    <input type="password" id="sharePw" placeholder="Leave empty for a plain link" autocomplete="new-password"></div>
  </div>
  <label class="lbl" style="margin-top:16px">Your share link</label>
  <textarea id="shareLink" readonly style="min-height:74px;font-size:13px"></textarea>
  <p id="linkMeta" style="color:var(--muted)"></p>
  <div class="btns">
    <button class="btn primary" id="copyLink">🔗 Copy link</button>
    <button class="btn" id="openLink">Preview</button>
  </div>
  <div id="qrWrap" style="text-align:center"></div>
  <p style="color:var(--muted)">How it works: the text is gzip-compressed and encoded into the link's <code>#fragment</code>, which browsers never send to servers. Honest limits: anyone with the link can read it, there is no expiry or delete button (the link <em>is</em> the document), and very long texts make very long links that some chat apps truncate. For sensitive text, set a password and share it through a different channel.</p>`;
  let timer=null;
  const generate=async()=>{
    const text=$('#shareText').value,title=$('#shareTitle').value.trim(),pw=$('#sharePw').value;
    const linkEl=$('#shareLink'),meta=$('#linkMeta');
    if(!text){linkEl.value='';meta.textContent='';$('#qrWrap').innerHTML='';return;}
    try{
      const json=JSON.stringify({v:1,title,text});
      let link;
      if(pw){
        link=location.origin+'/tools/text-to-url/#e='+await window.wand.crypto.encryptAesGcm(json,pw);
      }else{
        const gz=await window.wand.crypto.gzipToBase64(json);
        link=location.origin+'/tools/text-to-url/#d='+window.wand.util.toBase64Url(gz);
      }
      linkEl.value=link;
      const ratio=Math.round((1-link.length/(text.length+60))*100);
      meta.innerHTML=`Link length: <strong>${link.length.toLocaleString()}</strong> characters`+
        (pw?' · 🔒 password-encrypted':` · gzip saved ~${Math.max(0,ratio)}% vs raw`)+
        (link.length>8000?' · <span style="color:var(--red);font-weight:700">very long — some apps will truncate it; shorten the text or split it</span>'
         :link.length>2000?' · long link — fine for email/browser, some chat apps may wrap it':' · compact enough for chat apps');
      try{
        $('#qrWrap').innerHTML=window.wand.qr.toSvg(link,220)+'<p style="color:var(--muted);font-size:13px">Scan to open</p>';
      }catch{$('#qrWrap').innerHTML='<p style="color:var(--muted);font-size:13px">Link too long for a QR code (over 2,953 characters) — shorten the text.</p>';}
    }catch(e){meta.innerHTML='<span style="color:var(--red)">'+esc(e.message)+'</span>';}
  };
  const queue=()=>{clearTimeout(timer);timer=setTimeout(generate,250);};
  ['shareTitle','shareText','sharePw'].forEach(id=>$('#'+id).addEventListener('input',queue));
  $('#copyLink').addEventListener('click',()=>copyText($('#shareLink').value));
  $('#openLink').addEventListener('click',()=>{if($('#shareLink').value)window.open($('#shareLink').value,'_blank');});
  generate();
};

/* ---------- dispatch ---------- */
const page=document.body.dataset.page;
if(page&&PAGES[page]){try{PAGES[page]();}catch(e){console.error(e);}}
if(slug&&IMPL[slug]){try{IMPL[slug]();}catch(e){box.innerHTML='<p class="err">This tool failed to start: '+esc(e.message)+'</p>';}}
