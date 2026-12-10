// FuZed construction (docs/fuzed-construction.md): Discraft's FuZed line molds two plastics into one disc. It is a
// CONSTRUCTION, a fact about one copy (its plastic), independent of the mold, the base plastic's finish (clear or opaque),
// the colours, any inclusion layer and the stamp. It is not Halo (one plastic dyed twice, halo.mjs) and not an overmold
// (a separate rim piece with a smooth circular seam, overmold.mjs): a FuZed copy's second plastic meets the first along
// a periodic saw boundary (the Buzzzsaw pattern).
//
// The saw is a MATERIAL boundary, never geometry: the mold's lathe is untouched. Read in the disc's own frame at radius
// r (a share of R) and angle a, the rim plastic fills a ring whose inner edge is a smooth circle (FUZED_SAW.inner) and
// whose outer edge is a row of asymmetric, raked teeth with rounded tips, separated by concave gullets of the base
// plastic that run out to a lip of base plastic at the edge. The same (r, a) test holds on every surface of the disc
// (top, rim wall, underside): the rim plastic is a volume through the disc's thickness (the underside is a conservative
// choice, flagged in the doc). The shader (fuzed-shader.mjs) evaluates the same function per fragment, so the
// boundary follows the rim in 3D at any size, with no texture seam.
//
// Jawbreaker (an INCLUSION layer, not stamp ink, glitter or confetti): coloured bits suspended in the clear carrier,
// sparse flecks across the plate and larger elongated ribbons near the rim. v1 draws them procedurally, laid out by a
// seed from the copy's id: an illustration of the plastic, never this copy's real inclusions (labelled so).
//
// Pure JS, no three.js and no DOM, so Node tests read it.

// Every FuZed option in source-data/bag-plastics.json (tests/fuzed-construction.mjs keeps the two in step).
export const FUZED_PLASTICS=Object.freeze(['Z FuZed','Jawbreaker Z FuZed']);
const NAMES=new Set(FUZED_PLASTICS.map(name=>name.toLowerCase()));
const norm=plastic=>typeof plastic==='string'?plastic.trim().replace(/\s+/g,' ').toLowerCase():'';
export const isFuzed=plastic=>NAMES.has(norm(plastic));
// The inclusion layer rides on the plastic name: Jawbreaker is Discraft's inclusion blend.
export const hasInclusions=plastic=>isFuzed(plastic)&&/\bjawbreaker\b/.test(norm(plastic));

// The saw, as shares of the disc's radius R and of one tooth's period. PROVISIONAL: no measured reference was available
// (no FuZed photo in the repo's fixtures, and product photos were not downloaded); every value below is an estimate
// to be checked by eye against a real disc (docs/fuzed-construction.md, "Measurements").
//  teeth: teeth around the disc. inner: the ring's smooth inner circle. root: the gullets' floor. tip: the teeth's
//  reach (beyond it, the clear lip). back: the share of a period the tooth's long back climbs over; face: the share its
//  short face drops over (the rest is the gullet's floor). rake: how far a tooth leans forward (in periods) at its tip,
//  growing with the square of its height, so each tooth curves. rimSolid: how much of what lies behind the rim plastic
//  it hides (1: opaque) on a clear copy.
export const FUZED_SAW=Object.freeze({teeth:18,inner:.74,root:.845,tip:.945,back:.62,face:.16,rake:.12,rimSolid:.9});
// An illustration default for the rim plastic when the copy has neither a picked rim colour nor a photo sample: the
// neon yellow of the Worlds Jawbreaker Z FuZed run (Freddy's brief), editable like the plastics' own defaults.
export const FUZED_DEFAULT_RIM='#e4ef1c';

// The tooth's height (0 at the gullet floor, 1 at the tip) at `u`, its place along one period (0 to 1): a long curved
// back rising to a rounded tip, a short steep face, then the gullet's rounded floor. Not symmetric: the saw has a direction.
export function toothProfile(u,{back=FUZED_SAW.back,face=FUZED_SAW.face}=FUZED_SAW){
 u=u-Math.floor(u);
 if(u<back)return Math.pow(Math.sin(u/back*Math.PI/2),1.6);
 if(u<back+face)return .5+.5*Math.cos((u-back)/face*Math.PI);
 return 0;
}
// Whether the rim plastic is at radius `r` (a share of R) and angle `a` (radians, in the disc's own frame): 1 or 0.
export function sawMask(r,a,saw=FUZED_SAW){
 if(r<saw.inner)return 0;
 const h=(r-saw.root)/(saw.tip-saw.root);
 if(h<=0)return 1;
 if(h>=1)return 0;
 const u=a/(2*Math.PI)*saw.teeth-saw.rake*h*h;
 return h<toothProfile(u,saw)?1:0;
}
// The saw's outer edge along a ray at angle `a`: the largest r with the rim plastic in it (the teeth's curve can hide a
// gullet behind a tooth's tip, so this walks outward rather than inverting the profile).
export function sawEdgeAt(a,saw=FUZED_SAW,steps=400){
 let edge=saw.root;
 for(let i=0;i<=steps;i++){const r=saw.root+(saw.tip-saw.root)*i/steps;if(sawMask(r,a,saw))edge=r;}
 return edge;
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
// laid out by a small PRNG from `seed`. Flecks: small, sparse, anywhere on the plate. Ribbons: larger, elongated along
// the circle (with a little wander), concentrated from the shoulder to the edge. The palette is the brief's.
export const JAWBREAKER_PALETTE=Object.freeze(['#e8336b','#d61f3c','#22c3e6','#1c2f8f','#2457d6','#f4f4f0','#f2e21b']);
export const JAWBREAKER=Object.freeze({flecks:110,ribbons:34,alpha:.88});
function prng(seed){let s=seed>>>0||1;return()=>{s^=s<<13;s>>>=0;s^=s>>>17;s^=s<<5;s>>>=0;return s/4294967296;};}
export function inclusionMarks(seed,{flecks=JAWBREAKER.flecks,ribbons=JAWBREAKER.ribbons}={}){
 const rand=prng(seed),pick=()=>JAWBREAKER_PALETTE[Math.floor(rand()*JAWBREAKER_PALETTE.length)],marks=[];
 for(let i=0;i<flecks;i++){
  // Area-uniform across the plate, out to the lip.
  const r=.97*Math.sqrt(rand()),a=rand()*Math.PI*2,size=.004+.007*rand();
  marks.push({kind:'fleck',x:r*Math.cos(a),y:r*Math.sin(a),length:size*(1+1.5*rand()),width:size,angle:rand()*Math.PI,color:pick()});
 }
 for(let i=0;i<ribbons;i++){
  // Biased outward: most from the shoulder to the lip.
  const r=.68+.29*Math.pow(rand(),.6),a=rand()*Math.PI*2,length=.05+.11*rand(),width=.012+.022*rand();
  marks.push({kind:'ribbon',x:r*Math.cos(a),y:r*Math.sin(a),length,width,angle:a+Math.PI/2+(rand()-.5)*.7,bend:(rand()-.5)*.8,color:pick()});
 }
 return marks;
}
