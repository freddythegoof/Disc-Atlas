// FuZed construction (docs/fuzed-construction.md), in a real browser, on the shared 3D viewer (the detail panel, its pop-out,
// the sidebar and the Gallery's Big view all use it): a Raptor drawn as a clear Jawbreaker Z FuZed copy.
// - The rim plastic is where fuzed.mjs sawMask says it is, read back from the Top view, and nowhere else: the plate inside
//   the saw ring and the blades cut into it draw exactly as the same clear disc without FuZed (no tint from the rim).
// - The saw closes on itself: turned by one tooth, the disc draws the same picture (no seam where the angle wraps).
// - It survives spin, tilt and a theme change; it draws opaque on an opaque copy; inclusions (Jawbreaker's torn splatter) colour
//   15-25% of the visible base plastic, weighted to the outer band, are hidden by the rim plastic, and differ copy to copy
//   only by seed.
// - Controls: a plain clear Raptor drawn after the FuZed one is pixel-identical to one drawn before it.
// - Writes the Phase 0 reproduction (today's nearest category, a plain clear Z Raptor) and the FuZed result at Top, 3/4 and a
//   low angle to docs/fuzed-construction/ when FUZED_SHOTS=1, and prints frame times.
// Run: node tests/fuzed-construction-browser.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import {createRequire} from 'node:module';
import {sawMask,fuzedModel,parseFuzed,FUZED_SAW,FUZED_DEFAULT_RIM} from '../public/disc3d/fuzed.mjs';
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE||'playwright');

const PAGE=`<!doctype html><html lang="en"><head><meta charset="UTF-8"><title>fuzed</title>
<script type="importmap">{"imports":{"three":"/bag3d/vendor/three/three.module.min.js","three/addons/":"/bag3d/vendor/three/addons/"}}</script>
<link rel="stylesheet" href="/disc3d.css"><style>html,body{margin:0;background:#fff}#host,#host .disc3d-viewer,#host .disc3d-viewport{width:640px;height:480px}</style></head>
<body><div id="host"></div><script type="module">
import * as THREE from 'three';
import {createDiscViewer,VIEWS} from '/disc3d/viewer.mjs';
window.THREE=THREE;window.VIEWS=VIEWS;
const data=await (await fetch('/data.json')).json(),V=window.V=createDiscViewer({});V.attach(document.getElementById('host'));
const raptor=data.discs.find(x=>x.manufacturer==='Discraft'&&x.name==='Raptor');
window.show=extra=>V.update({specs:raptor.specs||null,model:raptor.model3d||null,flight:{speed:raptor.speed,turn:raptor.turn,fade:raptor.fade},mold:raptor.catalogName||raptor.name,manufacturer:raptor.manufacturer,record:raptor.name,color:'#b9bdb6',plastic:'premium',hand:'RHBH',...extra});
// Screen pixel (device px, from the top) of the disc's top surface at radius share r and angle a (its own frame).
const ray=new THREE.Raycaster();
window.screenAt=(r,a)=>{
 const {body,camera,discGroup}=V.debug,R=V.state.radius;body.updateWorldMatrix(true,false);camera.updateMatrixWorld();
 const local=new THREE.Vector3(r*R*Math.cos(a),50,r*R*Math.sin(a)),from=body.localToWorld(local.clone()),down=body.localToWorld(new THREE.Vector3(r*R*Math.cos(a),-50,r*R*Math.sin(a))).sub(from).normalize();
 ray.set(from,down);const hit=ray.intersectObject(body,false)[0];if(!hit)return null;
 const p=hit.point.clone().project(camera),gl=V.debug.renderer.getContext();
 return [Math.round((p.x+1)/2*gl.drawingBufferWidth),Math.round((1-p.y)/2*gl.drawingBufferHeight)];
};
window.frame=()=>{V.setSpin(false,{instant:true});V.debug.stamp.visible=false;if(V.debug.photo)V.debug.photo.visible=false;V.debug.renderNow();const gl=V.debug.renderer.getContext(),W=gl.drawingBufferWidth,H=gl.drawingBufferHeight,px=new Uint8Array(W*H*4);gl.readPixels(0,0,W,H,gl.RGBA,gl.UNSIGNED_BYTE,px);return {W,H,px};};
window.ready=true;</script></body></html>`;
const types={'.js':'application/javascript','.mjs':'application/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.webp':'image/webp'};
const server=http.createServer((req,res)=>{
 const url=new URL(req.url,'http://localhost');
 if(url.pathname==='/'){res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});res.end(PAGE);return;}
 const file='public'+decodeURIComponent(url.pathname);
 if(file.includes('..')){res.writeHead(400);res.end();return;}
 try{const data=fs.readFileSync(file);res.writeHead(200,{'Content-Type':types[path.extname(file)]||'application/octet-stream'});res.end(data);}
 catch{res.writeHead(404);res.end();}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const gpuArgs=process.env.BAG3D_CHROMIUM_ARGS?process.env.BAG3D_CHROMIUM_ARGS.split(' ').filter(Boolean):process.platform==='win32'?['--use-angle=swiftshader','--enable-unsafe-swiftshader']:['--enable-gpu'];
const browser=await chromium.launch({headless:true,executablePath:process.env.PLAYWRIGHT_EXECUTABLE_PATH,args:gpuArgs});
const errors=[],check=label=>console.log('ok -',label);
const SHOTS=process.env.FUZED_SHOTS==='1',SHOT_DIR='docs/fuzed-construction';
const JB=fuzedModel({id:'worlds-raptor',plastic:'Jawbreaker Z FuZed'}),PLAIN=fuzedModel({id:'worlds-raptor',plastic:'Z FuZed'});
const RIM=[1,3,5].map(k=>parseInt(FUZED_DEFAULT_RIM.slice(k,k+2),16));
try{
 const page=await browser.newPage({viewport:{width:640,height:480},deviceScaleFactor:1});
 page.on('pageerror',e=>errors.push(e.stack||e.message));
 page.on('console',m=>{if(m.type()==='error'||/shader error|program not valid/i.test(m.text()))errors.push(m.text());});
 await page.goto('http://127.0.0.1:'+server.address().port+'/');await page.waitForFunction(()=>window.ready,null,{timeout:30000});
 const render=async(props,view='top',pose=null)=>{
  await page.evaluate(([props,view,pose])=>{show(props);V.setTilt(0);V.debug.discGroup.rotation.y=0;V.setView(view,{instant:true});if(pose)V.applyPose(pose);},[props,view,pose]);
  await page.waitForTimeout(300);
  return page.evaluate(()=>{const f=frame();return {W:f.W,H:f.H,px:Array.from(f.px)};});
 };
 const at=(img,[x,y])=>{const k=((img.H-1-y)*img.W+x)*4;return [img.px[k],img.px[k+1],img.px[k+2]];};
 const dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2]);
 const shot=async name=>{if(!SHOTS)return;fs.mkdirSync(SHOT_DIR,{recursive:true});await page.evaluate(()=>{V.debug.stamp.visible=true;V.debug.renderNow();});await page.locator('canvas').screenshot({path:`${SHOT_DIR}/${name}.png`});};
 const LOW={view:null,theta:0,phi:78*Math.PI/180,zoom:1,tilt:0,flipped:false};

 // Phase 0: today's nearest category for this disc (a clear Z Raptor in the copy's smoky colour), at three angles.
 const control=await render({finish:'clear'},'top');await shot('before-top');
 await render({finish:'clear'},'angle');await shot('before-34');
 await render({finish:'clear'},null,LOW);await shot('before-low');
 await render({finish:'clear'},'bottom');await shot('before-bottom');

 // The rim plastic is where sawMask says, on the Top view (no inclusions here, so only the saw differs).
 const plain=await render({finish:'clear',fuzed:PLAIN},'top');
 const points=await page.evaluate(()=>{const out=[];for(let i=0;i<720;i++){const a=i/720*2*Math.PI;for(const r of [.6,.72,.78,.8,.84,.87,.9,.92,.94,.96,.975,.99])out.push([r,a,screenAt(r,a)]);}return out;});
 let agree=0,counted=0,plateSame=0,plateCount=0,bladePts=[];
 for(const [r,a,xy] of points){
  if(!xy)continue;
  // Skip points within a pixel or two of the boundary (r ± .006, a ± .004 rad).
  const m=sawMask(r,a),stable=[[.006,0],[-.006,0],[0,.004],[0,-.004]].every(([dr,da])=>sawMask(r+dr,a+da)===m);if(!stable)continue;
  const got=at(plain,xy),base=at(control,xy),yellow=dist(got,RIM)<dist(got,base)&&dist(got,base)>40;
  counted++;if(yellow===!!m)agree++;
  // The plate well inside the ring draws exactly as the plain clear disc. Nearer the ring, and through the blades, the clear
  // plastic shows the rim plastic's far side (its underside and inner wall) at a slant, as a real clear disc does; the
  // blades are checked on an opaque copy below.
  if(!m&&r<FUZED_SAW.inner-.03){plateCount++;if(dist(got,base)<=6)plateSame++;}
  if(!m&&r>FUZED_SAW.tip)bladePts.push([r,a,xy]);
 }
 assert.ok(counted>4000,`enough stable samples (${counted})`);
 assert.ok(agree/counted>.97,`the rim plastic matches sawMask at ${(100*agree/counted).toFixed(1)}% of ${counted} points`);
 assert.ok(plateSame/plateCount>.97,`the plate draws as the plain clear disc at ${(100*plateSame/plateCount).toFixed(1)}% of ${plateCount} points`);
 check(`Top view: rim plastic where sawMask says (${(100*agree/counted).toFixed(1)}%), clear plate unchanged from the plain clear disc (${(100*plateSame/plateCount).toFixed(1)}%)`);

 // No seam: turned by exactly one tooth the saw is the same picture. The lathe's facets shade a hair differently turned by
 // a non-whole number of segments, so the plain clear disc turned the same way is the baseline.
 const turnedDiff=async props=>{
  const a=await render(props,'top');
  const b=await page.evaluate(([teeth])=>{V.debug.discGroup.rotation.y=-2*Math.PI/teeth;const f=frame();return {W:f.W,H:f.H,px:Array.from(f.px)};},[FUZED_SAW.teeth]);
  let n=0;for(let i=0;i<a.px.length;i+=4)if(Math.abs(a.px[i]-b.px[i])+Math.abs(a.px[i+1]-b.px[i+1])+Math.abs(a.px[i+2]-b.px[i+2])>24)n++;return n;
 };
 const facets=await turnedDiff({finish:'clear'}),differ=await turnedDiff({finish:'clear',fuzed:PLAIN});
 assert.ok(differ-facets<plain.W*plain.H*.0005,`turned by one tooth the saw draws the same: ${differ} pixels differ (${facets} for the plain clear disc)`);
 check(`no seam: turned by one tooth, ${differ} pixels differ (${facets} for the plain clear disc turned the same)`);

 // Jawbreaker splatter: 15-25% of the see-through base plastic coloured, weighted toward the outer band (the clear blades
 // and just inside the rim plastic) with the flight plate sparse, and the rim plastic's solid band hides them (the same
 // there as the plain FuZed disc).
 const jb=await render({finish:'clear',fuzed:JB},'top');
 const zone=await page.evaluate(()=>{const out=[];for(let i=0;i<720;i++){const a=i/720*2*Math.PI;for(let k=0;k<64;k++){const r=.02+k*.0151;out.push([r,a,screenAt(r,a)]);}}return out;});
 const seen=[0,0],band=[0,0];
 for(const [r,a,xy] of zone){
  if(!xy)continue;const moved=dist(at(jb,xy),at(plain,xy))>30;
  // Area-weighted (by r) over the visible base plastic, clear of the saw's antialiased edge.
  const stable=[[.006,0],[-.006,0],[0,.004],[0,-.004]].every(([dr,da])=>!sawMask(r+dr,a+da));
  if(stable&&r<.985&&Math.abs(r-FUZED_SAW.inner)>.015){seen[1]+=r;if(moved)seen[0]+=r;}
  else if(r>FUZED_SAW.inner+.015&&r<FUZED_SAW.tip-.01){band[1]++;if(moved)band[0]++;}
 }
 const covered=seen[0]/seen[1];
 // The gate is the inclusion canvas itself (the texture the shader samples, drawn once per seed on the CPU from a fixed
 // 512 px canvas whatever the page's device pixel ratio or viewport, with a fixed seed), so it does not depend on the GPU or
 // the mip and filter a screen read goes through. Splatter is rim-weighted, so the measured area is the base plastic a viewer
 // can see from above: every canvas pixel inside r < 0.985 R where sawMask is 0 (the flight plate and the clear blades),
 // not just the plate inside the ring. Gate: its share with alpha >= 64 in 15-25%; the outer band (r >= 0.70 R) holds at
 // least four times the plate's (r < 0.65 R) density, and the plate stays under 6%.
 const canvasCover=await page.evaluate(async({seed})=>{
  const m=await import('/disc3d/fuzed-shader.mjs'),{sawMask}=await import('/disc3d/fuzed.mjs');
  const c=m.inclusionCanvas(seed),d=c.getContext('2d').getImageData(0,0,c.width,c.height).data,half=c.width/2,z={all:[0,0],band:[0,0],plate:[0,0]};
  for(let y=0;y<c.height;y++)for(let x=0;x<c.width;x++){
   const X=(x+.5-half)/half,Y=(y+.5-half)/half,r=Math.hypot(X,Y);if(r>=.985||sawMask(r,Math.atan2(Y,X)))continue;
   const hit=d[(y*c.width+x)*4+3]>=64?1:0;z.all[0]+=hit;z.all[1]++;if(r>=.7){z.band[0]+=hit;z.band[1]++;}if(r<.65){z.plate[0]+=hit;z.plate[1]++;}
  }
  return Object.fromEntries(Object.entries(z).map(([k,[a,b]])=>[k,a/b]));
 },{seed:parseFuzed(JB).seed}).catch(e=>{throw new Error('canvas read: '+e.message);});
 const pc=v=>(100*v).toFixed(1)+'%';
 assert.ok(canvasCover.all>=.15&&canvasCover.all<=.25,`inclusions colour ${pc(canvasCover.all)} of the visible base plastic (canvas); screen read ${pc(covered)}`);
 assert.ok(canvasCover.band>=4*canvasCover.plate&&canvasCover.plate<.06,`rim-weighted: outer band ${pc(canvasCover.band)}, plate ${pc(canvasCover.plate)}`);
 assert.ok(covered>=.1&&covered<=.45,`screen read ${pc(covered)} of the visible base plastic (sanity band)`);
 assert.ok(band[1]>300&&band[0]/band[1]<.03,`the rim plastic hides the inclusions (${band[0]} of ${band[1]} band samples moved)`);
 check(`Jawbreaker splatter: ${pc(canvasCover.all)} of the visible base plastic coloured on the canvas (outer band ${pc(canvasCover.band)}, plate ${pc(canvasCover.plate)}; screen read ${pc(covered)}); hidden under the rim plastic (${band[0]}/${band[1]} band samples moved)`);
 const again=await render({finish:'clear',fuzed:JB},'top');
 assert.deepEqual(again.px.slice(0,400000).join(),jb.px.slice(0,400000).join(),'the same seed draws the same inclusions');
 const other=await render({finish:'clear',fuzed:fuzedModel({id:'another-copy',plastic:'Jawbreaker Z FuZed'})},'top');
 let moved=0;for(let i=0;i<jb.px.length;i+=4)if(Math.abs(jb.px[i]-other.px[i])>30)moved++;
 assert.ok(moved>500,'another copy lays its inclusions out differently');
 check('inclusions are drawn once per seed: the same copy draws the same, another copy differs');

 // The rim's inner wall: near vertical, so a top-down sample would smear each splat down it into a bar (the streaks the
 // splatter replaced). Its coordinate unrolls it, and only it: no vertex facing up or outward moves.
 const wall=await page.evaluate(()=>{
  const g=V.debug.body.geometry,c=g.attributes.fuzedCoord,n=g.attributes.normal;let deep=0,other=0;
  for(let i=0;i<c.count;i++){const inward=-(n.getX(i)*c.getY(i)+n.getZ(i)*c.getZ(i)),w=c.getW(i);if(inward>.9)deep=Math.max(deep,w);else if(inward<=0)other=Math.max(other,Math.abs(w));}
  return {deep,other};
 });
 assert.ok(wall.deep>.04&&wall.deep<.2,`the inner wall unrolls by ${wall.deep.toFixed(3)} R`);assert.equal(wall.other,0,'nothing else moves');
 check(`the rim's inner wall unrolls the splatter (${wall.deep.toFixed(3)} R deep), so it never smears into bars`);

 // Shots of the result.
 await render({finish:'clear',fuzed:JB},'top');await shot('fuzed-top');
 await render({finish:'clear',fuzed:JB},'angle');await shot('fuzed-34');
 await render({finish:'clear',fuzed:JB},null,LOW);await shot('fuzed-low');
 await render({finish:'clear',fuzed:JB},'bottom');await shot('fuzed-bottom');

 // Spin, tilt and theme: the saw stays on the disc (a ring point is still the rim plastic after each).
 await render({finish:'clear',fuzed:PLAIN},'top');
 const ringAfter=await page.evaluate(()=>{
  V.setTilt(30);V.debug.discGroup.rotation.y=1.234;window.dispatchEvent(new Event('atlas-theme-change'));
  const f=frame(),out=[];for(let i=0;i<36;i++){const xy=screenAt(.855,i/36*2*Math.PI);if(!xy)continue;const k=((f.H-1-xy[1])*f.W+xy[0])*4;out.push([f.px[k],f.px[k+1],f.px[k+2]]);}
  return out;
 });
 const ringYellow=ringAfter.filter(c=>c[0]>150&&c[1]>150&&c[2]<120).length;
 assert.ok(ringAfter.length>20&&ringYellow/ringAfter.length>.8,`after tilt, turn and a theme change the ring is still the rim plastic (${ringYellow}/${ringAfter.length})`);
 check(`spin, tilt and theme change keep the saw on the disc (${ringYellow}/${ringAfter.length} ring points)`);

 // Opaque FuZed (an opaque base plastic): rim plastic in the ring, the base colour in the blades, nothing see-through.
 const opaque=await render({finish:'opaque',fuzed:PLAIN},'top'),opaquePlain=await render({finish:'opaque'},'top');
 const ringPt=await page.evaluate(()=>screenAt(.855,.3));
 assert.ok(dist(at(opaque,ringPt),RIM)<dist(at(opaquePlain,ringPt),RIM)-40,'an opaque FuZed copy draws its ring in the rim plastic');
 // Blade points from the Top check above (same pose), clear of the antialiased edge (two pixels or more inside): the base
 // plastic, exactly as the plain opaque disc.
 const inside=bladePts.filter(([r,a])=>[[.012,0],[-.012,0],[0,.012],[0,-.012]].every(([dr,da])=>!sawMask(r+dr,a+da))).map(p=>p[2]);
 const bladeSame=inside.filter(xy=>dist(at(opaque,xy),at(opaquePlain,xy))<=8).length;
 assert.ok(inside.length>150&&bladeSame/inside.length>.97,`an opaque FuZed copy draws its blades in the base plastic at ${bladeSame} of ${inside.length} points`);
 check(`an opaque FuZed copy: rim plastic in the ring, base plastic in the blades (${bladeSame}/${inside.length})`);

 // Control: a plain clear disc after a FuZed copy is pixel-identical to the one before.
 const after=await render({finish:'clear'},'top');
 let changed=0;for(let i=0;i<after.px.length;i++)if(after.px[i]!==control.px[i])changed++;
 assert.equal(changed,0,'a plain clear Raptor draws the same after a FuZed copy');
 const ov=await page.evaluate(()=>V.debug.body.material.userData.fuzed?'fuzed':'plain');assert.equal(ov,'plain');
 check('control: a plain clear Raptor is pixel-identical before and after a FuZed copy, on its own material');

 // Frame time (software GL here): the FuZed copy against the plain clear one, same pose.
 const time=async props=>{await render(props,'angle');return page.evaluate(()=>{for(let i=0;i<5;i++)V.debug.renderNow();const gl=V.debug.renderer.getContext(),px=new Uint8Array(4);const t=performance.now();for(let i=0;i<40;i++){V.debug.renderNow();gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,px);}return (performance.now()-t)/40;});};
 const tPlain=await time({finish:'clear'}),tFuzed=await time({finish:'clear',fuzed:JB}),tOpaque=await time({finish:'opaque'}),tOpaqueFuzed=await time({finish:'opaque',fuzed:JB});
 console.log(`# frame ms (detail viewer, 640x480 @1x, ${gpuArgs.join(' ')}): clear ${tPlain.toFixed(2)}, clear FuZed+Jawbreaker ${tFuzed.toFixed(2)}, opaque ${tOpaque.toFixed(2)}, opaque FuZed+Jawbreaker ${tOpaqueFuzed.toFixed(2)}`);
 assert.deepEqual(errors,[]);check('no page errors');
}finally{await browser.close();server.close();}
