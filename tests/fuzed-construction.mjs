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

// The marks as the canvas fills them (fuzed-shader.mjs inclusionCanvas: solid polygons and dots, no blur), rasterised on a
// grid: the share of the visible base plastic (r < 0.985 R where sawMask is 0: the flight plate and the clear blades) they
// cover, overall, in the outer band (r >= 0.70 R) and on the plate (r < 0.65 R). The same measure as the browser gate.
const inPolygon=(x,y,p)=>{let c=false;for(let i=0,j=p.length-1;i<p.length;j=i++){const [xi,yi]=p[i],[xj,yj]=p[j];if((yi>y)!==(yj>y)&&x<(xj-xi)*(y-yi)/(yj-yi)+xi)c=!c;}return c;};
const coverage=marks=>{
 const N=400,cells=new Uint8Array(N*N),cell=2/N,z={all:[0,0],band:[0,0],plate:[0,0]};
 for(const m of marks){
  const p=m.kind==='speck'?null:m.points,xs=p?p.map(q=>q[0]):[m.x-m.radius,m.x+m.radius],ys=p?p.map(q=>q[1]):[m.y-m.radius,m.y+m.radius];
  for(let j=Math.max(0,Math.floor((Math.min(...ys)+1)/cell));j<=Math.min(N-1,Math.floor((Math.max(...ys)+1)/cell));j++)
   for(let i=Math.max(0,Math.floor((Math.min(...xs)+1)/cell));i<=Math.min(N-1,Math.floor((Math.max(...xs)+1)/cell));i++){
    const x=(i+.5)*cell-1,y=(j+.5)*cell-1;if(p?inPolygon(x,y,p):Math.hypot(x-m.x,y-m.y)<=m.radius)cells[j*N+i]=1;
   }
 }
 for(let j=0;j<N;j++)for(let i=0;i<N;i++){
  const x=(i+.5)*cell-1,y=(j+.5)*cell-1,r=Math.hypot(x,y);if(r>=.985||sawMask(r,Math.atan2(y,x)))continue;
  const hit=cells[j*N+i];z.all[0]+=hit;z.all[1]++;if(r>=.7){z.band[0]+=hit;z.band[1]++;}if(r<.65){z.plate[0]+=hit;z.plate[1]++;}
 }
 return Object.fromEntries(Object.entries(z).map(([k,[a,b]])=>[k,a/b]));
};

test('Jawbreaker marks: short torn, spiky splats and pinpoint specks in the brief\'s solid palette, by seed',()=>{
 const marks=inclusionMarks(7);
 assert.deepEqual(marks,inclusionMarks(7));assert.notDeepEqual(marks,inclusionMarks(8));
 assert.deepEqual(new Set(marks.map(m=>m.kind)),new Set(['splat','speck']),'no streaks, no flecks: splats and specks');
 for(const m of marks)assert.ok(JAWBREAKER_PALETTE.includes(m.color),m.color);
 // Saturated, never pastel: every palette colour but the white is far from grey.
 for(const hex of JAWBREAKER_PALETTE){const c=[1,3,5].map(k=>parseInt(hex.slice(k,k+2),16)),sat=(Math.max(...c)-Math.min(...c))/Math.max(...c);assert.ok(sat>.75||Math.min(...c)>240,`${hex} saturation ${sat.toFixed(2)}`);}
 const splats=marks.filter(m=>m.kind==='splat'),specks=marks.filter(m=>m.kind==='speck');
 // Body 3 to 10 mm on a 21.3 cm Raptor (0.028-0.094 R); with a tail or spikes still short, never a ribbon (under 0.2 R long,
 // and no more than about four times as long as wide).
 const extent=m=>{let len=0,a=0;for(const p of m.points)for(const q of m.points){const d=Math.hypot(p[0]-q[0],p[1]-q[1]);if(d>len){len=d;a=Math.atan2(q[1]-p[1],q[0]-p[0]);}}
  const across=m.points.map(([x,y])=>-x*Math.sin(a)+y*Math.cos(a));return {len,wide:Math.max(...across)-Math.min(...across)};};
 for(const m of splats.filter(m=>!m.pair))assert.ok(m.body>=.028-1e-9&&m.body<=.094+1e-9,`body ${m.body}`);
 for(const m of splats){const {len,wide}=extent(m);assert.ok(len<.2,`a splat ${len.toFixed(3)} R long`);assert.ok(len/wide<4.5,`a splat ${len.toFixed(3)} long, ${wide.toFixed(3)} wide`);}
 // Reach: no point of a splash lies further than 0.075 R from its centre (the coordinates are rounded to 1e-4).
 for(const m of splats)for(const [x,y] of m.points)assert.ok(Math.hypot(x-m.x,y-m.y)<=.0753,`a splat reaches ${Math.hypot(x-m.x,y-m.y).toFixed(4)} R`);
 // Torn, not rounded: a splash fills well under its convex hull (the rounded blobs this replaced filled 90% of theirs).
 const area=p=>Math.abs(p.reduce((s,[x,y],i)=>{const [u,v]=p[(i+1)%p.length];return s+x*v-u*y;},0))/2;
 const side=q=>{const h=[];for(const c of q){while(h.length>1&&(h.at(-1)[0]-h.at(-2)[0])*(c[1]-h.at(-2)[1])-(h.at(-1)[1]-h.at(-2)[1])*(c[0]-h.at(-2)[0])<=0)h.pop();h.push(c);}h.pop();return h;};
 const hull=pts=>{const p=[...pts].sort((a,b)=>a[0]-b[0]||a[1]-b[1]);return [...side(p),...side(p.reverse())];};
 const fills=splats.map(m=>area(m.points)/area(hull(m.points))).sort((a,b)=>a-b),fill=fills[fills.length>>1];
 assert.ok(fill<.7,`the median splat fills ${(100*fill).toFixed(0)}% of its hull`);
 // Spiky: needle points (under 40 degrees, standing out past the body) on most splats, several on many (one in eight of
 // the rounded blobs had any).
 const needles=m=>m.points.filter(([x,y],i,P)=>{const a=P.at(i-1),b=P[(i+1)%P.length],u=[a[0]-x,a[1]-y],v=[b[0]-x,b[1]-y],lu=Math.hypot(...u),lv=Math.hypot(...v);
  return Math.hypot(x-m.x,y-m.y)>.5*m.body&&Math.min(lu,lv)>.006&&(u[0]*v[0]+u[1]*v[1])/(lu*lv)>Math.cos(40*Math.PI/180);}).length;
 const spiky=splats.filter(m=>needles(m)>=1).length/splats.length,several=splats.filter(m=>needles(m)>=2).length/splats.length;
 assert.ok(spiky>.8&&several>.5,`${(100*spiky).toFixed(0)}% of splats spiky, ${(100*several).toFixed(0)}% with several points`);
 // Two colours touching: a share of blobs carry a second, different colour on their edge.
 const pairs=splats.filter(m=>m.pair);assert.ok(pairs.length>.25*(splats.length-pairs.length),`${pairs.length} two-colour blobs`);
 // Specks: pinpoints, under 1.7 mm across.
 assert.ok(specks.length>=100);for(const m of specks)assert.ok(2*m.radius<=.0161,`speck ${m.radius}`);
 // Random orientation, only a slight lean along the circumference: neighbours do not run parallel.
 const heads=splats.filter(m=>!m.pair);
 const nearCos=heads.map(m=>{let best=null,bd=1e9;for(const o of heads){if(o===m)continue;const d=Math.hypot(o.x-m.x,o.y-m.y);if(d<bd){bd=d;best=o;}}return Math.abs(Math.cos(m.angle-best.angle));});
 const meanNear=nearCos.reduce((a,b)=>a+b,0)/nearCos.length;assert.ok(meanNear<.75,`neighbours' orientations agree by |cos| ${meanNear.toFixed(2)} (random is 0.64)`);
});

test('Jawbreaker placement: dense in the outer band, sparse on the plate; 15-25% of the visible base plastic, by seed',()=>{
 for(const seed of [1,7,seedOf('worlds-raptor'),seedOf('another-copy'),0xdeadbeef]){
  const marks=inclusionMarks(seed),splats=marks.filter(m=>m.kind==='splat'&&!m.pair);
  // About a dozen blobs on the flight plate; the rest in the band from 0.76 R out, hugging the rim plastic (0.82 R) and
  // its blades.
  const out=splats.map(m=>Math.hypot(m.x,m.y)),plate=out.filter(r=>r<.7).length;assert.ok(out.every(r=>r<.7||r>=.7595),`seed ${seed}: a blob between the plate and the band`);
  assert.ok(plate>=8&&plate<=16,`seed ${seed}: ${plate} blobs on the plate`);
  assert.ok(splats.length-plate>10*plate,`seed ${seed}: ${splats.length-plate} blobs in the outer band`);
  const c=coverage(marks),pc=v=>(100*v).toFixed(1)+'%';
  assert.ok(c.all>=.15&&c.all<=.25,`seed ${seed}: ${pc(c.all)} of the visible base plastic coloured`);
  assert.ok(c.band>=4*c.plate&&c.plate<.06,`seed ${seed}: outer band ${pc(c.band)}, plate ${pc(c.plate)}`);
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
