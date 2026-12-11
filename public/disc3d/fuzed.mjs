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
// short jagged splats of solid colour and pinpoint specks, dense in the outer band (in the clear blades and just inside the
// rim plastic) and sparse on the flight plate, in the base plastic only (the rim plastic hides them). v1 draws them
// procedurally, laid out by a seed from the copy's id: an illustration of the plastic, never this copy's real inclusions
// (labelled so).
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
// laid out by a small PRNG from `seed`. Splatter (Freddy's photo of a Worlds Jawbreaker Z FuZed Raptor, task nk4xhj): short,
// jagged, hard-edged blobs of solid colour, like paint flicked off a brush, some with a short dragged tail or a couple of
// spiky points, often two colours touching; tiny pinpoint specks between them. Most of them sit in the outer band, just
// inside the rim plastic and in the clear blades (the rim plastic hides the rest); the flight plate carries only about a
// dozen small blobs and a few specks. Orientation is random, a few leaning along the circumference, so neighbours never run
// parallel. Each blob is a closed polygon the canvas fills opaque (fuzed-shader.mjs), with no blur.
// The palette: saturated, opaque plastic colours (hot pink, red, cyan, turquoise, royal blue, navy, yellow, orange, white).
export const JAWBREAKER_PALETTE=Object.freeze(['#ff1f8e','#e3122b','#00c2e0','#12d1c4','#1f4fe0','#16247c','#ffd200','#ff7a00','#fbfbf6']);
// How often each palette colour is picked (pink, red, the blues and white most; yellow and orange a little).
const PALETTE_WEIGHT=[3,2,2.2,1,2,1.2,.6,.6,1.2];
// The layout, as shares of R. A blob's body is `body` across (3 to 10 mm on a 21.3 cm Raptor, R 106.5 mm). rim: blobs in the
// outer band, `band` [from, to] (area-uniform), which the rim plastic covers between the blades; plate: blobs over the flight
// plate inside `plateTo`; specks: pinpoints, `speckRim` of them in the band. pair: the share of blobs with a second colour
// touching; tail and spikes: the share with a dragged tail, and with spiky points; along: the share leaning along the
// circumference (the rest point anywhere).
export const JAWBREAKER=Object.freeze({rim:330,plate:12,specks:150,speckRim:.75,band:[.72,.99],plateTo:.68,body:[.028,.094],pair:.4,tail:.35,spikes:.4,along:.3});
function prng(seed){let s=seed>>>0||1;return()=>{s^=s<<13;s>>>=0;s^=s>>>17;s^=s<<5;s>>>=0;return s/4294967296;};}
const round4=v=>Math.round(v*1e4)/1e4;
// One jagged blob around (cx, cy): radius `s` (half its body), long axis at angle `t`, stretched by `stretch` along it.
// Its outline is a ring of vertices at jittered radii (hard and irregular, never smoothed); a tail pulls the vertices
// facing `t` out into a short tapered drag, and spikes pull single vertices out into points. No point reaches further than
// REACH from the centre, so even a big blob's tail stays short (at most about 16 mm end to end).
const REACH=.075;
function blob(rand,cx,cy,s,t,stretch,{tail=false,spikes=0}={}){
 const n=14+Math.floor(rand()*7),radii=Array.from({length:n},()=>.68+.42*rand());
 if(tail){const k=Math.round(rand()*.2*n)%n,len=1.6+.8*rand();radii[k]*=len;radii[(k+1)%n]*=1+.35*(len-1);radii[(k+n-1)%n]*=1+.35*(len-1);}
 for(let i=0;i<spikes;i++)radii[Math.floor(rand()*n)]*=1.45+.5*rand();
 const c=Math.cos(t),sn=Math.sin(t);
 return radii.map((q,i)=>{
  const a=(i+rand()*.5)/n*Math.PI*2;let lx=Math.cos(a)*q*s*stretch,ly=Math.sin(a)*q*s;
  const d=Math.hypot(lx,ly);if(d>REACH){lx*=REACH/d;ly*=REACH/d;}
  return [round4(cx+lx*c-ly*sn),round4(cy+lx*sn+ly*c)];
 });
}
export function inclusionMarks(seed,{rim=JAWBREAKER.rim,plate=JAWBREAKER.plate,specks=JAWBREAKER.specks}={}){
 const J=JAWBREAKER,rand=prng(seed),total=PALETTE_WEIGHT.reduce((a,b)=>a+b,0),marks=[];
 const pick=(not=null)=>{for(;;){let v=rand()*total,i=0;while(v>=PALETTE_WEIGHT[i]){v-=PALETTE_WEIGHT[i];i++;}const c=JAWBREAKER_PALETTE[i];if(c!==not)return c;}};
 const inBand=()=>Math.sqrt(J.band[0]**2+rand()*(J.band[1]**2-J.band[0]**2));
 const splat=(r,a,body)=>{
  const s=body/2,cx=r*Math.cos(a),cy=r*Math.sin(a);
  // Mostly any direction; a few lean along the circumference (within about 30 degrees of it).
  const t=rand()<J.along?a+Math.PI/2+(rand()-.5)*1.05:rand()*Math.PI*2,stretch=1+.5*rand();
  const color=pick(),shape={tail:rand()<J.tail,spikes:rand()<J.spikes?1+Math.floor(rand()*2):0};
  marks.push({kind:'splat',points:blob(rand,cx,cy,s,t,stretch,shape),x:round4(cx),y:round4(cy),body:round4(body),angle:round4(t),color});
  // Two colours touching: a smaller blob of another colour on the first one's edge.
  if(rand()<J.pair){
   const d=s*(.7+.4*rand()),b=rand()*Math.PI*2,q=s*(.45+.3*rand()),px=cx+d*Math.cos(b),py=cy+d*Math.sin(b);
   marks.push({kind:'splat',points:blob(rand,px,py,q,rand()*Math.PI*2,1+.4*rand(),{spikes:rand()<J.spikes?1:0}),x:round4(px),y:round4(py),body:round4(2*q),angle:0,color:pick(color),pair:true});
  }
 };
 const size=(lo,hi,bias)=>lo+(hi-lo)*Math.pow(rand(),bias);
 for(let i=0;i<rim;i++)splat(inBand(),rand()*Math.PI*2,size(J.body[0],J.body[1],1.3));
 // The flight plate: sparse, smaller blobs, area-uniform out to plateTo (none in the very centre, under the stamp's middle).
 for(let i=0;i<plate;i++)splat(Math.sqrt(.01+rand()*(J.plateTo**2-.01)),rand()*Math.PI*2,size(J.body[0],J.body[1]*.75,1.6));
 for(let i=0;i<specks;i++){
  const r=rand()<J.speckRim?inBand():Math.sqrt(rand())*J.plateTo,a=rand()*Math.PI*2;
  marks.push({kind:'speck',x:round4(r*Math.cos(a)),y:round4(r*Math.sin(a)),radius:round4(.0035+.0045*rand()),color:pick()});
 }
 return marks;
}
