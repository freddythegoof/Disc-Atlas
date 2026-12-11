// Photos never leave the browser until reduced to a bounded, metadata-free circular WebP.
import {delightPixels,rimColor,bandColor,bandModel,sawColor,plateColor,trueColorRead} from './disc-albedo.mjs';
import {encodeHalo} from './disc3d/halo.mjs';
import {shapeForDisc,shapeFrame} from './disc3d/shape.mjs';
import {isOvermold} from './disc3d/overmold.mjs';
import {photoLook,setPhotoLook,savePhotoStamp} from './disc3d/photo-stamps.mjs';
import {registration,throughH,CENTRE_CAP,STRETCH_CAP} from './disc-register.mjs';
import {photoGate,photoDiameter} from './disc-photo-qa.mjs';
export const PHOTO_BYTES=512*1024,PHOTO_SIZE=1024;
export const photoURL=item=>item?.texture_key?'/api/bag/discs/'+encodeURIComponent(item.id)+'/photo?v='+encodeURIComponent(item.texture_key):null;
// Inverse projective crop. Aspect repairs mild ellipse foreshortening; perspective adjusts near/far scale.
// `angle` only orients that tilt correction (with aspect 1 and no perspective it moves nothing). `rotate`
// levels the stamp: the crop turns by that many degrees, clockwise as seen in the aligner. At 0 it is skipped
// outright, so an unrotated crop is the same arithmetic, and the same bytes, as before it existed.
// `H` (docs/photo-adder-rework.md): a registration from disc-register.mjs, the unit disc onto the photo in shares of its
// width and height; it replaces the framing options (rotate still applies first).
export function photoPoint(x,y,{width,height,scale=.94,aspect=1,perspective=0,angle=0,cx=.5,cy=.5,rotate=0,H=null}){
 const inside=x*x+y*y<=1;
 if(rotate){const t=rotate*Math.PI/180,c=Math.cos(t),s=Math.sin(t);[x,y]=[x*c+y*s,y*c-x*s];}
 if(H){const d=H[6]*x+H[7]*y+H[8];return {x:(H[0]*x+H[1]*y+H[2])/d*width,y:(H[3]*x+H[4]*y+H[5])/d*height,inside};}
 const r=Math.min(width,height)*scale/2,a=angle*Math.PI/180,c=Math.cos(a),s=Math.sin(a),u=x*c+y*s,v=-x*s+y*c,k=1+perspective*v;
 return {x:cx*width+(u*c-v*aspect*s)*r/k,y:cy*height+(u*s+v*aspect*c)*r/k,inside};
}
// Labels from phone pickers may be empty or wrong. Only recognized raster bytes get decoded.
export function sniffPhotoFormat(bytes){
 const text=(at,n)=>String.fromCharCode(...bytes.subarray(at,at+n));
 if(bytes[0]===0xff&&bytes[1]===0xd8)return 'image/jpeg';
 if(bytes.length>=8&&[137,80,78,71,13,10,26,10].every((v,i)=>bytes[i]===v))return 'image/png';
 if(bytes.length>=12&&text(0,4)==='RIFF'&&text(8,4)==='WEBP')return 'image/webp';
 // ISO BMFF ftyp: major brand, minor version (not a brand), compatible brands.
 // Inspect bounded leading boxes as well as the usual ftyp at offset zero.
 const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
 for(let at=0;at+8<=bytes.length;){
  let size=view.getUint32(at),header=8;
  if(size===1){if(at+16>bytes.length)return null;size=Number(view.getBigUint64(at+8));header=16;}
  if(size===0)size=bytes.length-at;
  if(size<header||size>bytes.length-at)return null;
  if(text(at+4,4)==='ftyp'){
   if(size<header+8||(size-header-8)%4)return null;
   const brands=[text(at+header,4)];
   for(let i=at+header+8;i<at+size;i+=4)brands.push(text(i,4));
   if(brands.some(b=>b==='avif'||b==='avis'))return null;
   return brands.some(b=>/^(heic|heix|hevc|hevx|heim|heis|hevm|hevs|mif1|msf1)$/.test(b))?'image/heic':null;
  }
  at+=size;
 }
 return null;
}
function checkPhotoSize(width,height){
 if(width*height>60e6)throw new RangeError('Choose a photo smaller than 60 megapixels.');
}
async function canvasBitmap(canvas){
 try{return await createImageBitmap(canvas);}catch{
  // Some Safari versions decode in <img> but lack bitmap support. A canvas is also a
  // drawable source; give it the same release contract used by the editor.
  canvas.close=()=>{canvas.width=canvas.height=0;};return canvas;
 }
}
async function elementBitmap(file){
 const url=URL.createObjectURL(file),image=new Image();
 try{
  image.src=url;await image.decode();checkPhotoSize(image.naturalWidth,image.naturalHeight);
  const canvas=document.createElement('canvas');canvas.width=image.naturalWidth;canvas.height=image.naturalHeight;
  canvas.getContext('2d').drawImage(image,0,0);return await canvasBitmap(canvas);
 }finally{image.removeAttribute('src');URL.revokeObjectURL(url);}
}
let heifModule;
async function heicBitmap(file){
 // No import, download or WASM initialization until both native HEIC paths fail.
 const lib=await (heifModule||=import('./vendor/libheif/libheif-bundle-1.23.5.mjs')
  .then(({default:factory})=>factory()).catch(error=>{heifModule=null;throw error;}));
 const decoder=new lib.HeifDecoder();let images=[];
 try{
  images=decoder.decode(new Uint8Array(await file.arrayBuffer()));
  const image=images.find(i=>i.is_primary())||images[0];
  if(!image)throw Error('No HEIC image');
  const width=image.get_width(),height=image.get_height();checkPhotoSize(width,height);
  const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;
  const ctx=canvas.getContext('2d'),pixels=ctx.createImageData(width,height);
  const decoded=await new Promise((resolve,reject)=>image.display(pixels,data=>data?resolve(data):reject(Error('HEIC decode failed'))));
  ctx.putImageData(decoded,0,0);return await canvasBitmap(canvas);
 }finally{
  for(const image of images)image.free();
  if(decoder.decoder)lib.heif_context_free(decoder.decoder);
 }
}
export async function decodePhoto(file){
 if(!file||file.size>30*1024*1024)throw Error('Choose a JPG, PNG, WebP or HEIC photo up to 30 MB.');
 const format=sniffPhotoFormat(new Uint8Array(await file.slice(0,4096).arrayBuffer()));
 if(!format)throw Error('Choose a JPG, PNG, WebP or HEIC photo up to 30 MB.');
 // MIME is only a hint; give native decoders the format the bytes actually contain.
 const source=file.type===format?file:file.slice(0,file.size,format);
 let bitmap;try{bitmap=await createImageBitmap(source);}catch{/* Try the native image element next. */}
 if(bitmap){
  try{checkPhotoSize(bitmap.width,bitmap.height);return bitmap;}catch(error){bitmap.close();throw error;}
 }
 try{return await elementBitmap(source);}catch(error){if(error instanceof RangeError)throw error;}
 if(format==='image/heic'){
  try{return await heicBitmap(source);}catch(error){if(error instanceof RangeError)throw error;}
  throw Error('This HEIC photo could not open in this browser. Try Safari, or set Camera → Formats to Most Compatible and take a new photo.');
 }
 throw Error('This '+format.slice(6).toUpperCase()+' photo could not open. It may be damaged; choose another photo.');
}
// A 2048px working copy bounds memory and sampling cost even for large phone photos. Kept per decoded
// photo (an ImageBitmap never changes), so the aligner's live preview does not re-read millions of pixels
// on every drag. A canvas source can be redrawn, so it is always read afresh. A larger `limit` (a photo stamp's
// read of the original) is made for that one read and never kept.
const workingCopies=new WeakMap();
function workingCopy(image,limit=2048){
 const keep=limit===2048&&typeof ImageBitmap!=='undefined'&&image instanceof ImageBitmap;
 let copy=keep&&workingCopies.get(image);if(copy)return copy;
 const input=document.createElement('canvas'),ratio=Math.min(1,limit/Math.max(image.width,image.height));
 input.width=Math.round(image.width*ratio);input.height=Math.round(image.height*ratio);
 const g=input.getContext('2d',{willReadFrequently:true});g.drawImage(image,0,0,input.width,input.height);
 copy={data:g.getImageData(0,0,input.width,input.height).data,w:input.width,h:input.height};if(keep)workingCopies.set(image,copy);
 return copy;
}
export function photoCanvas(image,options={},size=PHOTO_SIZE,limit=2048){
 const {data:source,w,h}=workingCopy(image,limit),out=document.createElement('canvas');out.width=out.height=size;
 const ctx=out.getContext('2d'),pixels=ctx.createImageData(size,size);
 for(let j=0;j<size;j++)for(let i=0;i<size;i++){
  const x=(i+.5)/size*2-1,y=(j+.5)/size*2-1,p=photoPoint(x,y,{...options,width:w,height:h});
  if(!p.inside||p.x<0||p.y<0||p.x>=w-1||p.y>=h-1)continue;
  const a=Math.floor(p.x),b=Math.floor(p.y),fx=p.x-a,fy=p.y-b,k=(j*size+i)*4;
  for(let c=0;c<4;c++)pixels.data[k+c]=(source[(b*w+a)*4+c]*(1-fx)+source[(b*w+a+1)*4+c]*fx)*(1-fy)+(source[((b+1)*w+a)*4+c]*(1-fx)+source[((b+1)*w+a+1)*4+c]*fx)*fy;
  pixels.data[k+3]=Math.round(pixels.data[k+3]*Math.min(1,(1-Math.hypot(x,y))*size/2));
 }
 ctx.putImageData(pixels,0,0);return out;
}
// The crop with the photo's lighting removed (disc-albedo.mjs), and the plate colour it measured.
export function albedoCanvas(image,options={},size=PHOTO_SIZE){
 const canvas=photoCanvas(image,options,size),ctx=canvas.getContext('2d'),pixels=ctx.getImageData(0,0,size,size);
 // The rim, like the plate colour, is measured before the glare pass: matched colours never depend on it.
 const {color,rim=null,band=null,halo=null,saw=null}=delightPixels(pixels.data,size,{rimInner:options.rimInner||null,bandInner:options.bandInner||null});
 // The plastic's true colour (disc-albedo.mjs trueColor), a one-piece mold's rim band, read with the plate colour, before
 // the glare pass as the others are. The sheet stores it for every copy but a Halo's (my-bag.js).
 const read=options.rimInner||options.trueColor===false?null:trueColorRead(pixels.data,size,color);
 ctx.putImageData(pixels,0,0);
 return {canvas,color,photoRimColor:rim,bandColor:band,sawColor:saw,haloModel:encodeHalo(halo),photoTrueColor:read?.color??null,trueColorRefused:read?.refused??null};
}
// A saved texture turned for levelling: resampled only, and its rim measured again as on its first save.
function levelCanvas(image,options,size){
 const canvas=photoCanvas(image,options,size);
 const data=options.rimInner||options.bandInner||options.trueColor!==false?canvas.getContext('2d').getImageData(0,0,size,size).data:null;
 const halo=options.bandInner?bandModel(data,size,options.bandInner):null,read=options.rimInner||options.trueColor===false?null:trueColorRead(data,size,plateColor(data,size));
 return {canvas,color:null,photoRimColor:options.rimInner?rimColor(data,size,options.rimInner):null,bandColor:options.bandInner?(halo?halo.dye:bandColor(data,size,options.bandInner)):null,sawColor:options.bandInner?sawColor(data,size,options.bandInner):null,haloModel:encodeHalo(halo),
  photoTrueColor:read?.color??null,trueColorRefused:read?.refused??null};
}
// The true colour read from a stored texture's pixels (the one-click game asset, which has them decoded): a one-piece
// mold's rim band against its plate colour, {color, refused} as disc-albedo.mjs trueColorRead gives it.
export function storedTrueColor(image){
 const size=Math.min(PHOTO_SIZE,image.width),canvas=document.createElement('canvas');canvas.width=canvas.height=size;
 const ctx=canvas.getContext('2d',{willReadFrequently:true});ctx.drawImage(image,0,0,size,size);
 try{const data=ctx.getImageData(0,0,size,size).data;return trueColorRead(data,size,plateColor(data,size));}
 finally{canvas.width=canvas.height=0;}
}
let canvasWebP,webpModule;
const canvasBlob=(canvas,quality)=>new Promise(resolve=>canvas.toBlob(resolve,'image/webp',quality));
function supportsCanvasWebP(){
 return canvasWebP||= (async()=>{
  const canvas=document.createElement('canvas');canvas.width=canvas.height=1;
  try{const blob=await canvasBlob(canvas,.86);return blob?blob.type==='image/webp':null;}
  finally{canvas.width=canvas.height=0;}
 })();
}
async function fallbackWebP(canvas,quality){
 let codec;
 try{codec=await (webpModule||=import('./disc-webp.mjs').catch(error=>{webpModule=null;throw error;}));}
 catch(error){throw Error('Local WebP encoder could not load. Check your connection and reload this page.',{cause:error});}
 // Only the already cropped, de-lit pixels reach the encoder. Never original bytes or metadata.
 return codec.encodeWebP(canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height),quality);
}
// Resolves to {blob, color, photoRimColor, bandColor, haloModel}. Sample the rim (an overmold, `rimInner`) or the
// Halo band (a one-piece mold, `bandInner`: its dye and, v2, its wash and dye front) once from the first (1024px)
// processed pixels,
// retaining that value even if upload compression needs a smaller image.
// {albedo:false} is for re-levelling a saved photo: its pixels are already the albedo, so they are only
// resampled (no second delighting) and no plate colour is measured. Its rim is sampled again, as it was when
// first saved, so levelling keeps the matched rim. It never encodes larger than the source.
export async function preparePhoto(image,options={},{albedo=true}={}){
 let native=await supportsCanvasWebP(),encoded=0,empty=0,photoRimColor=null,band=null,saw=null,halo=null,photoTrueColor=null,trueColorRefused=null;
 const sizes=albedo?[1024,768,512]:[1024,768,512].filter(size=>size<=Math.max(512,image.width));
 for(const size of sizes){
  const first=size===sizes[0],crop=first?options:{...options,rimInner:null,bandInner:null,trueColor:false};
  const {canvas,color,photoRimColor:sample,bandColor:bandSample,sawColor:sawSample,haloModel:haloSample,photoTrueColor:trueSample,trueColorRefused:refusal}=albedo?albedoCanvas(image,crop,size):levelCanvas(image,crop,size);
  if(first){photoRimColor=sample;band=bandSample;saw=sawSample;halo=haloSample;photoTrueColor=trueSample;trueColorRefused=refusal;}
  try{
   for(const quality of [.86,.72,.56,.4]){
    let blob=native===false?await fallbackWebP(canvas,quality):await canvasBlob(canvas,quality);
    // A null result is an encode failure, not evidence that WebP is unsupported.
    if(blob&&blob.type!=='image/webp'){native=false;blob=await fallbackWebP(canvas,quality);}
    if(!blob){empty++;continue;}
    encoded++;if(blob.size<=PHOTO_BYTES)return {blob,color,photoRimColor,bandColor:band,sawColor:saw,haloModel:halo,photoTrueColor,trueColorRefused};
   }
  }finally{canvas.width=canvas.height=0;}
 }
 if(!encoded)throw Error('The browser returned no image data while encoding this photo. Close other tabs and retry.');
 throw Error('The encoded photo still exceeds 512 KiB at 512 pixels and 40% quality.'+(empty?' The browser also returned empty encoding results.':''));
}
export async function processPhoto(image,options={}){return (await preparePhoto(image,options)).blob;}

// Photo stamps (docs/photo-stamp-assets.md): the disc's printed design as a tintable stamp asset (white, the design in
// alpha), the shape the stock stamps use, with its placement. Read from the original at STAMP_SIZE through a working
// copy as large as the photo allows: the stored texture's 1024 px, cut from a 2048 px working copy, is what blurs an
// illustrated stamp's line work. `plate`: the plate's reach as a share of the radius (plateRatio).
export const STAMP_SIZE=2048;
// v3 (docs/photo-stamp-sync.md): Freddy's phone sat on "Making the game asset…" for good, with no error. No step of
// making an asset may wait forever: each has a limit (generous, for a slow phone), and the sheet names the step it is
// on, so a stall says where it is. Tests shorten them.
export const MAKE_LIMITS={extract:180000,encode:90000,save:90000};
const within=(promise,ms,message)=>new Promise((resolve,reject)=>{
 const timer=setTimeout(()=>reject(Error(message)),ms);
 promise.then(value=>{clearTimeout(timer);resolve(value);},error=>{clearTimeout(timer);reject(error);});
});
// A canvas encode that never calls back counts as no image data (null), like an empty one.
const stampBlob=(canvas,type,quality)=>within(new Promise(r=>canvas.toBlob(r,type,quality)),MAKE_LIMITS.encode,'').catch(()=>null);
function extractStamp(pixels,size,plate,color=false,stored=false,clear=false,seeThrough=false){
 const slow='Finding the stamp took too long on this device. Try again, or make it on a computer: it shows here too.';
 const inline=()=>import('./disc-stamp-worker.mjs').then(m=>m.extract(pixels,size,plate,{color,stored,clear,seeThrough}));
 let worker;try{worker=new Worker(new URL('./disc-stamp-worker.mjs',import.meta.url),{type:'module'});}catch{return within(inline(),MAKE_LIMITS.extract,slow);}
 return within(new Promise((resolve,reject)=>{
  worker.onmessage=({data})=>{worker.terminate();if(data.error)reject(Error(data.error));else resolve(data.result);};
  // A browser that cannot start a module worker does the same work here.
  worker.onerror=event=>{event.preventDefault?.();worker.terminate();inline().then(resolve,reject);};
  worker.postMessage({pixels:pixels.buffer,size,plate,color,stored,clear,seeThrough});
 }),MAKE_LIMITS.extract,slow).catch(error=>{worker.terminate();throw error;});
}
// The one-dot aligner's automatic fit (docs/photo-adder-rework.md; disc-register.mjs autoRegister) on the photo's
// working copy, off the page's thread like the extraction, since each candidate centre's stamp is read. Bounded: a
// device that cannot finish it frames the photo by hand.
export const FIT_LIMIT=60000;
function fitDisc(image,plate){
 const {data,w,h}=workingCopy(image);
 const inline=()=>import('./disc-stamp-worker.mjs').then(m=>m.register(data,w,h,plate));
 let worker;try{worker=new Worker(new URL('./disc-stamp-worker.mjs',import.meta.url),{type:'module'});}catch{return within(inline(),FIT_LIMIT,'slow');}
 return within(new Promise((resolve,reject)=>{
  worker.onmessage=({data:m})=>{worker.terminate();if(m.error)reject(Error(m.error));else resolve(m.result);};
  worker.onerror=event=>{event.preventDefault?.();worker.terminate();inline().then(resolve,reject);};
  worker.postMessage({pixels:data,plate,register:{w,h}});
 }),FIT_LIMIT,'slow').catch(error=>{worker.terminate();throw error;});
}
// v2 (docs/photo-stamp-color-assets.md): with `color`, the same read also gives the full-colour asset (`color`: its blob
// and placement), the stamp's own colours flattened like print (disc-stamp-color.mjs). The one-ink asset is made
// exactly as without it.
// `stage(name)` reports each step as it starts ('extract', 'ink', 'color'), for the sheet's status line.
// v3.1 (docs/photo-stamp-one-click.md): `stored`: `image` is the disc's stored texture (already de-lit once, at upload),
// read with the level framing, not a camera original.
// `clear`: the disc is clear plastic (docs/clear-plastic-discs.md): the stamp's shadow, seen through it, is taken out.
// The capture gate (disc-photo-qa.mjs, docs/stamp-pipeline-v2.md §11) reads the same crop first: `retake` holds its
// prompts, on the result, or on the error when the asset could not be made. They never stop a make.
export async function photoStampAsset(image,options={},{plate=.8,color=false,stored=false,clear=false,seeThrough=clear,colorBytes=COLOR_STAMP_BYTES,stage=()=>{}}={}){
 const size=STAMP_SIZE,canvas=photoCanvas(image,options,size,2*STAMP_SIZE);
 const pixels=canvas.getContext('2d').getImageData(0,0,size,size).data;canvas.width=canvas.height=0;
 // A stored texture's size says nothing of the camera's: only an original is read for resolution and fill.
 // The gate is advisory: when its analysis fails (a scratch array the device will not allocate, say) the make goes on
 // into extraction with no prompts.
 let retake=[];
 try{retake=photoGate(pixels,size,{plate,original:stored?null:{diameter:photoDiameter(options,image.width,image.height),shortSide:Math.min(image.width,image.height)}}).prompts;}
 catch{/* No prompts: the make itself is unchanged. */}
 try{return await stampAsset(pixels,size,{plate,color,stored,clear,seeThrough,colorBytes,stage,retake});}
 catch(error){if(error&&typeof error==='object')error.retake=retake;throw error;}
}
async function stampAsset(pixels,size,{plate,color,stored,clear,seeThrough,colorBytes,stage,retake}){
 stage('extract');
 const result=await extractStamp(pixels,size,plate,color,stored,clear,seeThrough),a=result.alpha,c=size/2;stage('ink');
 // The asset is the smallest centred square holding all of the design: no texture spent on bare plate.
 let reach=0,x0=size,y0=size,x1=-1,y1=-1;
 for(let j=0;j<size;j++)for(let i=0;i<size;i++)if(a[j*size+i]){reach=Math.max(reach,Math.hypot(i+.5-c,j+.5-c));x0=Math.min(x0,i);x1=Math.max(x1,i);y0=Math.min(y0,j);y1=Math.max(y1,j);}
 if(x1<0)throw Error('No stamp showed up on this photo. Try a sharper photo, taken square on.');
 const half=Math.min(c,Math.ceil(reach)+2),side=2*half,from=c-half,out=document.createElement('canvas');out.width=out.height=side;
 // A single-ink stamp is the stock format, white with the design in alpha. A layered one is opaque, its fills, lines and
 // solid elements in red, green and blue (stamp.mjs inks them), so nothing is lost to premultiplied alpha.
 const g=out.getContext('2d'),img=g.createImageData(side,side),L=result.layers,byte=v=>Math.round(255*Math.min(1,Math.max(0,v)));
 for(let j=0;j<side;j++)for(let i=0;i<side;i++){const k=(j*side+i)*4,p=(j+from)*size+i+from;
  if(L){img.data[k]=byte(L.fill[p]);img.data[k+1]=byte(L.line[p]);img.data[k+2]=byte(L.solid[p]);img.data[k+3]=255;}
  else{img.data[k]=img.data[k+1]=img.data[k+2]=255;img.data[k+3]=a[p];}}
 g.putImageData(img,0,0);
 // v3 (docs/photo-stamp-sync.md): the account keeps it within INK_STAMP_BYTES; one past that steps down in resolution as
 // the colour asset does, its placement unchanged. No stamp measured so far comes near it (the DD3's is 1.64 MB).
 let blob=await stampBlob(out,'image/png'),smaller=null;
 try{
  for(let scale=.8;blob&&blob.size>INK_STAMP_BYTES&&scale>.3;scale*=.8){
   smaller??=document.createElement('canvas');smaller.width=smaller.height=Math.round(side*scale);
   const s=smaller.getContext('2d');s.clearRect(0,0,smaller.width,smaller.height);s.imageSmoothingQuality='high';s.drawImage(out,0,0,smaller.width,smaller.height);
   blob=await stampBlob(smaller,'image/png');
  }
 }finally{out.width=out.height=0;if(smaller)smaller.width=smaller.height=0;}
 if(!blob)throw Error('The browser returned no image data for the stamp. Close other tabs and retry.');
 if(blob.size>INK_STAMP_BYTES)throw Error('This stamp is too detailed to keep as a game asset. Try a photo with less around the stamp.');
 // The stock placement rule (stamp.mjs): the texture spans side/size of the disc's diameter.
 const ink=Math.max(x1-x0+1,y1-y0+1);
 // `color` is null when the colour asset could not be kept within its budget: the one-ink asset stands alone.
 return {blob,placement:{diameterFraction:ink/size,assetInkFraction:ink/side},layered:result.layered,plateColor:result.plateColor,coverage:result.coverage,stats:result.stats,retake,
  ...result.color&&{color:(stage('color'),await colorStampBlob(result.color.rgba,size,colorBytes))}};
}
// The colour asset: the smallest centred square holding all of it, as WebP (lossy colour, its alpha kept exact), which
// keeps it near the one-ink asset's size; the bundled encoder stands in where the canvas cannot write WebP. It never
// exceeds `limit` (COLOR_STAMP_BYTES): past quality 0.7 the image steps down in resolution, which leaves its placement
// as it is (the texture spans the same share of the disc at any resolution); one still too large is not kept (null).
// v3: workers/stamps.mjs holds the same budgets (STAMP_LIMITS).
const COLOR_STAMP_BYTES=1.5*1024*1024,INK_STAMP_BYTES=2*1024*1024;
async function colorStampBlob(rgba,size,limit=COLOR_STAMP_BYTES){
 const c=size/2;let reach=0,x0=size,y0=size,x1=-1,y1=-1;
 for(let j=0;j<size;j++)for(let i=0;i<size;i++)if(rgba[4*(j*size+i)+3]){reach=Math.max(reach,Math.hypot(i+.5-c,j+.5-c));x0=Math.min(x0,i);x1=Math.max(x1,i);y0=Math.min(y0,j);y1=Math.max(y1,j);}
 if(x1<0)throw Error('No stamp showed up on this photo. Try a sharper photo, taken square on.');
 const half=Math.min(c,Math.ceil(reach)+2),side=2*half,from=c-half,out=document.createElement('canvas');out.width=out.height=side;
 const g=out.getContext('2d'),img=g.createImageData(side,side);
 for(let j=0;j<side;j++)img.data.set(rgba.subarray(4*((j+from)*size+from),4*((j+from)*size+from+side)),4*j*side);
 g.putImageData(img,0,0);
 let blob=null,smaller=null;
 // v3: should neither the canvas nor the bundled encoder write WebP (the encoder failed to load), a PNG under the same
 // budget stands in; the account and every renderer take either.
 // Each try is bounded (MAKE_LIMITS.encode): an encoder that never answers is one that failed.
 const encode=async(canvas,quality)=>{
  let b=await within(supportsCanvasWebP(),MAKE_LIMITS.encode,'').catch(()=>null)===false?null:await stampBlob(canvas,'image/webp',quality);
  if(!b||b.type!=='image/webp')b=await within(fallbackWebP(canvas,quality),MAKE_LIMITS.encode,'').catch(()=>stampBlob(canvas,'image/png'));
  return b;
 };
 try{
  for(const quality of [.9,.8,.7]){blob=await encode(out,quality);if(blob&&blob.size<=limit)break;}
  for(let scale=.8;blob&&blob.size>limit&&scale>.3;scale*=.8){
   smaller??=document.createElement('canvas');smaller.width=smaller.height=Math.round(side*scale);
   const s=smaller.getContext('2d');s.clearRect(0,0,smaller.width,smaller.height);s.imageSmoothingQuality='high';s.drawImage(out,0,0,smaller.width,smaller.height);
   blob=await encode(smaller,.7);
  }
 }finally{out.width=out.height=0;if(smaller)smaller.width=smaller.height=0;}
 if(!blob)throw Error('The browser returned no image data for the stamp. Close other tabs and retry.');
 if(blob.size>limit)return null;
 const ink=Math.max(x1-x0+1,y1-y0+1);
 return {blob,placement:{diameterFraction:ink/size,assetInkFraction:ink/side}};
}

// The flight plate's edge as a share of the disc's radius: where the photo stops on the model (the shoulder,
// or an overmold's inner seam). Drawn as a guide so the user can see what will land on the plate.
function plateRatio(d){
 try{
  const resolved=d&&shapeForDisc({model:d.model3d||null,specs:d.specs||null,flight:{speed:d.speed,turn:d.turn,fade:d.fade}});
  if(!resolved)return .8;
  const {R,Rs,Ri}=shapeFrame(resolved.shape);
  return (isOvermold({overmold:typeof d.overmold==='boolean'?d.overmold:undefined,manufacturer:d.manufacturer,record:d.name})?Ri:Rs)/R;
 }catch{return .8;}
}
// Where a Halo copy's dyed band begins, as a share of the radius: the rim seam (R − PDGA rim width), the
// same seam the model splits the band at. The photo itself still stops at the shoulder.
function bandRatio(d){
 try{
  const resolved=d&&shapeForDisc({model:d.model3d||null,specs:d.specs||null,flight:{speed:d.speed,turn:d.turn,fade:d.fade}});
  if(!resolved)return null;
  const {R,Ri}=shapeFrame(resolved.shape);return Ri/R;
 }catch{return null;}
}

// The aligner's live view, in the crop's own coordinates but reaching a little past the circle so an
// off-centre disc shows what is being cut off. Editor chrome only: processing never reads it.
const VIEW=1.2;
function previewInto(canvas,image,options,size){
 const {data:source,w,h}=workingCopy(image);if(canvas.width!==size)canvas.width=canvas.height=size;
 const ctx=canvas.getContext('2d'),pixels=ctx.createImageData(size,size),out=pixels.data,o={...options,width:w,height:h};
 for(let j=0;j<size;j++)for(let i=0;i<size;i++){
  const p=photoPoint(((i+.5)/size*2-1)*VIEW,((j+.5)/size*2-1)*VIEW,o);
  if(p.x<0||p.y<0||p.x>=w-1||p.y>=h-1)continue;
  const a=Math.floor(p.x),b=Math.floor(p.y),fx=p.x-a,fy=p.y-b,k=(j*size+i)*4;
  for(let c=0;c<4;c++)out[k+c]=(source[(b*w+a)*4+c]*(1-fx)+source[(b*w+a+1)*4+c]*fx)*(1-fy)+(source[((b+1)*w+a)*4+c]*(1-fx)+source[((b+1)*w+a+1)*4+c]*fx)*fy;
 }
 ctx.putImageData(pixels,0,0);
}
// Guides, on their own canvas over the view: a light grid, a crosshair with a centre point, the rim
// circle (the crop's edge) and the flight-plate circle. Outside the rim is dimmed: that part is cut off.
// `level` adds level lines: amber horizontals edge to edge (past the rim, so a long stamp edge or a line of
// text can be laid along one), denser than the grid so one always sits near the stamp.
// `fitted` (docs/photo-adder-rework.md): the one-dot aligner's guides. The cross is the instrument, so it runs edge to
// edge of the frame and nothing competes with it: no grid, no labels; the rim and plate rings stay.
function drawGuides(canvas,size,plate,level=false,fitted=false){
 if(canvas.width!==size)canvas.width=canvas.height=size;
 const g=canvas.getContext('2d'),c=size/2,R=c/VIEW,u=size/400,TAU=Math.PI*2;
 g.clearRect(0,0,size,size);
 g.fillStyle='rgba(8,11,16,.58)';g.beginPath();g.rect(0,0,size,size);g.arc(c,c,R,0,TAU,true);g.fill();
 // Every guide is a light line over a dark one, so it reads on a white disc and a black one alike.
 const stroke=(path,width,alpha=.95,dash=[])=>{
  g.setLineDash(dash.map(v=>v*u));
  g.lineWidth=(width+2)*u;g.strokeStyle=`rgba(0,0,0,${alpha*.45})`;g.beginPath();path();g.stroke();
  g.lineWidth=width*u;g.strokeStyle=`rgba(255,255,255,${alpha})`;g.beginPath();path();g.stroke();
 };
 if(!fitted){
  g.save();g.beginPath();g.arc(c,c,R,0,TAU);g.clip();
  for(let k=-3;k<=3;k++){if(!k)continue;const v=c+k*R/4;stroke(()=>{g.moveTo(v,c-R);g.lineTo(v,c+R);g.moveTo(c-R,v);g.lineTo(c+R,v);},.75,.28);}
  g.restore();
 }
 const reach=fitted?c:R;
 stroke(()=>{g.moveTo(c-reach,c);g.lineTo(c+reach,c);g.moveTo(c,c-reach);g.lineTo(c,c+reach);},fitted?1.5:1.25,fitted?.95:.85);
 stroke(()=>g.arc(c,c,R*plate,0,TAU),1.5,.9,[7,5]);
 stroke(()=>g.arc(c,c,R,0,TAU),2.25);
 stroke(()=>g.arc(c,c,10*u,0,TAU),1.5);
 g.setLineDash([]);g.fillStyle='#fff';g.strokeStyle='rgba(0,0,0,.6)';g.lineWidth=1.5*u;g.beginPath();g.arc(c,c,3.2*u,0,TAU);g.fill();g.stroke();
 if(fitted)return;
 g.font=`600 ${11*u}px system-ui,sans-serif`;g.textAlign='center';g.lineWidth=3*u;g.strokeStyle='rgba(0,0,0,.6)';g.fillStyle='#fff';
 // RIM just outside its ring at upper right, FLIGHT PLATE just inside its own at upper left, so the two
 // never collide however close a mold's plate edge sits to its rim.
 g.textBaseline='middle';
 for(const [label,r,angle,offset] of [['RIM',R,-55,13],['FLIGHT PLATE',R*plate,-125,-14]]){
  const a=angle*Math.PI/180,x=c+(r+offset*u)*Math.cos(a),y=c+(r+offset*u)*Math.sin(a);g.strokeText(label,x,y);g.fillText(label,x,y);
 }
 if(level)for(let k=-7;k<=7;k++){
  const v=c+k*R/8,width=k?1.25:2;g.setLineDash([]);
  g.lineWidth=(width+2)*u;g.strokeStyle='rgba(0,0,0,.5)';g.beginPath();g.moveTo(0,v);g.lineTo(size,v);g.stroke();
  g.lineWidth=width*u;g.strokeStyle=k?'rgba(255,196,64,.85)':'rgb(255,196,64)';g.beginPath();g.moveTo(0,v);g.lineTo(size,v);g.stroke();
 }
}

const DEFAULTS={scale:.94,aspect:1,perspective:0,angle:0,cx:.5,cy:.5,rotate:0};
const SLIDERS='<label>Framing<input type="range" data-photo="scale" min="0.3" max="1" step="0.01"></label><label>Tilt correction<input type="range" data-photo="aspect" min="0.8" max="1.2" step="0.01"></label><label>Tilt direction<input type="range" data-photo="angle" min="0" max="180" step="5"></label><label>Perspective<input type="range" data-photo="perspective" min="-0.12" max="0.12" step="0.01"></label><label class="photo-aligner-rotate">Rotate<input type="range" data-photo="rotate" min="-180" max="180" step="0.1"></label>';
// Levelling a photo already saved: its stored crop, sampled pixel for pixel (pixel centres on pixel centres,
// so 0° is an exact copy), turning only.
const levelOptions=image=>({...DEFAULTS,scale:1,cx:.5-.5/image.width,cy:.5-.5/image.height});
// Rotation readout: one decimal, a true minus sign, clockwise positive.
const degrees=v=>(v>0?'+':v<0?'−':'')+Math.abs(v).toFixed(1)+'°';
// Lucide's rotate-ccw and rotate-cw.
const TURN={ccw:'<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/></svg>',cw:'<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/></svg>'};
const LEVEL='<div class="photo-aligner-level" role="group" aria-label="Level the stamp"><button type="button" data-rotate="-1" aria-label="Rotate 1 degree counterclockwise">'+TURN.ccw+'1°</button><button type="button" data-rotate="-0.1" aria-label="Rotate 0.1 degree counterclockwise">'+TURN.ccw+'0.1°</button><output class="photo-aligner-angle" aria-label="Rotation">0.0°</output><button type="button" data-rotate="0.1" aria-label="Rotate 0.1 degree clockwise">0.1°'+TURN.cw+'</button><button type="button" data-rotate="1" aria-label="Rotate 1 degree clockwise">1°'+TURN.cw+'</button><button type="button" data-rotate-zero aria-label="Reset rotation to 0 degrees">0°</button><button type="button" data-rotate-auto aria-label="Back to the automatic level">Auto</button><button type="button" data-level-lines aria-pressed="false">Level lines</button></div>';
const TEXT={frame:['Center the disc','Drag until the disc’s edge sits on the outer ring and its center on the crosshair.'],level:['Level the stamp','Turn the photo until the stamp runs along a level line. Only the angle changes.'],
 asset:['Frame the original','Center the disc and level its stamp, as for its photo. The game asset is read from this original at full detail.'],
 // The one-dot aligner (docs/photo-adder-rework.md): the fit is done; the cross is for checking it.
 fitted:['Check it against the cross','The disc is fitted to the ring. If its middle is off the cross, drag it there or tap it; turn it level with the buttons.']};
// What the automatic fit did, in plain words, and why it handed a photo to the manual aligner (disc-register.mjs caps).
const FIT_WORDS={finding:'Finding the disc’s edge…',
 fitted:(level)=>'Fitted to the disc’s edge and centred. '+(level?'Levelled by '+level+'. ':'This stamp has no straight edge to level by: turn it against the cross if it needs it. ')+'Check it against the cross.',
 rim:'The disc’s edge didn’t show clearly enough in this photo to fit it, so it’s framed by hand: drag and pinch until the edge sits on the ring, or use the sliders.',
 squash:squash=>'This photo was taken too far off square: the disc looks '+Math.round(squash*100)+'% as wide one way as the other, and straightening it would stretch the stamp. It’s framed by hand instead, or take the photo from straight above.',
 slow:'Finding the disc’s edge took too long on this device, so it’s framed by hand: drag and pinch until the edge sits on the ring.',
 cap:'That’s as far as this photo’s angle allows: past it, the stamp would be stretched. If the middle still looks off, frame it by hand.',
 manual:'Framed by hand: drag and pinch until the disc’s edge sits on the ring and its middle on the cross.'};
// Photo stamps (docs/photo-stamp-assets.md): a saved photo can also be worn as a game asset, its stamp drawn in the
// player's ink and finish. Like the rest of Appearance it is a display choice: it applies at once, without Save, and the
// photo on the account is untouched.
let lookGroupId=0;
// v2 (docs/photo-stamp-color-assets.md): Full color wears the stamp's own colours from the original instead of one ink,
// so the note under the row says the stamp ink does not reach it.
// v3 (docs/photo-stamp-sync.md): the asset and the look are saved to the account, so every device signed in shows them.
// The step a game asset is being made at, after "Making the game asset: " (MAKE_LIMITS).
// v3.1: 'open' fetches the disc's own photo, which one click makes the asset from.
const MAKE_STEPS={open:'opening your photo…',extract:'finding the stamp…',ink:'drawing it in one ink…',color:'drawing it in full color…',save:'saving to your account…'};
// The warning mark a retake prompt leads with: a triangle with an exclamation point.
const RETAKE_MARK='<svg class="photo-retake-mark" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12 3.8 2.8 19.6h18.4z"/><path d="M12 10v4.6M12 17.2v.1"/></svg>';
// Full colour is the game asset's default style (docs/spin-color-default.md): Game asset lands on it, and One ink is the
// alternate style beside it. A look already saved is never changed by the default.
// A new photo's game asset is made in the sheet (docs/photo-adder-rework.md) and saved with the photo.
const PENDING_NOTE={color:'Game asset in full color, made from this photo. It’s saved to your account with the photo when you save the disc.',
 asset:'Game asset in one ink, your stamp ink and finish, made from this photo. It’s saved to your account with the photo when you save the disc.',
 photo:'The photo as it is. Choose Game asset any time to make one from it.'};
const LOOK_NOTE={photo:'Game asset draws this disc’s stamp from its photo in full color, with the photo’s glare left out. Saved to your account, on every device; the photo stays saved.',
 asset:'One ink draws this disc’s stamp from its photo, in your stamp ink and finish, with the photo’s glare left out. Saved to your account, on every device; the photo stays saved.',
 color:'Full color keeps the stamp’s own colors from its photo, with the photo’s glare left out, so your stamp ink doesn’t apply; a foil finish adds only a light sheen. Saved to your account, on every device; the photo stays saved.'};
const LOOK=name=>'<div class="bag-photo-look" hidden><canvas class="bag-photo-preview" width="320" height="320" role="img" aria-label="How this disc will look" hidden></canvas><div class="bag-photo-look-row" role="radiogroup" aria-label="How this disc looks"><span class="bag-photo-look-title" aria-hidden="true">Look</span><label><input type="radio" name="'+name+'" value="photo" checked>Photo</label><label><input type="radio" name="'+name+'" value="game">Game asset</label></div><div class="bag-photo-look-row bag-photo-look-style" role="radiogroup" aria-label="Game asset style" hidden><span class="bag-photo-look-title" aria-hidden="true">Style</span><label><input type="radio" name="'+name+'-style" value="color">Full color</label><label><input type="radio" name="'+name+'-style" value="asset">One ink</label></div><small class="bag-photo-look-note">'+LOOK_NOTE.photo+'</small><button type="button" class="bag-photo-asset-make" hidden>Make again</button><button type="button" class="bag-photo-asset-original">Use a higher-resolution original instead</button><input class="bag-photo-asset-file" type="file" aria-label="Choose a higher-resolution original" accept="image/jpeg,image/png,image/webp,image/heic,image/heif" hidden></div>';

// The sheet shows the photo and its actions; choosing a photo opens the aligner, a large pop-out with
// guides. Use photo prepares the upload there (lighting removed, plate colour measured) and returns to
// the sheet with it; Cancel returns with nothing changed. Saving still happens with the sheet.
// onColor(color) reports the plate colour of a newly used photo, onColor(null) its removal.
let sourceChooserId=0;
// The style a disc wore before it went back to Photo this visit, so Game asset returns to it rather than the default.
const lastStyle=new Map();
// A game asset is made from the photo and two inputs the sheet can change before Save: the finish (Clear makes it in the
// clean stamp mode) and whether the plastic is see-through (docs/stamp-look-extraction.md). Both are captured when the
// asset is made and again when Save snapshots it (PR #50, Codex round 1). Once the photo is saved, the snapshot's asset is
// kept: made again first from the SNAPSHOT's inputs if either differs from what it was made with, never from the sheet as
// it is by then. `remake(job,snapshot)` starts that make; `save(result,look)` keeps the result. Resolves to the look kept,
// or null with no snapshot; rejects with why the asset was not kept.
export async function keepSnapshotAsset(snapshot,{remake,save}){
 if(!snapshot)return null;const {job}=snapshot;
 if(snapshot.look==='photo')return 'photo';
 if(job.asset.state!=='failed'&&(job.asset.clear!==snapshot.clear||job.asset.seeThrough!==snapshot.seeThrough))remake(job,snapshot);
 const asset=await job.asset.promise;
 if(asset.state!=='made')throw Error(asset.error);
 // A stamp too detailed for full colour was made in one ink only.
 const look=snapshot.look==='color'&&!asset.result.color?'asset':snapshot.look;
 await save(asset.result,look);
 return look;
}
// `clear()`: whether the sheet has the disc as clear plastic now; a game asset is then made in the clean stamp mode.
// `halo()`: whether the sheet has the disc as a Halo copy (its outer band is the dye, not the plastic's true colour).
// `onTrueColor(id,key,color)`: the one-click make matched the plastic's true colour from the stored photo and saved it
// (docs/clear-plastic-true-color.md); the sheet carries it to the disc's row.
// `seeThrough`: whether the copy's plastic is see-through (bag-values.js seeThroughPlastic), so marks on the plate's far
// side are left out of its stamp (docs/stamp-look-extraction.md).
// `stampInk`: the hex the disc's stamp ink resolves to (its own, or the Appearance setting), null for Auto
// (docs/stamp-look-extraction.md); the One ink preview wears it.
export function createPhotoEditor(root,{onColor=()=>{},clear=()=>false,halo=()=>false,onTrueColor=()=>{},seeThrough=clear,stampInk=()=>window.DisplayPalette?.stampStyle?.()?.ink||null}={}){
 root.innerHTML='<span class="bag-photo-label">Photo<small>Your disc’s own stamp on its 3D model. Stored privately with your account, without location data; only you can see it. <a href="/privacy#photos">Privacy</a></small></span><div class="bag-photo-row"><span class="bag-photo-thumb" hidden><img alt="Your disc photo"></span><div class="bag-photo-actions"><button type="button" class="bag-photo-choose"><svg class="bag-photo-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M4 8.5A2.5 2.5 0 0 1 6.5 6h1.7l1.3-1.9A1.5 1.5 0 0 1 10.7 3.5h2.6a1.5 1.5 0 0 1 1.2.6L15.8 6h1.7A2.5 2.5 0 0 1 20 8.5v8a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 16.5z"/><circle cx="12" cy="12.5" r="3.4"/></svg><span>Add photo</span></button><button type="button" class="bag-photo-adjust" hidden>Adjust</button><button type="button" class="bag-photo-level" hidden>Level stamp</button><button type="button" class="bag-photo-remove" hidden>Remove photo</button></div></div><input class="bag-photo-file" type="file" aria-label="Choose a disc photo" accept="image/jpeg,image/png,image/webp,image/heic,image/heif" hidden>'+LOOK('photoLook-'+(++lookGroupId))+'<p class="bag-photo-status" role="status"></p><ul class="photo-retake" role="status" hidden></ul><button type="button" class="bag-photo-retake-photo" hidden>Retake photo</button>';
 // Non-camera accept values are presentation hints; the OS may merge library/files into one sheet.
 root.insertAdjacentHTML('beforeend','<div class="rack-style-menu bag-photo-source-menu" popover="auto" role="group" aria-label="Photo source"><button type="button" data-photo-source="camera">Camera</button><button type="button" data-photo-source="library">Photo Library</button><button type="button" data-photo-source="files">Files</button><button type="button" data-photo-source-cancel>Cancel</button></div><input class="bag-photo-source-file" data-photo-input="camera" type="file" aria-label="Take a disc photo" accept="image/*" capture="environment" hidden><input class="bag-photo-source-file" data-photo-input="library" type="file" aria-label="Choose a disc photo from your library" accept="image/*" hidden><input class="bag-photo-source-file" data-photo-input="files" type="file" aria-label="Choose a disc photo file" hidden>');
 const dialog=document.createElement('dialog');dialog.className='photo-aligner';dialog.setAttribute('aria-labelledby','photoAlignerTitle');
 dialog.innerHTML='<div class="disc3d-dialog-panel"><div class="disc3d-dialog-head"><div><div class="disc3d-dialog-eyebrow">YOUR DISC PHOTO</div><h2 id="photoAlignerTitle">Center the disc</h2></div><button type="button" class="close" data-aligner-cancel aria-label="Cancel photo">×</button></div><div class="photo-aligner-body"><div class="photo-aligner-stage"><div class="photo-aligner-frame"><canvas class="photo-aligner-view" tabindex="0" aria-label="Photo alignment. Drag, or use the arrow keys, to center the disc; plus and minus resize."></canvas><canvas class="photo-aligner-guides" aria-hidden="true"></canvas></div></div>'+LEVEL+'<p class="photo-aligner-tip">Drag until the disc’s edge sits on the outer ring and its center on the crosshair.</p><button type="button" class="photo-aligner-manual" hidden>Frame it by hand instead</button><details class="photo-aligner-adjust"><summary>'+(window.DropdownIndicator?.indicator('lg')||'')+'Adjust photo</summary><div class="photo-aligner-sliders">'+SLIDERS+'</div></details><p class="photo-aligner-status" role="status"></p><ul class="photo-retake" role="status" hidden></ul><div class="photo-aligner-actions"><button type="button" class="pill-button" data-aligner-cancel>Cancel</button><button type="button" class="pill-button primary" data-aligner-confirm>Use photo</button></div></div></div>';
 document.body.append(dialog);
 const q=s=>root.querySelector(s),dq=s=>dialog.querySelector(s),file=q('.bag-photo-file'),view=dq('.photo-aligner-view'),guides=dq('.photo-aligner-guides'),frame=dq('.photo-aligner-frame'),stage=dq('.photo-aligner-stage');
 const choose=q('.bag-photo-choose'),sources=q('.bag-photo-source-menu');
 // The capture gate's retake prompts (disc-photo-qa.mjs): how a retake would read better, in their own list under a
 // make's words, one per line with a warning mark, scrolled into view when they show (the sheet's status sits below the
 // fold on a laptop). They belong to the words they came with: any later status clears them.
 const say=(status,text,retake=[])=>{
  status.textContent=text;const list=status.nextElementSibling;
  list.replaceChildren(...(retake||[]).map(words=>{const li=document.createElement('li');li.innerHTML=RETAKE_MARK;li.append(words);return li;}));
  list.dataset.for=list.childElementCount?text:'';list.hidden=!list.childElementCount;
  const retakePhoto=list.nextElementSibling?.matches('.bag-photo-retake-photo')?list.nextElementSibling:null;if(retakePhoto)retakePhoto.hidden=list.hidden;
  // Retake photo keeps clear of the sheet's bottom edge (its scroll-margin); once the smooth scroll settles, a sheet that
  // grew under it (a second prompt's line, the look row) still leaves it whole, or it snaps there.
  if(!list.hidden)requestAnimationFrame(()=>{const last=retakePhoto||list;if(!last.getClientRects().length)return;last.scrollIntoView({block:'nearest',behavior:'smooth'});
   setTimeout(()=>{if(!last.getClientRects().length)return;const r=last.getBoundingClientRect(),box=(last.closest('dialog')||document.documentElement).getBoundingClientRect(),margin=parseFloat(getComputedStyle(last).scrollMarginBottom)||0;
    if(r.bottom+margin>Math.min(innerHeight,box.bottom)+1||r.top<Math.max(0,box.top))last.scrollIntoView({block:'nearest'});},600);});
 };
 for(const status of [q('.bag-photo-status'),dq('.photo-aligner-status')])new MutationObserver(()=>{if(status.nextElementSibling.dataset.for!==status.textContent&&!status.nextElementSibling.hidden)say(status,status.textContent);}).observe(status,{childList:true,characterData:true,subtree:true});
 file.dataset.photoInput='default';sources.id='photoSources-'+(++sourceChooserId);
 // The source menu sits under the button that opened it: Replace photo, or Retake photo beside the prompts.
 let sourceAnchor=choose;
 const closeSources=(focus=false)=>{if(sources.matches(':popover-open'))sources.hidePopover();sourceAnchor.setAttribute('aria-expanded','false');if(focus)sourceAnchor.focus({preventScroll:true});};
 const placeSources=()=>{
  if(!sources.matches(':popover-open'))return;
  const r=sourceAnchor.getBoundingClientRect(),width=sources.offsetWidth,height=sources.offsetHeight,w=document.documentElement.clientWidth,h=document.documentElement.clientHeight,below=r.bottom+height+14<=h;
  sources.style.left=Math.max(8,Math.min(r.left,w-width-8))+'px';sources.style.top=(below?r.bottom+6:Math.max(8,r.top-height-6))+'px';
  sources.style.setProperty('--menu-origin',below?'top left':'bottom left');
 };
 sources.addEventListener('toggle',e=>{sourceAnchor.setAttribute('aria-expanded',String(e.newState==='open'));});
 (root.closest('dialog')||document).addEventListener('keydown',e=>{
  if(e.key==='Escape'&&sources.matches(':popover-open')){e.preventDefault();e.stopPropagation();closeSources(true);}
 },true);
 addEventListener('resize',placeSources);
 // Scrolling the sheet dismisses its source popover; scrolling the popover itself stays native.
 root.closest('dialog')?.addEventListener('scroll',e=>{if(!sources.contains(e.target))closeSources();},{capture:true,passive:true});
 if(matchMedia('(pointer:coarse)').matches){choose.popoverTargetElement=sources;choose.setAttribute('aria-expanded','false');}
 if(matchMedia('(min-width:701px) and (min-height:521px)').matches)dq('.photo-aligner-adjust').open=true;
 // current: the saved photo's URL. used: the photo prepared in this sheet {bitmap,options,blob,color,photoRimColor,bandColor,haloModel,mode,url}.
 // draft: what the aligner is working on {bitmap,options,mode}. levelLines: the level guide is showing.
 // owned: the saved photo's disc and version {id,key}, which a game asset belongs to (photo-stamps.mjs).
 // making: the look a game asset is being made for ('color' or 'asset'); one read makes both. makingClear: whether that
 // disc was Clear when the make started (docs/clear-plastic-discs.md).
 // makingNow: a one-click make from the stored photo in progress {target, look, plate, clear} (v3.1); it outlives the sheet.
 // One-dot aligner (docs/photo-adder-rework.md): draft.fit {disc, w, h, centre, auto} once the rim is fitted (the dot is
 // `centre`, `auto` the automatic level), draft.manual when the photo is framed by hand. used.asset: the new photo's game
 // asset, made in this sheet {look, clear, state ('making', 'made', 'failed'), result, error, promise}.
 let makingNow=null,current=null,used=null,draft=null,removed=false,changed=false,serial=0,busy=false,plate=.8,rimInner=null,bandInner=null,frameId=0,settle=0,gesture=null,levelLines=false,owned=null,making='color',makingClear=false,makingSeeThrough=false;
 const pointers=new Map();
 const clearGesture=()=>{
  const ids=[...pointers.keys()];pointers.clear();gesture=null;
  for(const id of ids)if(view.hasPointerCapture(id))view.releasePointerCapture(id);
 };
 const releaseUsed=()=>{if(!used)return;URL.revokeObjectURL(used.url);if(used.bitmap!==draft?.bitmap)used.bitmap.close();used=null;};
 const releaseDraft=()=>{clearGesture();if(draft&&draft.bitmap!==used?.bitmap)draft.bitmap.close();draft=null;};
 const renderSheet=()=>{
  const src=used?.url||(removed?null:current);
  q('.bag-photo-thumb').hidden=!src;if(src&&q('.bag-photo-thumb img').getAttribute('src')!==src)q('.bag-photo-thumb img').src=src;if(!src)q('.bag-photo-thumb img').removeAttribute('src');
  q('.bag-photo-choose span').textContent=src?'Replace photo':'Add photo';
  q('.bag-photo-adjust').hidden=!used;q('.bag-photo-remove').hidden=!src;
  // A saved photo can be levelled again without the original (it was never uploaded): its own texture.
  q('.bag-photo-level').hidden=!(current&&!used&&!removed);
  // The look belongs to the saved photo, so it shows only while that photo is the one in the sheet; or to the new photo,
  // whose game asset this sheet made (Part B, docs/photo-adder-rework.md).
  const pending=!!(used?.asset&&!removed),look=q('.bag-photo-look'),shown=pending||!!(owned&&current&&!used&&!removed);look.hidden=!shown;
  q('.bag-photo-preview').hidden=!pending;
  if(pending){
   const a=used.asset,want=a.look,noColor=a.state==='made'&&!a.result.color;
   for(const input of look.querySelectorAll('input[type="radio"]')){input.checked=input.value===want||input.value==='game'&&want!=='photo';input.toggleAttribute('aria-disabled',input.value==='color'&&noColor);}
   q('.bag-photo-look-style').hidden=want==='photo';look.removeAttribute('aria-busy');
   q('.bag-photo-asset-make').hidden=true;q('.bag-photo-asset-original').hidden=true;
   for(const b of look.querySelectorAll('button'))b.removeAttribute('aria-disabled');
   q('.bag-photo-look-note').textContent=PENDING_NOTE[want];drawPreview();
  }else if(shown){
   q('.bag-photo-asset-original').hidden=false;
   // While this disc's asset is being made, its row shows the look asked for and waits.
   const state=photoLook(owned.id,owned.key),wait=makingNow&&makingNow.target.id===owned.id&&makingNow.target.key===owned.key,want=wait?makingNow.look:state.look;
   // Marked, not disabled: a disabled control that has focus swallows keys, and Escape must still close the sheet.
   for(const input of look.querySelectorAll('input[type="radio"]')){input.checked=input.value===want||input.value==='game'&&want!=='photo';input.toggleAttribute('aria-disabled',!!wait);}
   q('.bag-photo-look-style').hidden=want==='photo';
   look.toggleAttribute('aria-busy',!!wait);q('.bag-photo-asset-make').hidden=!state.available;
   for(const b of look.querySelectorAll('button'))b.toggleAttribute('aria-disabled',!!wait);
   q('.bag-photo-look-note').textContent=LOOK_NOTE[want]||LOOK_NOTE.photo;
  }
 };
 const size=low=>Math.max(64,Math.min(low?360:720,Math.round(frame.clientWidth*Math.min(devicePixelRatio||1,2))));
 const paint=(low=false)=>{
  cancelAnimationFrame(frameId);frameId=requestAnimationFrame(()=>{
   if(!draft)return;const n=size(low),fitted=dialog.dataset.fit==='fitted'||dialog.dataset.fit==='finding';previewInto(view,draft.bitmap,draft.options,n);drawGuides(guides,n,plate,levelLines&&!fitted,fitted);
   clearTimeout(settle);if(low)settle=setTimeout(()=>paint(false),140);
  });
 };
 const showAngle=()=>{dq('.photo-aligner-angle').value=degrees(draft.options.rotate);};
 const sync=()=>{for(const el of dialog.querySelectorAll('[data-photo]'))el.value=draft.options[el.dataset.photo];showAngle();};
 // mode 'frame' (a new photo: everything adjustable) or 'level' (a saved photo: the angle only), or 'asset' (an
 // original read for a game asset). A new photo and an original are fitted to their rim first (docs/photo-adder-rework.md):
 // `state` {fit, manual} reopens one as it was left.
 const openAligner=(bitmap,options,mode='frame',state=null)=>{
  closeSources();clearGesture();draft={bitmap,options:{...DEFAULTS,...options},mode,fit:state?.fit?{...state.fit}:null,manual:!!state?.manual};sync();
  dialog.dataset.mode=mode;dq('[data-aligner-confirm]').textContent=mode==='asset'?'Make game asset':'Use photo';
  dq('.photo-aligner-status').textContent='';dq('[data-aligner-confirm]').disabled=false;
  if(!dialog.open)dialog.showModal();view.focus({preventScroll:true});
  if(mode==='level')setFit('');else if(draft.manual)setFit('manual');else if(draft.fit)setFit('fitted');else findFit(draft);
  paint();
 };
 // The aligner's state: '' (levelling a saved photo), 'finding' (the fit is running), 'fitted' (the cross and the dot)
 // or 'manual' (today's aligner: drag, pinch and the sliders).
 const setFit=state=>{
  dialog.dataset.fit=state;const fitted=state==='fitted';
  [dq('h2').textContent,dq('.photo-aligner-tip').textContent]=fitted?TEXT.fitted:TEXT[draft?.mode||'frame'];
  dq('.photo-aligner-manual').hidden=!fitted;dq('[data-aligner-confirm]').disabled=state==='finding';
 };
 const findFit=job=>{
  setFit('finding');dq('.photo-aligner-status').textContent=FIT_WORDS.finding;
  fitDisc(job.bitmap,plate).then(result=>{
   if(draft!==job)return;
   if(result.refused){toManual(job,result.refused==='squash'?FIT_WORDS.squash(result.squash):FIT_WORDS.rim);return;}
   const {w,h}=workingCopy(job.bitmap);
   job.fit={disc:result.disc,w,h,centre:result.centre,auto:result.rotate};
   job.options={...DEFAULTS,H:result.registration.H,rotate:result.rotate};sync();setFit('fitted');
   dq('.photo-aligner-status').textContent=FIT_WORDS.fitted(result.rotate?degrees(result.rotate):null);paint();
  },error=>{if(draft===job)toManual(job,error?.message==='slow'?FIT_WORDS.slow:FIT_WORDS.rim);});
 };
 // To today's aligner, as it was (its own default framing), for this photo only, saying why.
 const toManual=(job,words)=>{
  clearGesture();job.manual=true;job.options={...DEFAULTS};
  sync();setFit('manual');dq('.photo-aligner-status').textContent=words;paint();
 };
 // The fitted aligner moves the disc's middle, never its rim: `to` (photo pixels) becomes the centre unless the photo's
 // angle cannot allow it (disc-register.mjs caps), where it stops as far as allowed and says so.
 const turnPoint=(x,y,rotate)=>{if(!rotate)return [x,y];const t=rotate*Math.PI/180,c=Math.cos(t),s=Math.sin(t);return [x*c+y*s,y*c-x*s];};
 const centreAt=(x,y,H=draft.options.H,rotate=draft.options.rotate)=>{const [u,v]=turnPoint(x,y,rotate);return throughH(H,u,v,draft.fit.w,draft.fit.h);};
 const allowed=r=>r&&r.offset<=CENTRE_CAP&&r.stretch<=STRETCH_CAP;
 const moveCentre=to=>{
  const f=draft.fit,from=f.centre;let reg=registration(f.disc,to,f.w,f.h),capped=!allowed(reg);
  if(capped){
   let lo=0,hi=1;for(let k=0;k<20;k++){const m=(lo+hi)/2;if(allowed(registration(f.disc,{x:from.x+(to.x-from.x)*m,y:from.y+(to.y-from.y)*m},f.w,f.h)))lo=m;else hi=m;}
   to={x:from.x+(to.x-from.x)*lo,y:from.y+(to.y-from.y)*lo};reg=registration(f.disc,to,f.w,f.h);
  }
  if(allowed(reg)){f.centre=to;draft.options.H=reg.H;}
  dq('.photo-aligner-status').textContent=capped?FIT_WORDS.cap:'';
 };
 const fittedNow=()=>!!(draft?.fit&&!draft.manual&&dialog.dataset.fit==='fitted');
 const closeAligner=()=>{serial++;busy=false;releaseDraft();if(dialog.open)dialog.close();};
 dialog.addEventListener('close',()=>{if(draft){serial++;busy=false;releaseDraft();}});
 new ResizeObserver(()=>{if(draft){reanchor();paint();}}).observe(frame);

 const openSources=(e,anchor)=>{
  e.preventDefault();if(!matchMedia('(pointer:coarse)').matches){file.click();return;}
  if(anchor!==sourceAnchor)closeSources();sourceAnchor=anchor;
  anchor.popoverTargetElement=sources;window.AtlasDropdown?.close(false);sources.togglePopover();placeSources();
  if(sources.matches(':popover-open'))sources.querySelector('button').focus({preventScroll:true});
 };
 choose.onclick=e=>openSources(e,choose);
 // Retake photo is Replace photo, beside the prompts that ask for it.
 q('.bag-photo-retake-photo').onclick=e=>openSources(e,e.currentTarget);
 sources.onclick=e=>{
  const source=e.target.closest('[data-photo-source]');
  if(source){closeSources(true);q('[data-photo-input="'+source.dataset.photoSource+'"]').click();}
  else if(e.target.closest('[data-photo-source-cancel]'))closeSources(true);
 };
 q('.bag-photo-adjust').onclick=()=>{if(used)openAligner(used.bitmap,used.options,used.mode,{fit:used.fit,manual:used.manual});};
 dq('.photo-aligner-manual').onclick=()=>{if(draft&&!busy)toManual(draft,FIT_WORDS.manual);};
 q('.bag-photo-level').onclick=async()=>{
  if(!current||busy)return;const id=++serial;busy=true;q('.bag-photo-status').textContent='Opening your photo…';
  try{
   const response=await fetch(current,{credentials:'same-origin',cache:'no-store'}).catch(()=>null);
   if(!response?.ok)throw Error('Your saved photo could not open. Check your connection and try again.');
   const image=await decodePhoto(await response.blob());if(id!==serial){image.close();return;}
   q('.bag-photo-status').textContent='';openAligner(image,levelOptions(image),'level');
  }catch(e){if(id===serial)q('.bag-photo-status').textContent=e.message.startsWith('Choose')?'Your saved photo could not open. Try again.':e.message;}
  finally{if(id===serial)busy=false;}
 };
 q('.bag-photo-remove').onclick=()=>{serial++;busy=false;releaseUsed();removed=true;changed=true;q('.bag-photo-status').textContent='';renderSheet();onColor(null);};
 for(const input of root.querySelectorAll('input[type="file"]:not(.bag-photo-asset-file)'))input.onchange=async()=>{
  const chosen=input.files[0];input.value='';if(!chosen)return;const id=++serial;busy=true;
  try{const image=await decodePhoto(chosen);if(id!==serial){image.close();return;}q('.bag-photo-status').textContent='';openAligner(image,DEFAULTS);}
  catch(e){if(id===serial)q('.bag-photo-status').textContent=e.message;}
  finally{if(id===serial)busy=false;}
 };
 // The look: an existing asset switches at once. The first time, one click makes it from the photo the disc already has
 // (v3.1, docs/photo-stamp-one-click.md): its stored texture, read with the level framing. The camera original is an
 // option (finer detail when zoomed), never a step: framed and read in the aligner as before.
 // The disc's finish is read once, when a make starts (a make outlives the sheet, which may by then show another disc).
 const pickOriginal=look=>{if(owned&&!busy&&!makingNow){making=look;makingClear=clear();makingSeeThrough=seeThrough();q('.bag-photo-asset-file').click();}};
 // The make's last words on the true colour. On a clear copy a photo that gives none says so (the finish hint promises
 // the make matches it), as does a colour read but not saved.
 const trueColorLine=(job,matched,kept,refused)=>kept?' The plastic’s true colour matched from your photo.'
  :matched?' The plastic’s true colour could not be saved: make it again to retry.'
  :job.trueColor&&job.clear&&refused?' The plastic’s true colour could not be read from the rim in this photo'+(refused==='shallow'?': a photo on a light surface gives it.':'.'):'';
 const makeFromPhoto=async look=>{
  if(!owned||!current||busy||makingNow)return;
  // The plastic's true colour is read from the same decoded photo on a one-piece mold that is not a Halo copy
  // (docs/clear-plastic-true-color.md): a disc on Clear wears it from this click on; a disc on Opaque keeps it for later.
  const target=owned,url=current,job=makingNow={target,look,plate,clear:clear(),seeThrough:seeThrough(),trueColor:!rimInner&&!halo()},status=(text,retake)=>{if(owned?.id===target.id&&owned?.key===target.key)say(q('.bag-photo-status'),text,retake);};
  const step=name=>status('Making the game asset: '+MAKE_STEPS[name]);
  renderSheet();step('open');
  try{
   const response=await fetch(url,{credentials:'same-origin',cache:'no-store',signal:AbortSignal.timeout?.(60000)}).catch(()=>null);
   if(!response?.ok)throw Error('Your saved photo could not open. Check your connection and try again.');
   const image=await decodePhoto(await response.blob());let asset,matched=null,refused=null;
   try{await new Promise(r=>requestAnimationFrame(()=>setTimeout(r)));if(job.trueColor)({color:matched,refused}=storedTrueColor(image));asset=await photoStampAsset(image,levelOptions(image),{plate:job.plate,color:true,stored:true,clear:job.clear,seeThrough:job.seeThrough,stage:step});}
   finally{image.close();}
   step('save');
   await within(savePhotoStamp(target.id,target.key,{...asset,look}),MAKE_LIMITS.save,'Saving to your account took too long. Check your connection and try again.');
   let kept=false;
   if(matched){
    const r=await within(fetch('/api/bag/discs/'+encodeURIComponent(target.id)+'/photo',{method:'PATCH',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json','X-Atlas-CSRF':window.AtlasAccount?.current?.csrfToken||''},body:JSON.stringify({photo_true_color:matched,texture_key:target.key})}).catch(()=>null),MAKE_LIMITS.save,'Saving to your account took too long. Check your connection and try again.');
    if(r?.ok){kept=true;onTrueColor(target.id,target.key,matched);}
   }
   status((look==='color'?(asset.color?'Full-color asset made. Saved to your account.':'Game asset made in one ink. This stamp is too detailed to keep in full color.'):'Game asset made. Saved to your account.')+trueColorLine(job,matched,kept,refused),asset.retake);
  }catch(e){status((e?.message?.startsWith('Choose')?'Your saved photo could not open. Try again.':e?.message||'The game asset could not be made. Try again.'),e?.retake);}
  finally{if(makingNow===job)makingNow=null;renderSheet();}
 };
 q('.bag-photo-look').addEventListener('change',e=>{
  if(e.target.type!=='radio')return;
  // A new photo's look is chosen here and saved with it.
  if(used?.asset&&!removed){
   const a=used.asset,noColor=a.state==='made'&&!a.result.color;
   a.look=e.target.value==='photo'?'photo':e.target.value==='asset'||noColor&&e.target.value!=='photo'?'asset':'color';
   if(e.target.value==='color'&&noColor)q('.bag-photo-status').textContent='This stamp is too detailed to keep in full color, so it’s in one ink.';
   // The make's words name the asset; on Photo they would read as if it were showing.
   else if(a.state==='made')q('.bag-photo-status').textContent=a.look==='photo'?'Showing the photo. The game asset is kept: choose Game asset to show it.':'Showing the game asset. It’s saved with the photo when you save this disc.';
   renderSheet();return;
  }
  if(!owned)return;
  // While an asset is being made the row waits: a choice made meanwhile is put back.
  if(makingNow){if(makingNow.target.id!==owned.id||makingNow.target.key!==owned.key)q('.bag-photo-status').textContent='Another disc’s game asset is being made. Try again when it’s done.';renderSheet();return;}
  const state=photoLook(owned.id,owned.key),disc=owned.id+'/'+owned.key;
  // Game asset lands on Full color: the style this disc wore before Photo this visit, else colour when it has a colour
  // layer or none is made yet. An asset with no colour layer (made before v2, or too detailed for colour) stays one ink.
  const want=e.target.value==='game'?lastStyle.get(disc)||(state.available&&!state.color?'asset':'color'):e.target.value;
  if(want==='photo'&&state.look!=='photo')lastStyle.set(disc,state.look);
  // An asset made before full colour existed has no colour layer: it is made again, both layers from one read.
  if(want==='asset'&&!state.available||want==='color'&&!state.color){makeFromPhoto(want);return;}
  const target=owned;q('.bag-photo-status').textContent=want==='asset'?'Showing the game asset in one ink.':want==='color'?'Showing the full-color asset.':'Showing the photo.';
  // Saved to the account (photo-stamps.mjs); if it cannot be, the disc keeps the look it had and says why.
  setPhotoLook(target.id,target.key,want).catch(error=>{if(owned===target){q('.bag-photo-status').textContent=error.message||'Your look could not be saved. Try again.';renderSheet();}});renderSheet();
 });
 // A make keeps the style the disc wears; from Photo it makes the default, Full color.
 const lookNow=()=>owned&&photoLook(owned.id,owned.key).look==='asset'?'asset':'color';
 q('.bag-photo-asset-make').onclick=()=>makeFromPhoto(lookNow());
 q('.bag-photo-asset-original').onclick=()=>pickOriginal(lookNow());
 q('.bag-photo-asset-file').onchange=async()=>{
  const input=q('.bag-photo-asset-file'),chosen=input.files[0];input.value='';if(!chosen||!owned)return;const id=++serial;busy=true;
  try{const image=await decodePhoto(chosen);if(id!==serial){image.close();return;}q('.bag-photo-status').textContent='';openAligner(image,DEFAULTS,'asset');}
  catch(e){if(id===serial)q('.bag-photo-status').textContent=e.message;}
  finally{if(id===serial)busy=false;}
 };
 for(const el of dialog.querySelectorAll('[data-aligner-cancel]'))el.onclick=closeAligner;
 dq('[data-aligner-confirm]').onclick=async()=>{
  if(!draft||busy)return;const id=++serial,{bitmap,mode}=draft,options={...draft.options};clearGesture();busy=true;
  dq('[data-aligner-confirm]').disabled=true;dq('.photo-aligner-status').textContent=mode==='asset'?'Making the game asset…':'Preparing your photo…';
  if(mode==='asset'){
   const target=owned,step=name=>{if(id===serial)dq('.photo-aligner-status').textContent='Making the game asset: '+MAKE_STEPS[name];};
   try{
    await new Promise(r=>requestAnimationFrame(()=>setTimeout(r)));
    const asset=await photoStampAsset(bitmap,options,{plate,color:true,clear:makingClear,seeThrough:makingSeeThrough,stage:step}),look=making;if(id!==serial)return;
    step('save');
    await within(savePhotoStamp(target.id,target.key,{...asset,look}),MAKE_LIMITS.save,'Saving to your account took too long. Check your connection and try again.');if(id!==serial)return;
    closeAligner();say(q('.bag-photo-status'),look==='color'?(asset.color?'Full-color asset made. Saved to your account.':'Game asset made in one ink. This stamp is too detailed to keep in full color.'):'Game asset made. Saved to your account.',asset.retake);renderSheet();
   }catch(e){if(id===serial){busy=false;dq('[data-aligner-confirm]').disabled=false;say(dq('.photo-aligner-status'),e?.message||'The game asset could not be made. Try again.',e?.retake);}}
   return;
  }
  try{
   await new Promise(r=>requestAnimationFrame(()=>setTimeout(r)));
   // Levelling only resamples the saved texture; it keeps the disc's colour as it is.
   // An overmold's rim piece (rimColor) or, on a one-piece mold, the outer band a Halo copy would show
   // (bandColor, kept apart so only a Halo copy ever stores it; see the bandColor getter).
   const level=mode==='level',{blob,color,photoRimColor,bandColor,sawColor,haloModel,photoTrueColor,trueColorRefused}=await preparePhoto(bitmap,{...options,rimInner,bandInner},{albedo:!level});if(id!==serial)return;
   const previous=used;used={bitmap,options:{...options},blob,color,photoRimColor,bandColor,sawColor,haloModel,photoTrueColor,trueColorRefused,mode,url:URL.createObjectURL(blob),fit:draft.fit,manual:draft.manual};
   if(previous){URL.revokeObjectURL(previous.url);if(previous.bitmap!==bitmap)previous.bitmap.close();}
   draft=null;removed=false;changed=true;busy=false;dialog.close();
   // Part B (docs/photo-adder-rework.md): a new photo's game asset is made now, from this original and this framing, and
   // shown here; Save keeps it with the photo. The one-click make's engine, read from the original at full detail.
   if(!level)makePending(used,previous?.asset?.look);
   renderSheet();if(!level)onColor(color);
  }catch(e){if(id===serial){busy=false;dq('[data-aligner-confirm]').disabled=false;dq('.photo-aligner-status').textContent=e.message;}}
 };
 // The new photo's game asset: made once its photo is prepared, again if its inputs (the finish, a see-through plastic)
 // differ from Save's snapshot of them (keepSnapshotAsset).
 // `look` starts on Full color (docs/spin-color-default.md); a stamp too detailed for colour lands on One ink.
 const makePending=(job,look=job.asset?.look||'color',isClear=clear(),isSeeThrough=seeThrough())=>{
  look||='color';
  const asset={look,clear:isClear,seeThrough:isSeeThrough,state:'making',result:null,error:null};job.asset=asset;
  const status=(text,retake)=>{if(used===job&&job.asset===asset)say(q('.bag-photo-status'),text,retake);};
  asset.promise=(async()=>{
   try{
    await new Promise(r=>requestAnimationFrame(()=>setTimeout(r)));status('Making the game asset: '+MAKE_STEPS.extract);
    asset.result=await photoStampAsset(job.bitmap,job.options,{plate,color:true,clear:asset.clear,seeThrough:asset.seeThrough,stage:name=>status('Making the game asset: '+MAKE_STEPS[name])});
    asset.state='made';if(!asset.result.color&&asset.look==='color')asset.look='asset';
    status((asset.result.color?'Game asset made. It’s saved with the photo when you save this disc.':'Game asset made in one ink: this stamp is too detailed to keep in full color. It’s saved with the photo when you save this disc.'),asset.result.retake);
   }catch(e){asset.state='failed';asset.error=e?.message||'The game asset could not be made.';asset.look='photo';status(asset.error+' The photo still saves; choose Game asset after saving to try again.',e?.retake);}
   if(used===job&&job.asset===asset)renderSheet();
   return asset;
  })();
 };
 // The preview: the disc as it will look, a faint cross over it to judge the stamp's centring by.
 let previewSerial=0;const previewImages=new Map();
 const imageOf=blob=>{if(!previewImages.has(blob))previewImages.set(blob,createImageBitmap(blob).catch(()=>null));return previewImages.get(blob);};
 const drawPreview=async()=>{
  const canvas=q('.bag-photo-preview'),job=used,a=job?.asset,id=++previewSerial;if(!a||removed)return;
  const S=canvas.width,c=S/2,Rd=c-6,g=canvas.getContext('2d'),photo=a.look==='photo'||a.state!=='made';
  const art=photo?await imageOf(job.blob):await imageOf(a.look==='color'?a.result.color.blob:a.result.blob);if(id!==previewSerial)return;
  g.clearRect(0,0,S,S);g.save();g.beginPath();g.arc(c,c,Rd,0,2*Math.PI);g.clip();
  if(photo){if(art)g.drawImage(art,c-Rd,c-Rd,2*Rd,2*Rd);}
  else{
   g.fillStyle=job.color||'#9aa3ad';g.fillRect(0,0,S,S);
   const p=a.look==='color'?a.result.color.placement:a.result.placement,half=Rd*p.diameterFraction/p.assetInkFraction;
   if(a.look==='color'){if(art)g.drawImage(art,c-half,c-half,2*half,2*half);}
   else if(art){
    // One ink: the asset's design in the player's ink (or a contrasting one), a layered asset's lines and solids full and
    // its fills at a tint, as the stamp path draws them.
    const off=document.createElement('canvas');off.width=art.width;off.height=art.height;const o=off.getContext('2d');o.drawImage(art,0,0);
    if(a.result.layered){const d=o.getImageData(0,0,off.width,off.height);for(let k=0;k<d.data.length;k+=4){d.data[k+3]=Math.max(d.data[k+1],d.data[k+2],d.data[k]*.42);}o.putImageData(d,0,0);}
    const n=parseInt((job.color||'#9aa3ad').slice(1),16),light=(.299*(n>>16)+.587*(n>>8&255)+.114*(n&255))>140;
    o.globalCompositeOperation='source-in';o.fillStyle=stampInk()||(light?'#16181d':'#f4f4f2');o.fillRect(0,0,off.width,off.height);
    g.drawImage(off,c-half,c-half,2*half,2*half);off.width=off.height=0;
   }
  }
  g.restore();
  g.lineWidth=2;g.strokeStyle='rgba(0,0,0,.35)';g.beginPath();g.arc(c,c,Rd,0,2*Math.PI);g.stroke();
  g.lineWidth=1.5;g.strokeStyle='rgba(255,255,255,.55)';g.beginPath();g.moveTo(c-Rd,c);g.lineTo(c+Rd,c);g.moveTo(c,c-Rd);g.lineTo(c,c+Rd);g.stroke();
  canvas.setAttribute('aria-label',photo?'How this disc will look: its photo':'How this disc will look: its game asset in '+(a.look==='color'?'full color':'one ink'));
 };
 dialog.addEventListener('input',e=>{if(draft&&!busy&&e.target.dataset.photo){draft.options[e.target.dataset.photo]=+e.target.value;showAngle();reanchor();paint(true);}});
 // Levelling: nudges of 0.1° and 1°, a snap back to exactly 0°, and the level lines (chrome only).
 const turn=v=>{if(!draft||busy)return;draft.options.rotate=Math.max(-180,Math.min(180,Math.round(v*10)/10))||0;sync();reanchor();paint(true);};
 dq('.photo-aligner-level').onclick=e=>{
  const button=e.target.closest('button');if(!button||!draft)return;
  if(button.dataset.rotate)turn(draft.options.rotate+ +button.dataset.rotate);
  else if('rotateZero' in button.dataset)turn(0);
  else if('rotateAuto' in button.dataset)turn(draft.fit?.auto||0);
  else if('levelLines' in button.dataset){levelLines=!levelLines;button.setAttribute('aria-pressed',String(levelLines));paint();}
 };
 const clamp=v=>Math.max(0,Math.min(1,v));
 view.onkeydown=e=>{
  if(!draft||busy)return;const o=draft.options,step=e.shiftKey?.05:.01;
  if(e.code==='BracketLeft'||e.code==='BracketRight'){e.preventDefault();turn(o.rotate+(e.code==='BracketLeft'?-1:1)*(e.shiftKey?1:.1));return;}
  if(draft.mode==='level'||dialog.dataset.fit==='finding')return;
  const delta={ArrowLeft:[step,0],ArrowRight:[-step,0],ArrowUp:[0,step],ArrowDown:[0,-step]}[e.key];
  // Fitted: the arrows move the disc the way they point, its rim staying on the ring.
  if(fittedNow()){if(delta){e.preventDefault();moveCentre(centreAt(delta[0]*(e.shiftKey?.4:.5),delta[1]*(e.shiftKey?.4:.5)));paint(true);}return;}
  if(delta){e.preventDefault();o.cx=clamp(o.cx+delta[0]);o.cy=clamp(o.cy+delta[1]);reanchor();paint(true);return;}
  if(e.key==='+'||e.key==='='||e.key==='-'){e.preventDefault();o.scale=Math.max(.3,Math.min(1,o.scale+(e.key==='-'?.01:-.01)));reanchor();sync();paint(true);}
 };
 view.addEventListener('wheel',e=>{if(!draft)return;e.preventDefault();if(busy||draft.mode==='level'||dialog.dataset.fit!=='manual')return;const o=draft.options;o.scale=Math.max(.3,Math.min(1,o.scale*Math.exp(e.deltaY*.0012)));reanchor();sync();paint(true);},{passive:false});
 const midpoint=points=>points.length===1?points[0]:{x:(points[0].x+points[1].x)/2,y:(points[0].y+points[1].y)/2};
 const distance=points=>points.length<2?0:Math.hypot(points[1].x-points[0].x,points[1].y-points[0].y);
 const atMidpoint=(point,options,rect,w,h)=>photoPoint(((point.x-rect.left)/rect.width*2-1)*VIEW,((point.y-rect.top)/rect.height*2-1)*VIEW,{...options,width:w,height:h});
 const cropAt=(point,rect)=>[((point.x-rect.left)/rect.width*2-1)*VIEW,((point.y-rect.top)/rect.height*2-1)*VIEW];
 const reanchor=()=>{
  if(!draft||!pointers.size){gesture=null;return;}
  if(fittedNow()){
   // Fitted: one finger drags the disc's middle (the photo follows it under the cross), two turn it; a tap is "here".
   // Once a second finger has landed the touch stays a turn until every finger is up: the last one lifting is not a tap
   // or a drag. The turn sums each move's step, wrapped to ±180°, so the fingers' line crossing straight left is no jump.
   const points=[...pointers.values()].slice(0,2),rect=view.getBoundingClientRect();
   gesture={fitted:true,rect,H:draft.options.H,rotate:draft.options.rotate,start:cropAt(midpoint(points),rect),at:performance.now(),travel:0,
    twist:points.length>1?Math.atan2(points[1].y-points[0].y,points[1].x-points[0].x):null,turned:0,count:points.length,multi:points.length>1||!!(gesture?.fitted&&gesture.multi)};
   return;
  }
  const points=[...pointers.values()].slice(0,2),mid=midpoint(points),rect=view.getBoundingClientRect(),{w,h}=workingCopy(draft.bitmap),options={...draft.options};
  gesture={mid,rect,w,h,options,span:frame.clientWidth/VIEW,distance:distance(points),source:atMidpoint(mid,options,rect,w,h)};
 };
 // Gesture state belongs to this editor, never to its preview/guide canvases' pixels.
 view.onpointerdown=e=>{
  if(!draft||busy||e.button!==0)return;e.preventDefault();if(draft.mode==='level'||dialog.dataset.fit==='finding')return;
  pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});view.setPointerCapture(e.pointerId);reanchor();
 };
 view.onpointermove=e=>{
  if(!gesture||!draft||busy||!pointers.has(e.pointerId))return;e.preventDefault();
  const last=pointers.get(e.pointerId);pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
  const points=[...pointers.values()].slice(0,2),mid=midpoint(points),o=draft.options,g=gesture;
  if(g.fitted){
   g.travel+=Math.hypot(e.clientX-last.x,e.clientY-last.y);
   if(points.length>1&&g.twist!==null){
    const angle=Math.atan2(points[1].y-points[0].y,points[1].x-points[0].x),step=angle-g.twist;
    g.turned+=step-2*Math.PI*Math.round(step/(2*Math.PI));g.twist=angle;
    o.rotate=Math.max(-180,Math.min(180,Math.round((g.rotate+g.turned*180/Math.PI)*10)/10));showAngle();
   }
   else if(g.count===1&&!g.multi&&g.travel>4){const [x,y]=cropAt(mid,g.rect);moveCentre(centreAt(g.start[0]-x,g.start[1]-y,g.H,g.rotate));}
   paint(true);return;
  }
  if(points.length===1){
   // Preserve the existing mouse/single-finger pan semantics.
   const radius=Math.min(g.w,g.h)*g.options.scale;
   o.cx=clamp(g.options.cx-(mid.x-g.mid.x)/g.span*radius/g.w);o.cy=clamp(g.options.cy-(mid.y-g.mid.y)/g.span*radius/g.h);
  }else{
   o.scale=Math.max(.3,Math.min(1,g.options.scale*(g.distance||1)/Math.max(1,distance(points))));
   const source=atMidpoint(mid,{...g.options,scale:o.scale},g.rect,g.w,g.h);
   o.cx=clamp(g.options.cx+(g.source.x-source.x)/g.w);o.cy=clamp(g.options.cy+(g.source.y-source.y)/g.h);sync();
  }
  paint(true);
 };
 view.onpointerup=view.onpointercancel=view.onlostpointercapture=e=>{
  const g=gesture;if(!pointers.delete(e.pointerId))return;
  // A tap on the fitted photo: that point is the disc's middle.
  if(g?.fitted&&g.count===1&&!g.multi&&e.type==='pointerup'&&g.travel<=4&&performance.now()-g.at<400){const [x,y]=cropAt({x:e.clientX,y:e.clientY},g.rect);moveCentre(centreAt(x,y));paint(true);}
  reanchor();
  if(view.hasPointerCapture(e.pointerId))view.releasePointerCapture(e.pointerId);
 };
 // Safari's legacy gesture/double-tap handling must not steal a captured stage gesture.
 // Explicit passive:false is essential on iOS; controls retain their native taps and sliders.
 const prevent=e=>{if(e.cancelable)e.preventDefault();};
 for(const type of ['gesturestart','gesturechange','gestureend'])dialog.addEventListener(type,prevent,{passive:false});
 for(const type of ['touchstart','touchmove','touchend'])dialog.addEventListener(type,e=>{
  if(stage.contains(e.target)||e.touches.length>1)prevent(e);
 },{passive:false});
 dialog.addEventListener('dblclick',e=>{if(stage.contains(e.target))prevent(e);});

 const reset=(item,mold)=>{
  closeSources();serial++;busy=false;if(dialog.open)dialog.close();releaseDraft();releaseUsed();previewImages.clear();
  current=photoURL(item);owned=item?.id&&item?.texture_key?{id:String(item.id),key:item.texture_key}:null;removed=false;changed=false;plate=plateRatio(mold);
  rimInner=mold&&isOvermold({...mold,record:mold.name})?plate:null;bandInner=rimInner?null:bandRatio(mold);
  q('.bag-photo-status').textContent='';renderSheet();
 };
 reset(null);
 const editor={reset,get changed(){return changed||busy;},
  get photoRimColor(){return used?.photoRimColor??null;},
  // The prepared photo's outer band (one-piece molds only). The sheet stores it as photo_rim_color only for a
  // Halo copy (disc3d/halo.mjs), since only the sheet knows the plastic at save time.
  get bandColor(){return used?.bandColor??null;},
  // The band's two-colour model (disc3d/halo.mjs encodeHalo), stored with bandColor for a Halo copy only.
  get haloModel(){return used?.haloModel??null;},
  // The prepared photo's FuZed rim plastic (disc-albedo.mjs sawColor, one-piece molds), stored for a FuZed copy only.
  get sawColor(){return used?.sawColor??null;},
  // The plastic's true colour from the prepared photo's rim band (one-piece molds; disc-albedo.mjs trueColor), stored as
  // photo_true_color for every copy but a Halo's, whose band is the dye.
  get photoTrueColor(){return used?.photoTrueColor??null;},
  // Why the prepared photo gave none (disc-albedo.mjs trueColorRead): 'shallow', 'colour', 'unread', or null.
  get trueColorRefused(){return used?.trueColorRefused??null;},
  async value(){if(busy)throw Error('Wait for the photo to finish.');return used?used.blob:null;},
  // Part B (docs/photo-adder-rework.md): the new photo's game asset, as Save found it. Taken with the photo's bytes, before
  // the first save request (PR #49, Codex round 1): the photo can be replaced or adjusted while the save is in flight, and
  // the asset kept must be the uploaded photo's own, in the look and finish chosen when Save was pressed. `blob` is what
  // value() gave; null when it is not this photo's, or there is no new photo with an asset.
  pendingAsset(blob){const job=used;return job?.asset&&!removed&&job.blob===blob?{job,blob,look:job.asset.look,clear:clear(),seeThrough:seeThrough()}:null;},
  // Once the photo is saved as `key`, keeps that snapshot's asset with it (keepSnapshotAsset): the make is waited for
  // (each step is bounded), made again first if the finish or the plastic's see-through changed after it started. Photo
  // keeps the photo alone, as before this sheet made assets.
  keepAsset(id,key,snapshot){
   return keepSnapshotAsset(snapshot,{remake:(job,s)=>makePending(job,s.look,s.clear,s.seeThrough),
    save:(result,look)=>within(savePhotoStamp(String(id),key,{...result,look}),MAKE_LIMITS.save,'Saving to your account took too long. Check your connection and try again.')});
  },
  // The sheet's stamp ink changed: a One ink preview on screen is drawn again in it.
  restyle(){if(used?.asset&&!q('.bag-photo-preview').hidden)drawPreview();},
  // For tests: the aligner and what it is working on.
  debug:{dialog,get draft(){return draft;},get used(){return used;}}};
 // Browser suites read the aligner's state from its dialog (tests/photo-adder-rework-browser.mjs).
 dialog.editorDebug=editor.debug;
 return editor;
}
