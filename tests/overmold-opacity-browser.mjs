// Overmold dual opacity (docs/overmold-dual-opacity.md), end to end on the local signed-in harness: an overmold copy's sheet
// shows Flight plate opacity and Rim opacity, a one-piece copy keeps its single slider; a copy saved with one value opens with
// both sliders at it and draws both parts at it; each part reaches the list and gallery thumbnails, the detail panel, the
// pop-out, Gallery Big and the bag at its own opacity, and a part at 100 hides the page behind it while a clear one shows it.
// Shots go to the ignored work/overmold-opacity/evidence/.
//   node tests/overmold-opacity-browser.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {openCopyAction,openGalleryCopy} from './photo-flow.mjs';
import {startHarness} from './display-harness.mjs';

const OUT='work/overmold-opacity/evidence';fs.mkdirSync(OUT,{recursive:true});
const check=label=>console.log('ok -',label);
const h=await startHarness({port:Number(process.env.OVERMOLD_OPACITY_PORT||8876),state:'work/overmold-opacity/d1'});
const {page,base,errors}=h;
page.on('console',m=>{if(/shader error|program not valid|WebGLProgram/i.test(m.text()))errors.push(m.text().slice(0,400));});
const wait=ms=>page.waitForTimeout(ms);
// Axiom Envy: an overmold putter (disc3d/overmold.mjs). Discraft Buzzz: one piece.
const ENVY='761c90d342f5',BUZZZ='7446eb39abe5',PLATE='#9fd8f0',RIM='#e0503c';
const envy=(notes,extra={})=>({mold_id:ENVY,plastic:'Electron',wear:9,weight_g:174,color:PLATE,rim_color:RIM,notes,...extra});
try{
 await h.signIn();
 await h.seedBag([
  envy('legacy',{finish:'clear',finish_opacity:60}),                 // saved before the rim had its own slider
  envy('plate-clear',{finish:'clear',finish_opacity:10,rim_opacity:100}),
  envy('rim-clear',{finish:'clear',finish_opacity:100,rim_opacity:10}),
  envy('opaque'),
  {mold_id:BUZZZ,plastic:'Z',wear:9,weight_g:175,color:'#0984a8',finish:'clear',finish_opacity:60,notes:'one-piece'}
 ]);
 const discs=async()=>page.evaluate(async()=>(await (await fetch('/api/bag',{credentials:'same-origin'})).json()).discs);
 const byNote=async note=>(await discs()).find(d=>d.notes===note);
 const id={};for(const d of await discs())id[d.notes]=d.id;
 assert.deepEqual([(await byNote('legacy')).finish_opacity,(await byNote('legacy')).rim_opacity],[60,null]);
 const openBag=async()=>{await page.goto(base+'/?bag=1');await page.waitForFunction(()=>document.querySelectorAll('[data-bag-edit]').length>=5);};

 // 1. The sheet.
 const edit=async d=>{await openCopyAction(page,d,'edit');await page.waitForSelector('#addDiscDialog[open]');};
 const close=async()=>{await page.keyboard.press('Escape');await page.waitForSelector('#addDiscDialog:not([open])');};
 const save=async()=>{await page.locator('#saveDisc').click();await page.waitForSelector('#addDiscDialog:not([open])');};
 const slide=(selector,value)=>page.locator(selector).evaluate((n,v)=>{n.value=v;n.dispatchEvent(new Event('input',{bubbles:true}));},String(value));
 const sliders=()=>page.evaluate(()=>[document.querySelector('#bagOpacity').value,document.querySelector('#bagRimOpacity').value]);
 const rimPart=page.locator('#bagRimOpacityPart');
 await openBag();
 await edit(id['one-piece']);
 assert.equal(await rimPart.isVisible(),false,'a one-piece mold keeps the single slider');
 assert.equal(await page.locator('#bagOpacityLabel').innerText(),'How clear');
 assert.equal(await page.locator('#bagOpacity').inputValue(),'60');
 await close();
 await edit(id.legacy);
 assert.equal(await rimPart.isVisible(),true,'an overmold shows the rim slider');
 assert.equal(await page.locator('#bagOpacityLabel').innerText(),'Flight plate opacity');
 assert.equal(await page.locator('#bagRimOpacityLabel').innerText(),'Rim opacity');
 assert.deepEqual(await sliders(),['60','60'],'a copy saved with one value opens with both sliders at it');
 assert.deepEqual(await page.evaluate(()=>['#bagOpacityValue','#bagRimOpacityValue'].map(q=>document.querySelector(q).textContent)),['Frosted','Frosted']);
 await page.locator('#bagOpacityField').scrollIntoViewIfNeeded();await page.locator('#addDiscDialog').screenshot({path:OUT+'/sheet-overmold.png'});
 // Saving it untouched keeps following the plate.
 await save();assert.deepEqual([(await byNote('legacy')).finish_opacity,(await byNote('legacy')).rim_opacity],[60,null]);
 // The rim on its own: a clear plate under an opaque rim.
 await edit(id.legacy);await slide('#bagRimOpacity',100);
 assert.equal(await page.locator('#bagRimOpacityValue').innerText(),'Opaque');
 await page.locator('#bagOpacityField').scrollIntoViewIfNeeded();
 await page.locator('#bagOpacityPreview [data-disc-thumbnail].has-3d').waitFor({timeout:20000});
 assert.deepEqual(await page.locator('#bagOpacityPreview [data-disc-thumbnail]').evaluate(n=>[n.dataset.finish,n.dataset.opacity,n.dataset.rimOpacity]),['clear','60','100'],'the preview draws both');
 await save();assert.deepEqual([(await byNote('legacy')).finish_opacity,(await byNote('legacy')).rim_opacity],[60,100]);
 await openBag();await edit(id.legacy);assert.deepEqual(await sliders(),['60','100'],'both survive a reload');
 // Back to the plate's value: null again.
 await slide('#bagRimOpacity',60);await save();assert.equal((await byNote('legacy')).rim_opacity,null);
 // Opaque clears both; Clear again starts both at today's look.
 await edit(id.legacy);await page.locator('#bagFinishField label',{hasText:'Opaque'}).click();
 assert.equal(await rimPart.isVisible(),false,'Opaque hides both');
 await page.locator('#bagFinishField label',{hasText:'Clear'}).click();assert.deepEqual(await sliders(),['60','60'],'Clear in one sitting finds the saved values');
 await close();
 await edit(id['plate-clear']);assert.deepEqual(await sliders(),['10','100']);await close();
 await edit(id['rim-clear']);assert.deepEqual(await sliders(),['100','10']);await close();
 check('the sheet: Flight plate and Rim opacity on an overmold, one slider on a one-piece mold, saved values load into both');

 // 2. The list's thumbnails carry each part, and draw it.
 await openBag();
 const mark=d=>page.locator(`[data-disc-id="${d}"] [data-disc-thumbnail]`).evaluate(n=>[n.dataset.finish||null,n.dataset.opacity??null,n.dataset.rimOpacity??null]);
 assert.deepEqual(await mark(id.legacy),['clear','60',null],'one value: no rim mark, the rim follows');
 assert.deepEqual(await mark(id['plate-clear']),['clear','10','100']);
 assert.deepEqual(await mark(id['rim-clear']),['clear','100','10'],'an opaque plate under a clear rim is still clear');
 assert.deepEqual(await mark(id.opaque),[null,null,null]);
 assert.deepEqual(await mark(id['one-piece']),['clear','60',null]);
 // Each thumbnail's rim, near the edge: a clear rim is not the opaque rim.
 const rimPx=async d=>{const n=page.locator(`[data-disc-id="${d}"] [data-disc-thumbnail]`);await n.scrollIntoViewIfNeeded();await page.locator(`[data-disc-id="${d}"] [data-disc-thumbnail].has-3d`).waitFor({timeout:20000});await wait(400);
  return page.locator(`[data-disc-id="${d}"] [data-disc-thumbnail].has-3d canvas`).evaluate(c=>{const g=c.getContext('2d'),w=c.width;let edge=w-1;const row=g.getImageData(0,w>>1,w,1).data;while(edge>0&&row[4*edge+3]<250)edge--;const x=Math.round(w/2+(edge-w/2)*.93);return [...g.getImageData(x,w>>1,1,1).data].slice(0,3);});};
 const diff=(a,b)=>Math.max(...a.map((v,i)=>Math.abs(v-b[i])));
 const opaqueRim=await rimPx(id.opaque),plateClearRim=await rimPx(id['plate-clear']),rimClearRim=await rimPx(id['rim-clear']);
 assert.ok(diff(plateClearRim,opaqueRim)<=6,`an opaque rim draws as the opaque disc's (${plateClearRim} against ${opaqueRim})`);
 assert.ok(diff(rimClearRim,opaqueRim)>=20,`a clear rim draws clear (${rimClearRim} against ${opaqueRim})`);
 check(`thumbnails: each part's value on the row; rim px opaque ${opaqueRim}, opaque-rim copy ${plateClearRim}, clear-rim copy ${rimClearRim}`);

 // 3. The detail panel's viewer: which parts draw clear, and the page through each, Paper against Midnight.
 const theme=async scheme=>{await page.emulateMedia({colorScheme:scheme});await page.waitForFunction(t=>document.documentElement.dataset.theme===t,scheme==='dark'?'midnight':'light');await wait(700);};
 const inspect=async d=>{
  await openBag();await openCopyAction(page,d,'details');
  await page.waitForFunction(()=>document.querySelector('#detail .disc3d-stage')?.dataset.state==='ready');await wait(1500);
  await page.locator('#detail [data-disc3d] button',{hasText:/^Top$/}).click();await wait(900);
 };
 // [plate, rim] for one viewer: whether each part's clear passes draw, and whether the body still draws it opaque.
 const wiring=v=>page.evaluate(which=>{
  const viewer=which==='popout'?window.Disc3D.popout:window.Disc3D.viewer,{scene,body}=viewer.debug,filter=scene.getObjectByName('clear-front-filter');
  const passes=filter?.visible?[filter.material].flat().map(m=>m.visible):[false,false],solid=[body.material].flat().map(m=>m.visible);
  return {passes,solid,parts:viewer.state.parts};
 },v);
 // The page through the plate (inside the seam) and the rim (outside it), at their widest along the middle row.
 const samples=()=>page.evaluate(()=>{
  const v=window.Disc3D.viewer,{renderer,scene,camera}=v.debug,gl=renderer.getContext(),w=gl.drawingBufferWidth,hgt=gl.drawingBufferHeight;
  renderer.render(scene,camera);
  const row=new Uint8Array(w*4);gl.readPixels(0,hgt>>1,w,1,gl.RGBA,gl.UNSIGNED_BYTE,row);
  let left=-1,right=-1;for(let x=0;x<w;x++)if(row[4*x+3]>250){if(left<0)left=x;right=x;}
  const centre=(left+right)/2,radius=(right-left)/2,seam=v.state.seamRadius/v.state.radius;
  const at=f=>{const x=Math.round(centre+radius*f);return [...row.slice(4*x,4*x+3)];};
  const band=(from,to)=>Array.from({length:9},(_,i)=>at(from+(to-from)*i/8));
  return {seam,plate:band(seam*.45,seam*.85),rim:band(seam+(1-seam)*.55,seam+(1-seam)*.9)};
 });
 const through=(a,b)=>Math.max(...a.map((p,i)=>diff(p,b[i])));
 const viewerCase=async name=>{
  await theme('light');await inspect(id[name]);const wired=await wiring('panel'),light=await samples();
  await page.locator('#detail .disc3d-viewport canvas').first().screenshot({path:`${OUT}/viewer-${name}-light.png`});
  await theme('dark');await wait(500);const dark=await samples();
  await page.locator('#detail .disc3d-viewport canvas').first().screenshot({path:`${OUT}/viewer-${name}-dark.png`});
  await theme('light');
  return {...wired,plate:through(light.plate,dark.plate),rim:through(light.rim,dark.rim)};
 };
 const legacy=await viewerCase('legacy'),plateClear=await viewerCase('plate-clear'),rimClear=await viewerCase('rim-clear'),opaque=await viewerCase('opaque');
 console.log('# page through [plate, rim]:',JSON.stringify({legacy:[legacy.plate,legacy.rim],plateClear:[plateClear.plate,plateClear.rim],rimClear:[rimClear.plate,rimClear.rim],opaque:[opaque.plate,opaque.rim]}));
 assert.deepEqual([legacy.parts.plate,legacy.parts.rim],[true,true],'one saved value: both parts clear at it');
 assert.deepEqual(legacy.passes,[true,true]);assert.deepEqual(legacy.solid,[false,false]);
 assert.deepEqual(plateClear.passes,[true,false],'a clear plate, an opaque rim');assert.deepEqual(plateClear.solid,[false,true]);
 assert.deepEqual(rimClear.passes,[false,true],'an opaque plate, a clear rim');assert.deepEqual(rimClear.solid,[true,false]);
 assert.deepEqual(opaque.solid,[true,true]);assert.equal(opaque.parts.plate||opaque.parts.rim,false);
 assert.ok(opaque.plate<=3&&opaque.rim<=3,`the opaque disc hides the page (${opaque.plate}, ${opaque.rim})`);
 assert.ok(plateClear.plate>=30&&plateClear.rim<=3,`clear plate shows the page (${plateClear.plate}), its opaque rim does not (${plateClear.rim})`);
 assert.ok(rimClear.rim>=30&&rimClear.plate<=3,`clear rim shows the page (${rimClear.rim}), its opaque plate does not (${rimClear.plate})`);
 assert.ok(legacy.plate>=10&&legacy.rim>=10,`one value: the page shows through both (${legacy.plate}, ${legacy.rim})`);
 check(`detail panel: page through plate/rim: legacy ${legacy.plate}/${legacy.rim}, clear plate ${plateClear.plate}/${plateClear.rim}, clear rim ${rimClear.plate}/${rimClear.rim}, opaque ${opaque.plate}/${opaque.rim}`);
 // The pop-out takes the same parts.
 await inspect(id['rim-clear']);
 await page.locator('#detail [data-disc3d-expand]').click();await page.waitForSelector('dialog.disc3d-dialog[open]');await wait(1500);
 const pop=await wiring('popout');assert.deepEqual(pop.passes,[false,true]);assert.deepEqual(pop.solid,[true,false]);
 await page.locator('dialog.disc3d-dialog[open] .disc3d-viewport').screenshot({path:OUT+'/popout-rim-clear.png'});
 await page.keyboard.press('Escape');await wait(600);
 check('pop-out: an opaque plate under a clear rim');

 // 4. The bag: each copy's parts in its pocket.
 await openBag();await page.waitForFunction(()=>document.querySelector('#bagScene')?.dataset.phase==='open');await wait(1500);
 const state=await page.evaluate(()=>document.querySelector('[data-bag-canvas]').bagViewer.getBagLayoutState().filter(d=>!d.empty).map(({id,clear,clearParts})=>({id,clear,clearParts})));
 const partsOf=d=>state.find(s=>s.id===d).clearParts;
 assert.deepEqual(partsOf(id.legacy),[true,true]);assert.deepEqual(partsOf(id['plate-clear']),[true,false]);
 assert.deepEqual(partsOf(id['rim-clear']),[false,true]);assert.equal(partsOf(id.opaque),null);
 assert.deepEqual(partsOf(id['one-piece']),[true]);
 check('the bag: each copy\'s parts in its pocket');

 // 5. Gallery: the grid's cards carry each part; Big draws them.
 await openGalleryCopy(page,id['rim-clear']);
 await page.locator('#allDiscsGallery[data-appearance="ready"]').waitFor({timeout:30000});
 assert.equal(await page.locator('#allDiscsGallery [data-album-stage]').getAttribute('data-disc-id'),id['rim-clear']);
 const big=await page.evaluate(()=>{const v=window.BagApp.scenes.album,{scene,body}=v.debug,filter=scene.getObjectByName('clear-front-filter');
  return {parts:[v.state.parts.plate,v.state.parts.rim],passes:filter?.visible?[filter.material].flat().map(m=>m.visible):null,solid:[body.material].flat().map(m=>m.visible)};});
 assert.deepEqual(big,{parts:[false,true],passes:[false,true],solid:[true,false]},'Big: an opaque plate under a clear rim');
 await page.locator('#allDiscsGallery [data-album-stage]').screenshot({path:OUT+'/gallery-big-rim-clear.png'});
 await page.locator('[data-gallery-view="grid"]').click();
 const card=d=>page.locator(`[data-gallery-disc="${d}"] [data-disc-thumbnail]`).evaluate(n=>[n.dataset.finish||null,n.dataset.opacity??null,n.dataset.rimOpacity??null]);
 assert.deepEqual(await card(id['rim-clear']),['clear','100','10']);assert.deepEqual(await card(id['plate-clear']),['clear','10','100']);
 assert.deepEqual(await card(id.legacy),['clear','60',null]);
 await page.locator('#allDiscsGallery [data-gallery-cards]').screenshot({path:OUT+'/gallery-grid.png'});
 check('gallery: grid cards carry each part; Big draws an opaque plate under a clear rim');

 assert.deepEqual(errors,[],'no page or shader errors');
 console.log('PASS overmold-opacity-browser');
}catch(error){if(errors.length)console.error('page errors:',errors);throw error;}finally{await h.stop();}
