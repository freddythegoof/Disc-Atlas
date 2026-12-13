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
// short torn splats of solid colour throwing thin spikes, and pinpoint specks, dense in the outer band (in the clear blades and just inside the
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
// torn, hard-edged splashes of solid colour, like paint flicked off a brush, nearly all of them throwing thin spikes or
// hairs, often two colours touching; tiny pinpoint specks between them. Most of them sit in the outer band, just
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
// touching; drip, burst and shard: the share of each kind of splash (throwArms; the rest are plain splats); along: the
// share leaning along the circumference (the rest point anywhere).
export const JAWBREAKER=Object.freeze({rim:430,plate:12,specks:150,speckRim:.75,band:[.76,.99],plateTo:.68,body:[.028,.094],pair:.4,drip:.26,burst:.08,shard:.24,along:.3});
function prng(seed){let s=seed>>>0||1;return()=>{s^=s<<13;s>>>=0;s^=s>>>17;s^=s<<5;s>>>=0;return s/4294967296;};}
const round4=v=>Math.round(v*1e4)/1e4;
// One torn splash around (cx, cy): radius `s` (half its body), long axis at angle `t`, stretched by `stretch` along it. A
// single closed outline, walked round by angle and never smoothed: a lumpy, ragged core with up to three notches torn into
// it, and thin points thrown out of it. `arms` lists those, each {at, length (from the centre, share of R), base (half its
// width where it leaves the core), bend (how far round its tip swings), hair}: a spike tapers fast to its point; a hair
// stays thread-thin to a bent tip. Nothing reaches further than REACH from the centre, so
// even a long drip is at most about 16 mm end to end and never a ribbon.
const REACH=.075;
function splash(rand,cx,cy,s,t,stretch,arms){
 const n=11+Math.floor(rand()*5),out=[],c=Math.cos(t),sn=Math.sin(t);
 const put=(x,y)=>{const d=Math.hypot(x,y),k=d>REACH?REACH/d:1;out.push([round4(cx+(x*c-y*sn)*k),round4(cy+(x*sn+y*c)*k)]);};
 // The core's radius toward angle `a` (its own frame): an ellipse of the same area whatever the stretch.
 const long=Math.sqrt(stretch),core=a=>s/Math.hypot(Math.cos(a)/long,Math.sin(a)*long);
 // Two slow waves push whole sides in and out before the raggedness, so no core is round.
 const w2=.22*rand(),w3=.2*rand(),p2=rand()*6.28,p3=rand()*6.28,torn=1+Math.floor(rand()*3),steps=[];
 for(let i=0;i<n;i++){const a=(i+rand()*.75)/n*Math.PI*2;steps.push({a,q:(1+w2*Math.cos(2*a+p2)+w3*Math.cos(3*a+p3))*(.74+.48*rand())});}
 for(let i=0;i<torn;i++)steps[Math.floor(rand()*n)].q*=.45+.2*rand();
 for(const arm of arms)steps.push({a:((arm.at-t)%(Math.PI*2)+Math.PI*2)%(Math.PI*2),arm});
 steps.sort((p,q)=>p.a-q.a);
 for(const {a,q,arm} of steps){
  const r=core(a);
  if(!arm){put(Math.cos(a)*r*q,Math.sin(a)*r*q);continue;}
  // Out along one side of the arm, round its tip and back down the other, from inside the core.
  const ux=Math.cos(a),uy=Math.sin(a),from=r*.5,len=Math.max(arm.length,r*1.15);
  const along=(f,w)=>{const d=from+(len-from)*f,b=arm.bend*f*f*len;put(ux*d-uy*(b+w),uy*d+ux*(b+w));};
  along(0,-arm.base);along(.55,-arm.base*(arm.hair?.6:.36));along(1,0);along(.55,arm.base*(arm.hair?.6:.36));along(0,arm.base);
 }
 return out;
}
// The points a splash throws. Paint flicked off a brush flies one way, so most arms fan out round one heading: a shard
// throws none or one, a splat two to four spikes and often a hair, a drip one long drag, a burst (the rare one) all round.
function throwArms(rand,s,t,kind){
 const arms=[],spike=(at,lo,hi,wide=1)=>arms.push({at,length:Math.min(3.6*s,s*(lo+(hi-lo)*rand())+.012),base:(.007+.24*s*rand())*wide,bend:(rand()-.5)*.6,hair:false});
 const hair=at=>arms.push({at,length:Math.min(REACH,3.6*s,s*1.4+.02+.03*rand()),base:.0046,bend:(rand()-.5)*1.2,hair:true});
 const fan=spread=>t+(rand()-.5)*spread+(rand()<.25?Math.PI:0);
 if(kind==='shard'){if(rand()<.6)spike(fan(1),1.3,2);if(rand()<.4)hair(rand()*Math.PI*2);}
 else if(kind==='drip'){spike(t+(rand()-.5)*.3,2.4,3.4,1.8);spike(fan(2),1.2,2);if(rand()<.5)hair(fan(1.5));}
 else if(kind==='burst'){const n=6+Math.floor(rand()*3),turn=rand()*6.28;for(let k=0;k<n;k++)spike(turn+(k+(rand()-.5)*.9)/n*Math.PI*2,1.2,2.4,.8);hair(rand()*Math.PI*2);}
 else{for(let k=2+Math.floor(rand()*3);k>0;k--)spike(fan(2.2),1.5,2.7);for(let k=Math.floor(rand()*3);k>0;k--)hair(fan(3));}
 return arms;
}
export function inclusionMarks(seed,{rim=JAWBREAKER.rim,plate=JAWBREAKER.plate,specks=JAWBREAKER.specks}={}){
 const J=JAWBREAKER,rand=prng(seed),total=PALETTE_WEIGHT.reduce((a,b)=>a+b,0),marks=[];
 const pick=(not=null)=>{for(;;){let v=rand()*total,i=0;while(v>=PALETTE_WEIGHT[i]){v-=PALETTE_WEIGHT[i];i++;}const c=JAWBREAKER_PALETTE[i];if(c!==not)return c;}};
 const inBand=()=>Math.sqrt(J.band[0]**2+rand()*(J.band[1]**2-J.band[0]**2));
 const splat=(r,a,body)=>{
  const s=body/2,cx=r*Math.cos(a),cy=r*Math.sin(a),roll=rand(),kind=roll<J.drip?'drip':roll<J.drip+J.burst?'burst':roll<J.drip+J.burst+J.shard?'shard':'splat';
  // Mostly any direction; a few lean along the circumference (within about 30 degrees of it).
  const t=rand()<J.along?a+Math.PI/2+(rand()-.5)*1.05:rand()*Math.PI*2,stretch=kind==='burst'?1+.3*rand():1.2+rand();
  const color=pick();
  marks.push({kind:'splat',points:splash(rand,cx,cy,s,t,stretch,throwArms(rand,s,t,kind)),x:round4(cx),y:round4(cy),body:round4(body),angle:round4(t),color});
  // Two colours touching: a smaller splash of another colour on the first one's edge.
  if(rand()<J.pair){
   const d=s*(.7+.4*rand()),b=rand()*Math.PI*2,q=s*(.45+.3*rand()),px=cx+d*Math.cos(b),py=cy+d*Math.sin(b),u=rand()*Math.PI*2;
   marks.push({kind:'splat',points:splash(rand,px,py,q,u,1.1+.6*rand(),throwArms(rand,q,u,'splat')),x:round4(px),y:round4(py),body:round4(2*q),angle:0,color:pick(color),pair:true});
  }
 };
 const size=(lo,hi,bias)=>lo+(hi-lo)*Math.pow(rand(),bias);
 for(let i=0;i<rim;i++)splat(inBand(),rand()*Math.PI*2,size(J.body[0],J.body[1],1.1));
 // The flight plate: sparse, smaller blobs, area-uniform out to plateTo (none in the very centre, under the stamp's middle).
 for(let i=0;i<plate;i++)splat(Math.sqrt(.01+rand()*(J.plateTo**2-.01)),rand()*Math.PI*2,size(J.body[0],J.body[1]*.62,1.6));
 for(let i=0;i<specks;i++){
  const r=rand()<J.speckRim?inBand():Math.sqrt(rand())*J.plateTo,a=rand()*Math.PI*2;
  marks.push({kind:'speck',x:round4(r*Math.cos(a)),y:round4(r*Math.sin(a)),radius:round4(.0035+.0045*rand()),color:pick()});
 }
 return marks;
}
