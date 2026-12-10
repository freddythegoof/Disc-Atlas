// FuZed construction on a renderer's own plastic material (docs/fuzed-construction.md, fuzed.mjs): the base plastic
// (the material's own colour: the plate tint on a clear copy) with the rim plastic inside the saw boundary and, for a
// Jawbreaker copy, its inclusions suspended in the base plastic. Lit by the material's own lighting model.
//
// Per fragment, from the per-vertex `fuzedCoord` (fuzedCoord(), below: radius as a share of R, cosine and sine of the
// angle in the disc's own frame, computed before a renderer moves or scales its geometry): the same saw test as
// fuzed.mjs sawMask, antialiased by its own screen derivative, so the boundary stays crisp at any size and has no seam
// (the tooth count is whole, so the pattern closes on itself). Inclusions come from one small texture per copy, drawn
// once (inclusionTexture, cached by seed) in the top-down frame, so both walls of a clear disc sample them at the same
// place: the far wall's marks show through the near wall with the disc's thickness between them (a little depth).
//
// On a clear copy (clear.mjs) the patch also sets `clearFragmentSolid`, how much of what lies behind a fragment its
// plastic hides: the rim plastic (FUZED_SAW.rimSolid) and the inclusions (their alpha); the clear carrier, the gullets
// and the lip stay clear. The clear passes read it only from a material that declares it (userData.clearFragmentSolid).
import * as THREE from 'three';
import {FUZED_SAW,JAWBREAKER,inclusionMarks,parseFuzed} from './fuzed.mjs';

const f=v=>Number(v).toFixed(5);
// The per-vertex coordinate. `geometry` attributes before any transform; R the disc's radius in its units. The disc's
// own frame is the lathe's: x and z (the photo maps x to its x and z to its y, photo.mjs).
export function fuzedCoord(position,R){
 const out=new Float32Array(position.count*4);
 for(let i=0;i<position.count;i++){
  const x=position.getX(i),z=position.getZ(i),r=Math.hypot(x,z);
  out[4*i]=r/R;out[4*i+1]=r?x/r:1;out[4*i+2]=r?z/r:0;out[4*i+3]=position.getY(i)/R;
 }
 return out;
}
export function addFuzedCoord(geometry,R){
 geometry.setAttribute('fuzedCoord',new THREE.BufferAttribute(fuzedCoord(geometry.attributes.position,R),4));
 return geometry;
}

// One copy's inclusions, drawn once into a canvas in the top-down frame (the disc's diameter spans the canvas). Cached by
// seed for the page; each material wraps the shared canvas in its own texture, uploaded once per renderer.
const CANVAS=512,canvases=new Map();
export function inclusionCanvas(seed){
 if(canvases.has(seed)){const c=canvases.get(seed);canvases.delete(seed);canvases.set(seed,c);return c;}
 const canvas=document.createElement('canvas');canvas.width=canvas.height=CANVAS;
 const g=canvas.getContext('2d'),half=CANVAS/2;
 g.clearRect(0,0,CANVAS,CANVAS);g.globalAlpha=JAWBREAKER.alpha;g.lineCap='round';
 for(const m of inclusionMarks(seed)){
  g.save();g.translate(half+m.x*half,half+m.y*half);g.rotate(m.angle);g.fillStyle=m.color;g.strokeStyle=m.color;
  const l=m.length*half,w=Math.max(1,m.width*half);
  if(m.kind==='fleck'){g.beginPath();g.ellipse(0,0,l/2,w/2,0,0,Math.PI*2);g.fill();}
  else{
   // A ribbon: a tapered sliver along a gentle curve, widest in the middle, with a fainter wisp trailing beside it.
   const c=m.bend*l*.5;
   g.beginPath();g.moveTo(-l/2,0);g.quadraticCurveTo(0,c-w,l/2,0);g.quadraticCurveTo(0,c+w,-l/2,0);g.fill();
   g.globalAlpha=JAWBREAKER.alpha*.45;g.beginPath();g.moveTo(-l*.35,w*.6);g.quadraticCurveTo(l*.1,c+w*1.6,l*.6,w*.9);g.quadraticCurveTo(l*.1,c+w*2.2,-l*.35,w*.6);g.fill();
  }
  g.restore();g.globalAlpha=JAWBREAKER.alpha;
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
   const texture=new THREE.CanvasTexture(inclusionCanvas(model.seed));texture.colorSpace=THREE.SRGBColorSpace;texture.anisotropy=4;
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
float fuzedTooth(float u){
 u=fract(u);
 if(u<${f(FUZED_SAW.back)})return pow(sin(u/${f(FUZED_SAW.back)}*1.5707963),1.6);
 if(u<${f(FUZED_SAW.back+FUZED_SAW.face)})return .5+.5*cos((u-${f(FUZED_SAW.back)})/${f(FUZED_SAW.face)}*3.1415927);
 return 0.;
}
`;
const MIX=`
{
 float fr=vFuzed.x,fa=atan(vFuzed.z,vFuzed.y);
 float fh=(fr-${f(FUZED_SAW.root)})/${f(FUZED_SAW.tip-FUZED_SAW.root)},fk=max(fh,0.);
 float fd=fuzedTooth(fa/6.2831853*${f(FUZED_SAW.teeth)}-${f(FUZED_SAW.rake)}*fk*fk)-fh;
 // The edge, a pixel wide wherever it falls: the saw's own level set, and the smooth inner circle.
 float fw=max(fwidth(fd),1e-4),fwr=max(fwidth(fr),1e-5);
 float fm=smoothstep(-fw,fw,fd)*smoothstep(${f(FUZED_SAW.inner)}-fwr,${f(FUZED_SAW.inner)}+fwr,fr);
 diffuseColor.rgb=mix(diffuseColor.rgb,fuzedRim,fm);
 clearFragmentSolid=fm*fuzedRimSolid;
 if(fuzedHasInclusions>.5){
  vec4 fi=texture2D(fuzedInclusions,vec2(.5+.5*fr*vFuzed.y,.5-.5*fr*vFuzed.z));
  diffuseColor.rgb=mix(diffuseColor.rgb,fi.rgb,fi.a);
  clearFragmentSolid=max(clearFragmentSolid,fi.a);
 }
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
