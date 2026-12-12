// Gallery uses shared model snapshots for cards and one interactive viewer in Big. Both show a copy exactly as My Bag's
// list and the details panel do: its photo (or its game-asset look), its rim, and its stamp ink and finish.
import {bagClass,renderFinish,rimOpacityOf,stampChoiceOf} from './bag-values.js';
import {rackOrder} from './collection3d/rack-layout.mjs';
import {photoURL} from './disc-photo.mjs';
import {bagRimColor} from './disc3d/overmold.mjs';
import {haloBand,haloModel} from './disc3d/halo.mjs';
import {fuzedModel} from './disc3d/fuzed.mjs';
import {shapeForDisc,thumbtrackOf} from './disc3d/shape.mjs';
const title=d=>d?.catalogName||d?.name||'Catalog mold unavailable';
const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const flight=d=>d&&[d.speed,d.glide,d.turn,d.fade].every(Number.isFinite)?[d.speed,d.glide,d.turn,d.fade].join(' / '):'';
const VIEW_KEY='disc-atlas-gallery-view';
// How long Big waits for a copy's photo before it shows the plain model instead (renderAlbum).
const PHOTO_TIMEOUT=8000;
const CLASSES={distance:'Distance driver',fairway:'Fairway driver',mid:'Midrange',putter:'Putter',unknown:'Unclassified'};
const EMPTY={all:'discs',distance:'drivers',fairway:'fairways',mid:'midranges',putter:'putters'};
export function albumItems(items,lookup,filter='all',reverse=false){
 const owned=[...new Map(items.filter(i=>i.status!=='lost').map(i=>[i.id,i])).values()];
 const ordered=rackOrder(owned.filter(i=>filter==='all'||bagClass(lookup(i.mold_id))===filter),{
  classOf:i=>bagClass(lookup(i.mold_id)),
  compare:(a,b)=>(lookup(b.mold_id)?.speed??-1)-(lookup(a.mold_id)?.speed??-1)||title(lookup(a.mold_id)).localeCompare(title(lookup(b.mold_id)))||(a.added_at||'').localeCompare(b.added_at||'')||a.id.localeCompare(b.id),
 });
 return reverse?ordered.reverse():ordered;
}
function discCard(item,d){
 // The same arguments as My Bag's list row (my-bag.js), so a card and its bag row are one image, except that a card also
 // shows a stock stamp's foil finish (render's `foil`, docs/catalog-stamp-foil.md).
 const art=window.DiscThumbnails.markup(d,item.color||'#e6c668',bagRimColor(item),photoURL(item),haloBand(item),haloModel(item),renderFinish(item),item.photo_true_color,stampChoiceOf(item),item.finish_opacity,fuzedModel(item),rimOpacityOf(item));
 const detail=[item.plastic,item.weight_g&&`${item.weight_g} g`].filter(Boolean).join(' · ');
 const numbers=flight(d);
 return `<li class="gallery-card">
  <button type="button" data-gallery-disc="${escape(item.id)}" class="gallery-open">
   <span class="gallery-art" aria-hidden="true">${art}</span>
   <span class="gallery-card-copy"><strong>${escape(title(d))}</strong>
    <span class="gallery-card-meta">
     <span class="gallery-disc-info">${escape(detail)}</span>
     ${item.in_bag===false?'':'<span class="gallery-bag-tag">In my bag</span>'}
    </span>
   </span>
   <span class="gallery-card-flight"${numbers?' title="Speed, glide, turn, fade"':''}>${numbers||'Unrated'}</span>
  </button>
 </li>`;
}
export class AllDiscsGallery{
 constructor(root,{lookup,move,edit,remove,details}){
  this.root=root;this.lookup=lookup;this.visible=false;this.plainPhotos=new Set();this.filter='all';this.index=0;this.items=[];this.revision=0;this.clay=false;this.reverse=false;
  this.cardView='grid';this.view='grid';this.actions={move,edit,remove,details};
  try{if(localStorage.getItem(VIEW_KEY)==='list')this.cardView=this.view='list';}catch{}
  this.pose={view:'top',tilt:0,flipped:false};
  this.stage=root.querySelector('[data-album-stage]');this.host=root.querySelector('[data-album-viewer]');
  this.empty=root.querySelector('[data-album-empty]');this.message=root.querySelector('[data-album-message]');
  this.cards=root.querySelector('[data-gallery-cards]');this.big=root.querySelector('[data-gallery-big]');
  root.addEventListener('click',event=>{
   const filter=event.target.closest('[data-album-filter]'),step=event.target.closest('[data-album-step]');
   const view=event.target.closest('[data-gallery-view]'),card=event.target.closest('[data-gallery-disc]');
   const action=event.target.closest('[data-gallery-action]');
   if(filter){this.filter=filter.dataset.albumFilter;this.index=0;this.sort();this.render();}
   if(event.target.closest('[data-gallery-reverse]')){
    this.reverse=!this.reverse;
    this.sort(this.items[this.index]?.id);
    this.render();
   }
   if(view)this.setView(view.dataset.galleryView);
   if(card){
    const index=this.items.findIndex(item=>item.id===card.dataset.galleryDisc);
    if(index!==-1){this.index=index;this.setView('big');root.querySelector('[data-gallery-view="big"]').focus();}
   }
   if(action && this.items[this.index])this.actions[action.dataset.galleryAction]?.(this.items[this.index],action);
   if(step)this.step(Number(step.dataset.albumStep));
  });
  // Capture before the viewer's arrows. Navigation, forms and open dialogs keep their own keys.
  window.addEventListener('keydown',event=>{
   if(!this.visible||this.view!=='big'||event.defaultPrevented||event.altKey||event.ctrlKey||event.metaKey||document.querySelector('dialog[open]')||document.querySelector('#detail:not([hidden])'))return;
   if(event.target.closest('input,select,textarea,[contenteditable]:not([contenteditable="false"]),[role="radiogroup"]'))return;
   const step={ArrowLeft:-1,ArrowRight:1}[event.key];if(!step)return;
   event.preventDefault();event.stopImmediatePropagation();this.step(step);
  },true);
  // Observe OrbitControls rather than replacing it, preserving pinch and disc turning.
  // A deliberate horizontal single-finger stroke flips the album on release.
  let swipe=null;const pointers=new Set();
  this.stage.addEventListener('pointerdown',e=>{
   if(e.pointerType==='mouse'||e.target.closest('button,input,select,textarea,[contenteditable]'))return;pointers.add(e.pointerId);
   if(pointers.size>1){swipe=null;return;}swipe={id:e.pointerId,x:e.clientX,y:e.clientY};
  },true);
  const release=e=>{
   pointers.delete(e.pointerId);const start=swipe;if(start?.id!==e.pointerId)return;swipe=null;
   const dx=e.clientX-start.x,dy=e.clientY-start.y;
   if(e.type==='pointerup'&&Math.abs(dx)>=50&&Math.abs(dx)>Math.abs(dy)*1.5)this.step(dx<0?1:-1);
  };
  this.stage.addEventListener('pointerup',release,true);this.stage.addEventListener('pointercancel',release,true);
  // Hide before the shared viewer reacts to a theme and potentially rebuilds its appearance.
  window.addEventListener('atlas-theme-change',()=>{if(this.visible && this.view==='big')this.renderAlbum();});
  // Stamp ink and finish follow Appearance unless a copy sets its own, and a photo disc can switch between its photo and
  // its game-asset look (photo-stamps.mjs): the cards redraw as My Bag's list does, and Big takes the new look.
  window.addEventListener('atlas-palette-change',()=>{
   if(!this.visible)return;
   if(this.view==='big'){if(this.module)this.renderAlbum();}
   else if(this.cards.querySelector('[data-disc-thumbnail]'))window.DiscThumbnails.observe(this.cards,this.lookup,{personal:true,foil:true});
  });
 }
 sync(visible,collection){
  if(!visible){
   if(!this.visible)return;
   this.visible=false;this.root.hidden=true;this.releaseViewer();
   this.filter='all';this.index=0;this.collection=[];this.items=[];
   this.view=this.cardView;this.clearCards();this.pose={view:'top',tilt:0,flipped:false};
   this.plainPhotos.clear();delete this.root.dataset.photoFallback;
   return;
  }
  if(this.visible && this.collection===collection)return;
  const selected=this.items[this.index]?.id;
  this.visible=true;this.root.hidden=false;this.collection=collection;this.sort(selected);this.render();
 }
 sort(selected){
  this.items=albumItems(this.collection,this.lookup,this.filter,this.reverse);
  this.index=Math.max(0,this.items.findIndex(i=>i.id===selected));
 }
 setView(view){
  if(this.view===view)return;
  this.view=view;
  if(view!=='big'){
   this.cardView=view;this.releaseViewer();
   try{localStorage.setItem(VIEW_KEY,view);}catch{}
  }
  this.render();
 }
 releaseViewer(){
  this.revision++;cancelAnimationFrame(this.appearanceFrame);
  if(this.viewer)this.pose=this.viewer.getPose();
  this.viewer?.dispose();this.viewer=null;
 }
 clearCards(){
  if(!this.cards.hasChildNodes())return;
  this.cards.replaceChildren();
  window.DiscThumbnails.observe(this.cards,this.lookup);
 }
 step(delta){if(!this.items.length)return;this.index=(this.index+delta+this.items.length)%this.items.length;this.renderAlbum();}
 render(){
  const big=this.view==='big';
  this.root.dataset.galleryMode=this.view;
  this.big.hidden=!big;this.cards.hidden=big;
  for(const button of this.root.querySelectorAll('[data-gallery-view]'))button.setAttribute('aria-pressed',String(button.dataset.galleryView===this.view));
  for(const button of this.root.querySelectorAll('[data-album-filter]'))button.setAttribute('aria-pressed',String(button.dataset.albumFilter===this.filter));
  const reverse=this.root.querySelector('[data-gallery-reverse]');
  reverse.setAttribute('aria-pressed',String(this.reverse));
  reverse.textContent=this.reverse?'Reverse order':'Drivers first';
  this.empty.hidden=!!this.items.length;
  this.empty.textContent=`No ${EMPTY[this.filter]} in the collection yet`;
  if(big){this.clearCards();this.renderAlbum();}
  else{
   this.cards.innerHTML=this.items.map(item=>discCard(item,this.lookup(item.mold_id))).join('');
   // `personal`: the player's own copies, so stock stamps wear their ink, as in My Bag's list; `foil`: and their finish
   // (docs/catalog-stamp-foil.md), which My Bag's flat list rows do not show.
   window.DiscThumbnails.observe(this.cards,this.lookup,{personal:true,foil:true});
  }
 }
 renderAlbum(){
  const revision=++this.revision,item=this.items[this.index],d=item&&this.lookup(item.mold_id);
  cancelAnimationFrame(this.appearanceFrame);this.host.getAnimations().forEach(a=>a.cancel());
  this.host.style.visibility='hidden';this.root.dataset.appearance='loading';
  for(const b of this.root.querySelectorAll('[data-album-step]'))b.disabled=!item;
  this.root.querySelector('[data-album-counter]').textContent=`${item?this.index+1:0} / ${this.items.length}`;
  this.root.querySelector('[data-album-name]').textContent=item?title(d):'';
  this.root.querySelector('[data-album-class]').textContent=item?CLASSES[bagClass(d)]:'';
  this.root.querySelector('[data-album-flight]').textContent=flight(d);
  this.root.querySelector('[data-album-bag]').hidden=!item||item.in_bag===false;
  this.root.querySelector('[data-gallery-actions]').hidden=!item;
  this.root.querySelector('[data-gallery-action="move"]').textContent=item?.in_bag===false?'Add to bag':'Take out of bag';
  this.root.querySelector('[data-gallery-action="edit"]').hidden=!d;
  this.root.querySelector('[data-gallery-action="details"]').hidden=!d;
  this.stage.dataset.discId=item?.id||'';
  // Let the shared resolver use measured dimensions even without flight ratings.
  const model=!!d&&!!shapeForDisc({model:d.model3d,specs:d.specs,flight:{speed:d.speed,turn:d.turn,fade:d.fade}});
  this.stage.hidden=!item||!model;this.message.hidden=!item||model;
  this.message.textContent=item&&!model?'A 3D view isn’t available for this disc yet.':'';
  if(!model){if(this.viewer)this.pose=this.viewer.getPose();this.viewer?.dispose();this.viewer=null;this.root.dataset.appearance='unavailable';return;}
  this.stage.setAttribute('aria-busy','true');
  const show=()=>{
   if(!this.visible||revision!==this.revision)return;
   if(this.viewer)this.pose=this.viewer.getPose();
   this.viewer??=this.module.createDiscViewer({onClay:on=>{this.clay=on;}});
   const v=this.viewer;
   // A photo that failed or hung this session (reveal, below) is not asked for again until the Gallery reopens: Big
   // shows the plain model, as it does for a copy without a photo.
   const url=photoURL(item),plain=this.plainPhotos.has(url);
   const props={brand:d.brand,stampAsset:d.stampAsset,stampPlacement:d.stampPlacement,
    model:d.model3d||null,specs:d.specs||null,flight:{speed:d.speed,turn:d.turn,fade:d.fade},thumbtrack:thumbtrackOf(d),mold:title(d),
    manufacturer:d.manufacturer,record:d.name,overmold:typeof d.overmold==='boolean'?d.overmold:undefined,
    color:item.color||'#e6c668',colors:{plate:item.color||'#e6c668',rim:item.rim_color||undefined},plastic:item.plastic||'premium',
    // The copy's photo and its stamp appearance, as the details panel passes them (my-bag.js detailAppearance, app.js
    // viewerAppearance): the viewer projects the photo, or its game-asset look, and inks stock stamps in the player's style.
    photoURL:plain?null:url,texture_key:item.texture_key,photo_rim_color:item.photo_rim_color,photo_true_color:item.photo_true_color,
    haloBand:haloBand(item),haloModel:haloModel(item),fuzed:fuzedModel(item),finish:renderFinish(item),opacity:item.finish_opacity??null,rimOpacity:rimOpacityOf(item),
    stampStyle:window.DisplayPalette?.stampStyleFor?.(stampChoiceOf(item))||null};
   // ResizeObserver maintains an attached viewer; reattaching it would force a layout read per flip.
   if(v.element.parentNode!==this.host)v.attach(this.host);
   v.update(props);
   // Restore only the camera choice (and the turntable). The shared viewer still owns flip/tilt and the disc's angle.
   v.applyPose({...this.pose,tilt:v.state.tilt,flipped:v.state.flipped,turn:v.debug.discGroup.rotation.y});v.setClay(this.clay);
   // A photo disc in its game-asset look shows its extracted stamp instead of the photo (photo-stamps.mjs).
   const look=this.module.photoStampFor(props.photoURL);
   const asset=look?look.asset:props.photoURL?null:this.module.catalogStampAsset(props);
   const started=performance.now();
   const reveal=(painted=false)=>{
    if(!this.visible||revision!==this.revision||v!==this.viewer)return;
    const photo=v.debug.photo?.userData,stamp=v.debug.stamp.material.map?.userData;
    // A photo stamp this browser can no longer read hands the disc back to its photo (photo-stamps.mjs).
    if(look&&stamp?.stampFailed){show();return;}
    // A photo that fails, or has not arrived within PHOTO_TIMEOUT, gives way to the plain model (its catalog stamp) rather
    // than leaving Big on an error. data-photo-fallback records why, for the gallery suites.
    const fell=props.photoURL&&!look&&(photo?.photoFailed?'failed':!photo?.photoReady&&performance.now()-started>PHOTO_TIMEOUT?'timeout':null);
    if(fell){this.plainPhotos.add(props.photoURL);this.root.dataset.photoFallback=fell;show();return;}
    if(asset&&stamp?.stampFailed){
     this.root.dataset.appearance='failed';this.stage.setAttribute('aria-busy','false');
     this.message.hidden=false;this.message.textContent='This disc’s appearance couldn’t load. You can still browse the collection.';return;
    }
    if(props.photoURL&&!look&&!photo?.photoReady||asset&&stamp?.stampAsset!==asset){this.appearanceFrame=requestAnimationFrame(()=>reveal());return;}
    // Let the shared viewer's already-scheduled frame paint the decoded assets before exposure.
    // A separate rAF turn also covers a ready callback that ran ahead of that renderer this frame.
    if(!painted){this.appearanceFrame=requestAnimationFrame(()=>reveal(true));return;}
    this.host.style.visibility='';this.root.dataset.appearance='ready';
    this.stage.setAttribute('aria-busy','false');this.message.hidden=true;
    if(!matchMedia('(prefers-reduced-motion: reduce)').matches){
     const style=getComputedStyle(this.root),token=style.getPropertyValue('--dur-ui').trim();
     const duration=(parseFloat(token)||.18)*(token.endsWith('ms')?1:1000);
     this.host.animate([{opacity:.65},{opacity:1}],{duration,easing:style.getPropertyValue('--ease-out').trim()||'ease-out'});
    }
   };
   reveal();
  };
  const failed=()=>{if(revision!==this.revision)return;this.viewer?.dispose();this.viewer=null;this.root.dataset.appearance='failed';this.stage.hidden=true;this.stage.setAttribute('aria-busy','false');this.message.hidden=false;this.message.textContent='The 3D view couldn’t load here. You can still browse every disc’s details.';};
  if(this.module){try{show();}catch{failed();}}
  else (this.loading??=Promise.all([import('./disc3d/viewer.mjs'),import('./disc3d/stamp.mjs'),import('./disc3d/photo-stamps.mjs')]).then(([viewer,stamp,photos])=>({...viewer,catalogStampAsset:stamp.catalogStampAsset,photoStampFor:photos.photoStampFor}))).then(m=>{this.module=m;try{show();}catch{failed();}},failed);
 }
}
