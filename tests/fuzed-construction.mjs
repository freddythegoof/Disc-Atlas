// FuZed construction (docs/fuzed-construction.md): who is one (per copy, by plastic, never per mold), the saw as a material
// boundary (constant inner circle, periodic asymmetric teeth, clear gullets running out to a clear lip), the copy's model
// (rim colour precedence, inclusions, seed), the rim colour the sheet may keep, and the photo's rim sample that skips the
// clear gullets. The browser half is tests/fuzed-construction-browser.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {FUZED_PLASTICS,FUZED_SAW,FUZED_DEFAULT_RIM,isFuzed,hasInclusions,toothProfile,sawMask,sawEdgeAt,fuzedModel,parseFuzed,seedOf,inclusionMarks,JAWBREAKER_PALETTE} from '../public/disc3d/fuzed.mjs';
import {isHalo} from '../public/disc3d/halo.mjs';
import {isOvermold} from '../public/disc3d/overmold.mjs';
import {validateDiscDetails} from '../public/bag-values.js';
import {sawColor,bandColor} from '../public/disc-albedo.mjs';

const plastics=JSON.parse(fs.readFileSync(new URL('../source-data/bag-plastics.json',import.meta.url)));
const {discs}=JSON.parse(fs.readFileSync(new URL('../public/data.json',import.meta.url)));
const raptor=discs.find(d=>d.manufacturer==='Discraft'&&d.name==='Raptor');
const TAU=2*Math.PI,period=TAU/FUZED_SAW.teeth;

test('the FuZed list is exactly the FuZed options the bag editor offers, all Discraft',()=>{
 const offered=Object.entries(plastics.brands).flatMap(([brand,b])=>b.options.filter(o=>/fuzed/i.test(o)).map(o=>[brand,o]));
 assert.deepEqual(offered.map(([,o])=>o).sort(),[...FUZED_PLASTICS].sort());
 for(const [brand,name] of offered){assert.equal(brand,'Discraft');assert.ok(isFuzed(name));assert.match(plastics.brands[brand].colors[name],/^#[0-9a-f]{6}$/);}
});

test('FuZed is a construction of a copy: the plastic name, never a mold, never Halo or an overmold',()=>{
 for(const name of ['Z FuZed','z fuzed','  Jawbreaker   Z FuZed '])assert.ok(isFuzed(name),name);
 for(const name of ['Z','Jawbreaker','FuZed','Z FLX','Halo Star','',null,undefined,7])assert.equal(isFuzed(name),false,String(name));
 assert.ok(hasInclusions('Jawbreaker Z FuZed'));assert.equal(hasInclusions('Z FuZed'),false);assert.equal(hasInclusions('Jawbreaker'),false);
 for(const name of FUZED_PLASTICS)assert.equal(isHalo(name),false);
 assert.ok(raptor);assert.equal(isOvermold({manufacturer:raptor.manufacturer,record:raptor.name}),false);
 assert.equal(discs.filter(d=>isFuzed(d.plastic)).length,0,'no catalog record carries a FuZed plastic');
});

test('the saw\'s inner edge is one smooth circle and its teeth never reach the edge',()=>{
 for(let i=0;i<720;i++){
  const a=i/720*TAU;
  assert.equal(sawMask(FUZED_SAW.inner-.002,a),0);
  for(let r=FUZED_SAW.inner+.002;r<FUZED_SAW.root;r+=.01)assert.equal(sawMask(r,a),1,`ring at r=${r.toFixed(3)}`);
  for(let r=FUZED_SAW.tip+.001;r<=1;r+=.005)assert.equal(sawMask(r,a),0,'the lip is the base plastic');
 }
});

test('the outer edge varies periodically with angle, closes on itself, and its gullets run clear to the edge',()=>{
 const edges=Array.from({length:360},(_,i)=>sawEdgeAt(i/360*TAU));
 assert.ok(Math.min(...edges)<=FUZED_SAW.root+.003&&Math.max(...edges)>=FUZED_SAW.tip-.01,'gullets to the root, teeth to the tip');
 for(let i=0;i<200;i++){
  const a=i/200*TAU,r=FUZED_SAW.root+(FUZED_SAW.tip-FUZED_SAW.root)*((i*7)%13)/13;
  assert.equal(sawMask(r,a),sawMask(r,a+period),'one tooth later, the same');
  assert.equal(sawMask(r,a),sawMask(r,a+TAU),'no seam at the wrap');
 }
 // A gullet: some ray is the base plastic all the way from just past the root to the edge.
 const open=Array.from({length:720},(_,i)=>i/720*TAU).filter(a=>{for(let r=FUZED_SAW.root+.004;r<=1;r+=.002)if(sawMask(r,a))return false;return true;});
 assert.ok(open.length>=FUZED_SAW.teeth,`clear gullets open to the lip on ${open.length} of 720 rays`);
});

test('the teeth are asymmetric and directional, with rounded tips: not triangles, rays or gears',()=>{
 const n=1000,p=Array.from({length:n},(_,i)=>toothProfile(i/n));
 const peak=p.indexOf(Math.max(...p))/n;
 // The back climbs over most of a period; the face drops over a small share of it.
 const rise=peak,fall=p.findIndex((v,i)=>i/n>peak&&v<=.02)/n-peak;
 assert.ok(rise>2.5*fall,`back ${rise.toFixed(2)} vs face ${fall.toFixed(2)}`);
 // A rounded tip and a rounded gullet floor: no corner (the slope is continuous at the tip and at the floor).
 const slope=u=>(toothProfile(u+1e-4)-toothProfile(u-1e-4))/2e-4;
 assert.ok(Math.abs(slope(FUZED_SAW.back))<.05&&Math.abs(slope(FUZED_SAW.back+FUZED_SAW.face))<.05&&Math.abs(slope(1e-3))<1);
 // Raked: higher up a tooth, its middle sits further round (the teeth curve one way).
 const middle=r=>{let s=0,c=0;for(let i=0;i<2000;i++){const a=i/2000*period;if(sawMask(r,a)){s+=a;c++;}}return s/c;};
 assert.ok(middle(FUZED_SAW.tip-.012)!==middle(FUZED_SAW.root+.01));
});

test('a copy\'s model: its picked rim, else its photo\'s sample, else the illustration default; inclusions by plastic',()=>{
 const copy={id:'c1',plastic:'Jawbreaker Z FuZed',texture_key:'k.webp',photo_rim_color:'#D7E21A',rim_color:null};
 assert.equal(fuzedModel(copy),'#d7e21a:j:'+seedOf('c1').toString(16));
 assert.equal(parseFuzed(fuzedModel({...copy,rim_color:'#FF00AA'})).rim,'#ff00aa');
 assert.equal(parseFuzed(fuzedModel({...copy,texture_key:null})).rim,FUZED_DEFAULT_RIM,'a removed photo cannot keep its sample');
 assert.equal(parseFuzed(fuzedModel({...copy,plastic:'Z FuZed'})).inclusions,false);
 assert.equal(fuzedModel({...copy,plastic:'Z'}),null,'a stale sample after a plastic change is ignored');
 assert.equal(fuzedModel(null),null);
 assert.equal(parseFuzed('#12345:j:1'),null);assert.equal(parseFuzed('#123456:x:1'),null);
 assert.equal(seedOf('c1'),seedOf('c1'));assert.notEqual(seedOf('c1'),seedOf('c2'));
});

test('Jawbreaker marks: the brief\'s palette, sparse flecks on the plate and larger ribbons near the rim, by seed',()=>{
 const marks=inclusionMarks(7);
 assert.deepEqual(marks,inclusionMarks(7));assert.notDeepEqual(marks,inclusionMarks(8));
 for(const m of marks){assert.ok(JAWBREAKER_PALETTE.includes(m.color));assert.ok(Math.hypot(m.x,m.y)<=.98);}
 const ribbons=marks.filter(m=>m.kind==='ribbon'),flecks=marks.filter(m=>m.kind==='fleck');
 assert.ok(ribbons.every(m=>Math.hypot(m.x,m.y)>=.68&&m.length>m.width*1.4));
 assert.ok(Math.max(...flecks.map(m=>m.length))<Math.min(...ribbons.map(m=>m.length)));
});

test('the sheet keeps a rim colour for a FuZed copy on a one-piece mold, and for no other one-piece copy',()=>{
 const base={mold_id:raptor.id,wear:10,weight_g:175,color:'#c9cdc6',pocket:'main',rim_color:'#E4EF1C'};
 assert.equal(validateDiscDetails({...base,plastic:'Jawbreaker Z FuZed'},raptor,plastics).rim_color,'#e4ef1c');
 assert.equal(validateDiscDetails({...base,plastic:'Z'},raptor,plastics).rim_color,null);
});

// A synthetic photo crop: a clear plate over a light grey surface, the yellow rim plastic's teeth in the band, clear gullets
// and lip between them showing the surface. The band reader must return the rim plastic, never the surface.
test('the photo\'s rim sample is the rim plastic, not the clear gullets showing the surface behind',()=>{
 const N=512,data=new Uint8ClampedArray(N*N*4),yellow=[226,234,40],surface=[208,210,206],plate=[188,192,186];
 for(let j=0;j<N;j++)for(let i=0;i<N;i++){
  const x=(i+.5)/N*2-1,y=(j+.5)/N*2-1,r=Math.hypot(x,y),k=(j*N+i)*4;if(r>1)continue;
  const c=sawMask(r,Math.atan2(y,x))?yellow:r>FUZED_SAW.root?surface:plate;
  data[k]=c[0];data[k+1]=c[1];data[k+2]=c[2];data[k+3]=255;
 }
 const hex=sawColor(data,N,.82),rgb=[1,3,5].map(k=>parseInt(hex.slice(k,k+2),16));
 assert.ok(Math.hypot(rgb[0]-yellow[0],rgb[1]-yellow[1],rgb[2]-yellow[2])<20,`sampled ${hex}`);
 // The Halo rule (the outermost dye group) would have read the clear lip: why FuZed has its own.
 const halo=bandColor(data,N,.82),h=[1,3,5].map(k=>parseInt(halo.slice(k,k+2),16));
 assert.ok(Math.hypot(h[0]-yellow[0],h[1]-yellow[1],h[2]-yellow[2])>60,`the Halo rule reads ${halo}`);
});
