import {getAtlasArt} from './atlas-art.mjs';
import {catalogStampAsset,catalogStampPlacement,stampTexture} from './stamp.mjs';
import {photoStampFor} from './photo-stamps.mjs';
import {shapeForDisc,shapeFrame} from './shape.mjs';
import {pageColor} from './clear.mjs';
import {LARGE_LODS,thumbnailLod} from './lod.mjs';

const lists=new WeakMap();
// Observe only the current rows. Hidden/offscreen rows neither initialize WebGL nor render a disc.
// Replacing a list cancels its old work; the atlas's byte-capped cache survives between lists.
// `personal`: the player's own list (My Bag). Its stock stamps take the player's stamp ink. A thumbnail is a flat
// image, so a foil finish is not imitated here: the ink colour only (display customization). A row that carries its
// copy's own stamp ink (data-stamp-ink, docs/stamp-look-extraction.md) wears that instead.
export function observeThumbnails(root,lookup,{personal=false}={}){
 const ink2dOf=host=>{
  const style=personal?window.DisplayPalette?.stampStyleFor?.(host.dataset.stampInk||host.dataset.stampFinish?{ink:host.dataset.stampInk||null,finish:host.dataset.stampFinish||null}:null):null;
  return style?.ink?{...style,finish:{id:'flat'}}:null;
 };
 let state=lists.get(root);
 if(state){lists.delete(root);state.observer.disconnect();window.removeEventListener('atlas-photo-ready',state.onPhoto);window.removeEventListener('atlas-theme-change',state.onTheme);cancelAnimationFrame(state.frame);state.pending.clear();for(const t of state.stamps.values())t.dispose();}
 const hosts=root.querySelectorAll('[data-disc-thumbnail]');
 if(!hosts.length)return;
 state={pending:new Set(),visible:new Set(),stamps:new Map(),frame:0};lists.set(root,state);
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
    const entry=art.render({...d,photoURL:host.dataset.photoUrl||null,haloBand:host.dataset.haloBand||null,haloModel:host.dataset.haloModel||null,fuzed:host.dataset.fuzed||null,...clear},plate,size,rim,thumbnailLod(size));
    // A photo disc in its game-asset look (photo-stamps.mjs): the disc bare (atlas-art drops the photo) under its stamp.
    const look=photoStampFor(host.dataset.photoUrl),asset=look?look.asset:host.dataset.photoUrl?null:catalogStampAsset(d);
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
 state.observer=new IntersectionObserver(entries=>{
  for(const e of entries)if(e.isIntersecting){state.visible.add(e.target);state.pending.add(e.target);}else{state.visible.delete(e.target);state.pending.delete(e.target);state.stamps.get(e.target)?.dispose();state.stamps.delete(e.target);}
  schedule();
 });
 for(const host of hosts)state.observer.observe(host);
}
