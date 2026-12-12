// Catalog stamp ink + foil (docs/catalog-stamp-foil.md): Appearance's stamp ink and finish reach every disc on the map
// that renders a stock stamp and is not the player's own, and the sidebar viewer for it, signed in or out. Defaults,
// photo discs, discs with no stamp asset, tiny tiers and own discs stay exactly as on main: every file this branch
// changes under public/ and web/ is served from BASE (git) for the 'main' phase, and the two phases are compared.
// Real GPU (atlas-art refuses SwiftShader). API responses are fixtures; no account is touched.
// Run: PLAYWRIGHT_MODULE=<playwright> node tests/catalog-stamp-foil-browser.mjs
//   CAPTURE_DIR=docs/catalog-stamp-foil also saves the write-up's captures (default outputs/catalog-stamp-foil).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {createRequire} from 'node:module';
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE||'playwright');

const BASE=process.env.CATALOG_FOIL_BASE||'8a4a7da',ONLY=process.env.CATALOG_FOIL_ONLY||'',captures=process.env.CAPTURE_DIR||'outputs/catalog-stamp-foil';
fs.mkdirSync(captures,{recursive:true});
const git=args=>execFileSync('git',args,{maxBuffer:8e7});
const changed=git(['diff','--name-only',BASE,'--','public','web']).toString().split('\n').filter(Boolean);
const originals=new Map(changed.map(p=>{let bytes=null;try{bytes=git(['show',BASE+':'+p]);}catch{}return [p==='web/index.html'?'/':'/'+p.replace(/^public\//,''),bytes];}));
console.log('Main phase serves '+BASE+' for: '+(changed.join(', ')||'(nothing changed)'));
const catalog=JSON.parse(fs.readFileSync('public/data.json','utf8')).discs;
const mold=name=>catalog.find(d=>d.brand==='Discraft'&&d.name===name);
const photo=fs.readFileSync('tests/fixtures/stamped-disc.webp');

let phase='branch';
const server=http.createServer((req,res)=>{
 const p=new URL(req.url,'http://local').pathname,file=p==='/'?'web/index.html':'public'+p;
 if(file.includes('..')){res.writeHead(400);res.end();return;}
 const type=({'.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.json':'application/json','.png':'image/png','.html':'text/html','.svg':'image/svg+xml','.webp':'image/webp','.woff2':'font/woff2'})[path.extname(file)]||'application/octet-stream';
 if(phase==='main'&&originals.has(p)){const bytes=originals.get(p);if(!bytes){res.writeHead(404);res.end();return;}res.writeHead(200,{'Content-Type':type});res.end(bytes);return;}
 try{const data=fs.readFileSync(file);res.writeHead(200,{'Content-Type':type});res.end(data);}catch{res.writeHead(404);res.end();}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const url='http://127.0.0.1:'+server.address().port;
const gpu=process.env.BAG3D_CHROMIUM_ARGS?.split(' ').filter(Boolean)||(process.platform==='win32'?['--use-angle=d3d11','--enable-gpu']:['--enable-gpu']);
const browser=await chromium.launch({headless:true,executablePath:process.env.PLAYWRIGHT_EXECUTABLE_PATH,args:gpu});

// Rims null: the theme default.
const TEXTURE='aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa.webp';
const settings={bag_model:'Custom bag',capacity:6,main_capacity:6,putter_capacity:0,sort_mode:'speed',bag_color:'#343c49'};
const item=(id,mold_id,color,extra={})=>({id,mold_id,plastic:'Z',weight_g:175,wear:10,color,rim_color:null,in_bag:true,status:'active',pocket:'main',sort_order:0,added_at:'2026-01-01T00:00:00Z',notes:null,stability_bias:null,...extra});
// The bag: an owned stock-stamped Buzzz; an owned photo disc (the repo's photographed fixture) and an owned plain disc,
// both on molds with no stamp asset, near Buzzz and Comet (a catalog stock stamp) so the capture frames hold them all.
const buzzz=mold('Buzzz'),innova=name=>catalog.find(d=>d.brand==='Innova'&&d.name===name);
const photoMold=innova('Leopard'),plainMold=innova('Wombat3');
assert.ok(photoMold&&plainMold&&!photoMold.stampAsset&&!plainMold.stampAsset);
const BAG=[item('copy-buzzz',buzzz.id,'#b99bdd'),item('copy-photo',photoMold.id,'#e2d8c1',{texture_key:TEXTURE}),item('copy-plain',plainMold.id,'#f2c14e')];

async function open({signedIn=false,stamp=null,viewport={width:1440,height:1000},mobile=false,theme=null}={}){
 const context=await browser.newContext({viewport,deviceScaleFactor:mobile?2:1,...mobile&&{isMobile:true,hasTouch:true}});
 // Appearance settings live in the browser: seed them, and the theme, before the first paint.
 await context.addInitScript(({stamp,theme})=>{
  if(stamp&&!sessionStorage.getItem('seeded')){localStorage.setItem('disc-atlas-display',JSON.stringify({stamp}));sessionStorage.setItem('seeded','1');}
  if(theme)localStorage.setItem('disc-atlas-theme',theme);
 },{stamp,theme});
 await context.route('**/api/**',route=>{
  const u=new URL(route.request().url());
  if(u.pathname==='/api/account')return route.fulfill({json:{user:signedIn?{name:'Fixture',email:'fixture@example.test'}:null,csrfToken:'fixture',authReady:true}});
  if(/^\/api\/bag\/discs\/[^/]+\/photo$/.test(u.pathname))return route.fulfill({contentType:'image/webp',body:photo});
  if(u.pathname==='/api/bag')return route.fulfill({json:signedIn?{bag:settings,discs:BAG}:{}});
  return route.fulfill({json:{}});
 });
 const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto(url+'/');
 if(mobile)await page.locator('#mapTab').click();
 await page.waitForFunction(signedIn=>discs.length>0&&mapArt.state!=='loading'&&(!signedIn||window.BagApp?.mapColors?.().size===3),signedIn,{timeout:30000});
 await page.evaluate(()=>document.fonts.ready);
 assert.equal(await page.evaluate(()=>mapArt.state),'ready','the 3D atlas art must be on (a real GPU)');
 return {context,page,errors};
}
// Centre the camera on a disc (or the middle of several) at `z` and wait for the map (groups, markers and art) to settle.
async function view(page,name,z){
 await page.evaluate(([name,z])=>{
  // The opening's camera (atlasIntro) would carry on from wherever it is: stop it, then place the camera.
  stopCamera();selected=null;closeDetail(false);
  const ps=[].concat(name).map(n=>shownPosition(discs.find(d=>d.brand==='Discraft'&&d.name===n).id)),area=AtlasLayout.bounds(mapViewport.width,mapViewport.height,true);
  const p={x:ps.reduce((a,q)=>a+q.x,0)/ps.length,y:ps.reduce((a,q)=>a+q.y,0)/ps.length};
  zoom=z;pan={x:mapViewport.width/2-area.left-p.x*area.width*zoom,y:mapViewport.height/2-area.bottom+p.y*area.height*zoom};draw();
 },[name,z]);
 await settle(page);
}
async function settle(page){
 try{await settleOnce(page);}
 catch(error){
  const state=await page.evaluate(()=>({regrouping,pending:mapArt.pending,items:groupCache?.items===filtered,
   stand:[...atlasArt.debug.images.values()].filter(e=>e.pending&&([...markerNodes.values()].some(n=>n.art3d===e.canvas)||mapGaps.some(g=>g.img===e.canvas))).map(e=>e.key)}));
  throw new Error('The map did not settle: '+JSON.stringify(state),{cause:error});
 }
}
async function settleOnce(page){
 for(let i=0;i<3;i++){
  // Photos and stamps load asynchronously: wait until no disc on screen shows a loading stand-in.
  await page.waitForFunction(()=>{artDeadline=performance.now()+200;draw();return !regrouping&&mapArt.pending===0&&groupCache?.items===filtered&&!shownArt().some(e=>!e||e.pending);
   function shownArt(){
    const entries=[...atlasArt.debug.images.values()],of=c=>entries.find(e=>e.canvas===c);
    return [...[...markerNodes.values()].filter(n=>n.isConnected&&n.art3d).map(n=>of(n.art3d)),...mapGaps.filter(g=>g.drawn&&g.on&&g.img).map(g=>of(g.img))];
   }},null,{timeout:30000,polling:100});
  await page.waitForTimeout(250);
 }
}
// Every disc the map draws right now, with the image it draws: DOM markers (curated discs and dots) and canvas discs.
const drawn=page=>page.evaluate(()=>{
 const hash=c=>{const data=c.getContext('2d').getImageData(0,0,c.width,c.height).data;let h=2166136261;for(let i=0;i<data.length;i++)h=Math.imul(h^data[i],16777619);return h>>>0;};
 const inView=(x,y)=>x>-40&&y>-40&&x<mapViewport.width+40&&y<mapViewport.height+40;
 const out=[];
 for(const [key,node] of markerNodes){
  if(!node.isConnected||node.position.classList.contains('is-retiring')||!inView(node.mapX,node.mapY))continue;
  const g=mapClusters.find(g=>g.key===key);if(!g)continue;
  const entry=node.art3d&&[...atlasArt.debug.images.values()].find(e=>e.canvas===node.art3d);
  out.push({id:g.lead.id,name:g.lead.name,brand:g.lead.brand,kind:'marker',x:node.mapX,y:node.mapY,members:g.members.map(m=>m.name),mine:node.classList.contains('is-mine'),stamp:!!g.lead.stampAsset,key:entry?.key||null,lod:entry?.lod||null,hash:node.art3d?hash(node.art3d):null});
 }
 for(const g of mapGaps)if(g.drawn&&g.d&&inView(g.x,g.y)){
  const e=g.img?[...atlasArt.debug.images.values()].find(x=>x.canvas===g.img):null;
  if(!g.on||g.art!==1)continue;
  out.push({id:g.d.id,name:g.d.name,brand:g.d.brand,kind:'canvas',x:g.x,y:g.y,mine:!!myColor(g.d),stamp:!!g.d.stampAsset,key:e?.key||null,lod:e?.lod||null,hash:e?hash(e.canvas):null});
 }
 return out;
});
const combos=[];
const inks=['auto','black','white','gold','silver','copper','red','blue','green','violet','pink'],finishes=['flat','foil','rainbow','shatter','spin'];
for(const ink of inks)for(const finish of finishes)combos.push({ink,finish});
// What each resolver hands the renderers, for every ink x finish: the map (photoDisc) and the viewer (viewerAppearance).
const resolve=(page,names)=>page.evaluate(async([combos,names,photoId])=>{
 const rows=[];
 const pick=n=>n==='OWN_PHOTO'?discs.find(d=>d.id===photoId):n==='NO_STAMP'?discs.find(d=>d.brand==='Innova'&&d.name==='Destroyer'):discs.find(d=>d.brand==='Discraft'&&d.name===n);
 for(const c of combos){
  DisplayPalette.setStamp(c);
  const global=DisplayPalette.stampStyle();
  for(const n of names){
   const d=pick(n),map=photoDisc(d),viewer=viewerAppearance(d);
   rows.push({combo:c.ink+'/'+c.finish,name:n,global,identity:map===d,mapStyle:map.stampStyle||null,photoURL:map.photoURL||null,again:photoDisc(d)===map,viewerStyle:viewer.stampStyle||null,viewerPhoto:viewer.photoURL||null,viewerColor:viewer.color});
  }
 }
 DisplayPalette.reset();
 return rows;
},[combos,names,photoMold.id]);

const result={},errors=[];
try{
 // --- Resolution, both phases, signed out (Standard map) and signed in (Personalized map).
 if(ONLY!=='captures'){
 for(const p of ['main','branch']){
  phase=p;result[p]={};
  for(const signedIn of [false,true]){
   const {context,page,errors:e}=await open({signedIn});
   const names=signedIn?['Zone','Force','Buzzz','OWN_PHOTO','NO_STAMP','Nuke']:['Zone','Force','Buzzz','NO_STAMP','Nuke'];
   result[p][signedIn?'in':'out']={lens:await page.evaluate(()=>activeLens()),rows:await resolve(page,names)};
   errors.push(...e);await context.close();
  }
 }
 for(const account of ['out','in']){
  const main=result.main[account],branch=result.branch[account];
  assert.equal(branch.lens,account==='in'?'mine':'default');
  assert.equal(main.rows.length,branch.rows.length);
  branch.rows.forEach((b,i)=>{
   const m=main.rows[i],label=account+' '+b.name+' '+b.combo;
   const own=account==='in'&&['Buzzz','OWN_PHOTO'].includes(b.name),stamped=['Zone','Force','Buzzz'].includes(b.name)&&!own;
   if(own){
    // Own discs: exactly main, on the map and in the viewer.
    assert.deepEqual({...b,identity:null,again:null},{...m,identity:null,again:null},label+': own disc unchanged');
   }else if(stamped){
    // A catalog disc with a stock stamp wears the setting: null (main's path, the same object) at Auto + Flat.
    assert.deepEqual(b.mapStyle,b.global,label+': catalog map style is the setting');
    assert.deepEqual(b.viewerStyle,b.global,label+': catalog viewer style is the setting');
    assert.equal(b.identity,b.global===null,label+': defaults hand the renderer the catalog record itself');
    assert.ok(b.again,label+': one styled copy per disc, not one per frame');
    assert.equal(m.mapStyle,null,label+': main kept the catalog official');assert.equal(m.viewerStyle,null);
   }else{
    // No stamp asset (Nuke, Destroyer): nothing changes, ever: no style reaches the map or the viewer.
    assert.equal(b.identity,true,label+': a disc with no stamp asset is handed over untouched');
    assert.equal(b.viewerStyle,null,label+': no generated stamp is inked in the viewer');
    assert.deepEqual(b,m,label+': same as main');
   }
   assert.equal(b.viewerColor,m.viewerColor,label+': viewer color unchanged');
  });
 }
 console.log('ok - resolution: '+combos.length+' ink x finish combinations x '+(result.branch.out.rows.length+result.branch.in.rows.length)/combos.length+' discs, signed out and in');

 // --- Pixels: the same map view in both phases at defaults, and with Silver + Foil and Silver + Shatter.
 const looks=[null,{ink:'silver',finish:'foil'},{ink:'silver',finish:'shatter'}];
 const pixels={};
 for(const p of ['main','branch']){
  phase=p;pixels[p]={};
  for(const look of looks){
   const name=look?look.ink+'/'+look.finish:'defaults';
   const {context,page,errors:e}=await open({signedIn:true,stamp:look});
   await view(page,'Buzzz',3.2);
   const views={z32:await drawn(page)};
   await view(page,'Zone',9);views.z9=await drawn(page);
   pixels[p][name]=views;errors.push(...e);await context.close();
  }
 }
 const byId=list=>new Map(list.map(r=>[r.kind+':'+r.id,r]));
 let compared=0,styled=0;
 for(const v of ['z32','z9']){
  const mainDefault=byId(pixels.main.defaults[v]),branchDefault=byId(pixels.branch.defaults[v]);
  assert.deepEqual([...branchDefault.keys()].sort(),[...mainDefault.keys()].sort(),v+': the same discs drawn (nothing moved)');
  for(const [k,b] of branchDefault){
   const m=mainDefault.get(k);
   assert.equal(b.key,m.key,v+' '+b.name+': defaults use main\'s cache key');
   if(b.hash!==null&&m.hash!==null){assert.equal(b.hash,m.hash,v+' '+b.name+': defaults byte-identical to main');compared++;}
  }
  for(const look of ['silver/foil','silver/shatter']){
   const mainLook=byId(pixels.main[look][v]),branchLook=byId(pixels.branch[look][v]);
   const diff=(a,b)=>[...a.keys()].filter(k=>!b.has(k)).map(k=>k+' '+a.get(k).name);
   assert.deepEqual([diff(branchLook,mainDefault),diff(mainDefault,branchLook),diff(mainLook,mainDefault),diff(mainDefault,mainLook)],[[],[],[],[]],v+' '+look+': the same discs drawn');
   for(const [k,b] of branchLook){
    const m=mainLook.get(k),base=branchDefault.get(k),label=v+' '+look+' '+b.brand+' '+b.name+' ('+b.kind+(b.mine?', own':'')+')';
    const stampTier=b.lod&&b.lod!=='low'&&b.lod!=='tiny';
    if(b.stamp&&!b.mine&&b.key&&b.key.includes('|stamp:')){
     assert.ok(b.key.endsWith('|style:'+look),label+': catalog stamp drawn in the setting');
     if(b.hash!==null&&base.hash!==null)assert.notEqual(b.hash,base.hash,label+': and its pixels change');
     styled++;
    }else{
     // Own (main's behaviour), photo, no-stamp and tiny discs: exactly main's image under the same setting.
     assert.equal(b.key,m.key,label+': same cache key as main');
     if(b.hash!==null&&m.hash!==null){assert.equal(b.hash,m.hash,label+': byte-identical to main');compared++;}
    }
    if(b.stamp&&!stampTier&&b.key)assert.ok(!b.key.includes('|stamp:'),label+': no stamp below the stamp tiers');
   }
  }
 }
 assert.ok(styled>=4,'catalog stamps were drawn in a foil ('+styled+')');
 console.log('ok - pixels: '+compared+' controls byte-identical to main, '+styled+' catalog stamps foiled');

 // --- Cache invalidation (branch): ink, finish, pack and theme each re-key exactly the discs whose pixels change.
 phase='branch';
 {
  const {context,page,errors:e}=await open({signedIn:false,stamp:{ink:'silver',finish:'foil'}});
  await view(page,'Buzzz',3.2);
  const step=async(label,act)=>{
   const before=await drawn(page),renders=await page.evaluate(()=>atlasArt.stats.renders);
   await page.evaluate(act);await settle(page);
   const after=await drawn(page),done=await page.evaluate(()=>atlasArt.stats.renders);
   return {label,before:byId(before),after:byId(after),renders:done-renders};
  };
  const checks=[
   await step('ink',()=>DisplayPalette.setStamp({ink:'gold'})),
   await step('finish',()=>DisplayPalette.setStamp({finish:'rainbow'})),
   await step('pack',()=>DisplayPalette.applyPack('harbor')),
   await step('theme',()=>window.dispatchEvent(new CustomEvent('atlas-theme-change',{detail:'black'})))
  ];
  const style=await page.evaluate(()=>'|style:'+DisplayPalette.stampStyle().inkId+'/'+DisplayPalette.stampStyle().finish.id);
  for(const c of checks){
   let stampedChanged=0,otherKept=0;
   for(const [k,b] of c.after){
    const a=c.before.get(k);if(!a)continue;
    const stampKey=b.key?.includes('|stamp:');
    if(c.label==='ink'||c.label==='finish'){
     if(stampKey){assert.notEqual(b.key,a.key,c.label+' '+b.name+': a stamped disc is drawn again');stampedChanged++;}
     else if(b.key&&a.key){assert.equal(b.key,a.key,c.label+' '+b.name+': an unstamped disc keeps its image');otherKept++;}
    }else if(b.key&&a.key){
     // A pack or theme recolours the class plate: the key carries it (as on main), and a stamped disc keeps the style.
     if(a.key!==b.key)stampedChanged++;
     if(stampKey)assert.ok(b.key.includes('|style:'),c.label+' '+b.name+': still in the setting after the change');
    }
    // No stale foil: never the previous step's style after an ink or finish change.
    if(stampKey&&(c.label==='ink'||c.label==='finish'))assert.ok(!b.key.endsWith(a.key.slice(a.key.lastIndexOf('|style:'))),c.label+' '+b.name+': no stale foil');
   }
   const stampedOnScreen=[...c.after.values()].filter(r=>r.key?.includes('|stamp:')).length;
   if(c.label==='ink'||c.label==='finish'){
    assert.ok(stampedChanged>0,c.label+': a stamped disc was in view');
    // Only the stamped discs on screen are drawn again (each at most twice: its loading stand-in, then the final image).
    assert.ok(c.renders<=2*stampedOnScreen+2,c.label+': '+c.renders+' renders for '+stampedOnScreen+' stamped discs on screen, not the whole atlas');
   }
   console.log('  '+c.label+': '+c.renders+' renders, '+stampedChanged+' re-keyed, '+otherKept+' kept, '+stampedOnScreen+' stamped on screen');
  }
  assert.ok([...checks.at(-1).after.values()].some(r=>r.key?.endsWith(style)),'after every change the stamps wear '+style);
  errors.push(...e);await context.close();
 }
 console.log('ok - cache invalidation on ink, finish, pack and theme');

 // --- Signed out: settings from the browser alone foil the catalog, on the map and in the sidebar viewer.
 {
  const {context,page,errors:e}=await open({signedIn:false,stamp:{ink:'silver',finish:'shatter'}});
  assert.deepEqual(await page.evaluate(()=>DisplayPalette.get().stamp),{ink:'silver',finish:'shatter'});
  assert.equal(await page.evaluate(()=>window.AtlasAccount?.current?.user||null),null,'signed out');
  await view(page,'Zone',9);
  const marker=(await drawn(page)).find(r=>r.name==='Zone'&&r.kind==='marker');
  assert.ok(marker?.key?.endsWith('|style:silver/shatter'),'the signed-out Zone marker is foiled: '+marker?.key);
  const viewer=async name=>{
   await page.evaluate(name=>select(discs.find(d=>d.brand==='Discraft'&&d.name===name)),name);
   await page.waitForFunction(name=>Disc3D.viewer?.state.props?.mold===name||Disc3D.viewer?.state.props?.record===name,name,{timeout:20000}).catch(()=>{});
   await page.waitForFunction(()=>document.querySelector('#detail .disc3d-stage')?.dataset.state==='ready',null,{timeout:20000});
   await page.waitForFunction(()=>{const m=Disc3D.viewer.debug.stamp.material.map;return !m||m.userData.stampAsset||m.userData.stampFailed||true;});
   await page.waitForTimeout(800);
   return page.evaluate(()=>{
    const m=Disc3D.viewer.debug.stamp.material,map=m.map,img=map?.image,g=img?.getContext?.('2d');
    let ink=null;
    if(g){const d=g.getImageData(0,0,img.width,img.height).data;for(let i=3;i<d.length;i+=4)if(d[i]===255){ink='#'+[d[i-3],d[i-2],d[i-1]].map(v=>v.toString(16).padStart(2,'0')).join('');break;}}
    return {type:m.type,finish:m.userData.stampFinish||'flat',asset:map?.userData.stampAsset||null,ink,png:img?.toDataURL?.()||null};
   });
  };
  const zone=await viewer('Zone');
  assert.equal(zone.type,'MeshPhysicalMaterial','the sidebar Zone wears a physical foil layer');
  assert.equal(zone.finish,'shatter');assert.equal(zone.asset,mold('Zone').stampAsset,'on its official stock art');
  assert.equal(zone.ink,'#c9ced5','in Silver ink');
  await page.locator('#detail').screenshot({path:captures+'/sidebar-zone-silver-shatter-desktop.png'});
  const nuke=await viewer('Nuke');
  assert.equal(nuke.type,'MeshStandardMaterial','a disc with no stamp asset keeps the flat layer');assert.equal(nuke.asset,null);
  result.nukePng=nuke.png;
  errors.push(...e);await context.close();
  // Nuke's generated viewer stamp is byte-identical to main's under the same setting.
  phase='main';
  const m=await open({signedIn:false,stamp:{ink:'silver',finish:'shatter'}});
  await m.page.evaluate(()=>select(discs.find(d=>d.brand==='Discraft'&&d.name==='Nuke')));
  await m.page.waitForFunction(()=>document.querySelector('#detail .disc3d-stage')?.dataset.state==='ready',null,{timeout:20000});await m.page.waitForTimeout(800);
  const mainNuke=await m.page.evaluate(()=>Disc3D.viewer.debug.stamp.material.map.image.toDataURL());
  assert.equal(result.nukePng,mainNuke,'Nuke generated viewer art unchanged');
  errors.push(...m.errors);await m.context.close();phase='branch';
 }
 console.log('ok - signed-out catalog foil on the map and in the sidebar viewer; Nuke unchanged');
 }
 const looks=[null,{ink:'silver',finish:'foil'},{ink:'silver',finish:'shatter'}];

 // --- Captures: the same view three ways on Black, desktop and phone, with an owned, a photo and a no-stamp disc.
 for(const device of [{name:'desktop',viewport:{width:1440,height:900}},{name:'phone',viewport:{width:390,height:844},mobile:true}]){
  for(const look of looks){
   const name=look?look.ink+'-'+look.finish:'defaults';
   const {context,page,errors:e}=await open({signedIn:true,stamp:look,theme:'black',viewport:device.viewport,mobile:device.mobile});
   // The phone frames Buzzz and Comet; on a phone the personalized map does not draw the owned Buzzz there (main does
   // the same, docs/catalog-stamp-foil.md), so its owned disc is the plain Wombat3.
   if(device.mobile)await view(page,['Buzzz','Comet'],6);else await view(page,'Buzzz',2.4);
   const list=await drawn(page);
   const has={own:list.some(r=>r.mine&&r.id!==photoMold.id),photo:list.some(r=>r.id===photoMold.id),noStamp:list.some(r=>!r.stamp&&!r.mine),catalog:list.some(r=>r.stamp&&!r.mine&&r.key?.includes('|stamp:'))};
   assert.deepEqual(has,{own:true,photo:true,noStamp:true,catalog:true},device.name+' '+name+': the frame shows an owned, a photo, a no-stamp and a catalog stamped disc '+JSON.stringify(list.filter(r=>r.mine||r.stamp).map(r=>[r.name,r.kind,r.mine,r.stamp,Math.round(r.x),Math.round(r.y),r.members]))+' '+await page.evaluate(()=>JSON.stringify([activeLens(),mapViewport.width,mapViewport.height,zoom,mapClusters.filter(g=>g.members.some(m=>m.name==='Buzzz')).map(g=>[g.key,g.lead.name,g.x,g.y,g.hidden,markerNodes.get(g.key)?.isConnected,markerNodes.get(g.key)?.position.className]),mapGaps.filter(g=>g.d?.name==='Buzzz').map(g=>[g.x,g.y,g.on,g.art,g.drawn])])));
   await page.locator('#map').screenshot({path:captures+'/map-'+device.name+'-'+name+'.png'});
   if(look?.finish==='shatter'){
    await page.evaluate(()=>select(discs.find(d=>d.brand==='Discraft'&&d.name==='Zone')));
    await page.waitForFunction(()=>document.querySelector('#detail .disc3d-stage')?.dataset.state==='ready',null,{timeout:20000});await page.waitForTimeout(1200);
    await page.locator('#detail').screenshot({path:captures+'/sidebar-'+device.name+'-zone-'+name+'.png'});
   }
   errors.push(...e);await context.close();
  }
 }
 console.log('ok - captures in '+captures);
 assert.deepEqual(errors,[],'no page errors');
 console.log('PASS: catalog stamp ink + foil on the map and in the sidebar, defaults and controls byte-identical to '+BASE);
}finally{await browser.close();await new Promise(r=>server.close(r));}
