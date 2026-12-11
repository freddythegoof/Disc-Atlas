import {isOvermold} from './disc3d/overmold.mjs';
import {isFuzed} from './disc3d/fuzed.mjs';

// Storage/display helpers only. V1 never transforms consensus flight numbers.
export function plasticOptions(disc, catalog) {
 const brand = catalog.brands[disc.brand];
 const reference = disc.referencePlastic || catalog.moldReferences?.[disc.id]?.plastic || brand?.reference || '';
 return {reference, options: [...new Set([...(brand?.options || []), ...(reference ? [reference] : [])])]};
}
export function defaultDiscDetails(disc, catalog) {
 const weight = Number(disc.typicalMaxWeight ?? disc.specs?.['Max weight']);
 return {mold_id: disc.id, plastic: plasticOptions(disc, catalog).reference, wear: 10,
  weight_g: Number.isFinite(weight) && weight >= 130 ? Math.min(180, Math.floor(weight)) : 175, notes: '',
  color:plasticColor(disc.brand,plasticOptions(disc,catalog).reference,catalog),in_bag:true,pocket:defaultPocket(disc),stability_bias:null};
}
export function validateDiscDetails(data, disc, catalog, defaults = false) {
 if (!disc) throw new Error('Choose a mold from the Directory.');
 const value = {...(defaults ? defaultDiscDetails(disc, catalog) : {}), ...data};
 if (typeof value.plastic !== 'string' || !value.plastic.trim() || value.plastic.trim().length > 60) throw new Error('Enter a plastic (up to 60 characters).');
 if (!Number.isInteger(value.wear) || value.wear < 1 || value.wear > 10) throw new Error('Wear must be a whole number from 1 to 10.');
 if (!Number.isInteger(value.weight_g) || value.weight_g < 130 || value.weight_g > 180) throw new Error('Weight must be a whole number from 130 to 180 g.');
 if (value.notes != null && (typeof value.notes !== 'string' || value.notes.length > 240)) throw new Error('Notes can be up to 240 characters.');
 const color=data.color===undefined?plasticColor(disc.brand,value.plastic.trim(),catalog):data.color,in_bag=value.in_bag===undefined?true:value.in_bag;
 if(!validColor(color))throw new Error('Choose a six-digit hex disc color.');
 // A rim colour belongs to an overmold mold's rim piece, or to a FuZed copy's rim plastic (disc3d/fuzed.mjs).
 const rim_color=isOvermold({...disc,record:disc.name})||isFuzed(value.plastic)?value.rim_color ?? null:null;
 if(rim_color!==null && !validColor(rim_color))throw new Error('Choose a six-digit hex rim color.');
 if(typeof in_bag!=='boolean')throw new Error('Choose whether the disc is in the bag.');
 // Clear plastics (docs/clear-plastic-discs.md): the copy's finish. An edit that does not mention it keeps the saved one.
 const finish=value.finish===undefined?'opaque':value.finish;
 if(!FINISHES.includes(finish))throw new Error('Choose Opaque or Clear plastic.');
 // Only a clear copy has an opacity. null is today's clear look; an opaque copy always stores null.
 const finish_opacity=finish==='clear'?value.finish_opacity ?? null:null;
 if(!validOpacity(finish_opacity))throw new Error('Choose an opacity from 0 to 100.');
 // An overmold's rim piece has its own (docs/overmold-dual-opacity.md): null follows the flight plate's finish_opacity, so a
 // copy saved before the rim had its own slider keeps one value for both. Never stored on a one-piece mold or an opaque copy.
 const rim_opacity=finish==='clear'&&isOvermold({...disc,record:disc.name})?value.rim_opacity ?? null:null;
 if(!validOpacity(rim_opacity))throw new Error('Choose a rim opacity from 0 to 100.');
 // Per-disc stamp look (docs/stamp-look-extraction.md): null follows the Appearance setting.
 const stamp_ink=value.stamp_ink ?? null,stamp_finish=value.stamp_finish ?? null;
 if(stamp_ink!==null && !STAMP_INKS.includes(stamp_ink))throw new Error('Choose a stamp ink from the palette.');
 if(stamp_finish!==null && !STAMP_FINISHES.includes(stamp_finish))throw new Error('Choose a stamp finish from the palette.');
 const pocket=value.pocket,stability_bias=value.stability_bias===undefined?null:value.stability_bias;
 if(!['main','putter','goto'].includes(pocket))throw new Error('Choose Main compartment, Putter pocket or Go-to.');
 if(stability_bias!==null && !['more_stable','less_stable'].includes(stability_bias))throw new Error('Choose More stable, Less stable, or no stability note.');
 if(value.sort_order!==undefined && (!Number.isSafeInteger(value.sort_order)||value.sort_order<0))throw new Error('Disc order must be a nonnegative whole number.');
 const memorial=validateLostDetails(value);
 return {mold_id: disc.id, plastic: value.plastic.trim(), wear: value.wear, weight_g: value.weight_g, notes: value.notes?.trim() || null,color:color.toLowerCase(),rim_color:rim_color?.toLowerCase() ?? null,finish,finish_opacity,rim_opacity,stamp_ink,stamp_finish,in_bag:memorial.status==='lost'?false:in_bag,pocket,stability_bias,...memorial};
}
export function validateLostDetails(data) {
 const status=data.status===undefined?'active':data.status;
 if(!['active','lost'].includes(status))throw new Error('Choose an active or lost disc.');
 if(status==='active'){
  if(['lostDate','lostCourse','lostHole','lostStory'].some(key=>data[key]!=null && data[key]!==''))throw new Error('Mark the disc lost before adding its story.');
  return {status,lostDate:null,lostCourse:null,lostHole:null,lostStory:null};
 }
 const lostDate=data.lostDate;
 if(typeof lostDate!=='string' || !/^\d{4}-\d{2}-\d{2}$/.test(lostDate) || lostDate.startsWith('0000') || !Number.isFinite(Date.parse(lostDate+'T12:00:00Z')) || new Date(lostDate+'T12:00:00Z').toISOString().slice(0,10)!==lostDate)throw new Error('Choose a valid date lost.');
 for(const [key,label,max] of [['lostCourse','Course name',160],['lostStory','The story',1200]]){
  if(data[key]!=null && (typeof data[key]!=='string' || data[key].length>max))throw new Error(`${label} can be up to ${max} characters.`);
 }
 const lostHole=data.lostHole ?? null;
 if(lostHole!==null && (!Number.isInteger(lostHole) || lostHole<1 || lostHole>999))throw new Error('Hole must be a whole number from 1 to 999.');
 return {status,lostDate,lostCourse:data.lostCourse?.trim() || null,lostHole,lostStory:data.lostStory?.trim() || null};
}
// Curated palettes for the bag's fabric and the Storage racks' finish, so neither can ever look wrong in
// the 3D scenes. The server holds the same lists: a colour or finish off them is refused. A bag colour
// saved before the palette (a free pick) is kept until the player chooses another.
export const DEFAULT_BAG_COLOR='#343c49';
// The bag scene can show 48 main slots, and the default split has four putter slots.
export const BAG_BUILDER_CAPACITY={min:1,max:52};
export const DEFAULT_BAG_SETTINGS={
 bag_model:'Custom bag',capacity:20,main_capacity:16,putter_capacity:4,extra_capacity:0,
 bag_color:DEFAULT_BAG_COLOR,sort_mode:'speed',rack_style:null,updated_at:null,
 bag_body_color:null,bag_secondary_color:null,bag_trim_color:null,
};
export const BAG_COLORWAY={
 bag_body_color:DEFAULT_BAG_COLOR,bag_secondary_color:'#637083',bag_trim_color:'#a3a9b1',
};
export function bagBuilderColors(settings){
 const legacy=settings.bag_color;
 const fallback=validColor(legacy) && legacy!==DEFAULT_BAG_COLOR
  ?{
   bag_body_color:legacy.toLowerCase(),
   // Luminance ratios for the model's pocket panels and piping, relative to its shell.
   bag_secondary_color:legacyFabricTint(legacy,1.2104366442),
   bag_trim_color:legacyFabricTint(legacy,.427895617),
  }:BAG_COLORWAY;
 return {
  bag_body_color:settings.bag_body_color ?? fallback.bag_body_color,
  bag_secondary_color:settings.bag_secondary_color ?? fallback.bag_secondary_color,
  bag_trim_color:settings.bag_trim_color ?? fallback.bag_trim_color,
 };
}
function legacyFabricTint(color,ratio){
 const channels=color.slice(1).match(/../g).map(hex=>{
  const srgb=parseInt(hex,16)/255;
  const linear=ratio*(srgb<.04045?srgb/12.92:((srgb+.055)/1.055)**2.4);
  const tinted=linear<.0031308?linear*12.92:1.055*linear**(1/2.4)-.055;
  return Math.round(255*Math.min(tinted,1)).toString(16).padStart(2,'0');
 });
 return '#'+channels.join('');
}
export const BAG_COLORS=[
 ['#343c49','Charcoal'],['#1f2228','Black'],['#23324a','Navy'],['#3d5a80','Slate blue'],['#436752','Forest'],
 ['#5a5f3c','Olive'],['#7a4a33','Rust'],['#6b3341','Burgundy'],['#7d8288','Stone'],['#a8987a','Sand'],
];
// Rack finishes: a frame and a trim colour. `auto` (saved as null) follows the site theme.
export const RACK_STYLES=[
 {key:'auto',label:'Match theme'},
 {key:'graphite',label:'Graphite & terracotta',frame:'#3d4148',trim:'#a2523a'},
 {key:'blackout',label:'Blackout',frame:'#252629',trim:'#4a4d53'},
 {key:'brass',label:'Gunmetal & brass',frame:'#34373c',trim:'#a8864f'},
 {key:'slate',label:'Slate & sand',frame:'#3b4858',trim:'#bba67f'},
 {key:'forest',label:'Forest & copper',frame:'#34463a',trim:'#a9663f'},
 {key:'ivory',label:'Ivory & walnut',frame:'#cfc8ba',trim:'#7a5236'},
];
export const rackStyle=key=>RACK_STYLES.find(style=>style.key===(key||'auto'))||RACK_STYLES[0];
function validateBagName(data) {
 if (typeof data.bag_model !== 'string' || !data.bag_model.trim() || data.bag_model.trim().length > 80) throw new Error('Enter a bag name (up to 80 characters).');
 return data.bag_model.trim();
}
function validateBagCapacity(capacity) {
 if (!Number.isInteger(capacity) || capacity < 1 || capacity > 500) throw new Error('Capacity must be a whole number from 1 to 500.');
 return capacity;
}
export function bagPocketCapacities(capacity,saved){
 // The main compartment absorbs a resize. Keep a main slot if the bag already had one,
 // then keep the putter pocket ahead of extra slots when downsizing forces a clamp.
 const available=capacity-Math.min(saved.main_capacity,1);
 const putter_capacity=Math.min(saved.putter_capacity,available);
 const extra_capacity=Math.min(saved.extra_capacity,available-putter_capacity);
 return {main_capacity:capacity-putter_capacity-extra_capacity,putter_capacity,extra_capacity};
}
export function bagBuilderCapacityError(capacity,savedCapacity){
 const {min,max}=BAG_BUILDER_CAPACITY;
 const keepLegacy=savedCapacity>max;
 if(Number.isInteger(capacity) && capacity>=min && (capacity<=max || (keepLegacy && capacity===savedCapacity)))return '';
 return keepLegacy?`Choose ${min} to ${max} slots or keep your current ${savedCapacity}.`:`Choose ${min} to ${max} slots.`;
}
export function validateBagBuilder(data,saved) {
 const bag_model=validateBagName(data),capacity=data.capacity;
 const error=bagBuilderCapacityError(capacity,saved.capacity);
 if(error)throw new Error(error);
 const colors={};
 for(const field of Object.keys(BAG_COLORWAY)){
  if(!Object.hasOwn(data,field))continue;
  if(!validColor(data[field]))throw new Error('Choose a six-digit hex bag color.');
  colors[field]=data[field].toLowerCase();
 }
 return {bag_model,capacity,...bagPocketCapacities(capacity,saved),...colors};
}
export function validateBagPreferences(data){
 const rack_style=data.rack_style==null || data.rack_style==='auto'?null:data.rack_style;
 if(rack_style!==null && !RACK_STYLES.some(style=>style.key===rack_style))throw new Error('Choose a rack finish from the palette.');
 const sort_mode=data.sort_mode===undefined?'speed':data.sort_mode;
 if(!['speed','stability','custom'].includes(sort_mode))throw new Error('Choose Speed, Stability or Custom order.');
 return {sort_mode,rack_style};
}
export function validateBagSettings(data, catalog, saved = {}) {
 const bag_model=validateBagName(data),model=catalog.models.find(m => m.name === bag_model);
 const fixed=model?.presetSplit;
 const main_capacity=fixed?model.main_capacity:(data.main_capacity ?? data.capacity);
 const putter_capacity=fixed?model.putter_capacity:(data.putter_capacity ?? 0);
 const extra_capacity=fixed?(model.extra_capacity ?? 0):0;
 if([main_capacity,putter_capacity,extra_capacity].some(n=>!Number.isInteger(n)||n<0||n>500))throw new Error('Pocket capacities must be whole numbers from 0 to 500.');
 const capacity=validateBagCapacity(main_capacity+putter_capacity+extra_capacity);
 if(!fixed && data.capacity!==undefined && data.capacity!==capacity)throw new Error('Total capacity must match your pocket capacities.');
 const bag_color=data.bag_color===undefined?DEFAULT_BAG_COLOR:data.bag_color;if(!validColor(bag_color))throw new Error('Choose a six-digit hex bag color.');
 if(!BAG_COLORS.some(([hex])=>hex===bag_color.toLowerCase()) && bag_color.toLowerCase()!==String(saved.bag_color||'').toLowerCase())throw new Error('Choose a bag color from the palette.');
 return {bag_model,capacity,main_capacity,putter_capacity,extra_capacity,bag_color:bag_color.toLowerCase(),...validateBagPreferences(data)};
}
// A bag disc's plastic finish: 'opaque' (every disc before clear plastics) or 'clear' (Champion, Z, Opto and the like).
export const FINISHES=['opaque','clear'];
// How clear to opaque a clear copy is (docs/clear-opacity.md): 0 the most transparent drawn, 100 opaque. `today`: where the
// clear look every copy had before the slider sits, and what a saved NULL draws (disc3d/clear.mjs clearLook).
export const FINISH_OPACITY={today:30};
export const validOpacity=value=>value===null||(Number.isInteger(value)&&value>=0&&value<=100);
// The finish a copy is drawn in: at full opacity it is simply the opaque disc in its colour, everywhere. Its stored finish
// stays clear, so its game asset (the stamp alone) and the sheet are unchanged. An overmold is opaque only when its rim is
// at 100 too (its own rim_opacity, or the plate's when it has none).
export const renderFinish=item=>item?.finish==='clear'&&item.finish_opacity===100&&(item.rim_opacity ?? 100)===100?'opaque':item?.finish;
// An overmold's rim opacity as drawn (docs/overmold-dual-opacity.md): its own rim_opacity, else the flight plate's
// finish_opacity (a copy saved with one value draws both parts at it), else null, today's clear look. Renderers read it only
// on overmold molds; a one-piece disc's band follows finish_opacity as before.
export const rimOpacityOf=item=>item?.finish==='clear'?item.rim_opacity ?? item.finish_opacity ?? null:null;
// Which parts of a copy are clear, for the renderers (disc3d/clear.mjs re-exports it). An overmold's flight plate and rim
// piece each have an opacity: `opacity` the plate's (finish_opacity), `rimOpacity` the rim's as drawn (undefined follows the
// plate, as a copy saved with one value does). Each part is clear plastic unless it is at 100, where it is the opaque
// plastic. A one-piece disc is its plate (and any Halo band) alone, clear whenever its finish is, as before.
export function clearSplit(finish,{overmold=false,opacity=null,rimOpacity}={}){
 const clear=finish==='clear',rim=rimOpacity===undefined?opacity:rimOpacity;
 return {plate:clear&&!(overmold&&opacity===100),rim:clear&&overmold&&rim!==100,opacity,rimOpacity:overmold?rim:null};
}
// A bag disc's own stamp ink and finish: the Appearance sheet's curated ids (display-palette.js STAMP_INKS and
// STAMP_FINISHES, which a test holds equal), checked again by migration 0016.
export const STAMP_INKS=['auto','black','white','gold','silver','copper','red','blue','green','violet','pink'];
export const STAMP_FINISHES=['flat','foil','rainbow','shatter','spin'];
// See-through plastic (docs/stamp-look-extraction.md): a Clear copy, or Innova's Champion family (Champion, Proto Glow,
// Luster, Metal Flake...), whose plate shows pen on its back through it. Its stamp is read without those marks.
export const seeThroughPlastic=(plastic,finish)=>finish==='clear'||/\bchampion\b/i.test(plastic||'');
// What a saved copy asks of its stamp, for DisplayPalette.stampStyleFor: null when it follows Appearance in both.
export const stampChoiceOf=item=>item?.stamp_ink||item?.stamp_finish?{ink:item.stamp_ink||null,finish:item.stamp_finish||null}:null;
export const validColor=color=>typeof color==='string'&&/^#[0-9a-f]{6}$/i.test(color);
export function plasticColor(brand,plastic,catalog){return catalog.brands[brand]?.colors?.[plastic] || catalog.defaultColor || '#e6c668';}
export function bagPalette(color){
 const channels=[1,3,5].map(i=>parseInt(color.slice(i,i+2),16));
 const hex=values=>'#'+values.map(v=>Math.round(v).toString(16).padStart(2,'0')).join('');
 return {primary:color,secondary:hex(channels.map(v=>v*.75)),accent:hex(channels.map(v=>v+(255-v)*.36))};
}
export function bagSlots(items,settings,lookup){
 const bagged=items.filter(i=>i.in_bag!==false && i.in_bag!==0);
 const sort=bagComparator(settings.sort_mode,lookup);
 const main=bagged.filter(i=>i.pocket==='main').sort(sort),putter=bagged.filter(i=>i.pocket==='putter').sort(sort),goto=bagged.filter(i=>i.pocket==='goto').sort(sort);
 const mainCount=(settings.main_capacity ?? settings.capacity)+(settings.extra_capacity ?? 0),putterCount=settings.putter_capacity ?? 0;
 // Go-to has its own centered slot (shown empty until assigned) and never borrows putter capacity.
 // Full pockets stay in the list; rendering never relocates a saved copy.
 return {main:Array.from({length:mainCount},(_,i)=>({item:main[i]||null,index:i})),goto:goto.length?goto.map((item,index)=>({item,index})):[{item:null,index:0}],putter:Array.from({length:putterCount},(_,i)=>({item:putter[i]||null,index:i})),overflow:[...main.slice(mainCount),...putter.slice(putterCount),...bagged.filter(i=>!['main','putter','goto'].includes(i.pocket))]};
}
export const defaultPocket=disc=>bagClass(disc)==='putter'?'putter':'main';
export const pocketLabel=pocket=>({main:'Main compartment',putter:'Putter pocket',goto:'Go-to'})[pocket] || 'Pocket unavailable';
export const POCKETS=[['main','Main'],['putter','Putter'],['goto','Go-to']];
export const stabilityBiasLabel=bias=>bias==='more_stable'?'More stable':bias==='less_stable'?'Less stable':'';
export function bagComparator(mode='speed',lookup){
 const speed=i=>lookup(i.mold_id)?.speed ?? -1;
 // Use the atlas's shared provisional index; personal notes never alter consensus.
 const stability=i=>{const d=lookup(i.mold_id);return d?.speed==null?-1:Math.max(0,Math.min(100,50+10*((d.turn ?? 0)+(d.fade ?? 0))));};
 const manual=(a,b)=>(a.sort_order ?? 0)-(b.sort_order ?? 0)||(a.added_at||'').localeCompare(b.added_at||'')||a.id.localeCompare(b.id);
 return (a,b)=>mode==='custom'?manual(a,b):mode==='stability'?stability(b)-stability(a)||speed(b)-speed(a)||manual(a,b):speed(b)-speed(a)||stability(b)-stability(a)||manual(a,b);
}
export function wearLabel(wear) {
 return wear === 10 ? 'Factory new' : wear >= 8 ? 'Like new' : wear >= 5 ? 'Seasoned' : wear >= 3 ? 'Well-worn' : 'Beat · different stability class';
}
export function bagClass(disc) {
 const category = disc?.category || '';
 if (/distance/i.test(category)) return 'distance';
 if (/control|fairway/i.test(category)) return 'fairway';
 if (/mid/i.test(category)) return 'mid';
 if (/putt|approach/i.test(category)) return 'putter';
 if (disc?.speed == null) return 'unknown';
 return disc.speed <= 3 ? 'putter' : disc.speed <= 5 ? 'mid' : disc.speed <= 9 ? 'fairway' : 'distance';
}
