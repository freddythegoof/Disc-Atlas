// Catalog stamp ink + foil in the Directory and the Gallery (docs/catalog-stamp-foil.md, "Directory and Gallery
// thumbnails"): Appearance's stamp ink and finish reach every stock-stamped thumbnail in the Directory's rows and the
// Gallery's cards (owned molds included), while photo discs (kept as a photo, or in a Full color look), discs with no
// stamp asset and a copy's own stamp choice keep exactly main's thumbnail. Every file this branch changes under public/
// and web/ is served from BASE (git) for the 'main' phase, and the two phases are compared pixel for pixel.
// Real GPU (atlas-art refuses SwiftShader). API responses are fixtures; no account is touched.
// Run: PLAYWRIGHT_MODULE=<playwright> node tests/catalog-stamp-thumbnails-browser.mjs
//   CAPTURE_DIR=docs/catalog-stamp-foil also saves the write-up's captures (default outputs/catalog-stamp-thumbnails).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {createRequire} from 'node:module';
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE||'playwright');

const BASE=process.env.CATALOG_FOIL_BASE||'8a4a7da',captures=process.env.CAPTURE_DIR||'outputs/catalog-stamp-thumbnails';
fs.mkdirSync(captures,{recursive:true});
const git=args=>execFileSync('git',args,{maxBuffer:8e7});
const changed=git(['diff','--name-only',BASE,'--','public','web']).toString().split('\n').filter(Boolean);
const originals=new Map(changed.map(p=>{let bytes=null;try{bytes=git(['show',BASE+':'+p]);}catch{}return [p==='web/index.html'?'/':'/'+p.replace(/^public\//,''),bytes];}));
console.log('Main phase serves '+BASE+' for: '+(changed.join(', ')||'(nothing changed)'));
const catalog=JSON.parse(fs.readFileSync('public/data.json','utf8')).discs;
const discraft=name=>catalog.find(d=>d.brand==='Discraft'&&d.name===name),innova=name=>catalog.find(d=>d.brand==='Innova'&&d.name===name);
const photo=fs.readFileSync('tests/fixtures/stamped-disc.webp'),colorArt=fs.readFileSync('tests/fixtures/disc-photo.png');

let phase='branch';
const server=http.createServer((req,res)=>{
 const p=new URL(req.url,'http://local').pathname,file=p==='/'?'web/index.html':'public'+p;
 if(file.includes('..')){res.writeHead(400);res.end();return;}
 const type=({'.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.json':'application/json','.png':'image/png','.html':'text/html','.svg':'image/svg+xml','.webp':'image/webp','.woff2':'font/woff2'})[path.extname(file)]||'application/octet-stream';
 if(phase==='main'&&originals.has(p)){const bytes=originals.get(p);if(!bytes){res.writeHead(404);res.end();return;}res.writeHead(200,{'Content-Type':type});res.end(bytes);return;}
 let data;try{data=fs.readFileSync(file);}catch{res.writeHead(404);res.end();return;}
 res.writeHead(200,{'Content-Type':type});res.end(data);
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const url='http://127.0.0.1:'+server.address().port;
const gpu=process.env.BAG3D_CHROMIUM_ARGS?.split(' ').filter(Boolean)||(process.platform==='win32'?['--use-angle=d3d11','--enable-gpu']:['--enable-gpu']);
const browser=await chromium.launch({headless:true,executablePath:process.env.PLAYWRIGHT_EXECUTABLE_PATH,args:gpu});

// The collection, every kind of card the fences name:
//  - copy-buzzz: an owned stock-stamped mold with no stamp choice of its own: follows the setting (foil included).
//  - copy-zone-own: an owned stock-stamped mold with its own stamp choice (Gold, Flat): that choice wins, as on main.
//  - copy-photo: an owned photo disc on a stock-stamped mold (Crank), kept as a photo: the stamp its photo shows.
//  - copy-color: an owned photo disc on a stock-stamped mold (Force) in its Full color look: its own colours.
//  - copy-plain: an owned disc on a mold with no stamp asset (Wombat3): nothing invented.
const TEXTURE='aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa.webp',TEXTURE2='bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb.webp';
const settings={bag_model:'Custom bag',capacity:6,main_capacity:6,putter_capacity:0,sort_mode:'speed',bag_color:'#343c49'};
const item=(id,mold_id,color,extra={})=>({id,mold_id,plastic:'Z',weight_g:175,wear:10,color,rim_color:null,in_bag:true,status:'active',pocket:'main',sort_order:0,added_at:'2026-01-01T00:00:00Z',notes:null,stability_bias:null,...extra});
const plain=innova('Wombat3');assert.ok(plain&&!plain.stampAsset);
for(const n of ['Buzzz','Zone','Crank','Force'])assert.ok(discraft(n)?.stampAsset,n+' has stock art');
const BAG=[item('copy-buzzz',discraft('Buzzz').id,'#b99bdd'),item('copy-zone-own',discraft('Zone').id,'#9fd3c7',{stamp_ink:'gold',stamp_finish:'flat'}),
 item('copy-photo',discraft('Crank').id,'#e2d8c1',{texture_key:TEXTURE}),item('copy-color',discraft('Force').id,'#d9e3f0',{texture_key:TEXTURE2}),item('copy-plain',plain.id,'#f2c14e')];
const KIND={'copy-buzzz':'follows','copy-zone-own':'own-choice','copy-photo':'photo','copy-color':'full-color','copy-plain':'no-stamp'};
const placement={diameterFraction:.62,assetInkFraction:.9};
const STAMPS={stamps:[{disc_id:'copy-color',texture_key:TEXTURE2,rev:'r1',look:'color',placement,layered:false,color:{placement}}],photos:[{id:'copy-photo',texture_key:TEXTURE},{id:'copy-color',texture_key:TEXTURE2}]};

async function open({where,stamp=null,viewport={width:1440,height:1300},mobile=false,theme=null}){
 const context=await browser.newContext({viewport,deviceScaleFactor:mobile?2:1,...mobile&&{isMobile:true,hasTouch:true}});
 await context.addInitScript(({stamp,theme})=>{
  if(stamp&&!sessionStorage.getItem('seeded')){localStorage.setItem('disc-atlas-display',JSON.stringify({stamp}));sessionStorage.setItem('seeded','1');}
  if(theme)localStorage.setItem('disc-atlas-theme',theme);
  // The Gallery opens in its grid.
  localStorage.setItem('disc-atlas-gallery-view','grid');
 },{stamp,theme});
 await context.route('**/api/**',route=>{
  const u=new URL(route.request().url());
  if(u.pathname==='/api/account')return route.fulfill({json:{user:{name:'Fixture',email:'fixture@example.test'},csrfToken:'fixture',authReady:true}});
  if(/^\/api\/bag\/discs\/[^/]+\/photo$/.test(u.pathname))return route.fulfill({contentType:'image/webp',body:photo});
  if(/^\/api\/bag\/discs\/copy-color\/stamp\/(color|ink)$/.test(u.pathname))return route.fulfill({contentType:'image/png',body:colorArt});
  if(u.pathname==='/api/bag/stamps')return route.fulfill({json:STAMPS});
  if(u.pathname==='/api/bag')return route.fulfill({json:{bag:settings,discs:BAG}});
  return route.fulfill({json:{}});
 });
 const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
 if(where==='directory'){
  await page.goto(url+'/');
  await page.waitForFunction(()=>discs.length>0&&window.BagApp?.mapColors?.().size===5,null,{timeout:30000});
  await page.locator('#listTab').click();
  await page.evaluate(()=>{const s=document.querySelector('#search');s.value='Discraft';s.dispatchEvent(new Event('input',{bubbles:true}));});
  await page.waitForFunction(()=>[...document.querySelectorAll('#rows .disc-row strong')].slice(0,2).map(n=>n.textContent).join()==='Buzzz,Zone');
 }else{
  await page.goto(url+'/?bag=1');
  await page.waitForFunction(()=>discs.length>0&&document.querySelectorAll('[data-bag-edit]').length>=5,null,{timeout:30000});
  // The Full color look comes from the account's stamps (fixture): wait until this browser wears it.
  await page.waitForFunction(()=>JSON.parse(localStorage.getItem('disc-atlas-photo-stamps')||'{}').discs?.['copy-color']?.look==='color',null,{timeout:20000});
  await page.locator('[data-bag-view="gallery"]').click();
  await page.waitForFunction(()=>document.querySelectorAll('[data-gallery-cards] [data-disc-thumbnail]').length===5);
 }
 await page.evaluate(()=>document.fonts.ready);
 return {context,page,errors};
}
const SELECTOR={directory:'#rows',gallery:'[data-gallery-cards]'};
// Every thumbnail on screen with a hash of the pixels it shows.
const thumbs=(page,where)=>page.evaluate(sel=>{
 const hash=c=>{const data=c.getContext('2d').getImageData(0,0,c.width,c.height).data;let h=2166136261;for(let i=0;i<data.length;i++)h=Math.imul(h^data[i],16777619);return h>>>0;};
 return [...document.querySelectorAll(sel+' [data-disc-thumbnail]')].filter(h=>{const r=h.getBoundingClientRect();return h.checkVisibility()&&r.bottom>0&&r.top<innerHeight&&r.width>0;}).map(h=>{
  const d=discs.find(x=>x.id===h.dataset.discThumbnail),c=h.querySelector('canvas'),card=h.closest('[data-gallery-disc]');
  return {id:card?card.dataset.galleryDisc:d.id,mold:d.id,name:d.name,stamp:!!d.stampAsset,photo:!!h.dataset.photoUrl,plate:h.dataset.plateColor,size:Math.round(h.getBoundingClientRect().width),
   twoD:c?!!c.getContext('2d'):null,hash:c?hash(c):null};
 });
},SELECTOR[where]);
// Thumbnails draw in the background (stamps and photos load): settled once every one on screen has its image and
// nothing has changed for a second.
async function settle(page,where){
 let last=null,stable=0;const end=Date.now()+40000;
 while(Date.now()<end){
  const list=await thumbs(page,where),key=JSON.stringify(list.map(t=>[t.id,t.hash]));
  if(list.length&&list.every(t=>t.hash!==null)&&key===last){if(++stable>=4)return list;}else stable=0;
  last=key;await page.waitForTimeout(250);
 }
 throw new Error(where+' thumbnails did not settle: '+last);
}
// The atlas-art cache keys the Directory's rows are drawn from. The map shares atlas-art's cache, so the rows are drawn
// again (renderList) with atlas-art's render wrapped, and only calls from the thumbnails module are kept.
const keys=(page,rows)=>page.evaluate(async ids=>{
 const art=await (await import('/disc3d/atlas-art.mjs')).getAtlasArt(),render=art.render,seen={};
 art.render=function(d){const entry=render.apply(this,arguments);if(entry&&!entry.pending&&new Error().stack.includes('thumbnails.mjs'))(seen[d.id]??=new Set()).add(entry.key);return entry;};
 try{
  renderList();
  const end=performance.now()+20000;
  while(performance.now()<end&&!ids.every(id=>seen[id]))await new Promise(r=>setTimeout(r,100));
 }finally{art.render=render;}
 return Object.fromEntries(ids.map(id=>[id,[...seen[id]||[]]]));
},rows.map(t=>t.mold));
const byId=list=>new Map(list.map(t=>[t.id,t]));
const looks=[null,{ink:'silver',finish:'flat'},{ink:'silver',finish:'foil'},{ink:'silver',finish:'shatter'}];
const lookName=look=>look?look.ink+'/'+look.finish:'defaults';
const errors=[];
try{
 // --- Pixels, both phases, every look.
 const shots={main:{},branch:{}},cacheKeys={};
 for(const p of ['main','branch'])for(const where of ['directory','gallery'])for(const look of looks){
  phase=p;
  const {context,page,errors:e}=await open({where,stamp:look});
  const list=await settle(page,where);
  shots[p][where+' '+lookName(look)]=list;
  if(p==='branch'&&where==='directory')cacheKeys[lookName(look)]=await keys(page,list);
  errors.push(...e);await context.close();
 }
 let identical=0,foiled=0;
 for(const where of ['directory','gallery']){
  const mainDefault=byId(shots.main[where+' defaults']),branchDefault=byId(shots.branch[where+' defaults']);
  assert.deepEqual([...branchDefault.keys()],[...mainDefault.keys()],where+': the same thumbnails on screen');
  if(where==='directory'){
   const names=[...branchDefault.values()].map(t=>t.name+(t.stamp?'*':''));
   assert.ok(names.filter(n=>n.endsWith('*')).length>=4&&names.some(n=>!n.endsWith('*')),where+': stamped and no-stamp rows on screen '+names);
  }else assert.deepEqual([...branchDefault.keys()].sort(),Object.keys(KIND).sort(),where+': every card on screen');
  // Fence: at the defaults every thumbnail is pixel-identical to main.
  for(const [id,b] of branchDefault){assert.equal(b.hash,mainDefault.get(id).hash,where+' defaults '+b.name+': pixel-identical to main');identical++;}
  for(const look of looks.slice(1)){
   const name=lookName(look),mainLook=byId(shots.main[where+' '+name]),branchLook=byId(shots.branch[where+' '+name]),flat=byId(shots.branch[where+' silver/flat']);
   assert.deepEqual([...branchLook.keys()],[...branchDefault.keys()],where+' '+name+': the same thumbnails on screen');
   for(const [id,b] of branchLook){
    const m=mainLook.get(id),base=branchDefault.get(id),label=where+' '+name+' '+b.name+(where==='gallery'?' ('+KIND[id]+')':'');
    assert.equal(b.twoD,true,label+': a flat 2D canvas, never a WebGL context of its own');
    const follows=where==='directory'?b.stamp:KIND[id]==='follows';
    if(!follows){
     // Photo, Full color, no-stamp and own-choice thumbnails: exactly main's under the same setting.
     assert.equal(b.hash,m.hash,label+': pixel-identical to main');identical++;
     continue;
    }
    if(look.finish==='flat'){
     // Ink only: the Directory's stock stamps now take the ink (main kept Auto); the Gallery already did.
     if(where==='gallery'){assert.equal(b.hash,m.hash,label+': ink alone is main\'s Gallery card');identical++;}
     else{assert.notEqual(b.hash,m.hash,label+': the Directory row takes the ink');assert.notEqual(b.hash,base.hash);}
     continue;
    }
    assert.notEqual(b.hash,m.hash,label+': foiled, where main drew it flat');
    assert.notEqual(b.hash,base.hash,label+': differs from the defaults');
    assert.notEqual(b.hash,flat.get(id).hash,label+': the finish shows, not the ink alone');
    if(where==='directory'){
     const k=cacheKeys[name][b.mold];
     assert.ok(k.some(key=>key.includes('|stamp:')&&key.endsWith('|style:'+name)),label+': drawn by atlas-art in the setting '+JSON.stringify(k));
    }
    foiled++;
   }
  }
  // Foil and shatter are two looks.
  for(const [id,b] of byId(shots.branch[where+' silver/foil']))if(where==='directory'?b.stamp:KIND[id]==='follows')assert.notEqual(b.hash,byId(shots.branch[where+' silver/shatter']).get(id).hash,where+' '+b.name+': foil and shatter differ');
 }
 // Defaults use main's path: no styled key for any Directory row.
 for(const [id,k] of Object.entries(cacheKeys.defaults))assert.ok(k.length&&!k.some(key=>key.includes('|style:')||key.includes('|stamp:')),'defaults '+id+': main\'s overlay path, no atlas-art stamp '+JSON.stringify(k));
 assert.ok(foiled>=10,'stock stamps foiled in both lists ('+foiled+')');
 console.log('ok - pixels: '+identical+' controls pixel-identical to main, '+foiled+' stock stamps foiled (Directory rows, the Gallery\'s owned Buzzz)');

 // --- Invalidation (branch): ink, finish, pack and theme each redraw exactly what they change.
 phase='branch';
 for(const where of ['directory','gallery']){
  const {context,page,errors:e}=await open({where,stamp:{ink:'silver',finish:'foil'}});
  let before=byId(await settle(page,where));
  const renders=()=>page.evaluate(async()=>(await (await import('/disc3d/atlas-art.mjs')).getAtlasArt()).stats.renders);
  const step=async(label,act)=>{
   const r0=await renders();await page.evaluate(act);await page.waitForTimeout(400);
   const after=byId(await settle(page,where)),r=await renders()-r0;
   // The class colour each row should wear now (read before the next step changes it).
   const plates=await page.evaluate(ids=>ids.map(id=>colors[typeOf(discs.find(d=>d.id===id))]),[...after.values()].map(t=>t.mold));
   const out={label,before,after,renders:r,plates:new Map([...after.keys()].map((id,i)=>[id,plates[i]]))};before=after;return out;
  };
  const checks=[
   await step('ink',()=>DisplayPalette.setStamp({ink:'gold'})),
   await step('finish',()=>DisplayPalette.setStamp({finish:'rainbow'})),
   await step('pack',()=>DisplayPalette.applyPack('harbor')),
   await step('theme',()=>document.querySelector('[data-theme-toggle]').click())
  ];
  const style=await page.evaluate(()=>{const s=DisplayPalette.stampStyle();return s.inkId+'/'+s.finish.id;});
  assert.equal(style,'gold/rainbow');
  for(const c of checks){
   let redrawn=0,kept=0;
   for(const [id,b] of c.after){
    const a=c.before.get(id);if(!a)continue;
    const follows=where==='directory'?b.stamp:KIND[id]==='follows';
    if(c.label==='ink'||c.label==='finish'){
     if(follows){assert.notEqual(b.hash,a.hash,where+' '+c.label+' '+b.name+': redrawn in the new setting');redrawn++;}
     else{assert.equal(b.hash,a.hash,where+' '+c.label+' '+b.name+': unchanged');kept++;}
    }else if(where==='directory'){
     // A pack or theme recolours the class plate: every row whose plate changed is redrawn, in its new colour.
     assert.equal(b.plate,c.plates.get(id),where+' '+c.label+' '+b.name+': the row wears the new plate colour');
     if(a.plate!==b.plate){assert.notEqual(b.hash,a.hash,where+' '+c.label+' '+b.name+': redrawn');redrawn++;}else kept++;
    }else{
     // The Gallery's cards wear each copy's own colour: a pack or theme changes none of them, and the foil stays.
     assert.equal(b.hash,a.hash,where+' '+c.label+' '+b.name+': unchanged');kept++;
    }
   }
   if(c.label==='ink'||c.label==='finish')assert.ok(redrawn>0,where+' '+c.label+': a stamped thumbnail was on screen');
   if(where==='directory'&&c.label!=='ink'&&c.label!=='finish')assert.ok(redrawn>0,where+' '+c.label+': rows were recoloured');
   console.log('  '+where+' '+c.label+': '+redrawn+' redrawn, '+kept+' kept, '+c.renders+' atlas-art renders for '+c.after.size+' thumbnails');
   assert.ok(c.renders<=2*c.after.size+2,where+' '+c.label+': renders only what is on screen');
  }
  if(where==='directory'){
   const k=await keys(page,[...before.values()].filter(t=>t.stamp));
   for(const [id,list] of Object.entries(k))assert.ok(list.some(key=>key.endsWith('|style:gold/rainbow')),'after the theme change '+id+' still wears the setting '+JSON.stringify(list));
  }
  errors.push(...e);await context.close();
 }
 console.log('ok - invalidation on ink, finish, pack and theme');

 // --- Render cost: the thumbnails module's own atlas-art renders when a list redraws cold, at the defaults and in
 // Silver + Shatter (the costliest finish). The Directory redraws on a pack change (every row in a new plate colour,
 // nothing cached); the Gallery's large cards leave the cache once drawn, so a redraw renders them again.
 const cost={};
 for(const where of ['directory','gallery'])for(const look of [null,{ink:'silver',finish:'shatter'}]){
  const {context,page,errors:e}=await open({where,stamp:look});
  await settle(page,where);
  await page.evaluate(async()=>{
   const art=await (await import('/disc3d/atlas-art.mjs')).getAtlasArt(),render=art.render;window.__cost={renders:0,ms:0,max:0,calls:0};
   art.render=function(){const n=art.stats.renders,t=performance.now(),entry=render.apply(this,arguments),dt=performance.now()-t;
    if(new Error().stack.includes('thumbnails.mjs')){__cost.calls++;if(art.stats.renders>n){__cost.renders++;__cost.ms+=dt;__cost.max=Math.max(__cost.max,dt);}}return entry;};
  });
  await page.evaluate(where=>where==='directory'?DisplayPalette.applyPack('harbor'):window.dispatchEvent(new CustomEvent('atlas-palette-change',{detail:DisplayPalette.get()})),where);
  await page.waitForTimeout(400);const list=await settle(page,where);
  const c=await page.evaluate(()=>window.__cost);
  cost[where+' '+lookName(look)]=c;
  console.log('  '+where+' '+lookName(look)+': '+list.length+' thumbnails, '+c.renders+' renders in '+c.ms.toFixed(1)+' ms (longest '+c.max.toFixed(1)+' ms)');
  assert.ok(c.renders<=2*list.length,where+' '+lookName(look)+': at most a loading image and a final one per thumbnail');
  errors.push(...e);await context.close();
 }

 // --- Captures: Black theme, desktop and phone, at the defaults and in Silver + Foil.
 for(const device of [{name:'desktop',viewport:{width:1440,height:900}},{name:'phone',viewport:{width:390,height:844},mobile:true}]){
  for(const where of ['directory','gallery']){
   for(const look of [null,{ink:'silver',finish:'foil'}]){
    const {context,page,errors:e}=await open({where,stamp:look,theme:'black',viewport:device.viewport,mobile:device.mobile});
    // Phone Directory rows show no art at all (directory.css hides it below 701 px): the capture shows that.
    // No hover or focus ring on a card.
    await page.mouse.move(0,0);
    if(where==='gallery')await page.evaluate(()=>{document.activeElement?.blur();document.querySelector('[data-gallery-cards]').scrollIntoView({block:'start'});scrollBy(0,-24);});
    if(!(where==='directory'&&device.mobile)){
     const list=await settle(page,where);
     if(where==='directory')assert.ok(list.some(t=>t.stamp)&&list.some(t=>!t.stamp),device.name+' '+where+': a stamped and a no-stamp row in the frame');
     else assert.ok(['copy-buzzz','copy-photo','copy-plain'].every(id=>list.some(t=>t.id===id)),device.name+' '+where+': the owned Buzzz, the photo disc and the no-stamp disc in the frame '+list.map(t=>t.id));
    }else await page.waitForTimeout(800);
    await page.screenshot({path:captures+'/'+where+'-'+device.name+'-'+(look?'silver-foil':'defaults')+'.png'});
    errors.push(...e);await context.close();
   }
  }
 }
 console.log('ok - captures in '+captures);
 assert.deepEqual(errors,[],'no page errors');
 console.log('PASS: Directory and Gallery thumbnails follow the stamp ink and finish; defaults and controls pixel-identical to '+BASE);
}finally{await browser.close();await new Promise(r=>server.close(r));}
