// The clear-disc seam (docs/clear-seam-depth-prepass.md), in a real browser: a lathe disc drawn clear must draw the same
// picture turned by whole lathe segments, at every opacity. Above CLEAR_RANGE.hides the front wall's filter used to write
// depth as it drew, so overlapping front layers were filtered once or twice by triangle order, which wraps at the seam:
// a radial line that moved with the disc. The stamp is hidden (it is not a lathe). Also checks that the front wall's depth
// pre-pass draws only above `hides` (one extra draw call there, none at or below it).
// Run: node tests/clear-seam-browser.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import {createRequire} from 'node:module';
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE||'playwright');

const PAGE=`<!doctype html><html lang="en"><head><meta charset="UTF-8"><title>seam</title>
<script type="importmap">{"imports":{"three":"/bag3d/vendor/three/three.module.min.js","three/addons/":"/bag3d/vendor/three/addons/"}}</script>
<link rel="stylesheet" href="/disc3d.css"><style>html,body{margin:0;background:#fff}#host,#host .disc3d-viewer,#host .disc3d-viewport{width:640px;height:480px}</style></head>
<body><div id="host"></div><script type="module">
import {createDiscViewer} from '/disc3d/viewer.mjs';
const data=await (await fetch('/data.json')).json(),V=window.V=createDiscViewer({});V.attach(document.getElementById('host'));
window.show=(name,extra)=>{const d=data.discs.find(x=>(x.catalogName||x.name)===name&&x.speed!=null);
 return V.update({specs:d.specs||null,model:d.model3d||null,flight:{speed:d.speed,turn:d.turn,fade:d.fade},mold:d.catalogName||d.name,manufacturer:d.manufacturer,record:d.name,color:'#3d8fd1',plastic:'premium',hand:'RHBH',...extra});};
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
// Direct3D can differ between draws of the same pose on Windows. Use SwiftShader for the strict pixel comparison.
const gpuArgs=process.env.BAG3D_CHROMIUM_ARGS?process.env.BAG3D_CHROMIUM_ARGS.split(' ').filter(Boolean):process.platform==='win32'?['--use-angle=swiftshader','--enable-unsafe-swiftshader']:['--enable-gpu'];
const browser=await chromium.launch({headless:true,executablePath:process.env.PLAYWRIGHT_EXECUTABLE_PATH,args:gpuArgs});
const errors=[];
const check=label=>console.log('ok -',label);
try{
 const page=await browser.newPage({viewport:{width:640,height:480},deviceScaleFactor:2});
 page.on('pageerror',e=>errors.push(e.stack||e.message));
 page.on('console',m=>{if(m.type()==='error'||/shader error|program not valid/i.test(m.text()))errors.push(m.text());});
 await page.goto('http://127.0.0.1:'+server.address().port+'/');await page.waitForFunction(()=>window.ready,null,{timeout:30000});
 // Pixels differing by more than 6 (sum of RGB) between turn 0 and a quarter and three-quarter turn, and the draw calls.
 const measure=async(name,props,view='angle')=>{
  await page.evaluate(([name,props,view])=>{show(name,props);V.setView(view,{instant:true});},[name,props,view]);
  await page.waitForTimeout(600);
  return page.evaluate(()=>{
   V.setSpin(false,{instant:true});const {renderer,discGroup,stamp}=V.debug,gl=renderer.getContext(),W=gl.drawingBufferWidth,H=gl.drawingBufferHeight;
   const segs=V.state.lathe.segments,step=2*Math.PI/segs;let calls=0;
   const grab=k=>{stamp.visible=false;if(V.debug.photo)V.debug.photo.visible=false;discGroup.rotation.y=k*step;V.debug.renderNow();calls=renderer.info.render.calls;const px=new Uint8Array(W*H*4);gl.readPixels(0,0,W,H,gl.RGBA,gl.UNSIGNED_BYTE,px);return px;};
   const base=grab(0);let worst=0;
   for(const k of [Math.round(segs/4),Math.round(3*segs/4)]){const q=grab(k);let n=0;for(let i=0;i<base.length;i+=4)if(Math.abs(base[i]-q[i])+Math.abs(base[i+1]-q[i+1])+Math.abs(base[i+2]-q[i+2])>6)n++;worst=Math.max(worst,n);}
   return {seam:worst,calls};
  });
 };
 const callsAt={};
 for(const name of ['Berg','Destroyer','Buzzz','Luna'])for(const opacity of [null,44,45,60,90])for(const view of ['angle','top']){
  const r=await measure(name,{finish:'clear',opacity},view);
  assert.ok(r.seam<=8,`${name} at ${opacity??'today'} (${view}) draws the same turned by whole segments: ${r.seam} pixels differ`);
  if(view==='angle')(callsAt[name]??={})[opacity??'today']=r.calls;
 }
 check('Berg, Destroyer, Buzzz and Luna draw clear with no seam at today, 44, 45, 60 and 90, 3/4 and Top');
 for(const [name,c] of Object.entries(callsAt)){
  assert.equal(c[44],c.today,`${name}: no pre-pass at 44`);
  for(const o of [45,60,90])assert.equal(c[o],c.today+1,`${name}: one pre-pass draw at ${o}`);
 }
 check('the front wall\'s depth pre-pass draws only above hides: one draw call there, none at or below');
 const opaque=await measure('Berg',{});assert.equal(opaque.seam,0,'the opaque Berg has no seam');
 check('the opaque disc is untouched');
 assert.deepEqual(errors,[]);check('no page errors');
}finally{await browser.close();server.close();}
