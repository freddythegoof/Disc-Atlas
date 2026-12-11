// FuZed construction on a renderer's own plastic material (docs/fuzed-construction.md, fuzed.mjs): the base plastic
// (the material's own colour: the plate tint on a clear copy) with the rim plastic inside the saw boundary and, for a
// Jawbreaker copy, its inclusions suspended in the base plastic. Lit by the material's own lighting model.
//
// Per fragment, from the per-vertex `fuzedCoord` (fuzedCoord(), below: radius as a share of R, cosine and sine of the
// angle in the disc's own frame, computed before a renderer moves or scales its geometry): the same saw test as
// fuzed.mjs sawMask (the rim plastic from the inner circle to the edge, less the blades), antialiased by its own screen
// derivative, so the boundary stays crisp at any size and has no seam (the blade count is whole, so the pattern closes
// on itself). Inclusions come from one small texture per copy, drawn once (inclusionCanvas, cached by seed) in the
// top-down frame, so every surface samples them at the same place. Only front faces draw them: on a clear disc the back
// wall's passes skip them, so each splat shows once, crisp, on the nearest surface (from below, the underside). They sit
// in the base plastic only; the rim plastic hides them.
//
// On a clear copy (clear.mjs) the patch also sets `clearFragmentSolid`, how much of what lies behind a fragment its
// plastic hides: the rim plastic (FUZED_SAW.rimSolid) and the inclusions (their alpha); the clear carrier and the blades
// stay clear. The clear passes read it only from a material that declares it (userData.clearFragmentSolid).
import * as THREE from 'three';
import {FUZED_SAW,inclusionMarks,parseFuzed} from './fuzed.mjs';

const f=v=>Number(v).toFixed(5);
// The per-vertex coordinate. `geometry` attributes before any transform; R the disc's radius in its units. The disc's
// own frame is the lathe's: x and z (the photo maps x to its x and z to its y, photo.mjs). The fourth number unrolls the
// rim's inner wall for the inclusions: that wall is near vertical, so a top-down sample would smear each splat down it
// into a bar. It is how far down the wall the vertex sits (a share of R; 0 everywhere else), and the inclusions read that
// much further out.
export function fuzedCoord(position,R,normal=null){
 const out=new Float32Array(position.count*4),inward=new Float32Array(position.count);
 let top=-Infinity;
 for(let i=0;i<position.count;i++){
  const x=position.getX(i),z=position.getZ(i),r=Math.hypot(x,z);
  out[4*i]=r/R;out[4*i+1]=r?x/r:1;out[4*i+2]=r?z/r:0;
  inward[i]=normal&&r>.6*R?Math.max(0,-(normal.getX(i)*x+normal.getZ(i)*z)/r):0;
  if(inward[i]>.5)top=Math.max(top,position.getY(i));
 }
 for(let i=0;i<position.count;i++)if(inward[i])out[4*i+3]=inward[i]**2*Math.max(0,top-position.getY(i))/R;
 return out;
}
export function addFuzedCoord(geometry,R){
 geometry.setAttribute('fuzedCoord',new THREE.BufferAttribute(fuzedCoord(geometry.attributes.position,R,geometry.attributes.normal),4));
 return geometry;
}

// One copy's inclusions, drawn once into a canvas in the top-down frame (the disc's diameter spans the canvas). Cached by
// seed for the page; each material wraps the shared canvas in its own texture, uploaded once per renderer.
const CANVAS=512,canvases=new Map();
export function inclusionCanvas(seed){
 if(canvases.has(seed)){const c=canvases.get(seed);canvases.delete(seed);canvases.set(seed,c);return c;}
 const canvas=document.createElement('canvas');canvas.width=canvas.height=CANVAS;
 const g=canvas.getContext('2d'),half=CANVAS/2;
 // Splatter (fuzed.mjs inclusionMarks): each splash's torn outline filled in solid, opaque colour, and the pinpoint specks
 // as small dots. No blur and no alpha: hard edges against the clear carrier (only the canvas's own one-pixel antialiasing).
 g.clearRect(0,0,CANVAS,CANVAS);g.filter='none';g.globalAlpha=1;
 for(const m of inclusionMarks(seed)){
  g.fillStyle=m.color;g.beginPath();
  if(m.kind==='speck')g.arc(half+m.x*half,half+m.y*half,Math.max(.75,m.radius*half),0,Math.PI*2);
  else m.points.forEach(([x,y],i)=>g[i?'lineTo':'moveTo'](half+x*half,half+y*half));
  g.closePath();g.fill();
 }
 canvases.set(seed,canvas);
 while(canvases.size>48)canvases.delete(canvases.keys().next().value);
 return canvas;
}
const blank=()=>{const t=new THREE.DataTexture(new Uint8Array(4),1,1);t.needsUpdate=true;return t;};

// Uniforms for one copy: set them per disc (setFuzed), share them with the material(s) they patch.
export function fuzedUniforms(){
 return {fuzedRim:{value:new THREE.Color(FUZED_SAW.rimSolid,FUZED_SAW.rimSolid,0)},fuzedRimSolid:{value:FUZED_SAW.rimSolid},
  fuzedInclusions:{value:blank()},fuzedHasInclusions:{value:0}};
}
// The stored model ('#rrggbb:j:seed', fuzed.mjs) into the uniforms. False when it does not parse.
export function setFuzed(uniforms,value){
 const model=parseFuzed(value);if(!model)return false;
 uniforms.fuzedRim.value.set(model.rim);
 const previous=uniforms.fuzedInclusions.value;
 if(model.inclusions&&globalThis.document){
  if(previous.userData?.seed!==model.seed){
   const texture=new THREE.CanvasTexture(inclusionCanvas(model.seed));texture.colorSpace=THREE.SRGBColorSpace;texture.anisotropy=1;
   texture.userData.seed=model.seed;uniforms.fuzedInclusions.value=texture;previous.dispose();
  }
  uniforms.fuzedHasInclusions.value=1;
 }else uniforms.fuzedHasInclusions.value=0;
 return true;
}
export const disposeFuzed=uniforms=>uniforms?.fuzedInclusions.value.dispose();
// Uniforms shared by every material of one copy's model across a page's many-disc scenes (the bag, the racks' pulled disc,
// the graveyard): set once, kept for the page (a bag holds few FuZed copies; each is one small texture).
const shared=new Map();
export function fuzedUniformsFor(model){
 let u=shared.get(model);
 if(!u){u=fuzedUniforms();if(!setFuzed(u,model))return null;shared.set(model,u);}
 return u;
}

const VERTEX='attribute vec4 fuzedCoord;\nvarying vec4 vFuzed;\n';
const FRAGMENT=`varying vec4 vFuzed;
uniform vec3 fuzedRim;
uniform float fuzedRimSolid;
uniform sampler2D fuzedInclusions;
uniform float fuzedHasInclusions;
float clearFragmentSolid=0.;
// Signed distance into the nearest blade at (r, angle), in periods: positive inside it. Inward of the tip the width goes
// negative with the same slope, so even the blade's centre line is outside it there (no half-pixel seam).
float fuzedBlade(float r,float a){
 float h=(r-${f(FUZED_SAW.tip)})/${f(1-FUZED_SAW.tip)},k=clamp(h,0.,1.);
 float w=h>0.?${f(FUZED_SAW.edge)}*sqrt(k*(2.-k)):${f(FUZED_SAW.edge)}*h;
 float u=a/6.2831853*${f(FUZED_SAW.teeth)}-(${f(FUZED_SAW.lean)})*pow(1.-k,${f(FUZED_SAW.bend)});
 return .5*w-abs(u-floor(u+.5));
}
`;
const MIX=`
{
 float fr=vFuzed.x,fa=atan(vFuzed.z,vFuzed.y);
 float fd=fuzedBlade(fr,fa);
 // The edge, a pixel wide wherever it falls: the blades' own level set, and the smooth inner circle.
 float fw=max(fwidth(fd),1e-4),fwr=max(fwidth(fr),1e-5);
 float fm=(1.-smoothstep(-fw,fw,fd))*smoothstep(${f(FUZED_SAW.inner)}-fwr,${f(FUZED_SAW.inner)}+fwr,fr);
 diffuseColor.rgb=mix(diffuseColor.rgb,fuzedRim,fm);
 clearFragmentSolid=fm*fuzedRimSolid;
 #ifndef FLIP_SIDED
 // Jawbreaker, on front faces only: a clear disc's back wall (a BackSide pass) skips them, so each splat draws once, crisp,
 // on the nearest surface (no offset ghost through the plate) and the back wall's passes do no texture work at all.
 if(fuzedHasInclusions>.5){
  // The fetch sits in uniform control flow (the test above is a uniform), so its implicit derivatives, and so its mip
  // level, are defined on every GPU. It used to sit behind the per-fragment fm<1 test, where they are not; textureGrad
  // with derivatives taken outside that test cost about 8% more per frame on SwiftShader than this. Suspended in the base
  // plastic only: the rim plastic hides them (the 1-fm below). vFuzed.w unrolls the rim's inner wall (fuzedCoord).
  float fs=.5*(fr+vFuzed.w);
  vec4 fi=texture2D(fuzedInclusions,vec2(.5+fs*vFuzed.y,.5-fs*vFuzed.z));
  float fa2=fi.a*(1.-fm);
  diffuseColor.rgb=mix(diffuseColor.rgb,fi.rgb,fa2);
  clearFragmentSolid=max(clearFragmentSolid,fa2);
 }
 #endif
}
`;
// Patch a plastic material (MeshStandard/MeshPhysical) in place, after whatever patch it already has. Its colour stays the
// base plastic's. The patched material declares clearFragmentSolid for the clear passes (clear.mjs).
export function patchFuzed(material,uniforms){
 const before=material.onBeforeCompile,key=material.customProgramCacheKey;
 material.onBeforeCompile=function(shader,renderer){
  before.call(this,shader,renderer);
  Object.assign(shader.uniforms,uniforms);
  shader.vertexShader=VERTEX+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvFuzed=fuzedCoord;');
  shader.fragmentShader=FRAGMENT+shader.fragmentShader.replace('#include <color_fragment>','#include <color_fragment>'+MIX);
 };
 material.customProgramCacheKey=function(){return key.call(this)+'|fuzed';};
 material.userData.fuzed=uniforms;material.userData.clearFragmentSolid=true;material.needsUpdate=true;
 return material;
}
