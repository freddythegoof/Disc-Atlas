// FuZed construction (docs/fuzed-construction.md): who is one (per copy, by plastic, never per mold), the saw as a material
// boundary (a smooth inner circle, the rim plastic solid to the edge, 32 slender curved blades of the base plastic cut in
// from the edge, widest there, tapering inward, all leaning one way), the copy's model (rim colour precedence,
// inclusions, seed), the Jawbreaker marks, the rim colour the sheet may keep, and the photo's rim sample that skips the
// clear blades. The browser half is tests/fuzed-construction-browser.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {FUZED_PLASTICS,FUZED_SAW,FUZED_DEFAULT_RIM,isFuzed,hasInclusions,bladeAt,sawMask,fuzedModel,parseFuzed,seedOf,inclusionMarks,JAWBREAKER_PALETTE} from '../public/disc3d/fuzed.mjs';
import {isHalo} from '../public/disc3d/halo.mjs';
import {isOvermold} from '../public/disc3d/overmold.mjs';
import {validateDiscDetails} from '../public/bag-values.js';
import {sawColor} from '../public/disc-albedo.mjs';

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

test('the review\'s saw: 32 blades, the inner circle near 0.82 R, blade tips near 0.88-0.90 R',()=>{
 assert.equal(FUZED_SAW.teeth,32);
 assert.ok(Math.abs(FUZED_SAW.inner-.82)<=.01,`inner ${FUZED_SAW.inner}`);
 assert.ok(FUZED_SAW.tip>=.88&&FUZED_SAW.tip<=.90,`tip ${FUZED_SAW.tip}`);
});

test('the rim plastic is solid from one smooth inner circle out to the blade tips',()=>{
 for(let i=0;i<720;i++){
  const a=i/720*TAU;
  assert.equal(sawMask(FUZED_SAW.inner-.002,a),0);
  for(let r=FUZED_SAW.inner+.002;r<=FUZED_SAW.tip;r+=.005)assert.equal(sawMask(r,a),1,`ring at r=${r.toFixed(3)}`);
 }
});

// The clear runs around a circle of radius r: [{from, to}] in radians, joined across the wrap.
const runs=r=>{
 const n=7200,clear=Array.from({length:n},(_,i)=>!sawMask(r,i/n*TAU));
 const start=clear.findIndex(c=>!c);if(start<0)return [{width:TAU}];
 const out=[];let run=null;
 for(let k=1;k<=n;k++){const i=(start+k)%n;if(clear[i]){if(!run)run={from:i/n*TAU,count:0};run.count++;}else if(run){out.push({...run,width:run.count/n*TAU});run=null;}}
 return out;
};

test('no clear lip: the rim plastic runs to the edge between 32 blades that open at the edge',()=>{
 for(const r of [.95,.98,.999]){
  const clear=runs(r);
  assert.equal(clear.length,32,`32 blades at r=${r}`);
  const share=clear.reduce((s,c)=>s+c.width,0)/TAU;
  // Round 2: blades are half a period wide at the edge, so the clear share at the edge is about half; the rim still holds the rest.
  assert.ok(share>0&&share<.6,`the rim plastic holds at least 40% of r=${r} (${(100*(1-share)).toFixed(1)}%)`);
 }
 for(let i=0;i<200;i++){
  const a=i/200*TAU,r=FUZED_SAW.tip+(1-FUZED_SAW.tip)*((i*7)%13)/13;
  assert.equal(sawMask(r,a),sawMask(r,a+period),'one blade later, the same');
  assert.equal(sawMask(r,a),sawMask(r,a+TAU),'no seam at the wrap');
 }
});

test('the blades are slender, widest at the edge, taper to the tip, and curve one way',()=>{
 // Width grows monotonically outward, from nothing at the tip.
 const widths=[];for(let r=FUZED_SAW.tip;r<=1.0001;r+=.005)widths.push(bladeAt(r).width);
 assert.equal(widths[0],0);
 for(let i=1;i<widths.length;i++)assert.ok(widths[i]>=widths[i-1],'wider outward');
 // Slender: well under half a period at the edge, and as long as the band they cut.
 const edge=bladeAt(1).width;assert.ok(edge>.4&&edge<.55,`edge width ${edge} of a period`);
 const arc=edge*TAU/FUZED_SAW.teeth;assert.ok(arc<1-FUZED_SAW.tip,`blade width at the edge ${arc.toFixed(3)} R < its length ${(1-FUZED_SAW.tip).toFixed(3)} R`);
 // Curved and leaning one way: the centre line moves round in one direction, and faster near the tip (a curve, not a line).
 const c=[.9,.925,.95,.975,1].map(r=>bladeAt(r).centre);
 for(let i=1;i<c.length;i++)assert.ok((c[i]-c[i-1])*(c[1]-c[0])>0,'one direction');
 assert.ok(Math.abs(c[0]-c[1])>Math.abs(c[3]-c[4]),'curved');
 // Pinned (review v3, Martin): the lean sign is -0.5, tips toward increasing angle as the review's unwrap reads them. A
 // flipped sign must fail here, not pass as "either sign".
 assert.equal(FUZED_SAW.lean,-.5,'pinned lean sign (tips toward increasing angle)');
 // Read off the mask itself: the clear run at r sits where bladeAt says.
 for(const r of [.92,.96,.99]){
  const run=runs(r)[0],mid=((run.from+run.width/2)%period+period)%period,want=((bladeAt(r).centre%1)+1)%1*period;
  const off=Math.min(Math.abs(mid-want),period-Math.abs(mid-want));
  assert.ok(off<.01,`blade centre at r=${r}: ${mid.toFixed(4)} vs ${want.toFixed(4)}`);
 }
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

// The marks as the canvas lays them (fuzed-shader.mjs, before its wisp), rasterised on a grid over the plate: the share of
// plate cells a streak's swelling path or a fleck covers.
const coverage=(marks,inside=FUZED_SAW.inner)=>{
 const N=300,cells=new Uint8Array(N*N),cell=2/N;let plate=0,hit=0;
 const paint=(x,y,radius)=>{const i0=Math.floor((x-radius+1)/cell),i1=Math.floor((x+radius+1)/cell),j0=Math.floor((y-radius+1)/cell),j1=Math.floor((y+radius+1)/cell);
  for(let j=Math.max(0,j0);j<=Math.min(N-1,j1);j++)for(let i=Math.max(0,i0);i<=Math.min(N-1,i1);i++){const cx=(i+.5)*cell-1,cy=(j+.5)*cell-1;if(Math.hypot(cx-x,cy-y)<=radius)cells[j*N+i]=1;}};
 for(const m of marks){
  if(m.kind==='fleck'){paint(m.x,m.y,m.length/2);continue;}
  const n=m.points.length-1;
  for(let i=0;i<n;i++){const t=(i+.5)/n,w=m.width*Math.pow(Math.sin(Math.PI*t),.6)/2,[x0,y0]=m.points[i],[x1,y1]=m.points[i+1];for(let s=0;s<=4;s++)paint(x0+(x1-x0)*s/4,y0+(y1-y0)*s/4,w);}
 }
 for(let j=0;j<N;j++)for(let i=0;i<N;i++){const x=(i+.5)*cell-1,y=(j+.5)*cell-1;if(Math.hypot(x,y)<inside){plate++;hit+=cells[j*N+i];}}
 return hit/plate;
};

test('Jawbreaker marks: the brief\'s palette, long marbled streaks over the whole plate, a few flecks, by seed',()=>{
 const marks=inclusionMarks(7);
 assert.deepEqual(marks,inclusionMarks(7));assert.notDeepEqual(marks,inclusionMarks(8));
 const streaks=marks.filter(m=>m.kind==='streak'),flecks=marks.filter(m=>m.kind==='fleck');
 assert.ok(streaks.length>=100&&flecks.length<streaks.length,`${streaks.length} streaks, ${flecks.length} flecks`);
 for(const m of marks)assert.ok(JAWBREAKER_PALETTE.includes(m.color));
 for(const m of streaks)for(const [x,y] of m.points)assert.ok(Math.hypot(x,y)<=.986);
 // Long and thin: most streaks run many times their width.
 const len=m=>m.points.slice(1).reduce((s,p,i)=>s+Math.hypot(p[0]-m.points[i][0],p[1]-m.points[i][1]),0);
 const long=streaks.filter(m=>len(m)>10*m.width).length;assert.ok(long/streaks.length>.9,`${long} of ${streaks.length} long`);
 // Over the whole plate: every ring of the plate and every quarter of the circle holds streaks.
 for(const [lo,hi] of [[0,.3],[.3,.55],[.55,.82]])assert.ok(streaks.some(m=>m.points.some(([x,y])=>{const r=Math.hypot(x,y);return r>=lo&&r<hi;})),`streaks in ${lo}-${hi} R`);
 for(let q=0;q<4;q++)assert.ok(streaks.filter(m=>m.points.some(([x,y])=>Math.floor(((Math.atan2(y,x)+TAU)%TAU)/(TAU/4))===q)).length>15,`quarter ${q}`);
 // Dense: the veins alone cover a share of the plate in the review's 15-25% band (the wisp adds a faint haze; the browser
 // suite reads the rendered share), for many seeds.
 for(const seed of [1,7,seedOf('worlds-raptor'),seedOf('another-copy'),0xdeadbeef]){
  const c=coverage(inclusionMarks(seed));assert.ok(c>=.1&&c<=.25,`seed ${seed}: veins cover ${(100*c).toFixed(1)}% of the plate`);
 }
});

test('the sheet keeps a rim colour for a FuZed copy on a one-piece mold, and for no other one-piece copy',()=>{
 const base={mold_id:raptor.id,wear:10,weight_g:175,color:'#c9cdc6',pocket:'main',rim_color:'#EBCF01'};
 assert.equal(validateDiscDetails({...base,plastic:'Jawbreaker Z FuZed'},raptor,plastics).rim_color,'#ebcf01');
 assert.equal(validateDiscDetails({...base,plastic:'Z'},raptor,plastics).rim_color,null);
});

// A synthetic photo crop: a clear plate over a surface, the yellow rim plastic in the band, the clear blades cut into it
// showing the surface. The band reader must return the rim plastic, never the surface, light or dark. (With no clear lip,
// Halo's outermost-group rule happens to read the rim plastic here too; the saw rule is kept because it does not depend on
// where in the band the clear plastic sits.)
test('the photo\'s rim sample is the rim plastic, not the clear blades showing the surface behind',()=>{
 for(const surface of [[208,210,206],[38,40,44]]){
  const N=512,data=new Uint8ClampedArray(N*N*4),yellow=[226,234,40],plate=[188,192,186];
  for(let j=0;j<N;j++)for(let i=0;i<N;i++){
   const x=(i+.5)/N*2-1,y=(j+.5)/N*2-1,r=Math.hypot(x,y),k=(j*N+i)*4;if(r>1)continue;
   const c=sawMask(r,Math.atan2(y,x))?yellow:r>FUZED_SAW.inner?surface:plate;
   data[k]=c[0];data[k+1]=c[1];data[k+2]=c[2];data[k+3]=255;
  }
  const hex=sawColor(data,N,.82),rgb=[1,3,5].map(k=>parseInt(hex.slice(k,k+2),16));
  assert.ok(Math.hypot(rgb[0]-yellow[0],rgb[1]-yellow[1],rgb[2]-yellow[2])<20,`sampled ${hex} over ${surface}`);
 }
});
