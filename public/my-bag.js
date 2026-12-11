import {plasticOptions,defaultDiscDetails,wearLabel,bagClass,validateDiscDetails,validateLostDetails,plasticColor,bagComparator,bagPocketCapacities,bagBuilderCapacityError,bagBuilderColors,stabilityBiasLabel,pocketLabel,POCKETS,defaultPocket,BAG_BUILDER_CAPACITY,DEFAULT_BAG_SETTINGS,stampChoiceOf,renderFinish,rimOpacityOf,FINISH_OPACITY,seeThroughPlastic} from './bag-values.js';
import {BagScene} from './bag-scene.js';
import {moldShifts,personalPositions} from './personal-lens.js';
import {DEMO_BAG,DEMO_DISCS} from './bag-demo.js';
import {isOvermold,overmoldColors,bagRimColor} from './disc3d/overmold.mjs';
import {isHalo,haloBand,haloModel} from './disc3d/halo.mjs';
import {isFuzed,fuzedModel,FUZED_DEFAULT_RIM} from './disc3d/fuzed.mjs';
import {LostScene} from './collection-scenes.js';
import {createPhotoEditor,photoURL} from './disc-photo.mjs';
import {photoStampFor} from './disc3d/photo-stamps.mjs';
import {AllDiscsGallery} from './all-discs-gallery.js';

const $ = s => document.querySelector(s), esc = s => String(s ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let account = window.AtlasAccount?.current || null, settings = DEFAULT_BAG_SETTINGS, items = [], active = false;
let plastics, editing = null, removing = null, losing = null, generation = 0, loading = false, loadError = '', opener = null, readSequence = 0;
const bagColorRoles={bag_body_color:'--bag-body',bag_secondary_color:'--bag-secondary',bag_trim_color:'--bag-trim'};
const bagColorInputs=$('.bag-builder-colors').querySelectorAll('input[type="color"]');
const slotInput=$('#bagCapacity');
const bagNameInput=$('#customBagName');
const slotError=$('#bagBuilderSlotError');
const slotWarning=$('#bagBuilderSlotWarning');
slotInput.min=BAG_BUILDER_CAPACITY.min;
function updateBagSlots(){
 const capacity=slotInput.valueAsNumber;
 const error=bagBuilderCapacityError(capacity,settings.capacity);
 slotInput.setCustomValidity(error);
 slotInput.setAttribute('aria-invalid',String(!!error));
 slotError.textContent=error;
 const notes=[];
 if(!error){
  const count=items.filter(item=>item.in_bag!==false).length;
  const overflow=count-capacity;
  if(overflow>0)notes.push(`${overflow} ${overflow===1?'disc stays':'discs stay'} in your bag over capacity.`);
  const pockets=bagPocketCapacities(capacity,settings);
  if(pockets.putter_capacity!==settings.putter_capacity || pockets.extra_capacity!==settings.extra_capacity){
   notes.push(`Pocket slots after saving · ${pockets.putter_capacity} putter, ${pockets.extra_capacity} extra.`);
  }
 }
 slotWarning.textContent=notes.join(' ');
}
slotInput.addEventListener('input',updateBagSlots);
slotInput.addEventListener('invalid',event=>{
 event.preventDefault();
 updateBagSlots();
 slotInput.focus();
});
function validateBagName(){
 const name=bagNameInput.value.trim();
 bagNameInput.setCustomValidity(name?'':'Enter a bag name.');
 return name;
}
bagNameInput.addEventListener('input',validateBagName);
function hasBagConfiguration(){
 return !!settings.updated_at || [...Object.keys(bagColorRoles),'bag_model','capacity','main_capacity','putter_capacity','extra_capacity','bag_color']
  .some(field=>settings[field]!==DEFAULT_BAG_SETTINGS[field]);
}
function paintBagIllustration(illustration,colors){
 for(const [field,property] of Object.entries(bagColorRoles)){
  illustration.style.setProperty(property,colors[field]);
 }
}
const selectedBagColors=()=>Object.fromEntries([...bagColorInputs].map(input=>[input.name,input.value]));
let discEditSequence=0;
let savingBag=false;
let colorCustomized=false,rimCustomized=false,ordering=false,dragging=null,mapOpen=false,myMapKey='';
// The section above (Bag, My Map, Gallery or Lost) and the list below (Bag or Lost).
let bagView='bag',listView='bag',removeOrigin=null;
const gallery=new AllDiscsGallery($('#allDiscsGallery'),{
 lookup:id=>mold(id),
 move:(item,button)=>void moveDisc(item.id,button),
 edit:item=>void openDisc(mold(item.mold_id),item),
 remove:item=>openRemove(item,'gallery'),
 details:item=>openBagDetail(mold(item.mold_id),item),
});
// A photo starts the disc matched: its plate colour becomes the disc's colour, so the rim and edges agree
// with the photographed plate. The colour stays editable; removing that photo in the same sheet restores
// the colour it replaced, unless it was changed by hand since.
let colorBeforePhoto=null,photoColor=null;
const colorHint=()=>$('#bagDiscColor').closest('label').querySelector('small');
// Clear plastics (docs/clear-plastic-discs.md): the copy's finish. A photo is never changed by it, and the sheet says so;
// a game asset made on Clear is the stamp alone (disc-stamp-clear.mjs), so one made before a change is made again.
const finishChoice=()=>$('#addDiscForm input[name="bagFinish"]:checked')?.value||'opaque';
// How clear this copy is (docs/clear-opacity.md), shown on Clear only. The slider's place for today's clear look saves as
// null, so a copy never moved keeps following it. It is plastic, never print: no game asset is made again for it.
const opacityChoice=()=>{const value=Number($('#bagOpacity').value);return finishChoice()==='clear'&&value!==FINISH_OPACITY.today?value:null;};
// An overmold's rim has a slider of its own (docs/overmold-dual-opacity.md), under the flight plate's. A rim at the plate's
// value saves as null, so it keeps following the plate; a one-piece mold never has one.
let sheetOvermold=false;
const rimOpacityChoice=()=>{if(finishChoice()!=='clear'||!sheetOvermold)return null;const rim=Number($('#bagRimOpacity').value);return rim===Number($('#bagOpacity').value)?null:rim;};
const opacityWord=value=>value>=100?'Opaque':value>=70?'Milky':value>=45?'Frosted':value>=15?'Clear':'Crystal';
let opacityFrame=0;
function drawOpacityPreview(){
 opacityFrame=0;const d=mold($('#addDiscId').value),host=$('#bagOpacityPreview');
 if(!d||$('#bagOpacityField').hidden||!$('#addDiscDialog').open)return;
 const value=Number($('#bagOpacity').value),rim=sheetOvermold?Number($('#bagRimOpacity').value):value,copy={finish:'clear',finish_opacity:value,rim_opacity:sheetOvermold?rim:null},item=editing||{};
 host.innerHTML=window.DiscThumbnails.markup(d,$('#bagDiscColor').value,bagRimColor(item),item.texture_key?photoURL(item):null,haloBand(item),haloModel(item),renderFinish(copy),item.photo_true_color,stampChoiceOf(stampChoice()),value,fuzedModel({...item,plastic:plasticChoice(),rim_color:rimCustomized&&!$('#bagRimColorField').hidden?$('#bagRimColor').value:item.rim_color}),rim);
 window.DiscThumbnails.observe(host,mold,{personal:true});
}
function updateOpacity(){
 const clear=finishChoice()==='clear',value=Number($('#bagOpacity').value),photo=!!editing?.texture_key||photoEditor.changed;
 $('#bagOpacityField').hidden=!clear;$('#bagOpacityValue').textContent=opacityWord(value);
 $('#bagOpacityLabel').textContent=sheetOvermold?'Flight plate opacity':'How clear';
 $('#bagRimOpacityPart').hidden=!sheetOvermold;$('#bagRimOpacityValue').textContent=opacityWord(Number($('#bagRimOpacity').value));
 $('#bagOpacityHint').hidden=!clear||!photo;
 $('#bagOpacityHint').textContent='Game asset keeps its stamp at any setting, with nothing to make again. Your photo stays as it was taken, so in its Photo look only the plastic around it follows this.';
 if(clear&&!opacityFrame)opacityFrame=requestAnimationFrame(drawOpacityPreview);
}
// Per-disc stamp look (docs/stamp-look-extraction.md): the copy's own stamp ink and finish, from the Appearance sheet's
// sets. The first option follows Appearance (null on the account), so a disc never touched draws exactly as before.
const stampChoice=()=>({stamp_ink:$('#bagStampInk').value||null,stamp_finish:$('#bagStampFinish').value||null});
function fillStampFields(values){
 const palette=window.DisplayPalette;$('#bagStampField').hidden=!palette;if(!palette)return;
 const prefs=palette.get(),options=(list,current,chosen)=>`<option value="">Appearance (${esc(list.find(x=>x.id===current)?.label)})</option>`+list.map(x=>`<option value="${esc(x.id)}"${x.id===chosen?' selected':''}>${esc(x.label)}</option>`).join('');
 $('#bagStampInk').innerHTML=options(palette.catalog.inks,prefs.stamp.ink,values.stamp_ink);
 $('#bagStampFinish').innerHTML=options(palette.catalog.finishes,prefs.stamp.finish,values.stamp_finish);
}
// The disc's stamp as the sheet now has it, for the game-asset preview.
const sheetStampStyle=()=>window.DisplayPalette?.stampStyleFor?.(stampChoiceOf(stampChoice()))||null;
function updateFinishHint(){
 const photo=!!editing?.texture_key||photoEditor.changed;
 $('#bagFinishHint').textContent=finishChoice()==='clear'&&photo
  ?'Your photo was taken on a surface, which shows through the plastic in it, with the stamp’s shadow. The photo stays as it was taken. Game asset keeps just the stamp: after changing the finish, make it again. Making it also matches the plastic’s true colour from the rim in your photo.'
  :'Clear is see-through plastic tinted by the disc color, like Champion, Z or Opto.';
}
// Choosing Clear starts where this copy's saved opacity is, else at today's clear look.
$('#addDiscForm').addEventListener('change',event=>{if(event.target.name==='bagFinish'){updateFinishHint();if(event.target.value==='clear'){$('#bagOpacity').value=editing?.finish==='clear'?editing.finish_opacity??FINISH_OPACITY.today:FINISH_OPACITY.today;$('#bagRimOpacity').value=editing?.finish==='clear'?rimOpacityOf(editing)??FINISH_OPACITY.today:FINISH_OPACITY.today;}updateOpacity();}});
$('#bagOpacity').addEventListener('input',updateOpacity);$('#bagRimOpacity').addEventListener('input',updateOpacity);
// What Use photo matched. On a clear copy whose photo gives no true colour the hint says why, so a pale tint is not a
// silent surprise (docs/clear-plastic-true-color.md §9).
function photoColorHint(){
 if(isHalo(plasticChoice()))return 'Matched to your photo.';
 if(photoEditor.photoTrueColor)return 'Matched to your photo: the plate’s colour, and the plastic’s true colour from the rim.';
 const refused=finishChoice()==='clear'&&photoEditor.trueColorRefused;
 return refused==='shallow'?'Matched to your photo: the plate’s colour. The rim reads no deeper than the plate in this photo, as it does over a dark surface, so the plastic’s true colour was not matched: a photo on a light surface gives it.'
  :refused?'Matched to your photo: the plate’s colour. The rim in this photo does not read as the plate’s plastic seen thicker, so the plastic’s true colour was not matched.'
  :'Matched to your photo.';
}
function matchPhotoColor(color){
 updateFinishHint();
 const input=$('#bagDiscColor');
 if(color){
  colorBeforePhoto??={color:input.value,customized:colorCustomized};
  // The plastic's true colour, from the rim band (docs/clear-plastic-true-color.md), is stored with the photo and worn
  // by a clear copy; the disc's colour stays the plate's.
  input.value=color;photoColor=input.value;colorCustomized=true;colorHint().textContent=photoColorHint();
 }else{
  if(colorBeforePhoto&&input.value===photoColor){input.value=colorBeforePhoto.color;colorCustomized=colorBeforePhoto.customized;}
  colorBeforePhoto=photoColor=null;colorHint().textContent='Your disc, your color.';
 }
 updateRimColor();
}
const plasticChoice=()=>$('#bagPlastic').value==='__other'?$('#bagPlasticOther').value:$('#bagPlastic').value;
// The one-click game asset matched and saved the plastic's true colour: the row wears it at once.
function keepTrueColor(id,key,color){
 items=items.map(i=>i.id===id&&i.texture_key===key?{...i,photo_true_color:color}:i);
 if(editing?.id===id&&editing.texture_key===key)editing={...editing,photo_true_color:color};
 if(detailItem?.id===id&&detailItem.texture_key===key)detailItem={...detailItem,photo_true_color:color};
 render();
}
const photoEditor=createPhotoEditor($('#bagPhoto'),{onColor:matchPhotoColor,clear:()=>finishChoice()==='clear',halo:()=>isHalo(plasticChoice())||isFuzed(plasticChoice()),onTrueColor:keepTrueColor,seeThrough:()=>seeThroughPlastic(plasticChoice(),finishChoice()),stampInk:()=>sheetStampStyle()?.ink||null});
$('#bagStampField').addEventListener('change',()=>photoEditor.restyle());
$('#addDiscDialog').addEventListener('close',()=>{discEditSequence++;photoEditor.reset(null);colorBeforePhoto=photoColor=null;colorHint().textContent='Your disc, your color.';});
const pendingPockets=new Map();
const pendingFound=new Set();
const catalogs=fetch('/bag-plastics.json').then(async response=>{
 if(!response.ok)throw Error('Bag choices could not load. Please try again.');
 plastics=await response.json();
});
// Fetch failures are surfaced when opening a sheet, without an unhandled rejection.
catalogs.catch(()=>{});
const mold = id => discs.find(d=>d.id===id);
// Signed out, My Bag shows a static, read-only demo bag; nothing in it reaches the bag API.
const isDemo = () => !!account && !account.user;
function showDemo(){if(isDemo() && items!==DEMO_DISCS){items=DEMO_DISCS;settings=DEMO_BAG;}}
const name = d => d?.catalogName || d?.name || 'Catalog mold unavailable';
// The atlas shows the signed-in player's bag in its own colors: one color per mold, from its
// first copy in bag order.
let bagColorMap=new Map(),bagRimColorMap=new Map(),bagPhotoMap=new Map(),bagHaloMap=new Map(),bagHaloModelMap=new Map(),bagFinishMap=new Map(),bagTrueColorMap=new Map(),bagOpacityMap=new Map(),bagRimOpacityMap=new Map(),bagStampMap=new Map(),bagFuzedMap=new Map(),bagColorKey='[]';
function publishBagColors(){
 const bagged=account?.user?items.filter(i=>i.in_bag!==false && i.status!=='lost' && mold(i.mold_id)).sort(bagComparator(settings.sort_mode,mold)):[],next=new Map(),rims=new Map(),photos=new Map(),halos=new Map(),models=new Map(),finishes=new Map(),trueColors=new Map(),opacities=new Map(),rimOpacities=new Map(),stamps=new Map(),fuzeds=new Map();
 // A clear copy's true colour from its photo (docs/clear-plastic-true-color.md) goes to My Map with its finish, and the
 // copy's own stamp look with it (docs/stamp-look-extraction.md).
 for(const i of bagged)if(!next.has(i.mold_id)){next.set(i.mold_id,i.color||'#e6c668');rims.set(i.mold_id,bagRimColor(i));photos.set(i.mold_id,photoURL(i));if(haloBand(i))halos.set(i.mold_id,haloBand(i));if(haloModel(i))models.set(i.mold_id,haloModel(i));if(renderFinish(i)==='clear'){finishes.set(i.mold_id,'clear');if(i.photo_true_color)trueColors.set(i.mold_id,i.photo_true_color);if(i.finish_opacity!=null)opacities.set(i.mold_id,i.finish_opacity);if(i.rim_opacity!=null)rimOpacities.set(i.mold_id,i.rim_opacity);}if(stampChoiceOf(i))stamps.set(i.mold_id,stampChoiceOf(i));if(fuzedModel(i))fuzeds.set(i.mold_id,fuzedModel(i));}
 const key=JSON.stringify([[...next],[...rims],[...photos],[...halos],[...models],[...finishes],[...trueColors],[...opacities],[...rimOpacities],[...stamps],[...fuzeds]]);if(key===bagColorKey)return;bagColorKey=key;bagStampMap=stamps;bagFuzedMap=fuzeds;bagColorMap=next;bagRimColorMap=rims;bagPhotoMap=photos;bagHaloMap=halos;bagHaloModelMap=models;bagFinishMap=finishes;bagTrueColorMap=trueColors;bagOpacityMap=opacities;bagRimOpacityMap=rimOpacities;
 window.dispatchEvent(new CustomEvent('atlas-bag-change'));
}
const scene=new BagScene($('#bagScene'),{lookup:mold,inspect:openBagDetail,deselect:closeBagDetail});
const lostScene=new LostScene($('#lostScene'),{lookup:mold,name,classOf:bagClass,
 found:(item,button)=>void foundDisc(item.id,button),pending:id=>pendingFound.has(id)});
const lostItems=()=>items.filter(i=>i.status==='lost').sort((a,b)=>b.lostDate.localeCompare(a.lostDate) || a.id.localeCompare(b.id));
// Focus the first of these that is on screen (rows in a hidden list don't count).
function focusFirst(...selectors){for(const selector of selectors){const node=selector && $(selector);if(node?.checkVisibility() && !node.disabled){node.focus({preventScroll:true});return node;}}return null;}
// The row after this one in its own list (or before it, at the end), to keep focus nearby when it leaves.
function neighborOf(id){
 const row=$(`#myBagContents [data-disc-id="${CSS.escape(id)}"],#myBagContents [data-memorial-id="${CSS.escape(id)}"]`),list=row?.closest('#bagLineup,#bagMemorial');if(!list)return null;
 const rows=[...list.querySelectorAll('[data-disc-id],[data-memorial-id]')],i=rows.indexOf(row),next=rows[i+1]||rows[i-1];
 return next?(next.dataset.discId||next.dataset.memorialId):null;
}
// Disc details open in the atlas's own panel, docked on the My Bag page, with this copy's details and notes.
let detailItem=null;const detailPanel=$('#detail'),detailHome=detailPanel.parentNode;
function openBagDetail(d,item){
 if(!d || !item)return;detailItem=item;
 if(detailPanel.parentNode!==$('#myBagView'))$('#myBagView').append(detailPanel);
 select(d);
}
// Putting an out disc back closes its details (when they show that disc); Escape or a click on
// empty space closes the details the bag opened.
function closeBagDetail(item){if(detailPanel.parentNode===$('#myBagView') && !detailPanel.hidden && (!item || !detailItem || detailItem.id===item.id))closeDetail(false);}
function undockDetail(){detailItem=null;if(detailPanel.parentNode!==detailHome)detailHome.append(detailPanel);}
function refreshBagDetail(){
 if(!detailItem || detailPanel.hidden || detailPanel.parentNode!==$('#myBagView'))return;
 const item=items.find(i=>i.id===detailItem.id);
 if(item){detailItem=item;detail();}else closeDetail(false);
}
function bagDetailMarkup(d){
 // On My Map a disc is a mold; its details describe the first bagged copy.
 const item=detailItem?.mold_id===d.id?detailItem:mapOpen?bagged().find(i=>i.mold_id===d.id):null;if(!active || !item)return '';
 const rated=d.speed!=null,index=rated?Math.max(0,Math.min(100,50+10*(d.turn+d.fade))):null;
 const shift=mapOpen && rated?moldShifts(bagged().filter(i=>i.mold_id===d.id)).get(d.id):0,personal=Math.round(Math.max(0,Math.min(100,index+shift)));
 return `<section class="bag-detail-personal" aria-labelledby="bagDetailTitle"><div class="bag-detail-heading">${window.DiscThumbnails.markup(d,item.color||'#e6c668',bagRimColor(item),photoURL(item),haloBand(item),haloModel(item),renderFinish(item),item.photo_true_color,stampChoiceOf(item),item.finish_opacity,fuzedModel(item),rimOpacityOf(item))}<div><h3 id="bagDetailTitle">${isDemo()?'Sample disc':'Your disc'}</h3><span>${item.in_bag===false?'Out of bag':pocketLabel(item.pocket)}</span></div></div><dl class="bag-detail-facts"><div><dt>Plastic</dt><dd>${esc(item.plastic)}</dd></div><div><dt>Weight</dt><dd>${item.weight_g} g</dd></div><div><dt>Wear</dt><dd>${item.wear}/10 · ${wearLabel(item.wear)}</dd></div>${item.stability_bias?`<div><dt>This copy</dt><dd>${stabilityBiasLabel(item.stability_bias)}</dd></div>`:''}${shift && personal!==index?`<div><dt>On your map</dt><dd>Stability ${personal} · consensus ${index}</dd></div>`:''}</dl><h4>Personal notes</h4>${item.notes?`<p class="bag-detail-notes">${esc(item.notes)}</p>`:'<p class="bag-detail-notes is-empty">No notes yet.</p>'}<div class="bag-detail-actions"><button type="button" class="wide bag-detail-atlas" data-show-on-atlas="${esc(d.id)}" ${rated?'':'disabled aria-describedby="bagDetailUnmapped"'}>Show on Atlas ↗</button>${isDemo()?'':`<button type="button" class="wide bag-detail-edit" data-bag-detail-edit="${esc(item.id)}">Edit disc</button>`}</div>${rated?'':'<p id="bagDetailUnmapped" class="micro">Not on the map yet: this mold has no flight ratings.</p>'}</section>`;
}
// The personalized atlas's marker for a mold wears its first bagged copy's photo stamp when its owner chose the
// game-asset look (atlas-map.js photoDisc, atlas-art.mjs asLook). The details viewer wears the same one: that photo URL
// (disc3d/viewer.mjs draws its stamp asset, never the photo) and the copy's own stamp choice. Null for a copy in its
// Photo look, a copy without a photo, and signed out (the maps are empty then).
function mapPhotoStamp(id){
 const url=bagPhotoMap.get(id);
 return url && photoStampFor(url)?{photoURL:url,stampChoice:bagStampMap.get(id)||null}:null;
}
function detailAppearance(d){
 const item=detailItem?.mold_id===d.id?detailItem:mapOpen?bagged().find(i=>i.mold_id===d.id):null;
 if(active&&item)window.DiscThumbnails.observe(detailPanel,mold,{personal:true});
 return active && item?{finish:renderFinish(item),opacity:item.finish_opacity??null,rimOpacity:rimOpacityOf(item),stampChoice:stampChoiceOf(item),photoURL:photoURL(item),texture_key:item.texture_key,photo_rim_color:item.photo_rim_color,photo_true_color:item.photo_true_color,haloBand:haloBand(item),haloModel:haloModel(item),fuzed:fuzedModel(item),color:item.color,colors:{plate:item.color,rim:item.rim_color || undefined}}:{};
}
detailPanel.addEventListener('click',event=>{
 const show=event.target.closest('[data-show-on-atlas]'),edit=event.target.closest('[data-bag-detail-edit]');
 if(show && !show.disabled){const d=mold(show.dataset.showOnAtlas);leaveBag('map');showOnAtlas(d);}
 if(edit){const item=items.find(i=>i.id===edit.dataset.bagDetailEdit);if(item)void openDisc(mold(item.mold_id),item);}
});
function status(message) {$('#myBagStatus').textContent = message;}
async function api(path = '',method = 'GET',data) {
 if (!account?.user) throw Error('Sign in to build and save your own bag.');
 const epoch = generation;
 const r = await fetch('/api/bag' + path,{method,credentials:'same-origin',cache:'no-store',headers:method==='GET'?{}:{'Content-Type':'application/json','X-Atlas-CSRF':account?.csrfToken || ''},...(data ? {body:JSON.stringify(data)} : {})});
 const result = await r.json();
 if (epoch !== generation) throw new DOMException('Account changed','AbortError');
 if (!r.ok) throw Error(result.error || 'Please try again.');
 return result;
}
async function loadBag() {
 if (!account?.user) return;
 const epoch = generation, sequence = ++readSequence; loading = true; loadError = ''; render();
 try {const data = await api();if(sequence!==readSequence)return;settings=data.bag;items=data.discs;}
 catch(error) {if (error.name !== 'AbortError' && sequence===readSequence) loadError=error.message;}
 finally {if(epoch===generation && sequence===readSequence){loading=false;render();}}
}
function sync(data) {
 const changed = account?.csrfToken !== data.csrfToken || !!account?.user !== !!data.user;
 account = data;
 if(changed) {
  window.dispatchEvent(new Event('atlas-photo-reset'));photoEditor.reset(null);
  generation++;mapOpen=false;bagView='bag';listView='bag';scene.reset();if(detailPanel.parentNode!==detailHome){closeDetail(false);undockDetail();}items=[];settings=DEFAULT_BAG_SETTINGS;loadError='';loading=false;editing=null;removing=null;losing=null;ordering=false;dragging=null;pendingPockets.clear();pendingFound.clear();
  savingBag=false;
  window.AtlasDropdown.close(false);
  for(const id of ['addDiscDialog','bagModelDialog','removeDiscDialog','lostDiscDialog']) if($('#'+id).open)$('#'+id).close();
  status('');
 }
 showDemo();render();if(changed && data.user)void loadBag();
}
// Each view has its own page header. Bag (and My Map, which plots the bag) carries the bag's count under
// it. Lost brings its own count in the memorial.
const HEADERS={
 bag:['YOUR EVERYDAY LINEUP','My Bag','Your discs. Ready for the round.'],
 gallery:['YOUR COLLECTION','Gallery','Every disc in your collection.'],
 lost:['IN MEMORIAM','Lost','The discs that didn’t come home, and how they went.'],
};
function renderHeader(demo){
 const [eyebrow,title,tagline]=HEADERS[bagView]||HEADERS.bag;
 $('#myBagEyebrow').textContent=demo?'SAMPLE LINEUP':eyebrow;$('#myBagTitle').textContent=title;$('#myBagTagline').textContent=tagline;
 $('#myBagView').dataset.view=bagView;
}
function render() {
 const signedIn = !!account?.user,demo=isDemo(),shown=signedIn || demo;publishBagColors();
 // Until the account check answers, the teaser holds the place; signed out, the demo bag shows.
 $('#myBagTeaser').hidden=shown;$('#myBagDemo').hidden=!demo;renderHeader(demo);
 $('#myBagTeaserStatus').textContent='Checking your account…';
 $('#myBagTools').hidden=!shown || bagView==='gallery' || bagView==='lost';
 $('#editBagModel').hidden=demo || bagView!=='bag';
 $('#bagIllustration').toggleAttribute('hidden',bagView!=='bag');
 $('#myBagContents').hidden=!shown || loading || !!loadError;
 $('#myBagLoadState').hidden=!signedIn || (!loading && !loadError);
 $('#myBagLoadMessage').textContent=loading?'Loading your bag…':loadError;$('#retryMyBag').hidden=!loadError;
 $('#addBagDisc').hidden=!signedIn;
 const bagged=items.filter(i=>i.in_bag!==false).sort(bagComparator(settings.sort_mode,mold)),count=bagged.length;
 $('#bagSort').value=settings.sort_mode || 'speed';$('#bagSort').disabled=loading || !!loadError || ordering;
 $('#bagSortHint').textContent=settings.sort_mode==='custom'?'Drag the grip, or use Move earlier / later.':settings.sort_mode==='stability'?'Most stable first · shared atlas index':'Fastest first · stability within each speed';
 $('#bagScene').hidden=!shown || loading || !!loadError || bagView!=='bag';
 if($('#bagScene').hidden)closeBagTips(false);
 $('#myBagViews').hidden=!signedIn;$('.bag-sort-bar').hidden=bagView!=='bag';$('.bag-sort-bar').toggleAttribute('data-demo',!!demo);
 for(const button of $('#myBagViews').querySelectorAll('[data-bag-view]')){const on=button.dataset.bagView===bagView;button.setAttribute('aria-checked',String(on));button.tabIndex=on?0:-1;}
 $('#myBagContents').hidden||=mapOpen || bagView==='gallery';$('#myMapPanel').hidden=!signedIn || loading || !!loadError || !mapOpen;syncMyMap();
 // The demo only shows the Bag list.
 if(demo && listView==='lost')listView='bag';
 const lost=items.filter(i=>i.status==='lost');
 $('#bagListPicker').hidden=demo || $('#myBagContents').hidden;$('#bagListPicker [data-bag-list="lost"]').hidden=!!demo;
 for(const button of $('#bagListPicker').querySelectorAll('[data-bag-list]')){const on=button.dataset.bagList===listView;button.setAttribute('aria-checked',String(on));button.tabIndex=on?0:-1;}
 $('#bagListPicker [data-list-count="bag"]').textContent=count;$('#bagListPicker [data-list-count="lost"]').textContent=lost.length;
 const ready=signedIn && !loading && !loadError && active;
 gallery.sync(ready && bagView==='gallery',items);
 lostScene.sync(ready && bagView==='lost',ready && bagView==='lost'?lostItems():[]);
 $('#bagSlotMeter').textContent=`${count} / ${settings.capacity}`;
 const breakdown=`${settings.main_capacity ?? settings.capacity} main + ${settings.putter_capacity ?? 0} putter${settings.extra_capacity?' + '+settings.extra_capacity+' extra':''}`;
 $('#bagSlotMeter').title=breakdown;$('#bagPocketBreakdown').textContent=breakdown;
 $('#bagModelName').textContent=settings.bag_model;
 $('#editBagModel').textContent=hasBagConfiguration()?'Customize':'Save bag';
 paintBagIllustration($('#bagIllustration'),bagBuilderColors(settings));
 $('#bagSlotProgress').max=settings.capacity;$('#bagSlotProgress').value=Math.min(count,settings.capacity);
 $('#bagCapacityNotice').hidden=count<settings.capacity;
 $('#bagCapacityNotice').textContent=count===settings.capacity?'Your bag is full. You can still add a disc.':'A little over capacity. Take a spare out of your bag, or keep carrying it.';
 $('#editBagModel').disabled=loading || !!loadError || ordering || savingBag;
 if(!shown || loading || loadError){$('#myBagContents').replaceChildren();return;}
 scene.update(items,settings);if(active && bagView==='bag')void scene.reveal();refreshBagDetail();
 const lineup=bagged.map((i,position)=>{
   const d=mold(i.mold_id), rated=d?.speed!=null, index=rated?Math.max(0,Math.min(100,50+10*(d.turn+d.fade))):null;
   const manual=settings.sort_mode==='custom';
   return `<article class="my-bag-disc" data-disc-id="${i.id}">${window.DiscThumbnails.markup(d,i.color||'#e6c668',bagRimColor(i),photoURL(i),haloBand(i),haloModel(i),renderFinish(i),i.photo_true_color,stampChoiceOf(i),i.finish_opacity,fuzedModel(i),rimOpacityOf(i))}<div class="my-bag-disc-copy"><button class="my-bag-disc-name" data-bag-inspect="${esc(i.id)}" ${d?'':'disabled'}>${esc(name(d))}</button><span class="my-bag-brand">${esc(d?.brand || 'Saved disc')}</span><div class="my-bag-disc-details"><span>${esc(i.plastic)}</span><span>${i.weight_g} g</span><span class="wear-badge" data-beat="${i.wear<=2}">${i.wear}/10 · ${wearLabel(i.wear)}</span>${demo?`<span class="bag-pocket-text">${i.in_bag===false?'Out of bag':pocketLabel(i.pocket)}</span>`:`<label class="bag-pocket-inline"><span class="bag-sr">Pocket for ${esc(name(d))}</span><span class="dd-select dd-select-sm"><select data-bag-pocket="${i.id}" ${ordering||pendingPockets.has(i.id)?'disabled':''}>${POCKETS.map(([value,label])=>`<option value="${value}"${(pendingPockets.get(i.id) ?? i.pocket)===value?' selected':''}>${label}</option>`).join('')}</select>${window.DropdownIndicator.indicator('sm')}</span></label>`}${i.stability_bias?`<span class="bag-bias-label">${stabilityBiasLabel(i.stability_bias)}</span>`:''}</div>${i.notes?`<p class="my-bag-notes">${esc(i.notes)}</p>`:''}</div><div class="bag-consensus"><strong>${rated?[d.speed,d.glide,d.turn,d.fade].join(' / '):'Unrated'}</strong><small>${rated?'Consensus · stability '+index+'/100':'Consensus unavailable'}</small></div>${demo?'':`<div class="my-bag-disc-actions"><button type="button" data-bag-move="${i.id}" aria-label="Take ${esc(name(d))} out of bag">Take out</button><button type="button" data-bag-edit="${i.id}" aria-label="Edit ${esc(name(d))}">Edit</button>${i.in_bag!==false?`<button type="button" data-bag-lost="${i.id}" aria-label="Mark ${esc(name(d))} lost">Lost</button>`:''}<button type="button" data-bag-remove="${i.id}" aria-label="Remove ${esc(name(d))}">Remove</button></div>`}${manual?`<div class="bag-reorder-controls"><button type="button" data-bag-drag="${i.id}" aria-label="Drag ${esc(name(d))} to reorder" aria-describedby="bagSortHint" ${ordering?'disabled':''}>⠿</button><button type="button" data-bag-earlier="${i.id}" aria-label="Move ${esc(name(d))} earlier" ${ordering||position===0?'disabled':''}>↑</button><button type="button" data-bag-later="${i.id}" aria-label="Move ${esc(name(d))} later" ${ordering||position===count-1?'disabled':''}>↓</button></div>`:''}</article>`;
 }).join('');
 $('#myBagContents').innerHTML=`<section id="bagLineup" aria-labelledby="bagLineupTitle" ${listView==='bag'?'':'hidden'}><div class="bag-section-heading"><h2 id="bagLineupTitle">Bag</h2><span>${count} ${count===1?'disc':'discs'} for the round</span></div>${count?`<div class="my-bag-group bag-ordered-list">${lineup}</div>`:'<div id="myBagEmpty" class="my-bag-empty"><h3>Your bag is empty.</h3><p>Add a disc from the Directory, or add one from your Gallery.</p><button id="emptyBagDirectory" class="pill-button primary" type="button">Explore the Directory ↗</button></div>'}</section>${memorialWall()}`;
 window.DiscThumbnails.observe($('#myBagContents'),mold,{personal:true});
}
function memorialWall(){
 const lost=lostItems();
 const date=new Intl.DateTimeFormat('en-US',{month:'short',day:'numeric',year:'numeric'});
 return `<section id="bagMemorial" aria-labelledby="bagMemorialTitle" ${listView==='lost'?'':'hidden'}><div class="bag-section-heading"><h2 id="bagMemorialTitle" tabindex="-1">Gone But Not Forgotten</h2>${lost.length?`<span>${lost.length} ${lost.length===1?'disc':'discs'} remembered</span>`:''}</div>${lost.length?`<p class="bag-memorial-note">Good flights. Better stories. Until we meet again.</p><div class="bag-memorial-wall">${lost.map(i=>{
  const d=mold(i.mold_id);
  return `<article class="bag-memorial-card" data-memorial-id="${esc(i.id)}"><div class="bag-memorial-heading"><span class="bag-disc-swatch" style="--disc-color:${esc(i.color||'#e6c668')}" aria-hidden="true"></span><div><h3>${esc(name(d))}</h3><p>${esc(i.plastic)}${d?.brand?` · ${esc(d.brand)}`:''}</p></div></div><p class="bag-memorial-place"><time datetime="${esc(i.lostDate)}">${date.format(new Date(i.lostDate+'T12:00:00'))}</time>${i.lostCourse?`<span data-lost-course>${esc(i.lostCourse)}</span>`:''}${i.lostHole!=null?`<span data-lost-hole>Hole ${i.lostHole}</span>`:''}</p>${i.lostStory?`<p class="bag-memorial-story">${esc(i.lostStory)}</p>`:''}<div class="bag-memorial-actions"><button type="button" data-bag-found="${esc(i.id)}" aria-label="Found ${esc(name(d))}!" ${pendingFound.has(i.id)?'disabled':''}>${pendingFound.has(i.id)?'Restoring…':'Found it!'}</button><button type="button" data-bag-remove="${esc(i.id)}" aria-label="Remove memorial for ${esc(name(d))}" ${pendingFound.has(i.id)?'disabled':''}>Remove</button></div></article>`;
 }).join('')}</div>`:'<div id="bagMemorialEmpty" class="bag-memorial-empty"><svg viewBox="0 0 80 48" aria-hidden="true"><path d="M4 34c16 0 14-22 30-22s15 22 30 22"/><ellipse cx="64" cy="34" rx="11" ry="4"/><path d="m61 6 2 4 4 1-4 2-2 4-1-4-4-2 4-1"/></svg><p>No discs to remember here.</p><span>May your throws stay findable.</span></div>'}</section>`;
}
function activateBag() {
 active=true;undockDetail();setView('bag');$('main').hidden=true;$('#myBagView').hidden=false;$('#bagTab').classList.add('active');
 for(const id of ['mapTab','listTab','bagTab'])$('#'+id).setAttribute('aria-current',id==='bagTab'?'page':'false');
 history.replaceState(null,'','/?bag=1');render();window.scrollTo(0,0);
}
function leaveBag(view) {
 active=false;gallery.sync(false,[]);syncMyMap();scene.release();lostScene.sync(false,[]);undockDetail();$('#myBagView').hidden=true;$('main').hidden=false;$('#bagTab').classList.remove('active');
 for(const id of ['mapTab','listTab','bagTab'])$('#'+id).setAttribute('aria-current',id===(view==='map'?'mapTab':'listTab')?'page':'false');
 history.replaceState(null,'','/');setView(view);
}
const bagged=()=>items.filter(i=>i.in_bag!==false && i.status!=='lost' && mold(i.mold_id)).sort(bagComparator(settings.sort_mode,mold));
// My Map: the atlas's own map, docked here, showing only bagged discs at their personal positions
// (consensus shifted by the player's stability notes). Positions are recomputed when the bag changes.
function syncMyMap(){
 if(!mapOpen || !active || !account?.user || loading || loadError || !discs.length){myMapKey='';hideMyMap();return;}
 const copies=bagged(),molds=[...new Set(copies.map(i=>i.mold_id))].map(mold),rated=molds.filter(d=>d.speed!=null),unrated=molds.length-rated.length;
 const shifts=moldShifts(copies),moved=rated.filter(d=>shifts.get(d.id)).length;
 $('#myMapEmpty').hidden=rated.length>0;$('#myMapHost').hidden=!rated.length;$('.my-map-axis').hidden=!rated.length;
 $('#myMapEmptyTitle').textContent=molds.length?'Nothing to plot yet.':'Your map is empty.';
 $('#myMapEmptyText').textContent=molds.length?'None of the discs in your bag have flight ratings yet, so none of them has a place on the map.':'Add discs to your bag and they appear here, placed where they fly for you.';
 $('#myMapSummary').textContent=!rated.length?'':`${rated.length} ${rated.length===1?'disc':'discs'} · `+(moved?`${moved} moved by your stability notes. A dashed ring marks the consensus spot.`:'all at consensus positions. Mark a copy More stable or Less stable in Edit to move it here.');
 $('#myMapNote').textContent=unrated && rated.length?`${unrated} ${unrated===1?'disc in your bag has':'discs in your bag have'} no flight ratings yet, so ${unrated===1?'it isn’t':'they aren’t'} plotted.`:'';
 if(!rated.length){myMapKey='';hideMyMap();return;}
 if(detailPanel.parentNode!==$('#myBagView'))$('#myBagView').append(detailPanel);
 const key=JSON.stringify([rated.map(d=>d.id),[...shifts],copies.map(i=>[i.id,i.mold_id,i.color,i.rim_color,i.photo_rim_color,i.photo_halo,i.photo_true_color,i.texture_key,i.plastic,i.finish,i.finish_opacity,i.rim_opacity,i.stamp_ink,i.stamp_finish])]);
 if(key===myMapKey && myMap && !$('#mapWrap').hidden)return;myMapKey=key;
 showMyMap({ids:new Set(rated.map(d=>d.id)),positions:personalPositions(window.AtlasLayout,rated,shifts),shifts},$('#myMapHost'));
}
function setBagView(next){
 closeBagTips(false);
 if(bagView===next)return;bagView=next;mapOpen=next==='map';
 if(next==='bag' || next==='lost')listView=next;
 if(detailPanel.parentNode===$('#myBagView') && !detailPanel.hidden)closeDetail(false);undockDetail();scene.release();render();
}
$('#myBagViews').addEventListener('click',event=>{const button=event.target.closest('[data-bag-view]');if(button)setBagView(button.dataset.bagView);});
$('#myBagViews').addEventListener('keydown',event=>{
 const keys={ArrowLeft:-1,ArrowUp:-1,ArrowRight:1,ArrowDown:1};if(!keys[event.key])return;event.preventDefault();
 const buttons=[...$('#myBagViews').querySelectorAll('[data-bag-view]')],next=buttons[(buttons.indexOf(document.activeElement)+keys[event.key]+buttons.length)%buttons.length];
 setBagView(next.dataset.bagView);next.focus();
});
function setListView(next){if(listView===next)return;listView=next;render();}
$('#bagListPicker').addEventListener('click',event=>{const button=event.target.closest('[data-bag-list]');if(button)setListView(button.dataset.bagList);});
$('#bagListPicker').addEventListener('keydown',event=>{
 const keys={ArrowLeft:-1,ArrowUp:-1,ArrowRight:1,ArrowDown:1};if(!keys[event.key])return;event.preventDefault();
 const buttons=[...$('#bagListPicker').querySelectorAll('[data-bag-list]')].filter(b=>!b.hidden),next=buttons[(buttons.indexOf(document.activeElement)+keys[event.key]+buttons.length)%buttons.length];
 setListView(next.dataset.bagList);next.focus();
});
$('#myMapDirectory').addEventListener('click',()=>directory());
function directory() {leaveBag('list');$('#search').focus({preventScroll:true});window.scrollTo(0,0);}
function show(dialog) {opener=document.activeElement;dialog.showModal();}
for(const id of ['addDiscDialog','bagModelDialog','removeDiscDialog','lostDiscDialog']) {
 const dialog=$('#'+id);dialog.addEventListener('close',()=>{const target=opener,focus=document.activeElement;if(target?.isConnected && (focus===document.body || focus===dialog || dialog.contains(focus)))target.focus({preventScroll:true});});
 dialog.querySelectorAll('[data-bag-close]').forEach(button=>button.addEventListener('click',()=>dialog.close()));
 dialog.addEventListener('keydown',event=>{
  if(event.key!=='Tab')return;
  const controls=[...dialog.querySelectorAll('button:not([disabled]),input:not([type="hidden"]):not([disabled]),select:not([disabled]),textarea:not([disabled]),a[href]')].filter(node=>node.getClientRects().length);
  const first=controls[0],last=controls.at(-1);
  if(event.shiftKey && document.activeElement===first){event.preventDefault();last?.focus();}
  else if(!event.shiftKey && document.activeElement===last){event.preventDefault();first?.focus();}
 });
}
function updateWear() {const wear=Number($('#bagWear').value), label=wearLabel(wear);$('#bagWearValue').textContent=`${wear}/10 · ${label}`;$('#bagWear').setAttribute('aria-valuetext',`${wear} out of 10, ${label}`);$('#bagWearWarning').hidden=wear>2;}
function updatePlastic() {const other=$('#bagPlastic').value==='__other';$('#bagPlasticOther').hidden=!other;$('#bagPlasticOther').required=other;}
async function openDisc(d,item=null,destination='bag') {
 if(!d)return;
 // Signed out there is nothing to save into: show the bag page (the demo) and point at sign-in.
 if(!account?.user){activateBag();if(isDemo()){status('Sign in to build and save your own bag.');$('#myBagSignIn').focus({preventScroll:true});}return;}
 const epoch=generation,trigger=document.activeElement;
 try {await catalogs;if(epoch!==generation)return;} catch(error) {activateBag();status(error.message);return;}
 editing=item;const values=item || defaultDiscDetails(d,plastics), choices=plasticOptions(d,plastics);
 $('#addDiscId').value=d.id;$('#addDiscBrand').textContent=d.brand;$('#addDiscHeading').textContent=(item?'Edit ':'Add ')+name(d);
 $('#bagPlastic').innerHTML=(values.plastic?'':'<option value="">Choose plastic…</option>')+choices.options.map(p=>`<option value="${esc(p)}">${esc(p)}</option>`).join('')+'<option value="__other">Other…</option>';
 $('#bagPlastic').value=choices.options.includes(values.plastic)?values.plastic:values.plastic?'__other':'';
 $('#bagPlasticOther').value=values.plastic || '';updatePlastic();
 $('#plasticHint').textContent='Plastic families vary by mold and run.';
 $('#bagWear').value=values.wear;updateWear();$('#bagWeight').value=values.weight_g;$('#bagNotes').value=values.notes || '';
 // Lost is a starting place for a new disc; a saved disc goes there through its own Lost button.
 const lostChoice=$('#bagDestination option[value="lost"]');lostChoice.disabled=lostChoice.hidden=!!item;
 $('#bagDestinationField').hidden=!!item;
 $('#bagDestination').value=item?'bag':destination;$('#bagPocket').value=values.pocket;
 $('#addLostDate').value=today();for(const id of ['addLostHole','addLostCourse','addLostStory'])$('#'+id).value='';
 updatePocketField();
 setStabilityBias(values.stability_bias);
 $('#bagDiscColor').value=values.color || plasticColor(d.brand,values.plastic,plastics);colorCustomized=!!item;
 const overmold=isOvermold({...d,record:d.name});
 $('#bagDiscColorLabel').textContent=overmold?'Flight plate':'Disc color';
 editorOvermold=overmold;sheetOvermold=overmold;updateRimField();
 discEditSequence++;photoEditor.reset(values,d);colorBeforePhoto=photoColor=null;colorHint().textContent='Your disc, your color.';
 for(const input of document.querySelectorAll('#addDiscForm input[name="bagFinish"]'))input.checked=input.value===(values.finish||'opaque');updateFinishHint();
 // A copy saved with one value starts both sliders there (bag-values.js rimOpacityOf).
 $('#bagOpacity').value=values.finish_opacity??FINISH_OPACITY.today;$('#bagRimOpacity').value=rimOpacityOf(values)??FINISH_OPACITY.today;
 fillStampFields(values);
 rimCustomized=!!values.rim_color;
 $('#bagRimColor').value=values.rim_color||!fuzedChoice()?overmoldColors($('#bagDiscColor').value,{rim:values.rim_color}).rim:FUZED_DEFAULT_RIM;
 $('#addDiscStatus').textContent='';updateSaveLabel();$('#saveDisc').disabled=false;
 opener=trigger;$('#addDiscDialog').showModal();updateOpacity();$('#saveDisc').focus();
}
$('#addDiscForm').addEventListener('submit',async event=>{
 event.preventDefault();const epoch=generation,operation=discEditSequence,edited=editing,button=$('#saveDisc');button.disabled=true;$('#addDiscStatus').textContent='Saving…';
 try {
  const lost=!edited && $('#bagDestination').value==='lost';
  const memorial=lost?{status:'lost',lostDate:$('#addLostDate').value,lostCourse:$('#addLostCourse').value,lostHole:$('#addLostHole').value?Number($('#addLostHole').value):null,lostStory:$('#addLostStory').value}:{};
  const value=validateDiscDetails({mold_id:$('#addDiscId').value,plastic:$('#bagPlastic').value==='__other'?$('#bagPlasticOther').value:$('#bagPlastic').value,wear:Number($('#bagWear').value),weight_g:Number($('#bagWeight').value),notes:$('#bagNotes').value,color:$('#bagDiscColor').value,rim_color:rimCustomized && !$('#bagRimColorField').hidden?$('#bagRimColor').value:null,finish:finishChoice(),finish_opacity:opacityChoice(),rim_opacity:rimOpacityChoice(),in_bag:edited?.in_bag ?? ($('#bagDestination').value==='bag'),pocket:$('#bagPocket').value,stability_bias:$('#bagStabilityBias').value || null,...stampChoice(),...memorial},mold($('#addDiscId').value),plastics);
  // An overmold's rim sample, or a Halo copy's band (disc3d/halo.mjs): the same photo_rim_color slot.
  // A FuZed copy's rim plastic (disc3d/fuzed.mjs): the band's most saturated group, never its clear blades.
  const photoChanged=photoEditor.changed,photoRimColor=photoEditor.photoRimColor||(isHalo(value.plastic)?photoEditor.bandColor:isFuzed(value.plastic)?photoEditor.sawColor:null),
   photoHalo=!photoEditor.photoRimColor&&isHalo(value.plastic)?photoEditor.haloModel:null,photo=photoChanged?await photoEditor.value():undefined,
   // The new photo's game asset, taken with its bytes (docs/photo-adder-rework.md): a photo replaced while this save is in
   // flight never lends its stamp to the one uploaded.
   photoAsset=photo?photoEditor.pendingAsset(photo):null,
   // The plastic's true colour (docs/clear-plastic-true-color.md): a one-piece mold's rim band, never a Halo copy's dye.
   // A FuZed copy's band is its rim plastic too: its plate never takes the band as its true colour.
   photoTrueColor=isHalo(value.plastic)||isFuzed(value.plastic)?null:photoEditor.photoTrueColor;
  if(epoch!==generation||operation!==discEditSequence)throw new DOMException('Editor changed','AbortError');
  const result=await api('/discs'+(edited?'/'+edited.id:''),edited?'PUT':'POST',value);
  if(operation!==discEditSequence){void loadBag();return;}
  items=items.some(i=>i.id===result.disc.id)?items.map(i=>i.id===result.disc.id?result.disc:i):[...items,result.disc];render();
  // Save the physical copy first; retain its ID on photo failure so retry cannot create a duplicate.
  if(photoChanged){
   editing=result.disc;
   // A dropped connection or an edge error page (not JSON) still reports that the disc itself saved.
   const r=await fetch('/api/bag/discs/'+result.disc.id+'/photo',{method:photo?'PUT':'DELETE',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'image/webp','X-Atlas-Photo-Rim-Color':photoRimColor||'','X-Atlas-Photo-Halo':photoHalo||'','X-Atlas-Photo-True-Color':photoTrueColor||'','X-Atlas-CSRF':account?.csrfToken||''},...(photo?{body:photo}:{})}).catch(()=>null);
   const data=r?await r.json().catch(()=>({})):{};if(epoch!==generation)throw new DOMException('Account changed','AbortError');
   if(operation!==discEditSequence){void loadBag();return;}
   if(!r?.ok){void loadBag();throw Error('Disc saved. '+(data.error||'Its photo could not save; try again.'));}
   result.disc.texture_key=data.texture_key;result.disc.photo_rim_color=data.photo_rim_color;result.disc.photo_halo=data.photo_halo??null;result.disc.photo_true_color=data.photo_true_color??null;
  }
  // A new photo's game asset, made in this sheet (docs/photo-adder-rework.md), is kept with the photo just saved. If it
  // cannot be, the disc and its photo stay saved and the status says why.
  let assetNote='';
  if(photoAsset){
   $('#addDiscStatus').textContent='Saving the game asset…';
   await photoEditor.keepAsset(result.disc.id,result.disc.texture_key,photoAsset).catch(error=>{assetNote=' Its game asset could not be saved: '+(error?.message||'try again.')+' Choose Game asset in its sheet to make it again.';});
   if(epoch!==generation)throw new DOMException('Account changed','AbortError');
   if(operation!==discEditSequence){void loadBag();return;}
  }
  items=items.some(i=>i.id===result.disc.id)?items.map(i=>i.id===result.disc.id?result.disc:i):[...items,result.disc];if(loading)void loadBag();render();
  // Announced before the sheet closes, so whoever opened it (the coach, for Hyzer's cheer) knows what was saved and where.
  window.dispatchEvent(new CustomEvent('atlas-disc-saved',{detail:{disc:result.disc,edited:!!edited}}));
  $('#addDiscDialog').close();
  // An edited row is re-rendered, so explicitly restore keyboard focus to its new button.
  if(active && edited)focusFirst(bagView==='gallery'?'[data-gallery-action="edit"]':`[data-bag-edit="${edited.id}"]`);
  status((edited?'Disc updated.':result.disc.status==='lost'?`${name(mold(result.disc.mold_id))} has a headstone in Lost.`:result.disc.in_bag?'Disc added to your bag.':'Disc added to Gallery.')+assetNote);
 } catch(error) {if(error.name!=='AbortError'&&operation===discEditSequence)$('#addDiscStatus').textContent=error.message;}
 finally {if(epoch===generation&&operation===discEditSequence)button.disabled=false;}
});
// The rim colour field: an overmold mold's rim piece, or a FuZed copy's rim plastic (disc3d/fuzed.mjs), which follows the
// plastic chosen in the sheet. A FuZed rim left unpicked shows its photo's sample, else the illustration default.
let editorOvermold=false;
const fuzedChoice=()=>!editorOvermold&&isFuzed(plasticChoice());
function updateRimField(){const field=$('#bagRimColorField'),fuzed=fuzedChoice();field.hidden=!editorOvermold&&!fuzed;field.firstChild.textContent=fuzed?'FuZed rim':'Overmold rim';}
function updateRimColor(){if(!rimCustomized)$('#bagRimColor').value=fuzedChoice()?FUZED_DEFAULT_RIM:overmoldColors($('#bagDiscColor').value).rim;}
$('#bagWear').addEventListener('input',updateWear);$('#bagDiscColor').addEventListener('input',()=>{colorCustomized=true;colorHint().textContent='Your disc, your color.';updateRimColor();updateOpacity();});
$('#bagRimColor').addEventListener('input',()=>{rimCustomized=true;});
$('#bagPlasticOther').addEventListener('input',()=>{updateRimField();updateRimColor();});
$('#bagPlastic').addEventListener('change',()=>{updatePlastic();if(!colorCustomized)$('#bagDiscColor').value=plasticColor(mold($('#addDiscId').value).brand,$('#bagPlastic').value,plastics);updateRimField();updateRimColor();if(!$('#bagPlasticOther').hidden)$('#bagPlasticOther').focus();});
function setStabilityBias(value){
 $('#bagStabilityBias').value=value || '';
 document.querySelectorAll('[data-stability-bias]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.stabilityBias===value)));
}
document.querySelectorAll('[data-stability-bias]').forEach(button=>button.addEventListener('click',()=>setStabilityBias($('#bagStabilityBias').value===button.dataset.stabilityBias?null:button.dataset.stabilityBias)));
function updateSaveLabel(){$('#saveDisc').textContent=editing?'Save changes':$('#bagDestination').value==='lost'?'Save to Lost':'Save to bag';}
const today=()=>{const now=new Date();return `${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}-${String(now.getDate()).padStart(2,'0')}`;};
function updatePocketField(){
 const destination=$('#bagDestination').value,inBag=editing?.in_bag ?? (destination==='bag');
 const pocketWrapper=document.querySelector('.bag-pocket-field');
 if(pocketWrapper)pocketWrapper.hidden=!inBag;
 // Lost: the memorial's date, hole, course and story join the sheet.
 $('#bagLostFields').hidden=destination!=='lost';$('#addLostDate').required=destination==='lost';
 if(!editing && !inBag){
  const d=mold($('#addDiscId').value);
  if(d)$('#bagPocket').value=defaultPocket(d);
 }
}
$('#bagDestination').addEventListener('change',()=>{updateSaveLabel();updatePocketField();if(!$('#bagLostFields').hidden)$('#addLostDate').focus();});
$('#bagSort').addEventListener('change',async()=>{
 if(ordering)return;const epoch=generation;ordering=true;$('#bagSort').disabled=true;
 try{const data=await api('','PATCH',{sort_mode:$('#bagSort').value});settings=data.bag;readSequence++;loading=false;status('Disc order updated.');}
 catch(error){if(error.name!=='AbortError')status(error.message);}
 finally{if(epoch===generation){ordering=false;render();}}
});
async function reorderDisc(id,targetId,focusSelector){
 if(ordering || settings.sort_mode!=='custom' || id===targetId)return;
 const ids=items.filter(i=>i.in_bag).sort(bagComparator('custom',mold)).map(i=>i.id),from=ids.indexOf(id),to=ids.indexOf(targetId);
 if(from<0 || to<0)return;ids.splice(from,1);ids.splice(to,0,id);
 const epoch=generation;ordering=true;$('#bagSort').disabled=true;
 try{const data=await api('/order','PUT',{ids});items=data.discs;readSequence++;loading=false;status(`${name(mold(items.find(i=>i.id===id).mold_id))} moved to position ${to+1}.`);}
 catch(error){if(error.name!=='AbortError'){status(error.message);if(error.message.includes('Refresh'))void loadBag();}}
 finally{if(epoch===generation){ordering=false;render();if(focusSelector){const next=$(focusSelector);(next && !next.disabled?next:$(`[data-bag-drag="${id}"]`))?.focus({preventScroll:true});}}}
}
$('#myBagContents').addEventListener('pointerdown',event=>{
 const handle=event.target.closest('[data-bag-drag]');if(!handle || ordering || event.button!==0)return;
 dragging={id:handle.dataset.bagDrag,handle,pointerId:event.pointerId,x:event.clientX,y:event.clientY,moved:false,target:null};handle.setPointerCapture(event.pointerId);
});
$('#myBagContents').addEventListener('pointermove',event=>{
 if(!dragging || event.pointerId!==dragging.pointerId)return;
 if(!dragging.moved && Math.hypot(event.clientX-dragging.x,event.clientY-dragging.y)<6)return;
 dragging.moved=true;event.preventDefault();
 const row=document.elementFromPoint(event.clientX,event.clientY)?.closest('#bagLineup [data-disc-id]');
 dragging.target=row?.dataset.discId || null;
 document.querySelectorAll('[data-disc-id]').forEach(n=>{n.classList.toggle('is-drop-target',n===row);n.classList.toggle('is-reordering',n.dataset.discId===dragging.id);});
 if(event.clientY>innerHeight-70)window.scrollBy(0,18);else if(event.clientY<70)window.scrollBy(0,-18);
});
const endDrag=event=>{
 if(!dragging || event.pointerId!==dragging.pointerId)return;const drag=dragging;dragging=null;
 if(drag.handle.hasPointerCapture(event.pointerId))drag.handle.releasePointerCapture(event.pointerId);
 document.querySelectorAll('.is-drop-target,.is-reordering').forEach(n=>n.classList.remove('is-drop-target','is-reordering'));
 if(event.type==='pointerup' && drag.moved && drag.target)void reorderDisc(drag.id,drag.target,`[data-bag-drag="${drag.id}"]`);
};
for(const event of ['pointerup','pointercancel','lostpointercapture'])$('#myBagContents').addEventListener(event,endDrag);
$('#editBagModel').addEventListener('click',()=>{
 if(!account?.user || loading || loadError || savingBag)return;
 const customize=hasBagConfiguration();
 $('#bagModelHeading').textContent=customize?'Customize your bag':'Set up your bag';
 bagNameInput.value=settings.bag_model;
 validateBagName();
 slotInput.max=Math.max(settings.capacity,BAG_BUILDER_CAPACITY.max);
 slotInput.value=settings.capacity;
 updateBagSlots();
 const colors=bagBuilderColors(settings);
 for(const input of bagColorInputs){
  input.defaultValue=colors[input.name];
  input.value=input.defaultValue;
 }
 paintBagIllustration($('#bagIllustrationPreview'),selectedBagColors());
 $('#bagModelStatus').textContent='';
 $('#saveBagModel').disabled=false;
 show($('#bagModelDialog'));
});
$('.bag-builder-colors').addEventListener('input',()=>{
 paintBagIllustration($('#bagIllustrationPreview'),selectedBagColors());
});
$('#bagModelForm').addEventListener('submit',async event=>{
 event.preventDefault();
 const bag_model=validateBagName();
 if(!bagNameInput.reportValidity())return;
 const epoch=generation,button=$('#saveBagModel');
 if(savingBag)return;
 savingBag=true;
 button.disabled=true;
 $('#editBagModel').disabled=true;
 $('#bagModelStatus').textContent='Saving…';
 try{
  const changedColors=Object.fromEntries([...bagColorInputs]
   .filter(input=>input.value!==input.defaultValue).map(input=>[input.name,input.value]));
  const data=await api('','PUT',{
   bag_builder:true,bag_model,capacity:slotInput.valueAsNumber,...changedColors,
  });
  settings=data.bag;
  savingBag=false;
  render();
  $('#bagModelDialog').close();
  status('Bag saved.');
 }catch(error){
  if(error.name!=='AbortError'){
   if($('#bagModelDialog').open)$('#bagModelStatus').textContent=error.message;
   else status(error.message);
  }
 }finally{
  if(epoch===generation){
   savingBag=false;
   button.disabled=false;
   $('#editBagModel').disabled=loading || !!loadError || ordering;
  }
 }
});
$('#myBagContents').addEventListener('click',event=>{
 if(ordering)return;
 const earlier=event.target.closest('[data-bag-earlier]'),later=event.target.closest('[data-bag-later]');
 if(earlier || later){const id=(earlier || later).dataset[earlier?'bagEarlier':'bagLater'],ordered=items.filter(i=>i.in_bag).sort(bagComparator('custom',mold)),index=ordered.findIndex(i=>i.id===id),target=ordered[index+(earlier?-1:1)];if(target)void reorderDisc(id,target.id,`[data-bag-${earlier?'earlier':'later'}="${id}"]`);return;}
 const edit=event.target.closest('[data-bag-edit]'),remove=event.target.closest('[data-bag-remove]'),inspect=event.target.closest('[data-bag-inspect]'),move=event.target.closest('[data-bag-move]');
 const lost=event.target.closest('[data-bag-lost]'),found=event.target.closest('[data-bag-found]');
 if(lost)openLostDisc(lost);
 if(found)void foundDisc(found.dataset.bagFound,found);
 if(move)void moveDisc(move.dataset.bagMove,move);
 if(edit){const item=items.find(i=>i.id===edit.dataset.bagEdit);void openDisc(mold(item.mold_id),item);}
 if(remove && !remove.disabled)openRemove(items.find(i=>i.id===remove.dataset.bagRemove),'list');
 if(inspect){const item=items.find(i=>i.id===inspect.dataset.bagInspect);if(item)openBagDetail(mold(item.mold_id),item);}
 if(event.target.closest('#emptyBagDirectory'))directory();
});
function openRemove(item,origin){
 if(!item)return;removing=item;removeOrigin=origin;const memorial=removing.status==='lost';$('#removeDiscName').textContent=name(mold(removing.mold_id));$('#removeDiscHeading').textContent=memorial?'Remove this memorial?':'Remove this disc?';$('#removeDiscConsequence').textContent=memorial?'and its memorial will be permanently removed from your collection.':'will be removed from your collection.';$('#cancelRemoveDisc').textContent=memorial?'Keep memorial':'Keep disc';$('#confirmRemoveDisc').textContent=memorial?'Remove memorial':'Remove disc';$('#removeDiscStatus').textContent='';$('#confirmRemoveDisc').disabled=false;show($('#removeDiscDialog'));$('#cancelRemoveDisc').focus();
}
$('#myBagContents').addEventListener('change',event=>{const select=event.target.closest('[data-bag-pocket]');if(select)void setPocket(select);});
// Inline pocket changes persist immediately; the stored column is the only source after insert.
async function setPocket(select){
 const item=items.find(i=>i.id===select.dataset.bagPocket),pocket=select.value;if(!item || ordering || pendingPockets.has(item.id) || item.pocket===pocket)return;
 const epoch=generation,focused=document.activeElement===select;pendingPockets.set(item.id,pocket);select.disabled=true;
 try{const data=await api('/discs/'+item.id,'PATCH',{pocket});items=items.map(i=>i.id===item.id?data.disc:i);status(`${name(mold(item.mold_id))} moved to ${pocketLabel(data.disc.pocket)}.`);}
 catch(error){if(error.name!=='AbortError')status(error.message);}
 finally{if(epoch===generation){pendingPockets.delete(item.id);if(loading)void loadBag();render();if(focused)$(`[data-bag-pocket="${item.id}"]`)?.focus({preventScroll:true});}}
}
// A placement change updates the bag. The disc remains in the Gallery.
async function moveDisc(id,button){
 const item=items.find(i=>i.id===id);if(!item || button?.disabled)return;if(button)button.disabled=true;
 const next=neighborOf(item.id);
 try{const data=await api('/discs/'+item.id,'PATCH',{in_bag:!item.in_bag});items=items.map(i=>i.id===item.id?data.disc:i);if(loading)void loadBag();render();
  if(bagView!=='gallery')focusFirst(next && `[data-bag-move="${CSS.escape(next)}"]`,'#bagListPicker [aria-checked="true"]');
  status(data.disc.in_bag?`${name(mold(item.mold_id))} moved to your bag.`:`${name(mold(item.mold_id))} taken out of your bag.`);}
 catch(error){if(error.name!=='AbortError')status(error.message);}
 finally{if(button)button.disabled=false;}
}
function openLostDisc(button){
 const item=items.find(i=>i.id===button.dataset.bagLost);if(!item || item.status==='lost')return;
 if(pendingPockets.has(item.id)){status('Your pocket change is still saving. Please try again in a moment.');return;}
 losing=item;$('#lostDiscName').textContent=name(mold(item.mold_id));$('#lostDiscForm').reset();
 $('#lostDate').value=today();
 $('#lostDiscStatus').textContent='';$('#confirmLostDisc').disabled=false;show($('#lostDiscDialog'));$('#lostDate').focus();
}
$('#lostDiscForm').addEventListener('submit',async event=>{
 event.preventDefault();if(!losing || $('#confirmLostDisc').disabled)return;
 const epoch=generation,item=losing,button=$('#confirmLostDisc'),next=neighborOf(item.id);button.disabled=true;$('#lostDiscStatus').textContent='Saving its story…';
 try {
  const value=validateLostDetails({status:'lost',lostDate:$('#lostDate').value,lostCourse:$('#lostCourse').value,lostHole:$('#lostHole').value?Number($('#lostHole').value):null,lostStory:$('#lostStory').value});
  const data=await api('/discs/'+item.id,'PATCH',value);items=items.map(i=>i.id===item.id?data.disc:i);if(loading)void loadBag();render();$('#lostDiscDialog').close();
  focusFirst(next && `[data-bag-lost="${CSS.escape(next)}"]`,'#bagListPicker [aria-checked="true"]');status(`${name(mold(item.mold_id))} moved to Gone But Not Forgotten. Its headstone is in Lost.`);
 }catch(error){if(error.name!=='AbortError')$('#lostDiscStatus').textContent=error.message;}
 finally{if(epoch===generation)button.disabled=false;}
});
// Found it!, from a memorial card in the Lost list or a headstone's card in the graveyard.
async function foundDisc(id,button){
 const item=items.find(i=>i.id===id);if(!item || pendingFound.has(item.id))return;
 const epoch=generation,fromGrave=!!button?.closest('#lostScene'),next=neighborOf(item.id);pendingFound.add(item.id);
 for(const node of document.querySelectorAll(`[data-bag-found="${CSS.escape(item.id)}"],[data-grave-found="${CSS.escape(item.id)}"]`)){node.disabled=true;node.textContent='Restoring…';}
 const remove=$(`[data-memorial-id="${CSS.escape(item.id)}"] [data-bag-remove]`);if(remove)remove.disabled=true;
 try{
  const data=await api('/discs/'+item.id,'PATCH',{status:'active'});items=items.map(i=>i.id===item.id?data.disc:i);if(loading)void loadBag();render();
  if(fromGrave)focusFirst('#lostScene [data-grave-found]','#lostScene [data-collection-canvas]','#myBagViews [aria-checked="true"]');
  else focusFirst(next && `[data-bag-found="${CSS.escape(next)}"]`,'#bagListPicker [aria-checked="true"]');
  status(`${name(mold(item.mold_id))} is back in your bag. Welcome home.`);
 }catch(error){if(error.name!=='AbortError')status(error.message);}
 finally{if(epoch===generation){pendingFound.delete(item.id);if(items.some(i=>i.id===item.id && i.status==='lost')){render();focusFirst(fromGrave?'#lostScene [data-grave-found]':`[data-bag-found="${CSS.escape(item.id)}"]`);}}}
}
$('#confirmRemoveDisc').addEventListener('click',async()=>{
 if(!removing)return;const epoch=generation,removed=removing,button=$('#confirmRemoveDisc');button.disabled=true;
 const next=neighborOf(removed.id),origin=removeOrigin;
 try {await api('/discs/'+removed.id,'DELETE');items=items.filter(i=>i.id!==removed.id);if(loading)void loadBag();render();$('#removeDiscDialog').close();status(removed.status==='lost'?'Memorial removed.':'Disc removed.');
  if(origin==='gallery')focusFirst('[data-gallery-action="remove"]','[data-gallery-view="grid"]');
  else focusFirst(next && `[data-bag-remove="${CSS.escape(next)}"]`,removed.status==='lost'?'#bagMemorialTitle':'#emptyBagDirectory','#bagListPicker [aria-checked="true"]');}
 catch(error){if(error.name!=='AbortError')$('#removeDiscStatus').textContent=error.message;}
 finally{if(epoch===generation)button.disabled=false;}
});
$('#bagTab').onclick=activateBag;$('#mapTab').onclick=()=>leaveBag('map');$('#listTab').onclick=()=>leaveBag('list');
$('#addBagDisc').onclick=directory;$('#retryMyBag').onclick=loadBag;
const addMenu=$('#addDestinationMenu'),dropdown=window.AtlasDropdown;
const tipsButton=$('#bagTipsButton'),tips=$('#bagTips');
scene.actions.append(tipsButton);
function closeBagTips(restore=true){if(dropdown.current()?.panel===tips)dropdown.close(restore);}
function positionBagTips(panel,button){
 const controls=scene.controls.getBoundingClientRect(),actions=scene.actions.getBoundingClientRect(),rect=button.getBoundingClientRect();
 const view=document.documentElement;
 // Prefer above the entire cluster. If scrolling leaves too little room, use the space below its action row.
 // Only the copy scrolls; the close control stays reachable in either placement.
 const above=controls.top-16,below=view.clientHeight-actions.bottom-16,onTop=above>=Math.min(240,below);
 const available=Math.max(0,Math.min(view.clientHeight-16,onTop?above:below));
 if(available<80){closeBagTips(false);return;}
 panel.style.maxWidth=Math.max(0,view.clientWidth-16)+'px';
 panel.style.maxHeight=available+'px';
 panel.style.left=Math.max(8,Math.min(view.clientWidth-panel.offsetWidth-8,rect.left+rect.width/2-panel.offsetWidth/2))+'px';
 panel.style.top=(onTop?Math.max(8,controls.top-panel.offsetHeight-8):actions.bottom+8)+'px';
 panel.style.setProperty('--menu-origin',onTop?'bottom center':'top center');
}
tipsButton.addEventListener('click',()=>{
 if(dropdown.current()?.panel===tips){closeBagTips();return;}
 dropdown.show(tips,tipsButton,positionBagTips);$('#closeBagTips').focus({preventScroll:true});
});
$('#closeBagTips').addEventListener('click',()=>closeBagTips());
// Tips return focus even on an outside press (the shared menu policy normally does not).
// No preventDefault/stopPropagation or canvas listener: that same press can still click a disc.
document.addEventListener('pointerdown',event=>{
 if(dropdown.current()?.panel!==tips||tips.contains(event.target)||tipsButton.contains(event.target))return;
 closeBagTips();
 // Touch's compatibility click may move focus after the finger lifts. Wait for the whole press,
 // including a finger held across frames, without cancelling its disc/control action.
 const finish=end=>{
  if(end.pointerId!==event.pointerId)return;
  document.removeEventListener('pointerup',finish,true);document.removeEventListener('pointercancel',finish,true);
  requestAnimationFrame(()=>{if(tipsButton.checkVisibility()&&!dropdown.current()&&!document.querySelector('dialog[open]'))tipsButton.focus({preventScroll:true});});
 };
 document.addEventListener('pointerup',finish,true);document.addEventListener('pointercancel',finish,true);
},true);
// The Add menu is one of the site's dropdowns: app.js opens it, closes it on an outside press, Escape,
// another dropdown, a scroll that takes its button off screen and every view change.
const addMenuOpen=()=>dropdown.current()?.panel===addMenu;
function closeAddMenu(restore=false){if(addMenuOpen())dropdown.close(restore);}
function positionAddMenu(panel,trigger){
 const rect=trigger.getBoundingClientRect();
 if(rect.bottom<0 || rect.top>innerHeight){dropdown.close(false);return;}
 // A full-width trigger (Add to in the details) gets a menu as wide as itself, under its left edge;
 // a small one (a directory row's Add) gets a menu sized to its choices, under its right edge.
 // The visible viewport excludes a classic scrollbar (innerWidth includes it), and the menu stays 8 px inside it.
 const viewW=document.documentElement.clientWidth,viewH=document.documentElement.clientHeight,wide=rect.width>=220;
 addMenu.style.maxWidth=viewW-16+'px';addMenu.style.width=wide?Math.min(viewW-16,rect.width)+'px':'';
 const width=addMenu.offsetWidth,height=addMenu.offsetHeight,below=rect.bottom+height+8<=viewH;
 addMenu.style.left=Math.max(8,Math.min(viewW-width-8,wide?rect.left:rect.right-width))+'px';
 addMenu.style.top=(below?rect.bottom+6:Math.max(8,rect.top-height-6))+'px';addMenu.dataset.placement=below?'below':'above';
 // The menu grows from the corner that meets its trigger: its left edge under a full-width trigger, its right edge under a small one.
 addMenu.style.setProperty('--menu-origin',(wide?'left ':'right ')+(below?'top':'bottom'));
}
document.addEventListener('click',event=>{
 const action=event.target.closest('[data-add-menu]');
 if(action){event.preventDefault();
  if(dropdown.current()?.button===action){dropdown.close(true);return;}
  addMenu.dataset.moldId=action.dataset.addMenu;dropdown.show(addMenu,action,positionAddMenu);addMenu.querySelector('button').focus({preventScroll:true});return;
 }
 const choice=event.target.closest('[data-add-destination]');
 if(choice){const disc=mold(addMenu.dataset.moldId),destination=choice.dataset.addDestination;closeAddMenu(true);void openDisc(disc,null,destination);}
});
addMenu.addEventListener('keydown',event=>{
 const keys=['ArrowDown','ArrowUp','Home','End'];
 if(keys.includes(event.key)){event.preventDefault();const options=[...addMenu.querySelectorAll('button')],index=options.indexOf(document.activeElement),next=event.key==='Home'?0:event.key==='End'?options.length-1:(index+(event.key==='ArrowDown'?1:-1)+options.length)%options.length;options[next].focus();}
 if(event.key==='Tab')closeAddMenu(true);
});
window.addEventListener('atlas-account-change',event=>sync(event.detail));
// A new stamp ink redraws the bag list's thumbnails (their stock stamps wear it), and so does a photo disc's switch
// between its photo and its game-asset look (disc3d/photo-stamps.mjs), in the list and in an open disc's details.
window.addEventListener('atlas-palette-change',()=>{
 const list=$('#myBagContents');if(list?.querySelector('[data-disc-thumbnail]'))window.DiscThumbnails.observe(list,mold,{personal:true});
 if(detailPanel.querySelector('.bag-detail-personal [data-disc-thumbnail]'))window.DiscThumbnails.observe(detailPanel,mold,{personal:true});
});
window.BagApp={add:openDisc,addMold:(id,fallback)=>openDisc(mold(id)||fallback,null,'bag'),catalogReady:render,isMapActive:()=>false,detailExtras:bagDetailMarkup,detailAppearance,mapPhotoStamp,mapColors:()=>bagColorMap,mapRimColors:()=>bagRimColorMap,mapStamps:()=>bagStampMap,mapPhotos:()=>bagPhotoMap,mapHaloBands:()=>bagHaloMap,mapHaloModels:()=>bagHaloModelMap,mapFuzed:()=>bagFuzedMap,mapFinishes:()=>bagFinishMap,mapTrueColors:()=>bagTrueColorMap,mapOpacities:()=>bagOpacityMap,mapRimOpacities:()=>bagRimOpacityMap,
 // For tests: the Lost and Big Gallery viewers.
 scenes:{get lost(){return lostScene.viewer||null;},get album(){return gallery.viewer||null;}}};
showDemo();render();if(account?.user)void loadBag();if(new URLSearchParams(location.search).get('bag')==='1')activateBag();
