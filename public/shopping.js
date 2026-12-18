(() => {
 const stores=[
  {id:'infinite',name:'Infinite Discs'},
  {id:'dgc',name:'Disc Golf Center',browse:'https://www.discgolfcenter.com/disc_golf_search.php'},
  {id:'paxi',name:'Paxi Disc Golf',search:'https://paxidiscgolf.com/search',param:'q',extra:{type:'product'}},
  {id:'otb',name:'OTB Discs',search:'https://otbdiscs.com/',param:'s',extra:{post_type:'product'}},
  {id:'marshall',name:'Marshall Street',search:'https://www.marshallstreetdiscgolf.com/',param:'s',extra:{post_type:'product'}},
  {id:'deals',name:'Disc Golf Deals USA',search:'https://discgolfdealsusa.com/search',param:'q'},
  {id:'g3t',name:'Gotta Go Gotta Throw',search:'https://gottagogottathrow.com/search',param:'q'},
  {id:'reaper',name:'Reaper Discs',search:'https://reaperdiscs.com/search',param:'q',extra:{type:'product'}},
  {id:'foundation',name:'Foundation',search:'https://foundationdiscs.com/search',param:'q'},
  {id:'discstore',name:'Disc Store',search:'https://www.discstore.com/search',param:'q'},
  {id:'1010',name:'1010 Discs',search:'https://1010discs.com/catalogsearch/result/',param:'q'},
  {id:'armory',name:'Armory Disc Golf',search:'https://armorydiscgolf.com/search',param:'q'}
 ];
 // Preferred retailer: one store id in localStorage, on this device only. Nothing stored, or an id this list no
 // longer has, means the default order.
 const PREFERRED_KEY='disc-atlas-preferred-retailer';
 const known=id=>stores.some(s=>s.id===id);
 function preferred(){try{const id=window.localStorage.getItem(PREFERRED_KEY);return known(id)?id:'';}catch{return '';}}
 function setPreferred(id){try{if(known(id))window.localStorage.setItem(PREFERRED_KEY,id);else window.localStorage.removeItem(PREFERRED_KEY);}catch{}}
 const escape=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 // Retailer search matches the mold. A trailing generation year is not part of that query:
 // "M5 (2014)" searches as "M5". Other parentheses stay, including a year nested inside them.
 function searchName(name){
  const text=String(name??'');
  const match=text.match(/^(.*) \(((?:19|20)\d{2})\)$/);
  if(!match)return text;
  const base=match[1];
  if(!base.trim())return text;
  let depth=0;
  for(const c of base){
   if(c==='(')depth++;
   else if(c===')'&&--depth<0)return text;
  }
  return depth?text:base;
 }
 function tracking(store,url){
  const c=window.AtlasAffiliateConfig?.[store.id];let target=url,affiliate=false;
  if(c?.approved){
   const issued=c.links?.[url];
   if(issued){try{if(new URL(issued).protocol==='https:'){target=issued;affiliate=true;}}catch{}}
   else if(Object.keys(c.queryParams||{}).length){const u=new URL(url);for(const [k,v]of Object.entries(c.queryParams))u.searchParams.set(k,v);target=u.href;affiliate=true;}
  }
  return {url:target,affiliate,code:c?.approved?c.discountCode:''};
 }
 function offers(d){
  const exact=window.AtlasRetailerProducts?.[d.id]||{};
  return stores.flatMap(s=>{
   let url=exact[s.id],matched=!!url;
   if(!url&&s.search){const u=new URL(s.search);u.searchParams.set(s.param,`${d.brand} ${searchName(d.catalogName||d.name)}`.trim());for(const [k,v]of Object.entries(s.extra||{}))u.searchParams.set(k,v);url=u.href;}
   if(!url&&s.browse)url=s.browse;
   return url?[{...s,matched,...tracking(s,url)}]:[];
  });
 }
 function row(o){return `<a class="shop-link${o.preferred?' is-preferred':''}" href="${escape(o.url)}" target="_blank" rel="noopener${o.affiliate?' sponsored':''}"><span><strong>${escape(o.name)}</strong><small>${o.preferred?'<b class="shop-preferred">Preferred</b> · ':''}${o.matched?'View disc catalog':o.browse?'Browse retailer catalog':'Search retailer'}${o.affiliate?' · Affiliate link':''}${o.code?' · Code: '+escape(o.code):''}</small></span><span aria-hidden="true">↗</span></a>`;}
 function picker(choice){
  const options=[`<option value=""${choice?'':' selected'}>Default (Infinite Discs)</option>`,...stores.map(s=>`<option value="${escape(s.id)}"${s.id===choice?' selected':''}>${escape(s.name)}</option>`)].join('');
  const select=`<select id="preferredRetailer" data-preferred-retailer>${options}</select>`;
  return `<div class="shop-preference"><label for="preferredRetailer">Preferred retailer</label>${window.DropdownIndicator?.select(select,'sm')??select}</div>`;
 }
 // The links: exact catalog links first, then the searches in a collapsible group that is open only when no
 // exact link exists. A preferred retailer with a link for this disc goes first, outside the group; everything
 // else keeps its place. open overrides the group's default state (a re-render keeps what the visitor chose).
 function results(d,open){const choice=preferred(),list=offers(d),top=list.find(o=>o.id===choice),matched=list.filter(o=>o.matched&&o!==top),search=list.filter(o=>!o.matched&&o!==top),exact=list.some(o=>o.matched),shown=[...(top?[{...top,preferred:true}]:[]),...matched];
  return `${shown.map(row).join('')}${search.length?`<details class="shop-searches" ${open??!exact?'open':''}><summary>${window.DropdownIndicator?.indicator('lg')??''}Explore ${search.length} ${shown.length?'more ':''}retailers</summary>${search.map(row).join('')}</details>`:''}`;
 }
 const rendered=new Map();   // disc id -> disc, so a picker change can rebuild its own section
 function render(d){const list=offers(d),paid=list.some(o=>o.affiliate||o.code);rendered.set(String(d.id),d);
  return `<section class="disc-shopping" aria-label="Find this disc" data-shop-disc="${escape(d.id)}"><div class="shop-heading"><h3>Find this disc</h3><span>${list.length} retailers</span></div>${picker(preferred())}<p class="shop-note">${paid?'We may earn a commission when you buy through affiliate links or use our codes, at no extra cost to you.':'Independent retailer links. No affiliate commission is currently earned.'}</p><div class="shop-results">${results(d)}</div><p class="shop-note">Stock and prices are checked at the retailer. Confirm the mold, version, plastic and weight; search results may include related discs.</p></section>`;
 }
 // Rebuild only the links, so the select keeps focus and the search group keeps its open state.
 function refresh(){
  for(const section of document.querySelectorAll('.disc-shopping[data-shop-disc]')){
   if(section.closest('.detail-ghosts'))continue;   // the inert copy a disc swap fades out
   const d=rendered.get(section.dataset.shopDisc),box=section.querySelector('.shop-results'),select=section.querySelector('[data-preferred-retailer]');
   if(!d||!box)continue;
   const group=box.querySelector('.shop-searches');
   box.innerHTML=results(d,group?group.open:undefined);
   if(select&&select.value!==preferred())select.value=preferred();
  }
 }
 // Delegated once: the detail panel re-renders by morphing its DOM, so the select is never bound directly.
 if(typeof document!=='undefined'){
  document.addEventListener('change',e=>{if(e.target.matches?.('.disc-shopping [data-preferred-retailer]')){setPreferred(e.target.value);refresh();}});
  window.addEventListener('storage',e=>{if(e.key===PREFERRED_KEY||e.key===null)refresh();});
 }
 window.AtlasShopping={offers,render,searchName,preferred,setPreferred};
})();
