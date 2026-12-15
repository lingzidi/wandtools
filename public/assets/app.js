'use strict';
const $=(s,r=document)=>r.querySelector(s), $$=(s,r=document)=>[...r.querySelectorAll(s)];
const esc=s=>String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
const TOOLS=window.__TOOLS__||[];
function toast(msg){const t=document.createElement('div');t.className='toast';t.textContent=msg;document.body.append(t);setTimeout(()=>t.remove(),1800);}
async function copyText(txt){try{await navigator.clipboard.writeText(txt);toast('Copied ✓');}catch{toast('Copy failed — select and copy manually');}}
function download(name,content,type='text/plain'){const a=document.createElement('a');a.href=URL.createObjectURL(content instanceof Blob?content:new Blob([content],{type}));a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),4000);}
const store={get(k,d){try{return JSON.parse(localStorage.getItem('wand:'+k))??d}catch{return d}},set(k,v){try{localStorage.setItem('wand:'+k,JSON.stringify(v))}catch{}}};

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
      const ok=(cat==='All'||c.dataset.cat===cat)&&(!q||c.dataset.search.includes(q));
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
  fileDrop(async file=>{
    const bmp=await createImageBitmap(file);
    $('#stage').innerHTML=`
    <div class="stats"><div class="stat"><b>${bmp.width}×${bmp.height}</b><span>Original px</span></div>
    <div class="stat"><b>${fmtBytes(file.size)}</b><span>Original size</span></div>
    <div class="stat"><b id="newSize">—</b><span>New size</span></div>
    <div class="stat"><b id="saved">—</b><span>Saved</span></div></div>
    <div class="row"><div><label class="lbl">Max width (px)</label><input type="number" id="mw" value="${bmp.width}" min="16"></div>
    <div><label class="lbl">Quality: <span id="qVal">80</span>%</label><input type="range" id="q" min="10" max="100" value="80"></div>
    <div class="narrow"><label class="lbl">Format</label><select id="fmt"><option value="image/jpeg">JPEG</option><option value="image/webp">WebP</option><option value="image/png">PNG</option></select></div></div>
    <img class="preview-img" id="prev" alt="Compressed preview">
    <div class="btns"><button class="btn primary" id="dl">Download compressed</button></div>`;
    let blob=null;
    const render=()=>{
      const mw=Math.max(16,+$('#mw').value||bmp.width),scale=Math.min(1,mw/bmp.width);
      const c=document.createElement('canvas');c.width=Math.round(bmp.width*scale);c.height=Math.round(bmp.height*scale);
      const ctx=c.getContext('2d');
      if($('#fmt').value==='image/jpeg'){ctx.fillStyle='#fff';ctx.fillRect(0,0,c.width,c.height);}
      ctx.drawImage(bmp,0,0,c.width,c.height);
      c.toBlob(b=>{blob=b;$('#prev').src=URL.createObjectURL(b);
        $('#newSize').textContent=fmtBytes(b.size);
        $('#saved').textContent=Math.max(0,Math.round((1-b.size/file.size)*100))+'%';
      },$('#fmt').value,+$('#q').value/100);
    };
    ['mw','q','fmt'].forEach(id=>$('#'+id).addEventListener('input',()=>{$('#qVal').textContent=$('#q').value;render();}));
    $('#dl').addEventListener('click',()=>{if(blob)download(file.name.replace(/\.\w+$/,'')+'-wand.'+$('#fmt').value.split('/')[1].replace('jpeg','jpg'),blob);});
    render();
  });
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
  fileDrop(async file=>{
    const bmp=await createImageBitmap(file);
    const scale=Math.min(1,2048/Math.max(bmp.width,bmp.height));
    const W=Math.round(bmp.width*scale),H=Math.round(bmp.height*scale);
    $('#stage').innerHTML=`
    <div class="row">
      <div><label class="lbl">Mode</label><select id="mode">
        <option value="ai">AI portrait （人像去背）</option>
        <option value="solid">Solid background （純色背景）</option></select></div>
      <div id="tolWrap" hidden><label class="lbl">Tolerance: <span id="tolVal">42</span></label>
        <input type="range" id="tol" min="5" max="140" value="42"></div>
      <div class="narrow"><label class="lbl">New background</label><select id="bgMode">
        <option value="transparent">Transparent</option><option value="#ffffff">White</option>
        <option value="#000000">Black</option><option value="custom">Custom color…</option></select></div>
      <div class="narrow" id="bgColorWrap" hidden><label class="lbl">Color</label><input type="color" id="bgColor" value="#f5c542"></div>
    </div>
    <p id="status" style="color:var(--muted)">Processing…</p>
    <canvas id="result" width="${W}" height="${H}" style="max-width:100%;border-radius:12px;border:1px solid var(--line);background:repeating-conic-gradient(#3a3157 0% 25%,#241c40 0% 50%) 0 0/22px 22px"></canvas>
    <div class="btns"><button class="btn primary" id="dl" disabled>Download PNG</button>
    <button class="btn" id="rerun">Re-run</button></div>
    <p style="color:var(--muted)">AI mode runs a segmentation model in your browser (first use downloads the model, ~a few MB; your photo is never uploaded). It works best on people. For product shots on a plain backdrop, solid-background mode is instant and exact.</p>`;
    const src=document.createElement('canvas');src.width=W;src.height=H;
    src.getContext('2d').drawImage(bmp,0,0,W,H);
    let cutout=null; // canvas with transparent background
    const status=t=>{$('#status').textContent=t;};
    const compose=()=>{
      if(!cutout)return;
      const out=$('#result'),ctx=out.getContext('2d');
      ctx.clearRect(0,0,W,H);
      const bg=$('#bgMode').value;
      if(bg!=='transparent'){ctx.fillStyle=bg==='custom'?$('#bgColor').value:bg;ctx.fillRect(0,0,W,H);}
      ctx.drawImage(cutout,0,0);
      $('#dl').disabled=false;
    };
    const solidRun=()=>{
      status('Removing solid background…');
      const tol=+$('#tol').value;
      const c=document.createElement('canvas');c.width=W;c.height=H;
      const ctx=c.getContext('2d');ctx.drawImage(src,0,0);
      const img=ctx.getImageData(0,0,W,H),d=img.data;
      // background color = average of four corners
      let br=0,bg=0,bb=0,n=0;
      for(const[cx,cy]of[[0,0],[W-1,0],[0,H-1],[W-1,H-1]]){
        for(let y=Math.max(0,cy-4);y<Math.min(H,cy+5);y++)for(let x=Math.max(0,cx-4);x<Math.min(W,cx+5);x++){
          const i=(y*W+x)*4;br+=d[i];bg+=d[i+1];bb+=d[i+2];n++;}}
      br/=n;bg/=n;bb/=n;
      const dist=i=>Math.hypot(d[i]-br,d[i+1]-bg,d[i+2]-bb);
      const seen=new Uint8Array(W*H),stack=[];
      const push=(x,y)=>{if(x<0||y<0||x>=W||y>=H)return;const p=y*W+x;
        if(seen[p])return;seen[p]=1;if(dist(p*4)<=tol)stack.push(p);};
      for(let x=0;x<W;x++){push(x,0);push(x,H-1);}
      for(let y=0;y<H;y++){push(0,y);push(W-1,y);}
      while(stack.length){const p=stack.pop(),x=p%W,y=(p/W)|0;
        d[p*4+3]=0;push(x+1,y);push(x-1,y);push(x,y+1);push(x,y-1);}
      // feather: near-background edge pixels get partial alpha
      for(let p=0;p<W*H;p++){const i=p*4;if(d[i+3]===0)continue;
        const dd=dist(i);if(dd<tol*1.9)d[i+3]=Math.round(255*Math.min(1,Math.max(0,(dd-tol)/(tol*0.9))));}
      ctx.putImageData(img,0,0);
      cutout=c;compose();status('Done — solid background removed. Adjust tolerance if edges look eaten or fringed.');
    };
    let seg=null;
    const aiRun=async()=>{
      try{
        if(!window.SelfieSegmentation){
          status('Downloading AI model (first use only)…');
          const bases=['https://cdn.jsdelivr.net/npm/@mediapipe/selfie_segmentation@0.1.1675465747',
                       'https://unpkg.com/@mediapipe/selfie_segmentation@0.1.1675465747'];
          let loaded=false;
          for(const base of bases){
            try{await new Promise((res,rej)=>{const s=document.createElement('script');
              s.src=base+'/selfie_segmentation.js';s.onload=res;s.onerror=rej;document.head.append(s);});
              window.__segBase=base;loaded=true;break;}catch{}
          }
          if(!loaded)throw new Error('model script failed to load');
        }
        status('Running AI segmentation on your device…');
        seg=seg||new SelfieSegmentation({locateFile:f=>`${window.__segBase||'https://cdn.jsdelivr.net/npm/@mediapipe/selfie_segmentation@0.1.1675465747'}/${f}`});
        seg.setOptions({modelSelection:1});
        await new Promise((res,rej)=>{
          seg.onResults(r=>{
            try{
              const c=document.createElement('canvas');c.width=W;c.height=H;
              const ctx=c.getContext('2d');
              ctx.drawImage(src,0,0);
              ctx.globalCompositeOperation='destination-in';
              ctx.filter='blur(1.5px)';
              ctx.drawImage(r.segmentationMask,0,0,W,H);
              cutout=c;compose();
              status('Done — AI background removed. If the subject is not a person, try solid-background mode.');
              res();
            }catch(e){rej(e);}
          });
          seg.send({image:src}).catch(rej);
        });
      }catch(e){status('AI mode failed ('+e.message+'). Solid-background mode still works offline.');}
    };
    const run=()=>{const m=$('#mode').value;$('#tolWrap').hidden=m!=='solid';
      m==='ai'?aiRun():solidRun();};
    $('#mode').addEventListener('change',run);
    $('#rerun').addEventListener('click',run);
    $('#tol').addEventListener('input',e=>{$('#tolVal').textContent=e.target.value;if($('#mode').value==='solid')solidRun();});
    $('#bgMode').addEventListener('change',()=>{$('#bgColorWrap').hidden=$('#bgMode').value!=='custom';compose();});
    $('#bgColor').addEventListener('input',compose);
    $('#dl').addEventListener('click',()=>$('#result').toBlob(b=>download(file.name.replace(/\.\w+$/,'')+'-nobg.png',b),'image/png'));
    run();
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
async function makeZip(files){ // [{name, blob}] store-only ZIP
  const enc=new TextEncoder(),chunks=[],central=[];let offset=0;
  for(const f of files){
    const data=new Uint8Array(await f.blob.arrayBuffer()),name=enc.encode(f.name),crc=crc32(data);
    const head=new DataView(new ArrayBuffer(30));
    head.setUint32(0,0x04034b50,true);head.setUint16(4,20,true);head.setUint16(6,0x0800,true);
    head.setUint32(14,crc,true);head.setUint32(18,data.length,true);head.setUint32(22,data.length,true);
    head.setUint16(26,name.length,true);
    chunks.push(new Uint8Array(head.buffer),name,data);
    const cen=new DataView(new ArrayBuffer(46));
    cen.setUint32(0,0x02014b50,true);cen.setUint16(4,20,true);cen.setUint16(6,20,true);
    cen.setUint16(8,0x0800,true);cen.setUint32(16,crc,true);
    cen.setUint32(20,data.length,true);cen.setUint32(24,data.length,true);
    cen.setUint16(28,name.length,true);cen.setUint32(42,offset,true);
    central.push(new Uint8Array(cen.buffer),name);
    offset+=30+name.length+data.length;
  }
  const cenSize=central.reduce((a,c)=>a+c.length,0);
  const end=new DataView(new ArrayBuffer(22));
  end.setUint32(0,0x06054b50,true);end.setUint16(8,files.length,true);end.setUint16(10,files.length,true);
  end.setUint32(12,cenSize,true);end.setUint32(16,offset,true);
  return new Blob([...chunks,...central,new Uint8Array(end.buffer)],{type:'application/zip'});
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


/* ---------- pipeline builder (搭積木) ---------- */
IMPL['pipeline-builder']=()=>{
  const TEXT_BLOCKS={...window.wand.blocks.text,
    'custom-js':{name:'Custom JS (sandboxed)',param:{label:'JS code, input variable, return string',def:'return input.toUpperCase();'},
      fn:(t,p)=>window.wand.sandbox.runCode(p,t)}};
  const IMG_BLOCKS=window.wand.blocks.image;
  const PRESETS={
    text:[
      ['🧹 Clean a list',['trim','remove-empty','dedupe','sort-az']],
      ['🔗 Titles → slugs',['trim','remove-empty','slug-lines','dedupe']],
      ['📧 Harvest emails',['extract-emails','lower','dedupe','sort-az']],
      ['🔐 Encode + hash',['trim','base64-enc','sha256']],
    ],
    image:[
      ['🧑 Portrait cutout 人像去背',['bg-remove-ai','resize']],
      ['🛍 Product shot',['bg-remove-solid','resize','border']],
      ['📱 Social square',['crop-square','resize','saturate']],
      ['🎞 Vintage',['grayscale','contrast','border']],
    ],
  };
  let mode='text',chain=[],imgFile=null,imgCanvas=null;
  box.innerHTML=`
  <div class="btns" role="tablist">
    <button class="btn primary" id="modeText">🧱 Text pipeline</button>
    <button class="btn" id="modeImage">🖼 Image pipeline</button>
  </div>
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
    <div class="drop" id="pipeDrop">Drop an image, or click to choose<br><small>Processed locally — never uploaded</small></div>
    <input type="file" id="pipeFile" accept="image/*" hidden>
  </div>
  <label class="lbl" style="margin-top:18px">Add a block 積木</label>
  <div id="palette" class="btns"></div>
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
    <button class="btn" id="pipeDownload" hidden>Download image</button>
    <button class="btn" id="pipeShare">🔗 Copy recipe link</button>
    <button class="btn" id="pipeSave">★ Save recipe</button>
    <button class="btn" id="pipeClear">Clear blocks</button>
  </div>
  <div id="savedRow" class="btns"></div>`;
  const blocks=()=>mode==='text'?TEXT_BLOCKS:IMG_BLOCKS;
  const renderPresets=()=>{
    $('#presetRow').innerHTML=PRESETS[mode].map(([name],i)=>`<button class="btn" data-preset="${i}">${name}</button>`).join('');
    $$('#presetRow [data-preset]').forEach(b=>b.addEventListener('click',()=>{
      chain=PRESETS[mode][+b.dataset.preset][1].map(id=>({id,param:blocks()[id].param?.def||''}));
      renderChain();run();
    }));
  };
  const renderPalette=()=>{
    $('#palette').innerHTML=Object.entries(blocks()).map(([id,b])=>
      `<button class="btn" data-add="${id}">＋ ${esc(b.name)}</button>`).join('');
    $$('#palette [data-add]').forEach(b=>b.addEventListener('click',()=>{
      chain.push({id:b.dataset.add,param:blocks()[b.dataset.add].param?.def||''});
      renderChain();run();
    }));
  };
  const renderChain=()=>{
    $('#chain').innerHTML=chain.length?chain.map((step,i)=>{
      const b=blocks()[step.id];
      return `<div class="row" style="align-items:center;margin:7px 0;background:#171126;border:1px solid var(--line);border-radius:12px;padding:9px 12px">
        <div style="flex:0 0 30px;font-weight:800;color:var(--accent)">${i+1}</div>
        <div style="flex:2;min-width:140px"><strong>${esc(b.name)}</strong></div>
        ${b.param?`<div style="flex:2;min-width:150px"><input type="text" data-param="${i}" value="${esc(step.param)}" aria-label="${esc(b.param.label)}" placeholder="${esc(b.param.label)}"></div>`:''}
        <div style="flex:0 0 auto;display:flex;gap:5px">
          <button class="btn" data-up="${i}" ${i===0?'disabled':''} aria-label="Move up">↑</button>
          <button class="btn" data-down="${i}" ${i===chain.length-1?'disabled':''} aria-label="Move down">↓</button>
          <button class="btn" data-del="${i}" aria-label="Remove block">✕</button>
        </div></div>`;
    }).join(''):'<p style="color:var(--muted)">No blocks yet — click a block above, or pick a preset. 未有積木，撳上面加。</p>';
    $$('#chain [data-param]').forEach(inp=>inp.addEventListener('input',()=>{
      chain[+inp.dataset.param].param=inp.value;run();}));
    $$('#chain [data-del]').forEach(b=>b.addEventListener('click',()=>{
      chain.splice(+b.dataset.del,1);renderChain();run();}));
    $$('#chain [data-up]').forEach(b=>b.addEventListener('click',()=>{
      const i=+b.dataset.up;[chain[i-1],chain[i]]=[chain[i],chain[i-1]];renderChain();run();}));
    $$('#chain [data-down]').forEach(b=>b.addEventListener('click',()=>{
      const i=+b.dataset.down;[chain[i+1],chain[i]]=[chain[i],chain[i+1]];renderChain();run();}));
  };
  let finalCanvas=null,runSeq=0;
  const run=async()=>{
    const my=++runSeq;
    const err=$('#pipeErr');err.textContent='';
    try{
      if(mode==='text'){
        let t=$('#pipeIn').value;
        for(const step of chain){t=await TEXT_BLOCKS[step.id].fn(t,step.param);if(my!==runSeq)return;}
        $('#pipeOutWrap').innerHTML='<div class="out" id="pipeOut"></div>';
        $('#pipeOut').textContent=t;
      }else{
        if(!imgCanvas){$('#pipeOutWrap').innerHTML='<div class="out">Choose an image to run the pipeline.</div>';return;}
        if(chain.some(s=>IMG_BLOCKS[s.id].async))
          $('#pipeOutWrap').innerHTML='<div class="out">Running AI on your device… (first use downloads the model; your photo is never uploaded)</div>';
        let c=imgCanvas;
        const thumbs=[];
        for(const step of chain){c=await IMG_BLOCKS[step.id].fn(c,step.param);if(my!==runSeq)return;thumbs.push(c);}
        finalCanvas=c;
        $('#pipeOutWrap').innerHTML=
          (thumbs.length>1?`<div style="display:flex;gap:10px;flex-wrap:wrap;margin-bottom:12px">${thumbs.map((t,i)=>
            `<figure style="margin:0;text-align:center"><img src="${t.toDataURL('image/png')}" style="max-width:130px;max-height:100px;border-radius:8px;border:1px solid var(--line);background:repeating-conic-gradient(#3a3157 0% 25%,#241c40 0% 50%) 0 0/16px 16px" alt="Step ${i+1}"><figcaption style="color:var(--muted);font-size:12px">${i+1}. ${esc(IMG_BLOCKS[chain[i].id].name)}</figcaption></figure>`).join('')}</div>`:'')
          +`<img src="${c.toDataURL('image/png')}" style="max-width:100%;border-radius:12px;border:1px solid var(--line);background:repeating-conic-gradient(#3a3157 0% 25%,#241c40 0% 50%) 0 0/22px 22px" alt="Pipeline result">
          <p style="color:var(--muted)">${c.width} × ${c.height}px</p>`;
      }
    }catch(e){if(my===runSeq)err.textContent='Block failed: '+e.message;}
  };
  const setMode=m=>{
    mode=m;chain=[];
    $('#modeText').classList.toggle('primary',m==='text');
    $('#modeImage').classList.toggle('primary',m==='image');
    $('#textIn').hidden=m!=='text';$('#imageIn').hidden=m!=='image';
    $('#imgOutOpts').hidden=m!=='image';
    $('#pipeCopy').hidden=m!=='text';$('#pipeDownload').hidden=m!=='image';
    renderPresets();renderPalette();renderChain();run();
  };
  $('#modeText').addEventListener('click',()=>setMode('text'));
  $('#modeImage').addEventListener('click',()=>setMode('image'));
  $('#pipeIn').addEventListener('input',run);
  const drop=$('#pipeDrop'),fileIn=$('#pipeFile');
  drop.addEventListener('click',()=>fileIn.click());
  drop.addEventListener('dragover',e=>{e.preventDefault();drop.classList.add('over');});
  drop.addEventListener('dragleave',()=>drop.classList.remove('over'));
  const loadImg=async f=>{
    if(!f)return;imgFile=f;
    const bmp=await createImageBitmap(f);
    const scale=Math.min(1,2048/Math.max(bmp.width,bmp.height));
    imgCanvas=document.createElement('canvas');
    imgCanvas.width=Math.round(bmp.width*scale);imgCanvas.height=Math.round(bmp.height*scale);
    imgCanvas.getContext('2d').drawImage(bmp,0,0,imgCanvas.width,imgCanvas.height);
    drop.innerHTML=`${esc(f.name)} · ${bmp.width}×${bmp.height}<br><small>Click to choose another</small>`;
    run();
  };
  drop.addEventListener('drop',e=>{e.preventDefault();drop.classList.remove('over');loadImg(e.dataTransfer.files[0]);});
  fileIn.addEventListener('change',()=>loadImg(fileIn.files[0]));
  $('#outQ').addEventListener('input',e=>$('#outQVal').textContent=e.target.value);
  $('#pipeCopy').addEventListener('click',()=>copyText($('#pipeOut')?.textContent||''));
  $('#pipeDownload').addEventListener('click',()=>{
    if(!finalCanvas)return;
    const fmt=$('#outFmt').value,ext=fmt.split('/')[1].replace('jpeg','jpg');
    let c=finalCanvas;
    if(fmt==='image/jpeg'){const o=document.createElement('canvas');o.width=c.width;o.height=c.height;
      const x=o.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,o.width,o.height);x.drawImage(c,0,0);c=o;}
    c.toBlob(b=>download((imgFile?imgFile.name.replace(/\.\w+$/,''):'wandtools')+'-pipeline.'+ext,b),fmt,+$('#outQ').value/100);
  });
  $('#pipeClear').addEventListener('click',()=>{chain=[];renderChain();run();});
  const recipe=()=>({mode,chain});
  $('#pipeShare').addEventListener('click',()=>{
    const encoded=b64enc(JSON.stringify(recipe())).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
    copyText(location.origin+location.pathname+'#r='+encoded);
  });
  const renderSaved=()=>{
    const saved=store.get('recipes',[]);
    $('#savedRow').innerHTML=saved.map((r,i)=>
      `<button class="btn" data-saved="${i}">★ ${esc(r.name)}</button>`).join('');
    $$('#savedRow [data-saved]').forEach(b=>b.addEventListener('click',()=>{
      const r=saved[+b.dataset.saved];setMode(r.mode);
      chain=r.chain.filter(s=>blocks()[s.id]);renderChain();run();
    }));
  };
  $('#pipeSave').addEventListener('click',()=>{
    if(!chain.length){toast('Add some blocks first');return;}
    const name=prompt('Recipe name:',chain.map(s=>blocks()[s.id].name).join(' → ').slice(0,60));
    if(!name)return;
    const saved=store.get('recipes',[]);saved.unshift({name,...recipe()});
    store.set('recipes',saved.slice(0,12));renderSaved();toast('Recipe saved ★');
  });
  // load shared recipe from #r=
  const m=location.hash.match(/#r=([\w-]+)/);
  if(m){
    try{
      const r=JSON.parse(b64dec(m[1].replace(/-/g,'+').replace(/_/g,'/')));
      setMode(r.mode==='image'?'image':'text');
      chain=(r.chain||[]).filter(s=>blocks()[s.id]);
      renderChain();run();renderSaved();
      return;
    }catch{}
  }
  setMode('text');
  chain=PRESETS.text[0][1].map(id=>({id,param:''}));
  renderChain();run();renderSaved();
};


/* ---------- Trials / Community / SDK pages ---------- */
const PAGES={};
PAGES['trials']=()=>{
  const mount=$('#trialsApp');if(!mount)return;
  const LEVELS=[
    {id:'clean-list',title:'1 · First Steps',type:'text',par:4,
     desc:'A messy shopping list. Clean it: trim, drop empties and duplicates, sort A–Z.',
     input:'  Banana\napple\nBanana\n\n cherry\nApple ',
     solution:[{id:'trim'},{id:'remove-empty'},{id:'dedupe'},{id:'sort-az'}],
     allowed:['trim','remove-empty','dedupe','sort-az','sort-za','lower','upper']},
    {id:'slug-titles',title:'2 · Slug Factory',type:'text',par:3,
     desc:'Turn blog titles into URL slugs, one per line, no duplicates.',
     input:'Hello World!\n10 Best Cafés in Hong Kong\nHello World!',
     solution:[{id:'trim'},{id:'slug-lines'},{id:'dedupe'}],
     allowed:['trim','slug-lines','dedupe','lower','sort-az','remove-empty']},
    {id:'json-rescue',title:'3 · JSON Rescue',type:'text',par:1,
     desc:'One block. Make this JSON readable.',
     input:'{"wand":{"tools":40,"clientSide":true},"trials":["state-one","state-two"]}',
     solution:[{id:'json-format'}],
     allowed:['json-format','json-minify','trim','base64-enc']},
    {id:'secret',title:'4 · The Secret Message',type:'text',par:3,
     desc:'Layers: something encoded, something rotated. Recover the plain sentence, lowercase.',
     input:b64enc('GUR JNAQ PUBBFRF GUR JVMNEQ'),
     solution:[{id:'base64-dec'},{id:'rot13'},{id:'lower'}],
     allowed:['base64-dec','base64-enc','rot13','lower','upper','reverse-text','url-dec']},
    {id:'emails',title:'5 · Email Harvest',type:'text',par:3,
     desc:'Pull every email out of the noise, lowercase, unique, sorted.',
     input:'Contact Alice@Example.com, bob@test.org or alice@example.com. CC: Carol@WandTools.com!',
     solution:[{id:'extract-emails'},{id:'lower'},{id:'dedupe'},{id:'sort-az'}],
     allowed:['extract-emails','extract-urls','lower','dedupe','sort-az','trim']},
    {id:'log-numbers',title:'6 · Log Miner',type:'text',par:2,
     desc:'Extract the numbers from this log, then remove duplicates.',
     input:'req 200 in 45ms; req 404 in 12ms; req 200 in 45ms; cache 98%',
     solution:[{id:'extract-numbers'},{id:'dedupe'}],
     allowed:['extract-numbers','extract-emails','dedupe','sort-az','trim','remove-empty']},
    {id:'wrap-list',title:'7 · Markdown List',type:'text',par:2,
     desc:'Clean the list and wrap each line as a Markdown bullet. (Wrap block param: "- |")',
     input:'  wand\nsdk\n  trials ',
     solution:[{id:'trim'},{id:'prefix-suffix',param:'- |'}],
     allowed:['trim','prefix-suffix','upper','sort-az','dedupe']},
    {id:'hash-it',title:'8 · Fingerprint',type:'text',par:2,
     desc:'Trim the passphrase, then fingerprint it with SHA-256.',
     input:'  open sesame  ',
     solution:[{id:'trim'},{id:'sha256'}],
     allowed:['trim','sha256','base64-enc','lower','rot13']},
    {id:'visual-gray',title:'9 · Visual: Monochrome',type:'image',par:1,
     desc:'Recreate the target image. Pixel similarity of 99% or more passes.',
     draw:(x,w,h)=>{const g=x.createLinearGradient(0,0,w,h);g.addColorStop(0,'#f59e0b');g.addColorStop(1,'#8b5cf6');
       x.fillStyle=g;x.fillRect(0,0,w,h);x.fillStyle='#0ea5e9';x.beginPath();x.arc(w*0.68,h*0.38,52,0,7);x.fill();
       x.fillStyle='#e11d48';x.fillRect(w*0.12,h*0.55,110,70);},
     solution:[{id:'grayscale'}],
     allowed:['grayscale','invert','blur','brightness','contrast','saturate','flip-h','rotate-90']},
    {id:'visual-square',title:'10 · Visual: Square Pop',type:'image',par:2,
     desc:'Square crop, then make the colors pop. 99% similarity passes.',
     draw:(x,w,h)=>{x.fillStyle='#134e4a';x.fillRect(0,0,w,h);x.fillStyle='#facc15';
       x.beginPath();x.arc(w/2,h/2,86,0,7);x.fill();x.fillStyle='#f472b6';
       x.beginPath();x.arc(w/2,h/2,44,0,7);x.fill();},
     solution:[{id:'crop-square'},{id:'saturate',param:'150'}],
     allowed:['crop-square','saturate','grayscale','contrast','brightness','resize','border','round-corners']},
  ];
  let progress=store.get('trials',{});
  let current=null,chain=[],targetText='',inputCanvas=null,targetCanvas=null;
  mount.innerHTML=`<div id="levelGrid" class="grid" style="margin:22px 0"></div><div id="playArea"></div>`;
  const stars=n=>'★★★'.slice(0,n)+'☆☆☆'.slice(0,3-n);
  const renderLevels=()=>{
    $('#levelGrid').innerHTML=LEVELS.map((l,i)=>`
      <a class="card" href="#" data-level="${i}">
        <span class="card-icon">${l.type==='image'?'🖼':'🧩'}</span>
        <span class="card-body"><strong>${esc(l.title)}</strong><small>${esc(l.desc)}</small>
        <small style="color:var(--accent)">${progress[l.id]?stars(progress[l.id])+' cleared':'not cleared'}</small></span>
      </a>`).join('');
    $$('#levelGrid [data-level]').forEach(a=>a.addEventListener('click',e=>{
      e.preventDefault();openLevel(LEVELS[+a.dataset.level]);}));
  };
  const blocksOf=l=>l.type==='image'?window.wand.blocks.image:window.wand.blocks.text;
  async function openLevel(level){
    current=level;chain=[];
    const area=$('#playArea');
    if(level.type==='text'){
      targetText=await window.wand.pipeline.runText(level.solution,level.input);
      area.innerHTML=`
      <h2>${esc(level.title)}</h2><p style="color:var(--muted)">${esc(level.desc)} Par: ${level.par} blocks.</p>
      <div class="row"><div><label class="lbl">State one · Input</label><div class="out">${esc(level.input)}</div></div>
      <div><label class="lbl">State two · Target</label><div class="out">${esc(targetText)}</div></div></div>
      <div id="trialTools"></div>`;
    }else{
      inputCanvas=document.createElement('canvas');inputCanvas.width=360;inputCanvas.height=270;
      level.draw(inputCanvas.getContext('2d'),360,270);
      targetCanvas=await window.wand.pipeline.runImage(level.solution,inputCanvas);
      area.innerHTML=`
      <h2>${esc(level.title)}</h2><p style="color:var(--muted)">${esc(level.desc)} Par: ${level.par} blocks.</p>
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
      <div class="row" style="align-items:center;margin:7px 0;background:#171126;border:1px solid var(--line);border-radius:12px;padding:9px 12px">
        <div style="flex:0 0 30px;font-weight:800;color:var(--accent)">${i+1}</div>
        <div style="flex:2;min-width:140px"><strong>${esc(blocks[s.id].name)}</strong></div>
        ${blocks[s.id].param?`<div style="flex:2;min-width:140px"><input type="text" data-param="${i}" value="${esc(s.param||blocks[s.id].param.def)}" placeholder="${esc(blocks[s.id].param.label)}"></div>`:''}
        <div style="flex:0 0 auto"><button class="btn" data-del="${i}">✕</button></div>
      </div>`).join(''):'<p style="color:var(--muted)">Stack some blocks…</p>'}</div>
    <div class="btns"><button class="btn primary" id="trialCheck">▶ Run & check</button>
    <button class="btn" id="trialHint">Hint</button></div>
    <div id="trialResult"></div>`;
    $$('#trialTools [data-add]').forEach(b=>b.addEventListener('click',()=>{
      chain.push({id:b.dataset.add,param:blocks[b.dataset.add].param?.def||''});renderTools();}));
    $$('#trialTools [data-del]').forEach(b=>b.addEventListener('click',()=>{
      chain.splice(+b.dataset.del,1);renderTools();}));
    $$('#trialTools [data-param]').forEach(inp=>inp.addEventListener('input',()=>{
      chain[+inp.dataset.param].param=inp.value;}));
    $('#trialHint').addEventListener('click',()=>{
      $('#trialResult').innerHTML=`<p style="color:var(--muted)">Try starting with: <strong>${esc(blocks[current.solution[0].id].name)}</strong>. Full solution uses ${current.solution.length} block${current.solution.length>1?'s':''}.</p>`;});
    $('#trialCheck').addEventListener('click',check);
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
        const recipe={mode:level.type,chain};
        const link='/tools/pipeline-builder/#r='+window.wand.manifest.encodeRecipe(recipe);
        out.innerHTML=`<div class="out" style="border-color:var(--green)"><span class="ok">🎉 Cleared! ${stars(earned)}</span>
          ${chain.length} block${chain.length>1?'s':''} used (par ${level.par}).
          <br><a href="${link}">Open this solution in the Pipeline Builder →</a> Save it there as your own micro-tool.</div>`+detail;
      }else{
        out.innerHTML=`<div class="out" style="border-color:var(--red)">Not yet — output doesn't match state two. Adjust the stack and run again.</div>`+detail;
      }
    }catch(e){out.innerHTML=`<p class="err">Block failed: ${esc(e.message)}</p>`;}
  }
  renderLevels();
};
PAGES['community']=()=>{
  const mount=$('#communityApp');if(!mount)return;
  const SEED=[
    {manifestVersion:1,name:'🧹 List Cleaner',author:'wandtools',description:'Trim, dedupe and sort any list.',tags:['text','cleanup'],inputType:'text',outputType:'text',
     blocks:[{id:'trim'},{id:'remove-empty'},{id:'dedupe'},{id:'sort-az'}]},
    {manifestVersion:1,name:'📧 Email Harvester',author:'wandtools',description:'Extract unique sorted emails from messy text.',tags:['text','extract'],inputType:'text',outputType:'text',
     blocks:[{id:'extract-emails'},{id:'lower'},{id:'dedupe'},{id:'sort-az'}]},
    {manifestVersion:1,name:'🛍 Product Shot Prep',author:'wandtools',description:'Remove a solid backdrop, resize, add a white border.',tags:['image','ecommerce'],inputType:'image',outputType:'image',
     blocks:[{id:'bg-remove-solid',param:'42'},{id:'resize',param:'1200'},{id:'border',param:'24 | #ffffff'}]},
    {manifestVersion:1,name:'🧑 Portrait Cutout',author:'wandtools',description:'AI portrait background removal, then resize for web.',tags:['image','ai','去背'],inputType:'image',outputType:'image',
     blocks:[{id:'bg-remove-ai'},{id:'resize',param:'1200'}]},
    {manifestVersion:1,name:'🔗 Slug List Maker',author:'wandtools',description:'Titles in, clean unique slugs out.',tags:['text','seo'],inputType:'text',outputType:'text',
     blocks:[{id:'trim'},{id:'remove-empty'},{id:'slug-lines'},{id:'dedupe'}]},
  ];
  const mine=store.get('recipes',[]).map(r=>({manifestVersion:1,name:'★ '+r.name,author:'you (this browser)',
    description:'Your saved pipeline recipe.',tags:[r.mode],inputType:r.mode,outputType:r.mode,blocks:r.chain}));
  let imported=null;
  const m=location.hash.match(/#tool=([\w-]+)/);
  if(m){try{imported=window.wand.manifest.decodeRecipe(m[1]);}catch{}}
  const all=[...(imported&&!window.wand.manifest.validate(imported).length?[imported]:[]),...mine,...SEED];
  const forkLink=t=>'/tools/pipeline-builder/#r='+window.wand.manifest.encodeRecipe({mode:t.inputType,chain:t.blocks});
  mount.innerHTML=`
  <div class="hero-search" style="margin:20px 0"><input id="hubSearch" type="search" placeholder="Search micro-tools by name or tag…" aria-label="Search micro-tools"></div>
  <div class="grid" id="hubGrid"></div>
  <section class="tool-box" style="margin-top:34px">
    <h2 style="margin-top:0">Publish a micro-tool</h2>
    <p style="color:var(--muted)">Build a pipeline in the <a href="/tools/pipeline-builder/">Pipeline Builder</a>, save it, then publish it here as a shareable link. The manifest travels inside the link — anyone opening it can fork your tool. Cloud accounts and a public index are the next phase.</p>
    <div class="row">
      <div><label class="lbl">Tool name</label><input type="text" id="pubName" placeholder="My Handy Tool"></div>
      <div><label class="lbl">Author</label><input type="text" id="pubAuthor" placeholder="your name"></div>
      <div><label class="lbl">Tags (comma separated)</label><input type="text" id="pubTags" placeholder="text, seo"></div>
    </div>
    <label class="lbl" style="margin-top:12px">Description</label>
    <input type="text" id="pubDesc" placeholder="What does it do?">
    <label class="lbl" style="margin-top:12px">Based on saved recipe</label>
    <select id="pubRecipe">${store.get('recipes',[]).map((r,i)=>`<option value="${i}">${esc(r.name)} (${r.mode}, ${r.chain.length} blocks)</option>`).join('')||'<option value="">— no saved recipes yet —</option>'}</select>
    <div class="btns"><button class="btn primary" id="pubBtn">Publish & copy link</button></div>
    <p class="err" id="pubErr"></p>
    <div class="out" id="pubOut" hidden></div>
  </section>`;
  const render=q=>{
    const query=(q||'').toLowerCase();
    const list=all.filter(t=>!query||(t.name+' '+t.description+' '+(t.tags||[]).join(' ')).toLowerCase().includes(query));
    $('#hubGrid').innerHTML=list.map(t=>`
      <div class="card" style="cursor:default">
        <span class="card-icon">${t.inputType==='image'?'🖼':'🧩'}</span>
        <span class="card-body" style="padding-right:0"><strong>${esc(t.name)}</strong>
        <small>${esc(t.description||'')}</small>
        <small>by ${esc(t.author||'anonymous')} · ${t.blocks.length} blocks · ${(t.tags||[]).map(x=>'#'+esc(x)).join(' ')}</small>
        <small style="color:var(--muted)">${t.blocks.map(b=>esc((window.wand.blocks[t.inputType][b.id]||{}).name||b.id)).join(' → ')}</small>
        <span style="margin-top:8px;display:flex;gap:8px;flex-wrap:wrap">
          <a class="btn" style="padding:7px 13px" href="${forkLink(t)}">🍴 Fork & run</a>
          <button class="btn" style="padding:7px 13px" data-share="${esc(window.wand.manifest.encodeRecipe(t))}">🔗 Share</button>
        </span></span>
      </div>`).join('')||'<p class="empty">No micro-tools match.</p>';
    $$('#hubGrid [data-share]').forEach(b=>b.addEventListener('click',()=>
      copyText(location.origin+'/community/#tool='+b.dataset.share)));
  };
  $('#hubSearch').addEventListener('input',e=>render(e.target.value));
  render('');
  $('#pubBtn').addEventListener('click',()=>{
    const recipes=store.get('recipes',[]),idx=$('#pubRecipe').value;
    const err=$('#pubErr');err.textContent='';
    if(idx===''||!recipes[+idx]){err.textContent='Save a recipe in the Pipeline Builder first.';return;}
    const r=recipes[+idx];
    const manifest={manifestVersion:1,name:$('#pubName').value.trim()||r.name,
      author:$('#pubAuthor').value.trim()||'anonymous',description:$('#pubDesc').value.trim(),
      tags:$('#pubTags').value.split(',').map(s=>s.trim()).filter(Boolean),
      inputType:r.mode,outputType:r.mode,blocks:r.chain};
    const errors=window.wand.manifest.validate(manifest);
    if(errors.length){err.textContent='Invalid manifest: '+errors.join('; ');return;}
    const link=location.origin+'/community/#tool='+window.wand.manifest.encodeRecipe(manifest);
    const out=$('#pubOut');out.hidden=false;
    out.textContent=link+'\n\nManifest:\n'+JSON.stringify(manifest,null,2);
    copyText(link);toast('Published link copied 🔗');
  });
};
PAGES['sdk']=()=>{
  const mount=$('#sdkApp');if(!mount)return;
  const textBlocks=Object.entries(window.wand.blocks.text);
  const imgBlocks=Object.entries(window.wand.blocks.image);
  mount.innerHTML=`
  <section class="tool-about">
  <h2>Install</h2>
  <p>One script tag. No build step, no dependencies, ~11 KB.</p>
  <div class="out">&lt;script src="https://wandtools.com/assets/wand-sdk.js"&gt;&lt;/script&gt;</div>
  <div class="btns"><a class="btn primary" href="/assets/wand-sdk.js" download>⬇ Download wand-sdk.js (v${window.wand.version}, MIT)</a></div>
  <h2>Run a pipeline</h2>
  <div class="out">const clean = await wand.pipeline.runText(
  [{id:'trim'}, {id:'dedupe'}, {id:'sort-az'}],
  messyList
);

const cutout = await wand.pipeline.runImage(
  [{id:'bg-remove-ai'}, {id:'resize', param:'1200'}],
  canvasElement
);</div>
  <h2>Blocks</h2>
  <p><strong>${textBlocks.length} text blocks:</strong> ${textBlocks.map(([id])=>`<code>${id}</code>`).join(' · ')}</p>
  <p><strong>${imgBlocks.length} image blocks:</strong> ${imgBlocks.map(([id])=>`<code>${id}</code>`).join(' · ')}</p>
  <p>Each block is <code>{ name, param?, fn(input, param) }</code>. Text blocks take and return strings; image blocks take and return a canvas. Some are async (hashing, AI) — always <code>await</code>.</p>
  <h2>Manifest — publishable micro-tools</h2>
  <div class="out">{
  "manifestVersion": 1,
  "name": "Email Harvester",
  "author": "you",
  "description": "Extract unique sorted emails",
  "tags": ["text", "extract"],
  "inputType": "text",
  "outputType": "text",
  "blocks": [
    {"id": "extract-emails"},
    {"id": "lower"},
    {"id": "dedupe"},
    {"id": "sort-az"}
  ]
}</div>
  <p>Validate with <code>wand.manifest.validate(m)</code> (returns a list of errors). Because every tool speaks the same manifest, tools compose: one author's output block can feed another's pipeline.</p>
  <h2>Sandboxed custom code</h2>
  <div class="out">const out = await wand.sandbox.runCode(
  'return input.split("\\n").filter(l =&gt; l.includes("@")).join("\\n");',
  inputText
);</div>
  <p>Custom code runs in a Web Worker with <code>fetch</code>, <code>XMLHttpRequest</code>, <code>WebSocket</code> and <code>importScripts</code> removed, no DOM and no storage access, and a hard timeout. That is the trust model for community tools: strangers' code cannot phone home with your data.</p>
  <h2>Licensing</h2>
  <p><strong>wand-sdk is MIT.</strong> Use it in commercial products, fork it, embed it — attribution only. The wandtools.com platform itself (Workbench, Trials, Community) is source-available under a copyleft/source-available license so the community platform cannot be cloned wholesale by a cloud giant, while individual developers can still read, modify and self-host it. Details in the repository.</p>
  <h2>Roadmap</h2>
  <p>Now: SDK, Trials, link-based Community publishing. Next: accounts + cloud sync, a public searchable index with per-tool SEO pages, verified-safe badges, fork counts and creator profiles.</p>
  </section>`;
};

/* ---------- dispatch ---------- */
const page=document.body.dataset.page;
if(page&&PAGES[page]){try{PAGES[page]();}catch(e){console.error(e);}}
if(slug&&IMPL[slug]){try{IMPL[slug]();}catch(e){box.innerHTML='<p class="err">This tool failed to start: '+esc(e.message)+'</p>';}}
