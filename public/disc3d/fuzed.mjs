// FuZed construction (docs/fuzed-construction.md): Discraft's FuZed line molds two plastics into one disc. It is a
// CONSTRUCTION, a fact about one copy (its plastic), independent of the mold, the base plastic's finish (clear or opaque),
// the colours, any inclusion layer and the stamp. It is not Halo (one plastic dyed twice, halo.mjs) and not an overmold
// (a separate rim piece with a smooth circular seam, overmold.mjs): a FuZed copy's second plastic meets the first along
// a periodic saw boundary (the Buzzzsaw pattern).
//
// The saw is a MATERIAL boundary, never geometry: the mold's lathe is untouched. Read in the disc's own frame at radius
// r (a share of R) and angle a, the rim plastic fills a ring from a smooth inner circle (FUZED_SAW.inner) out to the
// disc's edge, solid except for a row of slender curved blades of the base plastic cut into it from the edge: each blade
// is widest where it meets the edge and tapers inward to a point (FUZED_SAW.tip), and every blade leans the same way.
// There is no lip of base plastic outside the blades: between them the rim plastic runs to the edge. The same (r, a)
// test holds on every surface of the disc (top, rim wall, underside): the rim plastic is a volume through the disc's
// thickness (the underside is a conservative choice, flagged in the doc). The shader (fuzed-shader.mjs) evaluates the
// same function per fragment, so the boundary follows the rim in 3D at any size, with no texture seam.
//
// Jawbreaker (an INCLUSION layer, not stamp ink, glitter or confetti): coloured bits suspended in the clear carrier,
// long wispy marbled streaks over the whole plate (about a fifth of it coloured) and a few flecks, in the base plastic
// only (the rim plastic hides them). v1 draws them procedurally, laid out by a seed from the copy's id: an illustration
// of the plastic, never this copy's real inclusions (labelled so).
//
// Pure JS, no three.js and no DOM, so Node tests read it.

// Every FuZed option in source-data/bag-plastics.json (tests/fuzed-construction.mjs keeps the two in step).
export const FUZED_PLASTICS=Object.freeze(['Z FuZed','Jawbreaker Z FuZed']);
const NAMES=new Set(FUZED_PLASTICS.map(name=>name.toLowerCase()));
const norm=plastic=>typeof plastic==='string'?plastic.trim().replace(/\s+/g,' ').toLowerCase():'';
export const isFuzed=plastic=>NAMES.has(norm(plastic));
// The inclusion layer rides on the plastic name: Jawbreaker is Discraft's inclusion blend.
export const hasInclusions=plastic=>isFuzed(plastic)&&/\bjawbreaker\b/.test(norm(plastic));

// The saw, as shares of the disc's radius R and of one blade's period. From Martin's visual review of real Worlds
// Jawbreaker Z FuZed Raptor photos (change request mdrosd): 32 blades, the inner circle near 0.82 R, blade tips near
// 0.88-0.90 R. The blades' width, taper and lean are set by eye to that description, not measured
// (docs/fuzed-construction.md, "Measurements").
//  teeth: blades around the disc. inner: the ring's smooth inner circle. tip: where a blade's rounded tip sits. edge: a
//  blade's width where it meets the edge, as a share of a period (round 2: 0.5, was 0.34). Its width falls toward the
//  tip as a circular cap, sqrt(k(2-k)) with k from 0 at the tip to 1 at the edge, so the tip is round, not a needle.
//  lean: how far round (in periods) a blade's centre line sits at the tip, from where it meets the edge (sign: the
//  direction of lean; round 2 flipped it to -0.5 so tips point toward increasing angle as the review's unwrap reads
//  them). The offset grows as (1-k)^bend toward the tip, so each blade curves like a sickle (bend round 2: 2.2, was 1.6).
//  rimSolid: how much of what lies behind the rim plastic it hides (1: opaque) on a clear copy.
export const FUZED_SAW=Object.freeze({teeth:32,inner:.82,tip:.89,edge:.5,lean:-.5,bend:2.2,rimSolid:.9});
// An illustration default for the rim plastic when the copy has neither a picked rim colour nor a photo sample: the
// yellow of the Worlds Jawbreaker Z FuZed run (the review's suggestion), editable like the plastics' own defaults.
export const FUZED_DEFAULT_RIM='#ebcf01';

// Where a blade sits at `r`: h, its place from the tip (0) to the edge (1); width, its width there (a share of a period;
// 0 inward of the tip); centre, how far round its centre line sits (periods, from where it meets the edge).
export function bladeAt(r,saw=FUZED_SAW){
 const h=(r-saw.tip)/(1-saw.tip),k=Math.min(Math.max(h,0),1);
 return {h,width:h<=0?0:saw.edge*Math.sqrt(k*(2-k)),centre:saw.lean*Math.pow(1-k,saw.bend)};
}
// Whether the rim plastic is at radius `r` (a share of R) and angle `a` (radians, in the disc's own frame): 1 or 0.
export function sawMask(r,a,saw=FUZED_SAW){
 if(r<saw.inner)return 0;
 const {h,width,centre}=bladeAt(r,saw);
 if(h<=0)return 1;
 const u=a/(2*Math.PI)*saw.teeth-centre;
 return Math.abs(u-Math.round(u))<width/2?0:1;
}

// A 32-bit seed from a copy's id (FNV-1a), so a copy's procedural inclusions are the same on every surface and visit.
export function seedOf(id){
 let h=0x811c9dc5;for(const ch of String(id??''))h=Math.imul(h^ch.charCodeAt(0),0x01000193)>>>0;
 return h>>>0;
}
const isHex=value=>typeof value==='string'&&/^#[0-9a-f]{6}$/i.test(value);
// The FuZed model a bag copy shows, or null: '#rrggbb' (the rim plastic) + ':j' when it carries Jawbreaker inclusions
// + ':' + the seed in hex. The rim colour: the owner's pick (rim_color), else the photo's saw sample (photo_rim_color,
// only while the photo is there), else the illustration default. A stale pick or sample after a plastic change away
// from FuZed is ignored, as Halo's is.
export function fuzedModel(item){
 if(!isFuzed(item?.plastic))return null;
 const rim=isHex(item.rim_color)?item.rim_color:item.texture_key&&isHex(item.photo_rim_color)?item.photo_rim_color:FUZED_DEFAULT_RIM;
 return rim.toLowerCase()+(hasInclusions(item.plastic)?':j':':')+':'+seedOf(item.id).toString(16);
}
const FORMAT=/^#[0-9a-f]{6}:j?:[0-9a-f]{1,8}$/i;
// '#rrggbb:j:seed' → {rim, inclusions, seed}; null when malformed (a renderer then draws the plain disc).
export function parseFuzed(value){
 if(typeof value!=='string'||!FORMAT.test(value))return null;
 const [rim,flag,seed]=value.toLowerCase().split(':');
 return {rim,inclusions:flag==='j',seed:parseInt(seed,16)>>>0};
}

// Jawbreaker inclusions as a list of marks in the disc's top-down frame (x, y as shares of R, y along the lathe's +z),
// laid out by a small PRNG from `seed`. Marbled streaks: long, thin, tapered paths that follow one smooth swirling flow
// field over the whole plate, so neighbouring streaks run together like marbling; a soft wisp is drawn around each
// (fuzed-shader.mjs). A few small flecks between them. The palette is the brief's.
export const JAWBREAKER_PALETTE=Object.freeze(['#e8336b','#d61f3c','#22c3e6','#1c2f8f','#2457d6','#f4f4f0','#f2e21b']);
export const JAWBREAKER=Object.freeze({streaks:110,flecks:40,alpha:.85,wisp:.2,step:.012});
function prng(seed){let s=seed>>>0||1;return()=>{s^=s<<13;s>>>=0;s^=s>>>17;s^=s<<5;s>>>=0;return s/4294967296;};}
// The flow field: a base direction bent by three seeded waves, so streaks swirl but stay locally parallel.
function flowField(rand){
 const base=rand()*Math.PI,waves=Array.from({length:3},()=>({kx:(rand()-.5)*7,ky:(rand()-.5)*7,phase:rand()*Math.PI*2,amp:.5+.7*rand()}));
 return (x,y)=>waves.reduce((t,w)=>t+w.amp*Math.sin(w.kx*x+w.ky*y+w.phase),base);
}
const round4=v=>Math.round(v*1e4)/1e4;
export function inclusionMarks(seed,{streaks=JAWBREAKER.streaks,flecks=JAWBREAKER.flecks}={}){
 const rand=prng(seed),pick=()=>JAWBREAKER_PALETTE[Math.floor(rand()*JAWBREAKER_PALETTE.length)],marks=[];
 const angle=flowField(rand),step=JAWBREAKER.step,limit=.985;
 for(let i=0;i<streaks;i++){
  // Area-uniform starts over the whole plate; traced both ways along the field, stopping at the edge.
  const r0=.97*Math.sqrt(rand()),a0=rand()*Math.PI*2,length=.2+.5*rand(),width=.005+.016*Math.pow(rand(),1.4);
  const trace=dir=>{const out=[];let x=r0*Math.cos(a0),y=r0*Math.sin(a0);for(let s=0;s<length/2;s+=step){const t=angle(x,y);x+=dir*step*Math.cos(t);y+=dir*step*Math.sin(t);if(Math.hypot(x,y)>limit)break;out.push([round4(x),round4(y)]);}return out;};
  const points=[...trace(-1).reverse(),[round4(r0*Math.cos(a0)),round4(r0*Math.sin(a0))],...trace(1)];
  if(points.length<3)continue;
  marks.push({kind:'streak',points,width,color:pick()});
 }
 for(let i=0;i<flecks;i++){
  const r=.97*Math.sqrt(rand()),a=rand()*Math.PI*2,size=.004+.006*rand();
  marks.push({kind:'fleck',x:r*Math.cos(a),y:r*Math.sin(a),length:size*(1+1.5*rand()),width:size,angle:rand()*Math.PI,color:pick()});
 }
 return marks;
}
