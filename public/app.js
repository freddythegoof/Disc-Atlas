const $=s=>document.querySelector(s),esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const selectedBrands=new Set();
const selectedTypes=new Set();
let openDropdown=null;// the one open dropdown, see showDropdown
const featuredRanks=new Map((window.DiscAtlasFeatured||[]).map((disc,index)=>[disc.id,index]));
// Signed in, the atlas is the player's own: discs in their bag wear their bag colors and lead
// their flight groups ('mine', Personalized), or show alone ('only', My Bag). 'default' is the
// shared atlas (Standard). Each visit opens on the Default map from the site menu; switching in the
// toolbar lasts for the visit. The old switch saved its last pick as 'atlas-lens': it becomes the default.
const lensNames={default:'Standard',mine:'Personalized',only:'My Bag'};
let defaultMap='mine';
try{const saved=localStorage.getItem('atlas-default-map')??localStorage.getItem('atlas-lens');if(lensNames[saved]){defaultMap=saved;localStorage.setItem('atlas-default-map',saved);}localStorage.removeItem('atlas-lens');}catch{}
let atlasLens=defaultMap;
const bagColors=()=>window.BagApp?.mapColors?.()||new Map();
// My Map (on the My Bag page) is this same map showing only the player's bagged discs at their
// personal positions. The shared atlas keeps its positions, filters and camera for their return.
let myMap=null,sharedPositions=new Map(),sharedCamera=null;
const activeLens=()=>bagColors().size?atlasLens:'default';
const myColor=d=>myMap||activeLens()!=='default'?bagColors().get(d.id):undefined;
function inLens(d){const lens=activeLens();return lens==='only'?bagColors().has(d.id):inCollection(d)||lens==='mine'&&bagColors().has(d.id);}
// Group leads and label priority follow this order: the player's bag first, then the curated list.
function atlasPriority(){const featured=window.DiscAtlasFeatured||[];if(activeLens()==='default'&&!myMap)return featured;const bag=bagColors();return [...[...bag.keys()].map(id=>({id})),...featured.filter(f=>!bag.has(f.id))];}
let manufacturers=[],stackDiscs=[],speedAscending=false,stabilityAscending=false,newestAscending=false;
let discs=[],meta={},filtered=[],selected=null,view=document.body.dataset.view,limit=80,zoom=1,pan={x:0,y:0},comparison=[],hand='RHBH',power=100;
const colors={putter:'',mid:'',fairway:'',distance:'',unknown:''},typeOf=d=>d.speed==null?'unknown':d.category==='Putter'?'putter':d.category==='Midrange'?'mid':d.category==='Control Driver'?'fairway':d.category==='Distance Driver'?'distance':d.speed<=3?'putter':d.speed<=5?'mid':d.speed<=9?'fairway':'distance',score=d=>d.speed==null?null:Math.max(0,Math.min(100,50+10*(d.turn+d.fade))),stability=d=>score(d)==null?'Not rated':score(d)<40?'Understable':score(d)>60?'Overstable':'Neutral';
const canvas=$('#canvas'),ctx=canvas.getContext('2d');
let themePalette={};
let brandPalette=[];
function applyTheme(theme){
 document.documentElement.dataset.theme=theme;
 const css=getComputedStyle(document.documentElement),token=n=>css.getPropertyValue('--'+n).trim();
 themePalette={text:token('text'),muted:token('muted'),background:token('map-bg'),grid:token('grid'),center:token('center-line'),compare:token('palette-vermillion')};
 for(const kind of Object.keys(colors))colors[kind]=token(kind);
 brandPalette=['blue','orange','green','purple','sky','yellow','vermillion'].map(hue=>token('palette-'+hue));

 document.querySelector('meta[name="theme-color"]').setAttribute('content',token('bg'));
 draw();if(selected&&selected.speed!=null)flight();renderCompare();renderLegend();renderContextTitle();if(activeCluster)renderCluster();if(stackDiscs.length&&!$('#detail').hidden)renderStackDetail();
}
// The directory rows bake their thumbnail's class colour in when they render, and a theme changes it: draw them again
// (their stamp keeps the Appearance ink and finish, docs/catalog-stamp-foil.md).
window.addEventListener('atlas-theme-change',e=>{applyTheme(e.detail);if($('#rows')?.children.length)renderList();});
// Display customization (display-palette.js) rewrites the class tokens: read them again, and redraw the
// directory rows, which bake their thumbnail color in when they render.
window.addEventListener('atlas-palette-change',()=>{
 applyTheme(document.documentElement.dataset.theme||'light');if($('#rows')?.children.length)renderList();
 if(selected&&!$('#detail').hidden)window.Disc3D?.sync($('#detail'),selected,viewerAppearance(selected));
});
applyTheme(document.documentElement.dataset.theme||'light');
// Keep source loading separate so an unavailable catalog has an explicit recovery state.
async function load(){try{const response=await fetch('data.json');if(!response.ok)throw new Error('Catalog unavailable');const data=await response.json();discs=data.discs;sharedPositions=window.AtlasLayout.positions(discs);if(!myMap)atlasPositions=sharedPositions;meta=data.meta;manufacturers=[...new Set(discs.map(d=>d.brand))].sort();renderBrands();const rated=discs.filter(d=>d.speed!=null).length,photos=discs.length;$('#coverage').innerHTML=`<strong>${discs.length.toLocaleString()} discs</strong> in the registry<br>${rated.toLocaleString()} with flight ratings · procedurally rendered discs, with stock Discraft stamps used with permission`;$('#snapshot').textContent=`Registry snapshot · ${meta.date}`;$('#dataSummary').innerHTML=`Snapshot: ${esc(meta.date)}<br>${discs.length.toLocaleString()} approval records · ${rated.toLocaleString()} matched flight ratings.<br>${esc(meta.note||'')}`;filter();if(view==='map')presentAtlas();openLinkedDisc();window.BagApp?.catalogReady();if(window.requestIdleCallback)requestIdleCallback(prepareFeaturedDetails);else setTimeout(prepareFeaturedDetails,200);}catch(e){$('#coverage').textContent='The catalog could not load. Refresh to try again.';$('#count').textContent='Catalog unavailable';$('#empty').hidden=false;$('#empty').firstChild.textContent='Unable to load the catalog. Please reload.';}}
// Disc pages (/discs/<brand>/<disc>) link here as /?disc=<id>: show a rated disc on the map, or open an
// unrated one in the Directory with every approval record listed.
function openLinkedDisc(){const params=new URLSearchParams(location.search),id=params.get('disc');if(!id||params.has('bag'))return;const d=discs.find(x=>x.id===(meta.idAliases?.[id]||id));if(!d)return;if(d.speed!=null&&view==='map'&&atlasPositions.has(d.id)){showOnAtlas(d);return;}$('#collection').value='all';if(view!=='list')setView('list');else filter();select(d);}
function compareOptional(a,b,ascending){const missingA=a==null||!Number.isFinite(a),missingB=b==null||!Number.isFinite(b);return missingA?Number(!missingB):missingB?-1:ascending?a-b:b-a;}
function filter({preserveIntro=false}={}){if(!preserveIntro||!atlasIntro)stopCamera();closeCluster();document.querySelectorAll('#typeChips button[data-type]').forEach(b=>b.setAttribute('aria-pressed',String(selectedTypes.has(b.dataset.type))));document.querySelectorAll('#types button').forEach(b=>b.classList.toggle('active',b.dataset.type==='all'?!selectedTypes.size:selectedTypes.has(b.dataset.type)));const q=$('#search').value.normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim(),s=Number($('#speed').value),passes=filterTest();filtered=discs.filter(d=>myMap?myMap.ids.has(d.id):(view==='list'?inCollection(d):inLens(d))&&passes(d));const sort=$('#sort').value;filtered.sort((a,b)=>sort==='featured'?((featuredRanks.get(a.id)??Infinity)-(featuredRanks.get(b.id)??Infinity)||a.name.localeCompare(b.name)||a.brand.localeCompare(b.brand)||a.id.localeCompare(b.id)):sort==='speed'?(a.speed==null?Number(b.speed!=null):b.speed==null?-1:(speedAscending?a.speed-b.speed:b.speed-a.speed)):sort==='stability'?compareOptional(score(a),score(b),stabilityAscending):sort==='brand'?a.brand.localeCompare(b.brand)||a.name.localeCompare(b.name):sort==='new'?compareOptional(a.date?Date.parse(a.date):null,b.date?Date.parse(b.date):null,newestAscending):a.name.localeCompare(b.name));if(selected&&!filtered.includes(selected)){selected=null;closeDetail(false);}renderSearchCoverage(q);$('#emptyRequest').hidden=!canRequestDisc();limit=80;$('#count').textContent=view==='map'?`${filtered.filter(d=>d.speed!=null).length.toLocaleString()} mapped`:`${filtered.length.toLocaleString()} discs`;$('#unratedBtn').textContent=`${filtered.filter(d=>d.speed==null).length.toLocaleString()} unrated in directory ↗`;$('#speedValue').textContent=s?`Speed ${s}`:'Any speed';draw();if(view==='map'&&groupCache?.items===filtered&&!mapClusters.length&&filtered.some(d=>d.speed!=null)){zoom=1;pan={x:0,y:0};draw();}renderList();renderBrands();renderContextTitle();renderLegend();updateCollectionNote();}
function toggleType(next){if(next==='all')selectedTypes.clear();else if(selectedTypes.has(next))selectedTypes.delete(next);else selectedTypes.add(next);filter();}
function reset(){stopCamera();$('#search').value='';selectedBrands.clear();$('#brandSearch').value='';$('#collection').value='current';$('#speed').value=0;$('#stability').value='';selectedTypes.clear();zoom=1;pan={x:0,y:0};filter();renderCompare();if(selected)detail();}
function setView(v){stopCamera();closeCluster();closeDropdown(false);closeDetail(false);document.body.dataset.view=v;view=v;$('#count').textContent=v==='map'?`${filtered.filter(d=>d.speed!=null).length.toLocaleString()} mapped`:`${filtered.length.toLocaleString()} discs`;$('#mapWrap').hidden=v!=='map';$('#directory').hidden=v!=='list';$('#mapTab').classList.toggle('active',v==='map');$('#listTab').classList.toggle('active',v==='list');$('#viewTitle').textContent=v==='map'?'Find your line.':'Every mold. Every maker.';renderLens();if(discs.length)filter();if(v==='map'){presentAtlas();requestAnimationFrame(draw);}else renderList();}
// Show one disc on the map: clear filters that hide it, zoom until it has its own marker, open its details.
function showOnAtlas(d){
 if(!d||d.speed==null||!atlasPositions.has(d.id))return;
 if(!filtered.includes(d)){$('#search').value='';selectedBrands.clear();selectedTypes.clear();$('#speed').value=0;$('#stability').value='';if(!inCollection(d))$('#collection').value='all';filter();renderCompare();}
 // A map that has never been shown has no groups yet; draw it before selecting.
 measureMap();draw();const w=canvas.clientWidth,h=canvas.clientHeight,immersive=immersiveMap();
 const footprints=groupContext?.items===filtered?groupContext.footprints:measureFullLabels(filtered);
 const level=z=>AtlasGroups.level(z),own=z=>window.AtlasGroups.build(filtered,shownPositions(filtered,w,h,immersive),w,h,level(z),immersive,footprints,atlasPriority()).groups.some(g=>g.key===d.id);
 const target=[4,5,6.35,8,MAX_MAP_ZOOM].find(own)??MAX_MAP_ZOOM;
 // select() stops camera motion, so it goes first. Then center the disc in the map the panel leaves visible:
 // beside it on desktop, above the bottom sheet on phones.
 select(d);
 const box=canvas.getBoundingClientRect(),panel=$('#detail').getBoundingClientRect(),sheet=panel.left<box.left+box.width*.2;
 const at=sheet?{x:box.width/2,y:(Math.max(box.top,$('#search').getBoundingClientRect().bottom)+panel.top)/2-box.top}:{x:(Math.min(panel.left,box.right)-box.left)/2,y:h*.48};
 const camera=window.AtlasLayout.camera(shownPosition(d.id),w,h,target);
 prepareZoomLevel(target);tweenCamera({...camera,x:camera.x+at.x-w*.5,y:camera.y+at.y-h*.48});
}
// state: {ids: bagged mold IDs, positions: personal positions, shifts: mold ID -> index points}.
// New positions invalidate the groups on screen, so they are rebuilt at once, not kept during a regroup.
function swapPositions(positions){if(atlasPositions===positions)return;atlasPositions=positions;cancelRegroup();groupCache=null;groupContext=null;}
function showMyMap(state,host){
 if(!myMap){sharedCamera={zoom,pan};zoom=1;pan={x:0,y:0};closeCluster();}
 myMap=state;swapPositions(state.positions);
 document.body.classList.add('my-bag-mode','my-map-mode');
 if($('#mapWrap').parentNode!==host)host.append($('#mapWrap'));
 view='map';$('#mapWrap').hidden=false;measureMap();filter();
}
function hideMyMap(){
 if(!myMap)return;myMap=null;swapPositions(sharedPositions);stopCamera();closeCluster();
 document.body.classList.remove('my-bag-mode','my-map-mode');
 $('#directory').before($('#mapWrap'));({zoom,pan}=sharedCamera);sharedCamera=null;
 view=document.body.dataset.view;$('#mapWrap').hidden=view!=='map';measureMap();filter();
}
// Warm the initial panel after the map paints, outside the user's selection path.
function prepareFeaturedDetails(){if(selected&&$('#detail').hidden&&$('#detail .detail-placeholder')){detail();$('#flight svg')?.pauseAnimations();}}
let detailTrigger=null;
function closeDetail(restore=true){stackDiscs=[];detailShown=null;window.AtlasMotion.dismiss($('#detail'),!restore);document.body.classList.remove('detail-open');if(restore)(detailTrigger?.isConnected?detailTrigger:$('#map')).focus({preventScroll:true});}
function select(d){
 if(!d)return;stopCamera();closeCluster();
 if(!$('#detail').contains(document.activeElement))detailTrigger=document.activeElement;
 selected=d;stackDiscs=[];if(view==='map')renderMarkers();
 detail();document.body.classList.add('detail-open');window.AtlasMotion.reveal($('#detail'));
 window.AtlasMotion.selected(markerNodes.get(mapClusters.find(g=>g.members.includes(d))?.key));if(view==='list')renderList();
 requestAnimationFrame(()=>requestAnimationFrame(()=>{if(!$('#detail').hidden&&!$('#detail').inert&&!$('#detail').contains(document.activeElement))$('#closeDetail')?.focus({preventScroll:true});}));
}
function openStackDetail(group,trigger){
 stopCamera();closeCluster();detailTrigger=trigger;stackDiscs=[...group.members];selected=group.lead;renderMarkers();
 renderStackDetail();document.body.classList.add('detail-open');window.AtlasMotion.reveal($('#detail'));
 requestAnimationFrame(()=>requestAnimationFrame(()=>{if(!$('#detail').hidden&&!$('#detail').inert&&!$('#detail').contains(document.activeElement))$('#closeDetail')?.focus({preventScroll:true});}));
}
function renderStackDetail(){
 const panel=$('#detail'),expanded=panel.classList.contains('is-expanded');detailShown=null;
 panel.innerHTML=`<div class="detail-actions"><span>CHOOSE YOUR DISC</span><button id="expandDetail" aria-expanded="${expanded}">${expanded?'Collapse':'Full screen'}</button><button id="closeDetail" aria-label="Close disc details">&times;</button></div><div class="stack-matchup"><h2>${stackDiscs.length} discs.<br>Find your line.</h2><p class="micro">Compare their flights, then choose a disc to explore.</p>${comparisonMarkup(stackDiscs)}<div class="stack-choices">${stackDiscs.map((d,i)=>`<button class="stack-choice" style="--flight-color:${comparisonPalette()[i]}" data-choose-disc="${esc(d.id)}">${photoMarkup(d)}<span><strong>${esc(d.catalogName||d.name)}</strong><small>${esc(d.brand)} ? ${['Solid','Dashed','Dotted'][i]} line</small><span class="stack-ratings">${[d.speed,d.glide,d.turn,d.fade].join(' / ')}<small>Speed / Glide / Turn / Fade</small></span></span><span aria-hidden="true">↗</span></button>`).join('')}</div></div>`;
 panel.scrollTop=0;
 $('#closeDetail').onclick=()=>closeDetail();
 $('#expandDetail').onclick=()=>window.AtlasMotion.expand(panel,()=>{const open=panel.classList.toggle('is-expanded');$('#expandDetail').setAttribute('aria-expanded',String(open));$('#expandDetail').textContent=open?'Collapse':'Full screen';});
 panel.querySelectorAll('[data-choose-disc]').forEach(button=>button.onclick=()=>select(stackDiscs.find(d=>d.id===button.dataset.chooseDisc)));
}
// Keep the panel's controls and unchanged sections mounted across selections.
// Selecting another disc while the panel is open cross-fades the text blocks over 120 ms, opacity only: the old blocks
// stay as inert ghosts (clipped to the panel's new height) and fade out while the new ones fade in. The 3D stage and
// the sticky header row are not blocks of text; the stage is data-sync-keep and handles itself.
const DETAIL_FADE_MS=120;
function detailBlocks(panel){return [...panel.children].filter(node=>!node.classList.contains('detail-actions')&&!node.hasAttribute('data-disc3d')&&!node.querySelector('[data-sync-keep]')&&!node.hasAttribute('data-sync-keep')&&!node.classList.contains('detail-ghosts'));}
function detailGhosts(panel){
 panel.querySelector('.detail-ghosts')?.remove();
 return detailBlocks(panel).map(node=>{
  const ghost=node.cloneNode(true);ghost.querySelectorAll('[id]').forEach(n=>n.removeAttribute('id'));ghost.removeAttribute('id');
  Object.assign(ghost.style,{position:'absolute',left:node.offsetLeft+'px',top:node.offsetTop+'px',width:node.offsetWidth+'px',height:node.offsetHeight+'px',margin:'0',pointerEvents:'none'});
  return ghost;
 });
}
function fadeDetail(panel,ghosts){
 for(const node of detailBlocks(panel))node.animate([{opacity:0},{opacity:1}],{duration:DETAIL_FADE_MS,easing:'ease-out'});
 if(!ghosts.length)return;
 const layer=document.createElement('div');layer.className='detail-ghosts';layer.inert=true;layer.setAttribute('aria-hidden','true');
 Object.assign(layer.style,{position:'absolute',left:'0',top:'0',width:'100%',height:panel.scrollHeight+'px',overflow:'hidden',pointerEvents:'none'});
 layer.append(...ghosts);panel.append(layer);
 layer.animate([{opacity:1},{opacity:0}],{duration:DETAIL_FADE_MS,easing:'ease-out'}).finished.then(()=>layer.remove(),()=>layer.remove());
}
function updateDetail(html,fade=false){
 const panel=$('#detail'),ghosts=fade?detailGhosts(panel):[];
 const template=document.createElement('template');template.innerHTML=html;
 function sync(parent,source){
  const old=[...parent.childNodes],used=new Set();let cursor=parent.firstChild;
  for(const next of [...source.childNodes]){
   const key=node=>node.nodeType===1?node.tagName+':'+node.id+':'+node.className:node.nodeType;
   const node=old.find(node=>!used.has(node)&&key(node)===key(next));
   if(node){
    used.add(node);
    if(node.nodeType===1){
    // A data-sync-keep node (the 3D disc stage) belongs to its own component: leave it as it is.
    if(node.hasAttribute('data-sync-keep')){if(node!==cursor)parent.insertBefore(node,cursor);cursor=node.nextSibling;continue;}
    for(const attr of [...node.attributes])if(!next.hasAttribute(attr.name))node.removeAttribute(attr.name);
     for(const attr of next.attributes)if(node.getAttribute(attr.name)!==attr.value)node.setAttribute(attr.name,attr.value);
     sync(node,next);
    }else if(node.nodeValue!==next.nodeValue)node.nodeValue=next.nodeValue;
    if(node!==cursor)parent.insertBefore(node,cursor);cursor=node.nextSibling;
   }else{parent.insertBefore(next,cursor);}
  }
  for(const node of old)if(!used.has(node))node.remove();
 }
 sync($('#detail'),template.content);
 if(fade)fadeDetail(panel,ghosts);
 reanchorDropdown();
}
function addDestinationControl(d,classes,id='') {return `<button ${id?'id="'+id+'"':''} class="${classes}" type="button" data-add-menu="${esc(d.id)}" aria-label="Add ${esc(d.catalogName||d.name)} to Bag or Lost" aria-haspopup="menu" aria-controls="addDestinationMenu" aria-expanded="false">${classes==='directory-add'?'<svg class="directory-add-icon" viewBox="0 0 16 16" aria-hidden="true" focusable="false"><path d="M8 3v10M3 8h10"/></svg><span class="directory-add-label">Add</span>':'＋ Add to'} ${DropdownIndicator.indicator(classes==='directory-add'?'sm':'md')}</button>`;}
// Flight numbers as four cells: wide screens set them in columns, phones read the same " / " text inline.
function flightCells(d){return d.speed==null?'Not yet rated':[d.speed,d.glide,d.turn,d.fade].map(v=>`<span>${v}</span>`).join('<span class="nums-sep"> / </span>');}
// Thumbtrack: one line with a small top-view glyph drawn to the feature's geometry, never from a photo. Lit
// from above: raised forms catch light on their upper edge and shade below; recessed forms the reverse.
const THUMBTRACKS={raised:'Raised track',puddle:'Puddle top',groove:'Groove top',thumbtack:'Thumbtack'};
function thumbtrackGlyph(kind){
 const arc=(r,a,b,cls,w)=>{const p=t=>[16+r*Math.cos(t*Math.PI/180),16+r*Math.sin(t*Math.PI/180)].map(v=>+v.toFixed(2)).join(' ');return`<path class="${cls}" d="M${p(a)}A${r} ${r} 0 0 1 ${p(b)}" stroke-width="${w}"/>`;};
 const ring=(r,cls,w)=>`<circle class="${cls}" cx="16" cy="16" r="${r}" stroke-width="${w}"/>`;
 const shape={
  raised:ring(8.75,'tt-raised',4.5)+arc(11,200,340,'tt-light',1.2)+arc(11,20,160,'tt-shade',1.2),
  puddle:`<circle class="tt-dish" cx="16" cy="16" r="11.25"/>`+arc(10.6,200,340,'tt-shade',1.3)+arc(10.6,20,160,'tt-light',1.3),
  groove:ring(6.5,'tt-sunk',1.8)+arc(7.4,200,340,'tt-shade',.9)+arc(7.4,20,160,'tt-light',.9),
  thumbtack:arc(11.9,-74,-40,'tt-raised tt-cap',3)+arc(13.6,-74,-40,'tt-light tt-cap',.9)+arc(10.2,-74,-40,'tt-shade tt-cap',.8)
 }[kind];
 return`<svg class="thumbtrack-glyph" viewBox="0 0 32 32" aria-hidden="true" focusable="false"><circle class="tt-disc" cx="16" cy="16" r="15"/><circle class="tt-shoulder" cx="16" cy="16" r="11.5"/>${shape}</svg>`;
}
function thumbtrackLine(d){return THUMBTRACKS[d.thumbtrack]?`<p class="thumbtrack-note">${thumbtrackGlyph(d.thumbtrack)}<span>Thumbtrack</span><b>${THUMBTRACKS[d.thumbtrack]}</b></p>`:'';}
// The empty states offer a disc request only after a search; filters alone have Clear filters, or Show everything
// when only the Collection hides matches.
function canRequestDisc(){return !myMap&&!!$('#search').value.trim();}
function renderList(){const rows=filtered.slice(0,limit);$('#rows').innerHTML=rows.length?rows.map(d=>`<div class="directory-row"><button class="disc-row ${d===selected?'selected':''}" data-id="${esc(d.id)}"><span class="row-identity">${window.DiscThumbnails.markup(d,colors[typeOf(d)])}<span><strong>${esc(d.catalogName||d.name)}</strong><small>${esc(d.brand)}</small></span></span><span class="nums${d.speed==null?' is-unrated':''}">${flightCells(d)}</span><span class="score">${score(d)??'—'}</span></button>${addDestinationControl(d,'directory-add')}</div>`).join(''):`<p class="muted">No discs match these filters.</p>${collectionHides(false)?'<button type="button" class="pill-button" data-show-everything>Show everything</button>':''}${canRequestDisc()?'<button type="button" class="disc-request-link" data-disc-request>Don’t see a disc?</button>':''}`;$('#more').hidden=limit>=filtered.length;$('#more').textContent=`Show more · ${filtered.length-limit} remaining`;window.DiscThumbnails.observe($('#rows'),id=>discs.find(d=>d.id===id),{foil:true});reanchorDropdown();}
function renderCatalogNote(d){
 const badge=d.confidenceLabel?'<span class="confidence-badge">'+esc(d.confidenceLabel)+' confidence</span> ':'';
 return badge||d.catalogNote?'<p class="catalog-note">'+badge+esc(d.catalogNote)+'</p>':'';
}
let detailShown=null;   // the disc whose details the panel last showed; null once it closes
function detail(){const d=selected;if(!d)return;const panel=$('#detail'),swap=!!detailShown&&detailShown!==d.id&&!panel.hidden&&!panel.inert&&!window.AtlasMotion.busy(panel);detailShown=d.id;const rated=d.speed!=null,nearby=view!=='bag'&&mapClusters.find(g=>g.members.includes(d)&&g.members.length>1);updateDetail(`<div class="detail-actions"><span>DISC DETAILS</span><button id="expandDetail" aria-expanded="${$('#detail').classList.contains('is-expanded')}">${$('#detail').classList.contains('is-expanded')?'Collapse':'Full screen'}</button><button id="closeDetail" aria-label="Close disc details">&times;</button></div><div class="detail-top"><span class="badge">${d.approved===false?'CATALOG ENTRY':'PDGA APPROVED'}</span><span class="micro">${esc(d.date||'')}</span></div>${nearby?`<button id="nearbyDiscs" class="wide nearby-discs">Explore ${nearby.members.length-1} nearby discs</button>`:''}${window.Disc3D?.markup(d,photoMarkup(d,'detail-art'))||`<div class="disc-photo illustration-detail">${photoMarkup(d,'detail-art')}<span class="illustration-caption">Illustration · color and shape are representative</span></div>`}<button type="button" class="brand-name brand-link" id="detailBrand" title="Filter by ${esc(d.brand)}" aria-pressed="${selectedBrands.has(d.brand)}">${esc(d.brand)} <span aria-hidden="true">↗</span></button><h2>${esc(d.catalogName||d.name)}</h2>${window.BagApp?.detailExtras?.(d)||''}${addDestinationControl(d,'wide bag-add primary','addToBag')}${d.catalogName&&d.catalogName!==d.name?`<p class="approval-name">PDGA record: ${esc(d.name)}</p>`:''}${renderCatalogNote(d)}<p class="production-note">${productionLabel(d)}${d.production?.source?` · <a href="${esc(d.production.source)}" target="_blank" rel="noopener">Source ↗</a>`:''}</p><div class="numbers">${['speed','glide','turn','fade'].map(k=>`<div><strong>${d[k]??'—'}</strong><small>${k.toUpperCase()}</small></div>`).join('')}</div>${d.ratingBasis==='retailer_catalog'?'<p class="micro rating-note">Infinite Discs catalog ratings; may reflect player reviews rather than manufacturer flight numbers.</p>':''}${d.ratingBasis==='atlas_adjusted'?`<p class="micro rating-note">Atlas-adjusted from ${['speed','glide','turn','fade'].map(k=>d.manufacturerNumbers[k]).join(' / ')}. ${esc(d.flightNote)}</p>`:''}${thumbtrackLine(d)}${rated?`<div class="index-row"><span>${stability(d)}</span><b>${score(d)} <span class="muted">/ 100</span></b></div><div class="index-track"><i style="left:calc(${score(d)}% - 5px)"></i></div><div class="micro">Shared stability index · provisional</div><div class="flight-head"><span>FLIGHT SKETCH</span><span class="dd-select dd-select-sm"><select id="hand" aria-label="Throwing hand and style"><option ${hand==='RHBH'?'selected':''}>RHBH</option><option ${hand==='RHFH'?'selected':''}>RHFH</option><option ${hand==='LHBH'?'selected':''}>LHBH</option><option ${hand==='LHFH'?'selected':''}>LHFH</option></select>${DropdownIndicator.indicator('sm')}</span></div><div class="flight" id="flight"></div><div class="power"><label for="power">Relative throwing power</label><span id="powerValue">${power}%</span></div><input id="power" type="range" min="60" max="120" step="5" value="${power}"><p class="micro">Flat release · calm air · illustrative, not measured</p>`:'<p class="micro">Flight ratings have not been confidently matched for this approval record. Its stability and flight path are left unknown.</p>'}<button id="compare" class="wide primary">${comparison.includes(d)?'Remove from comparison':comparison.length>=3?'Comparison full · remove a disc':'＋ Compare this disc'}</button>${d.specs?`<details class="specs"><summary>${DropdownIndicator.indicator('lg')}PDGA dimensions</summary>${Object.entries(d.specs).map(([k,v])=>`<div><span>${k}</span><b>${esc(v)} ${k==='Max weight'?'g':'cm'}</b></div>`).join('')}<p class="micro">Certification ${esc(d.certification)}</p></details>`:''}${window.AtlasShopping.render(d)}<details class="disc-sources"><summary>${DropdownIndicator.indicator('lg')}Sources & provenance</summary>${d.url?`<a class="source" href="${esc(d.url)}" target="_blank" rel="noopener">View PDGA approval ↗</a>`:''}<p class="micro">Original representative disc illustration. Not a manufacturer image, stamp or exact mold rendering.</p>${rated?`<a class="source" href="${esc(d.flightSource||'https://discit-api.fly.dev/disc')}" target="_blank" rel="noopener">Flight data: ${esc(d.flightSourceLabel||'DiscIt / Marshall Street')} ↗</a>`:''}</details>`,swap);window.Disc3D?.sync($('#detail'),d,viewerAppearance(d,{poster:photoMarkup(d,'detail-art'),hand}));if($('#nearbyDiscs'))$('#nearbyDiscs').onclick=()=>openCluster(nearby,$('#nearbyDiscs'),true);$('#closeDetail').onclick=()=>closeDetail();$('#expandDetail').onclick=()=>{window.AtlasMotion.expand($('#detail'),()=>{const expanded=$('#detail').classList.toggle('is-expanded');$('#expandDetail').setAttribute('aria-expanded',String(expanded));$('#expandDetail').textContent=expanded?'Collapse':'Full screen';});};$('#detailBrand').onclick=()=>toggleBrand(d.brand);const photo=$('#detail img');if(photo)photo.onerror=()=>{photo.parentElement.innerHTML='<div class="photo-missing">Photo unavailable</div>';};if(rated){flight();$('#hand').onchange=e=>{hand=e.target.value;window.Disc3D?.setHand(hand);flight();renderCompare()};$('#power').oninput=e=>{power=+e.target.value;$('#powerValue').textContent=power+'%';flight();renderCompare()};}$('#compare').onclick=()=>{if(comparison.includes(d))comparison=comparison.filter(x=>x!==d);else if(comparison.length<3)comparison.push(d);detail();renderCompare();};}
function path(d){const sign=hand==='RHFH'||hand==='LHBH'?-1:1,t=-d.turn*(power/100)*12,f=(d.fade+(100-power)/25)*12,end=125+sign*(t*.55-f);return`M125 155 C125 125 ${125+sign*t} 65 ${125+sign*t*.65} 49 S${end+sign*15} 27 ${end} 19`;}
function flight(){if(!$('#flight'))return;const d=selected,p=path(d);$('#flight').innerHTML=`<svg viewBox="0 0 250 175" role="img" aria-label="Illustrative ${hand} flight path for ${esc(d.catalogName||d.name)}"><path d="M125 155V12 M25 50H225 M25 100H225 M25 150H225" stroke="${themePalette.grid}" fill="none" stroke-dasharray="3 5"/><path class="route" id="flightRoute" d="${p}" fill="none" stroke="${discColor(d)}" stroke-width="3" stroke-linecap="round"/><circle cx="125" cy="155" r="4" fill="${themePalette.text}"/><text x="15" y="166" fill="${themePalette.muted}" font-size="12">RELEASE</text><text x="180" y="166" fill="${themePalette.muted}" font-size="12">${hand}</text>${matchMedia('(prefers-reduced-motion: reduce)').matches?'':`<circle r="4" fill="${themePalette.text}" class="moving"><animateMotion dur="3s" repeatCount="indefinite" path="${p}"/></circle>`}</svg>`;}
// The compare tray keys its cards by disc id: an add inserts one card, a remove lets one go and the rest
// glide into the gap (FLIP, transform only), and a card whose content did not change is never rebuilt. The
// tray itself enters and leaves with the shared menu motion (cosmic.css); an emptied tray exits holding the
// cards it had. Under reduced motion cards fade instead of scaling and gliding.
const compareCards=new Map();
function compareCardMarkup(d){return `<button data-remove="${esc(d.id)}" aria-label="Remove ${esc(d.catalogName||d.name)}">×</button>${photoMarkup(d)}<strong>${esc(d.catalogName||d.name)}</strong><small>${esc(d.brand)}</small><p>${d.speed==null?'Not yet rated':[d.speed,d.glide,d.turn,d.fade].join(' / ')}</p><b>${score(d)??'—'}</b> <small>stability index</small>`;}
function compareSketchMarkup(d){return d.speed==null?'':`<svg viewBox="0 0 250 175" height="100" style="width:100%" aria-label="Flight sketch"><path d="${path(d)}" stroke="${discColor(d)}" stroke-width="3" fill="none"/></svg>`;}
function renderCompare(){
 scheduleMapDraw();
 const bar=$('#compareBar'),calm=matchMedia('(prefers-reduced-motion: reduce)').matches;
 if(!comparison.length){if(!bar.hidden)bar.hidden=true;return;}
 let items=bar.querySelector('.compare-items');
 const entering=bar.hidden&&!bar.getAnimations().length;
 if(!items||entering){bar.innerHTML='<div class="eyebrow"></div><div class="compare-items"></div>';items=bar.querySelector('.compare-items');compareCards.clear();}
 bar.querySelector('.eyebrow').textContent=`COMPARE · ${comparison.length} / 3`;
 const live=()=>[...items.children].filter(card=>!card.classList.contains('is-leaving'));
 const before=new Map(live().map(card=>[card.dataset.compareId,card.getBoundingClientRect()]));
 // Cards no longer compared leave in place (out of the flow) while the rest reflow.
 const ids=new Set(comparison.map(d=>d.id));
 for(const card of live())if(!ids.has(card.dataset.compareId)){
  compareCards.delete(card.dataset.compareId);
  if(bar.hidden){card.remove();continue;}
  const box=items.getBoundingClientRect(),r=card.getBoundingClientRect();
  card.classList.add('is-leaving');card.inert=true;card.setAttribute('aria-hidden','true');
  Object.assign(card.style,{position:'absolute',left:r.left-box.left-items.clientLeft+'px',top:r.top-box.top-items.clientTop+'px',width:r.width+'px',height:r.height+'px',margin:'0'});
  card.animate(calm?[{opacity:1},{opacity:0}]:[{opacity:1,transform:'none'},{opacity:0,transform:'scale(.96)'}],{duration:150,easing:'cubic-bezier(.4,0,1,1)',fill:'forwards'}).finished.then(()=>card.remove(),()=>{});
 }
 const fresh=[];
 for(const d of comparison){
  const base=compareCardMarkup(d),sketch=compareSketchMarkup(d);let entry=compareCards.get(d.id);
  if(!entry){
   const card=document.createElement('div');card.className='compare-item';card.dataset.compareId=d.id;
   card.innerHTML=base+sketch+addDestinationControl(d,'compare-bag-add');
   entry={card,base,sketch};compareCards.set(d.id,entry);fresh.push(card);
  }else{
   const {card}=entry;
   if(entry.base!==base){card.innerHTML=base+sketch+addDestinationControl(d,'compare-bag-add');entry.base=base;entry.sketch=sketch;}
   else if(entry.sketch!==sketch){
    const old=card.querySelector(':scope>svg'),next=document.createElement('template');next.innerHTML=sketch;
    if(old&&next.content.firstChild)old.replaceWith(next.content.firstChild);else if(old)old.remove();else if(next.content.firstChild)card.querySelector('.compare-bag-add').before(next.content.firstChild);
    entry.sketch=sketch;
   }
  }
 }
 // DOM order follows the comparison; ghosts stay wherever they are.
 let cursor=live()[0];
 for(const d of comparison){
  const {card}=compareCards.get(d.id);
  if(card===cursor){const next=live();cursor=next[next.indexOf(card)+1];}
  else items.insertBefore(card,cursor||null);
 }
 bar.hidden=false;reanchorDropdown();
 if(entering)return;
 // Reduced motion: cards fade in and out, nothing travels or scales (no FLIP).
 for(const card of fresh)card.animate(calm?[{opacity:0},{opacity:1}]:[{opacity:0,transform:'scale(.96)'},{opacity:1,transform:'none'}],{duration:calm?150:220,easing:'cubic-bezier(.16,1,.3,1)'});
 if(calm)return;
 for(const card of live()){
  const first=before.get(card.dataset.compareId);if(!first)continue;
  const last=card.getBoundingClientRect(),dx=first.left-last.left,dy=first.top-last.top;
  if(Math.abs(dx)<.5&&Math.abs(dy)<.5)continue;
  card.animate([{transform:`translate(${dx}px,${dy}px)`},{transform:'none'}],{duration:220,easing:'cubic-bezier(.16,1,.3,1)'});
 }
}
$('#search').oninput=filter;$('#speed').oninput=filter;$('#stability').onchange=filter;$('#sort').onchange=()=>{filter();setView('list')};$('#types').onclick=e=>{const b=e.target.closest('button');if(b)toggleType(b.dataset.type)};$('#typeChips').onclick=e=>{const b=e.target.closest('button[data-type]');if(b)toggleType(b.dataset.type)};$('#reset').onclick=reset;$('#emptyReset').onclick=()=>{if(filtered.some(d=>d.speed!=null)){$('#zoomReset').click();}else if(collectionHides(true))showEverything();else reset();};$('#mapTab').onclick=()=>setView('map');$('#listTab').onclick=()=>setView('list');$('#unratedBtn').onclick=()=>{$('#method').close();$('#stability').value='unknown';filter();setView('list')};$('#rows').onclick=e=>{if(e.target.closest('[data-show-everything]')){showEverything();return;}const b=e.target.closest('[data-id]');if(b)select(discs.find(d=>d.id===b.dataset.id));};$('#more').onclick=()=>{limit+=80;renderList()};$('#zoomIn').onclick=()=>animateZoom(1.3);$('#zoomOut').onclick=()=>animateZoom(1/1.3);$('#zoomReset').onclick=()=>tweenCamera({zoom:1,x:0,y:0});$('#compareBar').onclick=e=>{const b=e.target.closest('[data-remove]');if(b){comparison=comparison.filter(d=>d.id!==b.dataset.remove);renderCompare();detail();}};['#sourcesBtn','#coverageBtn'].forEach(s=>$(s).onclick=()=>$('#method').showModal());$('#closeMethod').onclick=()=>$('#method').close();$('#method').onclick=e=>{if(e.target===$('#method')){const r=e.target.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)e.target.close();}};initAtlasMap();new ResizeObserver(()=>{measureMap();draw();}).observe($('#map'));setView(view);load();

function recentCutoff(){const date=new Date((meta.statusAsOf||'2026-09-23')+'T00:00:00Z');date.setUTCMonth(date.getUTCMonth()-24);return date;}
function isCurrentOrRecent(d){const p=d.production||{};if(p.status==='active'||p.status==='catalog_listed')return true;if(p.status!=='retired'||!p.retirementAnnouncedAt)return false;const date=new Date(p.retirementAnnouncedAt+'T00:00:00Z'),asOf=new Date((meta.statusAsOf||'2026-09-23')+'T00:00:00Z');return date>=recentCutoff()&&date<=asOf;}
function searchText(d){return `${d.name} ${d.brand} ${d.catalogName||''} ${(d.aliases||[]).join(' ')} ${d.catalogName==='Cigarra'?'Cigara':''}`.normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase();}
// Every filter but the Collection: search, brands, types, speed, stability.
function filterTest(){const q=$('#search').value.normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim(),s=Number($('#speed').value),st=$('#stability').value;return d=>(!q||searchText(d).includes(q))&&(!selectedBrands.size||selectedBrands.has(d.brand))&&(!selectedTypes.size||selectedTypes.has(typeOf(d)))&&(!s||d.speed===s)&&(!st||(st==='unknown'?d.speed==null:d.speed!=null&&(st==='under'?score(d)<40:st==='over'?score(d)>60:score(d)>=40&&score(d)<=60)));}
// True when Current + recent alone hides discs these filters would show; the empty states then offer Show everything.
function collectionHides(rated){if(myMap||$('#collection').value==='all')return false;const passes=filterTest();return discs.some(d=>(!rated||d.speed!=null)&&passes(d)&&!isCurrentOrRecent(d));}
function showEverything(){$('#collection').value='all';zoom=1;pan={x:0,y:0};filter();}
// A brand with no current or recent disc (Wham-O's relaunch molds, Alfa Discs: production unknown) would pick
// to an empty atlas, so picking it widens the Collection to Show everything.
function widenForBrands(){if($('#collection').value==='all'||!selectedBrands.size)return;const picked=discs.filter(d=>selectedBrands.has(d.brand));if(picked.length&&!picked.some(isCurrentOrRecent))$('#collection').value='all';}
function inCollection(d){return $('#collection').value==='all'||isCurrentOrRecent(d);}
function productionLabel(d){const p=d.production||{};if(p.status==='active')return 'Active · manufacturer confirmed';if(p.status==='catalog_listed')return 'Catalog-listed · production unverified';if(p.status==='retired')return 'Retirement announced '+esc(p.retirementAnnouncedAt)+(isCurrentOrRecent(d)?' · within 2 years':'');if(p.status==='retired_date_unknown')return 'Out of production · retirement date unknown';return 'Production status unknown';}
function updateCollectionNote(){const current=discs.filter(isCurrentOrRecent).length;$('#coverage').innerHTML=`<strong>${current.toLocaleString()} current + recent</strong><br>${discs.length.toLocaleString()} total approval records<br>Original labeled disc illustrations`;const all=$('#collection').value==='all';$('#collectionNote').textContent=all?'All approval records, including historical molds and unverified production status.':'Catalog-listed + retirements since Sep 23, 2024. Production status is not fully verified.';}
function toggleBrand(brand){if(selectedBrands.has(brand))selectedBrands.delete(brand);else{selectedBrands.add(brand);widenForBrands();}filter();renderCompare();if(selected)detail();}
// One brand list, drawn in the Filters drawer and in the Manufacturer chip's panel: picks first, then by count.
function brandList(search){const query=search.toLowerCase().trim(),counts=new Map();for(const d of discs)if(inCollection(d))counts.set(d.brand,(counts.get(d.brand)||0)+1);const shown=manufacturers.filter(b=>!query||b.toLowerCase().includes(query)).sort((a,b)=>Number(selectedBrands.has(b))-Number(selectedBrands.has(a))||(counts.get(b)||0)-(counts.get(a)||0)||a.localeCompare(b));return shown.length?shown.map(b=>`<label class="brand-option"><input type="checkbox" value="${esc(b)}" ${selectedBrands.has(b)?'checked':''}><span>${esc(b)}</span><small>${counts.get(b)||0}</small></label>`).join(''):'<p class="micro">No manufacturers found.</p>';}
function renderBrands(){renderBrandChip();if(!manufacturers.length)return;$('#brandOptions').innerHTML=brandList($('#brandSearch').value);$('#brandSummary').textContent=selectedBrands.size?`${selectedBrands.size} selected`:'All manufacturers';$('#clearBrands').disabled=!selectedBrands.size;}
function renderBrandChip(){const chip=$('#brandChip'),n=selectedBrands.size;chip.querySelector('.dd-label').textContent=n===1?[...selectedBrands][0]:n?`${n} manufacturers`:'Manufacturer';chip.dataset.active=String(n>0);if(!$('#brandPanel').hidden)$('#brandChipOptions').innerHTML=brandList($('#brandChipSearch').value);}
function brandColor(brand){const i=Math.max(0,[...selectedBrands].indexOf(brand));return brandPalette[i%brandPalette.length];}
// The detail viewer's look. The player's own disc (in their bag's colors here, or opened from My Bag) wears their stamp
// appearance, in its own copy's choice; every other disc with a stock stamp wears the Appearance setting, as its marker
// does (atlas-map.js catalogStampStyle, docs/catalog-stamp-foil.md). A disc with no stamp asset passes none, so its
// generated viewer stamp stays as it was.
// On the personalized atlas the player's own marker may wear its copy's photo stamp (atlas-map.js photoDisc); the viewer
// then wears that same stamp, in that copy's stamp choice: personal stamp > stock stamp > generic stamp. My Bag and My
// Map already pass the copy itself (detailAppearance) and are left as they are.
function viewerAppearance(d,extra={}){
 const own=window.BagApp?.detailAppearance?.(d)||{},mine=!!myColor(d),personal=mine||Object.keys(own).length>0;
 const stamp=mine&&!Object.keys(own).length?window.BagApp?.mapPhotoStamp?.(d.id)||null:null;
 const look=stamp?{photoURL:stamp.photoURL,stampChoice:stamp.stampChoice,personalStamp:true}:{};
 // A FuZed copy's construction (disc3d/fuzed.mjs) rides with its owner's colour, as on My Bag.
 const fuzed=mine&&!Object.keys(own).length?window.BagApp?.mapFuzed?.().get(d.id)||null:null;
 return {color:discColor(d),...fuzed&&{fuzed},...own,...look,...extra,stampStyle:personal?window.DisplayPalette?.stampStyleFor?.((stamp||own).stampChoice)||null:catalogStampStyle(d)};
}
function discColor(d){return myColor(d)||(selectedBrands.size>1?(selectedBrands.has(d.brand)?brandColor(d.brand):colors.unknown):colors[typeOf(d)]);}
function renderContextTitle(){
 const brands=[...selectedBrands],active=brands.length>0,brand=active?brands.join(' + '):'Disc Atlas';
 const subtitle=active?[...selectedTypes].map(t=>$('#types button[data-type="'+t+'"]').firstChild.textContent.trim()).join(' + '):'';
 const identity=$('.header-identity'),key=JSON.stringify([brands,subtitle]);
 if(identity.dataset.context===key)return;
 const previous=identity.dataset.context;identity.dataset.context=key;
 const home=identity.querySelector('.logo'),button=$('#contextTitle'),hadFocus=identity.contains(document.activeElement);
 const outgoing=active?home:button,outgoingBox=!outgoing.hidden&&outgoing.getBoundingClientRect(),identityBox=identity.getBoundingClientRect();
 const ghost=previous&&outgoingBox?outgoing.cloneNode(true):null;   // the element leaving is kept as an inert copy to fade out under the new one
 home.hidden=active;button.hidden=!active;
 $('#contextBrand').textContent=brand;$('#contextType').textContent=subtitle;$('#contextType').hidden=!subtitle;
 button.setAttribute('aria-label',`${brand}${subtitle?', '+subtitle:''}. Clear manufacturer and type filters`);
 button.title=`${brand}${subtitle?' / '+subtitle:''}. Clear manufacturer and type filters`;
 if(hadFocus)(active?button:home).focus({preventScroll:true});
 const target=active?button:home;
 identity.querySelectorAll('.identity-ghost').forEach(node=>node.remove());
 identity.getAnimations({subtree:true}).forEach(animation=>animation.cancel());
 // The swap used to hide the old title in one frame while the new one rose in over 180 ms: a pop. Now a 120 ms,
 // opacity-only cross-fade (it stays under reduced motion: a fade is not movement).
 if(previous){
  target.animate([{opacity:0},{opacity:1}],{duration:120,easing:'ease-out'});
  if(ghost){
   ghost.classList.add('identity-ghost');ghost.hidden=false;ghost.inert=true;ghost.setAttribute('aria-hidden','true');ghost.removeAttribute('id');ghost.querySelectorAll('[id]').forEach(node=>node.removeAttribute('id'));
   Object.assign(ghost.style,{position:'absolute',left:outgoingBox.left-identityBox.left+'px',top:outgoingBox.top-identityBox.top+'px',width:outgoingBox.width+'px',height:outgoingBox.height+'px',margin:'0',pointerEvents:'none'});
   identity.append(ghost);ghost.animate([{opacity:1},{opacity:0}],{duration:120,easing:'ease-out'}).finished.then(()=>ghost.remove(),()=>ghost.remove());
  }
 }
}
$('#contextTitle').onclick=()=>{
 selectedBrands.clear();selectedTypes.clear();
 filter();renderCompare();if(selected)detail();
};
function renderLegend(){const names=[...selectedBrands];$('#legend').innerHTML=names.length>1?`<span class="legend-label">MANUFACTURERS</span>`+names.slice(0,7).map(b=>`<span><i class="dot" style="background:${brandColor(b)}"></i>${esc(b)}</span>`).join('')+(names.length>7?`<span>+${names.length-7} more</span>`:''):'<span><i class="dot putter"></i>Putter</span><span><i class="dot mid"></i>Mid</span><span><i class="dot fairway"></i>Fairway</span><span><i class="dot distance"></i>Distance</span>';if(activeLens()!=='default')$('#legend').insertAdjacentHTML('beforeend','<span class="legend-mine"><i class="dot mine"></i>Your bag</span>');}
function renderLens(){
 const group=$('#atlasLens'),shown=bagColors().size?activeLens():atlasLens,wasHidden=group.hidden;group.hidden=view!=='map'||!bagColors().size;
 // The dropdown is map chrome in the top-right corner: when it comes or goes the layout re-measures what to keep clear.
 if(wasHidden!==group.hidden&&typeof measureMap==='function')measureMap();
 if(group.hidden&&!$('#lensMenu').hidden)closeDropdown(false);
 $('#lensButton .dd-label').textContent=lensNames[shown];
 for(const item of $('#lensMenu').querySelectorAll('[data-lens]'))item.setAttribute('aria-checked',String(item.dataset.lens===shown));
 for(const item of document.querySelectorAll('[data-map-choice]'))item.setAttribute('aria-checked',String(item.dataset.mapChoice===defaultMap));
}
function setLens(value){
 if(value===atlasLens)return;const only=value==='only'||atlasLens==='only';atlasLens=value;
 // Showing only (or no longer only) the player's discs reframes the whole map.
 if(only){zoom=1;pan={x:0,y:0};}renderLens();filter();
}
// The map dropdown: a menu of the three maps. ArrowDown/Up open it on the current map.
function openLensMenu(){showDropdown($('#lensMenu'),$('#lensButton'));$('#lensMenu [aria-checked="true"]').focus({preventScroll:true});}
$('#lensButton').onclick=()=>openDropdown?.button===$('#lensButton')?closeDropdown(false):openLensMenu();
$('#lensButton').addEventListener('keydown',e=>{if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();openLensMenu();}});
$('#lensMenu').addEventListener('click',e=>{const item=e.target.closest('[data-lens]');if(item){closeDropdown();setLens(item.dataset.lens);}});
$('#lensMenu').addEventListener('keydown',e=>{
 const items=[...$('#lensMenu').querySelectorAll('[data-lens]')],i=items.indexOf(document.activeElement);
 const next={ArrowDown:i+1,ArrowUp:i-1,Home:0,End:items.length-1}[e.key];
 if(next!==undefined){e.preventDefault();items[(next+items.length)%items.length].focus();}else if(e.key==='Tab')closeDropdown(false);
});
// Site menu, Default map: saved for every visit, and shown now.
for(const item of document.querySelectorAll('[data-map-choice]'))item.addEventListener('click',()=>{
 defaultMap=item.dataset.mapChoice;try{localStorage.setItem('atlas-default-map',defaultMap);}catch{}
 setLens(defaultMap);renderLens();
});
// The bag loads after the catalog and changes as the player edits it.
window.addEventListener('atlas-bag-change',()=>{renderLens();if(discs.length)filter({preserveIntro:true});});
$('#collection').onchange=()=>{zoom=1;pan={x:0,y:0};filter();};
$('#brandSearch').oninput=renderBrands;
$('#brandOptions').onchange=e=>{if(e.target.matches('input[type="checkbox"]')){const brand=e.target.value;toggleBrand(brand);const replacement=[...document.querySelectorAll('#brandOptions input')].find(x=>x.value===brand);replacement?.focus({preventScroll:true});}};
$('#clearBrands').onclick=()=>{selectedBrands.clear();filter();renderCompare();if(selected)detail();};
// Toolbar dropdowns: one open at a time, fixed under their button so a scrolling chip row never clips
// them. Escape or a click elsewhere closes; Escape hands focus back to the button.
// A panel is either a [hidden] element (toolbar menus) or a manual popover (the Add menu); `place` swaps in
// that menu's own positioning. Everything that dismisses a dropdown lives here.
function showDropdown(panel,button,place){
 closeDropdown(false);if(panel.popover)panel.showPopover();else panel.hidden=false;button.setAttribute('aria-expanded','true');openDropdown={panel,button,place};placeDropdown();
}
// Is the trigger still on screen: inside the viewport and inside every scroller or clip that holds it? A row scrolled
// out of the directory's list is clipped, not off screen, so the viewport alone would leave its menu floating over
// whatever is there. A sliver of 12 px counts as gone.
function triggerVisible(button){
 const r=button.getBoundingClientRect(),view=document.documentElement;
 let left=0,top=0,right=view.clientWidth,bottom=view.clientHeight;
 for(let node=button.parentElement;node&&node!==document.body&&node!==view;node=node.parentElement){
  const style=getComputedStyle(node);
  if(/auto|scroll|hidden|clip/.test(style.overflowX+style.overflowY)){const b=node.getBoundingClientRect();left=Math.max(left,b.left);top=Math.max(top,b.top);right=Math.min(right,b.right);bottom=Math.min(bottom,b.bottom);}
 }
 return Math.min(r.right,right)-Math.max(r.left,left)>=Math.min(12,r.width)&&Math.min(r.bottom,bottom)-Math.max(r.top,top)>=Math.min(12,r.height);
}
function placeDropdown(){
 if(!openDropdown)return;const {panel,button,place}=openDropdown;
 if(!button.isConnected||!triggerVisible(button)){closeDropdown(false);return;}
 if(place){place(panel,button);return;}
 const r=button.getBoundingClientRect();
 const x=panel.dataset.align==='end'?r.right-panel.offsetWidth:r.left;
 panel.style.left=Math.max(8,Math.min(x,innerWidth-panel.offsetWidth-8))+'px';panel.style.top=(r.bottom+6)+'px';
 panel.style.maxHeight=Math.min(420,Math.max(160,innerHeight-r.bottom-18))+'px';
 panel.style.setProperty('--menu-origin',panel.dataset.align==='end'?'top right':'top left');
}
// A re-render can replace the trigger of an open Add menu (the directory rows, a compare card, the detail's
// Add to). The menu follows its disc to the new button instead of closing under the player's hands; if that
// disc is gone from the list the menu closes.
function reanchorDropdown(){
 if(!openDropdown)return;const {button}=openDropdown,id=button.dataset.addMenu;if(!id)return;
 if(!button.isConnected){
  const kind=['directory-add','compare-bag-add','bag-add'].find(name=>button.classList.contains(name));
  const next=kind&&[...document.querySelectorAll('.'+kind+'[data-add-menu]')].find(node=>node.dataset.addMenu===id);
  if(!next){closeDropdown(false);return;}
  openDropdown.button=next;
 }
 openDropdown.button.setAttribute('aria-expanded','true');placeDropdown();
}
function closeDropdown(focus=true){
 if(!openDropdown)return;const {panel,button}=openDropdown;openDropdown=null;
 if(panel.popover){if(panel.matches(':popover-open'))panel.hidePopover();}else panel.hidden=true;
 button.setAttribute('aria-expanded','false');if(focus&&button.isConnected)button.focus({preventScroll:true});
}
window.AtlasDropdown={show:showDropdown,close:closeDropdown,current:()=>openDropdown};
document.addEventListener('pointerdown',e=>{if(openDropdown&&!openDropdown.panel.contains(e.target)&&!openDropdown.button.contains(e.target))closeDropdown(false);});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&openDropdown){e.preventDefault();e.stopPropagation();closeDropdown();}},true);
// Phone keyboards resize the viewport and pages scroll under an open panel: keep it under its button.
addEventListener('resize',placeDropdown);
document.addEventListener('scroll',placeDropdown,{passive:true,capture:true});
$('#brandChip').onclick=()=>{
 if(openDropdown?.button===$('#brandChip'))return closeDropdown(false);
 $('#brandChipSearch').value='';showDropdown($('#brandPanel'),$('#brandChip'));renderBrandChip();$('#brandChipSearch').focus({preventScroll:true});
};
$('#brandChipSearch').oninput=renderBrandChip;
$('#brandChipOptions').onchange=e=>{if(e.target.matches('input[type="checkbox"]')){const brand=e.target.value;toggleBrand(brand);[...document.querySelectorAll('#brandChipOptions input')].find(x=>x.value===brand)?.focus({preventScroll:true});}};
$('#brandChipClear').onclick=()=>{selectedBrands.clear();filter();renderCompare();if(selected)detail();};

function renderSearchCoverage(q){const node=$('#searchCoverage');if(!node)return;const matches=q?discs.filter(d=>searchText(d).includes(q)):[],hidden=matches.filter(d=>!filtered.includes(d));node.hidden=!q;node.innerHTML=!q?'':hidden.length?`${hidden.length} matching approval record${hidden.length===1?' is':'s are'} outside these filters. <button id="searchAllRecords" class="pill-button">Search all approvals</button>`:matches.length?`${matches.length} matching approval record${matches.length===1?'':'s'}.`:'No matching approval in this registry snapshot. Try another spelling or manufacturer.';$('#searchAllRecords')?.addEventListener('click',()=>{if(window.BagApp?.isMapActive())$('#listTab').click();$('#collection').value='all';selectedBrands.clear();selectedTypes.clear();$('#speed').value=0;$('#stability').value='';$('#search').value=q;filter();setView('list');});}

$('#filtersToggle').onclick=()=>{const open=$('#filtersToggle').getAttribute('aria-expanded')!=='true';$('#filtersToggle').setAttribute('aria-expanded',String(open));if(open){window.AtlasMotion.reveal($('#filters'),'left');$('#closeFilters').focus();}else{window.AtlasMotion.dismiss($('#filters'));$('#filtersToggle').focus();}};
$('#closeFilters').onclick=()=>{window.AtlasMotion.dismiss($('#filters'));$('#filtersToggle').setAttribute('aria-expanded','false');$('#filtersToggle').focus();};
document.addEventListener('keydown',e=>{if(e.key!=='Escape'||document.querySelector('dialog[open]')||activeCluster)return;if(!$('#detail').hidden)closeDetail();else if(!$('#filters').hidden)$('#closeFilters').click();});

// Native buttons toggle each active numeric/date sort with mouse, Enter or Space.
$('#sortBar').onclick=e=>{
 const button=e.target.closest('[data-sort]');if(!button)return;
 const next=button.dataset.sort;
 speedAscending=next==='speed'&&$('#sort').value==='speed'?!speedAscending:false;
 stabilityAscending=next==='stability'&&$('#sort').value==='stability'?!stabilityAscending:false;
 newestAscending=next==='new'&&$('#sort').value==='new'?!newestAscending:false;
 $('#sort').value=next;
 for(const option of $('#sortBar').querySelectorAll('[data-sort]')){
  option.setAttribute('aria-pressed',String(option.dataset.sort===next));
  const config={speed:['Speed',speedAscending,'fastest first','slowest first'],stability:['Stability',stabilityAscending,'most overstable first','most understable first'],new:['Newest',newestAscending,'newest first','oldest first']}[option.dataset.sort];
  if(config){
   const [label,ascending,descendingText,ascendingText]=config,current=ascending?ascendingText:descendingText,other=ascending?descendingText:ascendingText;
   const displayLabel=option.dataset.sort==='new'&&ascending?'Oldest':label;
   option.querySelector('.dd-label').textContent=displayLabel;option.dataset.direction=ascending?'ascending':'descending';
   option.title=current[0].toUpperCase()+current.slice(1)+'. Click for '+other+'.';
   option.setAttribute('aria-label',displayLabel+': '+current);
  }
 }
 $('#sort').dispatchEvent(new Event('change'));
};
