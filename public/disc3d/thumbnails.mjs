import {getAtlasArt} from './atlas-art.mjs';
import {catalogStampAsset,catalogStampPlacement,stampTexture} from './stamp.mjs';
import {photoStampFor} from './photo-stamps.mjs';
import {shapeForDisc,shapeFrame} from './shape.mjs';
import {pageColor} from './clear.mjs';
import {LARGE_LODS,thumbnailLod} from './lod.mjs';

const lists=new WeakMap();
// Observe only the current rows. Hidden/offscreen rows neither initialize WebGL nor render a disc.
// Replacing a list cancels its old work; the atlas's byte-capped cache survives between lists.
// `personal`: the player's own list (My Bag, the Gallery). Its stock stamps take the player's stamp ink: a row that carries
// its copy's own stamp ink (data-stamp-ink, docs/stamp-look-extraction.md) wears that, else the Appearance setting.
// Otherwise the list is the catalog's (the Directory): its stock stamps wear the Appearance setting, as the map's do
// (docs/catalog-stamp-foil.md). At the defaults (Auto, Flat) the style is null and every row is drawn as before.
// `foil`: the list shows a stamp's finish too (the Directory and the Gallery). A foil cannot be imitated on a flat image,
// so a stock stamp in a finish other than Flat is drawn by atlas-art itself, as a map marker's is: the same foil still,
// the same cache key, the one WebGL context. Without it (My Bag) a thumbnail takes the ink colour only.
// Photo discs (kept as a photo, or in their game-asset look) keep exactly today's thumbnail; discs without stock art
// get nothing new.
export function observeThumbnails(root,lookup,{personal=false,foil=false}={}){
 const setting=personal?null:window.DisplayPalette?.stampStyle?.()||null;
 const styleOf=host=>personal?window.DisplayPalette?.stampStyleFor?.(host.dataset.stampInk||host.dataset.stampFinish?{ink:host.dataset.stampInk||null,finish:host.dataset.stampFinish||null}:null)||null:setting;
 const ink2dOf=host=>{
  const style=styleOf(host);
  return style?.ink?{...style,finish:{id:'flat'}}:null;
 };
 // The style atlas-art draws a row's stock stamp in, or null for the flat overlay below. Never below the stamp tiers
 // (atlas-art draws no stamp at its low level), so a finish can never make a stamp disappear.
 const foilOf=(host,d,lod)=>{
  if(!foil||host.dataset.photoUrl||lod==='low'||!catalogStampAsset(d))return null;
  const style=styleOf(host);
  return style?.finish&&style.finish.id!=='flat'?style:null;
 };
 let state=lists.get(root);
 if(state){lists.delete(root);state.observer.disconnect();window.removeEventListener('atlas-photo-ready',state.onPhoto);window.removeEventListener('atlas-theme-change',state.onTheme);window.removeEventListener('atlas-stamp-ready',state.onStamp);cancelAnimationFrame(state.frame);state.pending.clear();for(const t of state.stamps.values())t.dispose();}
 const hosts=root.querySelectorAll('[data-disc-thumbnail]');
 if(!hosts.length)return;
 state={pending:new Set(),visible:new Set(),stamps:new Map(),foiling:new Set(),frame:0};lists.set(root,state);
 let art=null,loading=false,failed=false;
 const schedule=()=>{
  if(failed||loading||state.frame||!state.pending.size)return;
  if(!art){loading=true;getAtlasArt().then(value=>{art=value;loading=false;if(lists.get(root)===state)schedule();},()=>{failed=true;state.pending.clear();});return;}
  state.frame=requestAnimationFrame(()=>{
   state.frame=0;if(lists.get(root)!==state)return;
   const deadline=performance.now()+6;
   for(const host of state.pending){
    state.pending.delete(host);
    if(!host.isConnected||!host.checkVisibility())continue;
    const d=lookup(host.dataset.discThumbnail);if(!d)continue;
    const size=host.getBoundingClientRect().width,plate=host.dataset.plateColor,rim=host.dataset.rimColor||undefined;
    // A clear copy (disc3d/clear.mjs) filters the row's own background.
    const clear=host.dataset.finish==='clear'?{finish:'clear',page:pageColor(host.parentElement),trueColor:host.dataset.trueColor||null,opacity:host.dataset.opacity?Number(host.dataset.opacity):null,
     // An overmold's rim at its own opacity (docs/overmold-dual-opacity.md); without it the rim follows the plate.
     ...host.dataset.rimOpacity!==undefined&&{rimOpacity:host.dataset.rimOpacity===''?null:Number(host.dataset.rimOpacity)}}:null;
    // A large card (the Gallery grid) is drawn near its own size rather than as the atlas's 96 px image stretched.
    const lod=thumbnailLod(size),foiled=foilOf(host,d,lod);
    // A foiled stock stamp is part of atlas-art's image (official), keyed by its style; it needs no overlay.
    const entry=art.render({...d,photoURL:host.dataset.photoUrl||null,haloBand:host.dataset.haloBand||null,haloModel:host.dataset.haloModel||null,fuzed:host.dataset.fuzed||null,...clear,...foiled&&{stampStyle:foiled}},plate,size,rim,lod,!!foiled);
    // A photo disc in its game-asset look (photo-stamps.mjs): the disc bare (atlas-art drops the photo) under its stamp.
    const look=photoStampFor(host.dataset.photoUrl),asset=foiled?null:look?look.asset:host.dataset.photoUrl?null:catalogStampAsset(d);
    let ink=state.stamps.get(host);
    if(asset&&!ink){ink=stampTexture(d.catalogName||d.name,plate,{asset,style:ink2dOf(host),onChange:()=>{if(lists.get(root)===state&&state.visible.has(host)&&state.stamps.has(host)){state.pending.add(host);schedule();}}});state.stamps.set(host,ink);}
    if(entry){
     // Never reparent the cache's canvas: another row or the map can use the same image.
     // The canvas has at least the device pixels it is shown at (it spans the host by 1/fill), so neither the disc nor
     // its stamp is stretched by CSS afterwards; the stamp goes from its texture to that size in one smoothed step.
     const px=Math.max(entry.px,Math.ceil(size/entry.fill*art.dpr));
     // A finished large image (the Gallery grid's) belongs to this card alone: it leaves the cache (atlas-art.mjs take), and
     // at its own size the card shows that canvas rather than a second copy. Anything still loading stays cached for its redraw.
     const done=LARGE_LODS[entry.lod]&&!entry.pending&&(!ink||ink.userData.stampAsset||ink.userData.stampFailed);
     const source=done?art.take(entry):entry.canvas,own=done&&px===entry.px;
     const canvas=own?source:document.createElement('canvas');
     const g=canvas.getContext('2d');g.imageSmoothingQuality='high';
     if(!own){canvas.width=canvas.height=px;g.drawImage(source,0,0,px,px);}
     canvas.setAttribute('aria-hidden','true');
     if(ink?.userData.stampAsset){
      const {shape}=shapeForDisc({model:d.model3d,specs:d.specs,flight:d}),{Rs,R}=shapeFrame(shape);
      const placement=look?look.placement:catalogStampPlacement(d);
      const width=px*entry.fill*(placement?placement.diameterFraction/placement.assetInkFraction:Math.min(Rs*.78,6.2)/R);
      g.drawImage(ink.image,(px-width)/2,(px-width)/2,width,width);
     }
     const pad=(1/entry.fill-1)/2*100;Object.assign(canvas.style,{left:-pad+'%',top:-pad+'%',width:100/entry.fill+'%',height:100/entry.fill+'%'});
     host.replaceChildren(canvas);host.classList.add('has-3d');
    }
    // A foiled row still showing its loading image waits for atlas-art's stamp (onStamp below).
    if(foiled&&entry?.pending)state.foiling.add(host);else state.foiling.delete(host);
    // A finished image needs no more observation; only a row whose photo is still loading stays watched,
    // so the photo's readiness can redraw it while it is on screen.
    if(!entry?.pending&&(!ink||ink.userData.stampAsset||ink.userData.stampFailed)){state.observer.unobserve(host);state.visible.delete(host);ink?.dispose();state.stamps.delete(host);}
    if(performance.now()>=deadline)break;
   }
   schedule();
  });
 };
 state.onPhoto=event=>{for(const host of state.visible)if(host.isConnected&&host.dataset.photoUrl===event.detail?.url)state.pending.add(host);schedule();};window.addEventListener('atlas-photo-ready',state.onPhoto);
 // A clear copy's image filters the row's colour, which a theme changes: its finished thumbnail is watched again, so it
 // redraws (over the new colour) when on screen. Opaque thumbnails are not touched.
 state.onTheme=()=>{for(const host of root.querySelectorAll('[data-disc-thumbnail][data-finish="clear"]'))state.observer.observe(host);};window.addEventListener('atlas-theme-change',state.onTheme);
 // A foiled stamp loads inside atlas-art: only a foiled row still showing its loading image is drawn again when it is
 // ready, so a photo row (which waits for its photo) is never redrawn by it.
 state.onStamp=()=>{if(!state.foiling.size)return;for(const host of state.foiling)if(host.isConnected&&state.visible.has(host))state.pending.add(host);schedule();};window.addEventListener('atlas-stamp-ready',state.onStamp);
 state.observer=new IntersectionObserver(entries=>{
  for(const e of entries)if(e.isIntersecting){state.visible.add(e.target);state.pending.add(e.target);}else{state.visible.delete(e.target);state.pending.delete(e.target);state.foiling.delete(e.target);state.stamps.get(e.target)?.dispose();state.stamps.delete(e.target);}
  schedule();
 });
 for(const host of hosts)state.observer.observe(host);
}
