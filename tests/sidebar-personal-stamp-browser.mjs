// The details sidebar's 3D model wears the same personal photo stamp as the player's own marker on the personalized
// atlas (atlas-map.js photoDisc, atlas-art.mjs asLook): personal stamp > stock stamp > generic stamp, and the caption
// says which. Only the owner's own disc on their personalized map; the Standard map, a disc without a photo stamp, a
// photo kept in its Photo look and a signed-out visitor keep today's sidebar exactly. Runs on the local signed-in
// harness with a drawn synthetic disc photo made at run time (never a player's photo).
//   node tests/sidebar-personal-stamp-browser.mjs            (SIDEBAR_SHOTS=<label> saves Top and 3/4 screenshots)
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {startHarness} from './display-harness.mjs';

const DD3='b52c5cb1753a',DESTROYER='3d60892b6812';   // Premier DD3 (Discmania, PDGA dimensions, no stock asset); Destroyer
const GENERIC='3D illustration · built from the PDGA dimensions, to scale; not a scan of the mold, generic stamp';
const PERSONAL='3D illustration · built from the PDGA dimensions, to scale; not a scan of the mold, your own stamp, from your disc photo';
const DIR='work/sidebar-personal-stamp';fs.mkdirSync(DIR+'/shots',{recursive:true});
// A white disc filling the aligner's default framing of a 1600 x 2000 photo, with a colourful multi-ink stamp, drawn
// in the page and encoded as a JPEG there.
const drawPhoto=p=>p.evaluate(async()=>{
 const c=document.createElement('canvas');c.width=1600;c.height=2000;const g=c.getContext('2d'),x=800,y=1000;
 g.fillStyle='#3a3530';g.fillRect(0,0,1600,2000);
 g.fillStyle='#f1efe8';g.beginPath();g.arc(x,y,752,0,Math.PI*2);g.fill();
 g.strokeStyle='#d6336c';g.lineWidth=40;g.beginPath();g.arc(x,y,360,0,Math.PI*2);g.stroke();
 g.fillStyle='#1c7ed6';g.fillRect(x-300,y-60,600,120);
 g.fillStyle='#f59f00';g.beginPath();g.moveTo(x-200,y+120);g.lineTo(x+200,y+120);g.lineTo(x,y+320);g.closePath();g.fill();
 g.fillStyle='#2f9e44';g.fillRect(x-140,y-260,280,80);
 const blob=await new Promise(r=>c.toBlob(r,'image/jpeg',.92));return [...new Uint8Array(await blob.arrayBuffer())];
});

const h=await startHarness({port:Number(process.env.SIDEBAR_PORT||8879),state:DIR+'/d1-test'});
const {page,base,errors}=h;
const shots=process.env.SIDEBAR_SHOTS||'';
const items=()=>page.evaluate(async()=>(await (await fetch('/api/bag',{credentials:'same-origin'})).json()).discs);
// The sidebar viewer's state for one disc, once it has drawn (its stamp texture settled).
const sidebar=async(p,id)=>{
 await p.evaluate(id=>select(discs.find(d=>d.id===id)),id);
 await p.waitForFunction(id=>{const s=document.querySelector('#detail .disc3d-stage');return s?.dataset.state==='ready'&&s.dataset.disc===id&&Disc3D.viewer.state.props?.mold;},id,{timeout:30000});
 // A photo URL draws either its stamp asset (once loaded) or the photo itself.
 await p.waitForFunction(()=>{const v=Disc3D.viewer,m=v.debug.stamp.material.map;return !v.state.props.photoURL||!!v.debug.photo||!!m?.userData.stampAsset||!!m?.userData.stampFailed;},null,{timeout:30000});
 await p.waitForTimeout(400);
 return p.evaluate(()=>({asset:Disc3D.viewer.debug.stamp.material.map?.userData.stampAsset||null,photo:!!Disc3D.viewer.debug.photo,caption:document.querySelector('#detail [data-disc3d] .illustration-caption').textContent,photoURL:Disc3D.viewer.state.props.photoURL||null}));
};
const shoot=async(p,name)=>{
 if(!shots)return;
 for(const view of ['top','angle']){
  await p.evaluate(v=>{Disc3D.viewer.setSpin?.(false,{instant:true});Disc3D.viewer.setView(v,{instant:true});},view);await p.waitForTimeout(700);
  await p.locator('#detail [data-disc3d]').screenshot({path:`${DIR}/shots/${shots}-${name}-${view==='angle'?'3q':'top'}.png`});
 }
};
try{
 await h.signIn();
 await h.seedBag([{mold_id:DD3,plastic:'S-Line',wear:9,weight_g:173,color:'#f1efe8'},{mold_id:DESTROYER,plastic:'Star',wear:8,weight_g:172,color:'#70b7cd'}]);
 await page.goto(base+'/?bag=1');await page.waitForFunction(()=>document.querySelectorAll('[data-bag-edit]').length>=2);
 const copy=(await items()).find(i=>i.mold_id===DD3);

 // The DD3's photo, saved in its game-asset look (Full color, a new photo's default).
 await page.locator(`[data-bag-edit="${copy.id}"]`).evaluate(n=>n.click());await page.waitForSelector('#addDiscDialog[open]');
 await page.setInputFiles('#addDiscDialog .bag-photo-file',{name:'dd3.jpg',mimeType:'image/jpeg',buffer:Buffer.from(await drawPhoto(page))});
 await page.waitForSelector('dialog.photo-aligner[open]');await page.locator('dialog.photo-aligner[open] [data-aligner-confirm]').click();
 await page.waitForFunction(()=>!document.querySelector('dialog.photo-aligner[open]'),null,{timeout:90000});
 await page.waitForFunction(()=>/asset made/i.test(document.querySelector('#addDiscDialog .bag-photo-status')?.textContent||''),null,{timeout:120000});
 await page.locator('#saveDisc').click();await page.waitForFunction(()=>!document.querySelector('#addDiscDialog[open]'),null,{timeout:60000});
 const saved=(await items()).find(i=>i.id===copy.id),url='/api/bag/discs/'+encodeURIComponent(copy.id)+'/photo?v='+encodeURIComponent(saved.texture_key);
 const look=await page.evaluate(([id,key])=>import('/disc3d/photo-stamps.mjs').then(m=>m.photoLook(id,key)),[copy.id,saved.texture_key]);
 assert.equal(look.look,'color','the photo wears its game asset');

 // The personalized atlas (My discs first, the signed-in default).
 await page.goto(base+'/');await page.waitForFunction(()=>typeof discs!=='undefined'&&discs.length>0&&window.BagApp?.mapPhotos?.().size>0,null,{timeout:30000});
 assert.equal(await page.evaluate(id=>BagApp.mapPhotos().get(id),DD3),url,'the marker reads the copy’s photo');
 // The marker: drawn from the photo stamp, not the photo.
 const marker=await page.evaluate(async([url,id])=>{
  const art=await (await import('/disc3d/atlas-art.mjs')).getAtlasArt(),d=discs.find(d=>d.id===id);
  for(let i=0;i<80;i++){const e=art.render({...d,photoURL:url},'#f1efe8',320,undefined,'full',true);if(e&&!e.pending)break;await new Promise(r=>setTimeout(r,100));}
  return [...art.debug.images.keys()].filter(k=>k.startsWith(id+'|')).map(k=>/\|stamp:(photo-stamp\/[^|]+)/.exec(k)?.[1]).filter(Boolean);
 },[url,DD3]);
 assert.ok(marker.length,'the marker wears a photo stamp');

 // The sidebar wears the marker's own stamp, and says so.
 const mine=await sidebar(page,DD3);
 await shoot(page,'mine');
 assert.equal(mine.photo,false,'no photo projected: the stamp');
 assert.ok(marker.includes(mine.asset),`the sidebar's stamp is the marker's: ${mine.asset} vs ${marker.join(' ')}`);
 assert.equal(mine.caption,PERSONAL);
 // The pop-out takes the same props and caption.
 await page.evaluate(()=>Disc3D.open());await page.waitForFunction(()=>Disc3D.popout?.debug.stamp.material.map?.userData.stampAsset);
 assert.equal(await page.evaluate(()=>Disc3D.popout.debug.stamp.material.map.userData.stampAsset),mine.asset,'the pop-out wears it too');
 assert.equal(await page.locator('.disc3d-dialog-caption').textContent(),PERSONAL);
 await page.evaluate(()=>Disc3D.close());await page.waitForFunction(()=>!Disc3D.popout);

 // A disc of theirs without a photo stamp: as before (no photo, its own catalog stamp path, no personal caption).
 const plain=await sidebar(page,DESTROYER);
 assert.equal(plain.photoURL,null);assert.equal(plain.photo,false);
 assert.doesNotMatch(plain.asset||'',/^photo-stamp\//);assert.doesNotMatch(plain.caption,/your/i);

 // The Standard map is the neutral presentation: the generic stamp, as before.
 await page.evaluate(()=>document.querySelector('#lensMenu [data-lens="default"]').click());await page.waitForTimeout(500);
 const neutral=await sidebar(page,DD3);
 assert.deepEqual(neutral,{asset:null,photo:false,caption:GENERIC,photoURL:null});

 // Back on My discs, the photo kept in its Photo look: the sidebar is today's (no photo stamp to wear).
 await page.evaluate(()=>document.querySelector('#lensMenu [data-lens="mine"]').click());await page.waitForTimeout(500);
 assert.equal((await sidebar(page,DD3)).caption,PERSONAL);
 await page.evaluate(([id,key])=>import('/disc3d/photo-stamps.mjs').then(m=>m.setPhotoLook(id,key,'photo')),[copy.id,saved.texture_key]);
 await page.waitForFunction(()=>!Disc3D.viewer.state.props.photoURL,null,{timeout:15000});
 const photoLook=await sidebar(page,DD3);
 assert.deepEqual(photoLook,{asset:null,photo:false,caption:GENERIC,photoURL:null});
 await page.evaluate(([id,key])=>import('/disc3d/photo-stamps.mjs').then(m=>m.setPhotoLook(id,key,'color')),[copy.id,saved.texture_key]);
 await page.waitForFunction(()=>/^photo-stamp\//.test(Disc3D.viewer.debug.stamp.material.map?.userData.stampAsset||''),null,{timeout:30000});
 assert.equal(await page.locator('#detail [data-disc3d] .illustration-caption').textContent(),PERSONAL,'the caption follows the look');

 // Signed out (another browser): the generic stamp, as before.
 const visitor=await h.device();
 try{
  await visitor.page.goto(base+'/');await visitor.page.waitForFunction(()=>typeof discs!=='undefined'&&discs.length>0&&window.AtlasAccount?.current);
  assert.equal(await visitor.page.evaluate(()=>!!window.AtlasAccount.current.user),false);
  const out=await sidebar(visitor.page,DD3);
  assert.deepEqual(out,{asset:null,photo:false,caption:GENERIC,photoURL:null});
  await shoot(visitor.page,'signed-out');
  assert.deepEqual(visitor.errors,[]);
 }finally{await visitor.close();}

 assert.deepEqual(errors,[]);
 console.log('sidebar personal stamp: pass');
}finally{await h.stop();}
