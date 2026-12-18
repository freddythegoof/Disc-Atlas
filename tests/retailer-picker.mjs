// Preferred retailer (Dec 18): "Find this disc" lets a visitor pick the retailer listed first. The choice lives
// in localStorage only. Nothing chosen, or an id the list no longer has, keeps the default order exactly.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const KEY='disc-atlas-preferred-retailer';
const discs=JSON.parse(fs.readFileSync('public/data.json','utf8')).discs;
const buzzz=discs.find(d=>d.brand==='Discraft'&&(d.catalogName||d.name)==='Buzzz');
const plain={id:'no-mapping',brand:'Innova',name:'Lynx'};

function load(stored){
 const items=new Map(stored===undefined?[]:[[KEY,stored]]);
 const localStorage={getItem:k=>items.has(k)?items.get(k):null,setItem:(k,v)=>items.set(k,String(v)),removeItem:k=>items.delete(k)};
 const runtime={URL,URLSearchParams,localStorage};
 runtime.window=runtime;
 vm.createContext(runtime);
 for(const f of ['affiliate-config.js','retailer-products.js','shopping.js'])vm.runInContext(fs.readFileSync('public/'+f,'utf8'),runtime);
 return {shop:runtime.AtlasShopping,items,runtime};
}
// The links as rendered: name, href, attributes, preferred mark, and whether they sit inside the collapsed list.
function links(html){
 const fold=html.indexOf('<details');
 return [...html.matchAll(/<a class="shop-link([^"]*)"([^>]*)>[\s\S]*?<strong>([^<]*)<\/strong>([\s\S]*?)<\/a>/g)].map(m=>({
  name:m[3],classes:m[1].trim(),attrs:m[2],href:m[2].match(/href="([^"]*)"/)[1].replace(/&amp;/g,'&'),
  target:m[2].match(/target="([^"]*)"/)?.[1],rel:m[2].match(/rel="([^"]*)"/)?.[1],
  preferred:/\bis-preferred\b/.test(m[1])&&/>Preferred</.test(m[4]),folded:fold>=0&&m.index>fold
 }));
}
const names=list=>list.map(l=>l.name);
const selected=html=>html.match(/<option value="([^"]*)" selected>/)?.[1];

test('1010 Discs and Armory Disc Golf search the mold like the other stores',()=>{
 const {shop}=load();
 const offers=shop.offers(buzzz);
 assert.equal(offers.length,12);
 assert.equal(offers.find(o=>o.id==='1010').url,'https://1010discs.com/catalogsearch/result/?q=Discraft+Buzzz');
 assert.equal(offers.find(o=>o.id==='armory').url,'https://armorydiscgolf.com/search?q=Discraft+Buzzz');
});

test('nothing stored keeps the default order and grouping exactly',()=>{
 const {shop}=load();
 const html=shop.render(buzzz),list=links(html);
 // Today's order: exact links (Infinite, Reaper) first, then the search stores in list order.
 assert.deepEqual(names(list),['Infinite Discs','Reaper Discs','Disc Golf Center','Paxi Disc Golf','OTB Discs','Marshall Street','Disc Golf Deals USA','Gotta Go Gotta Throw','Foundation','Disc Store','1010 Discs','Armory Disc Golf']);
 assert.deepEqual(list.filter(l=>!l.folded).map(l=>l.name),['Infinite Discs','Reaper Discs']);
 assert.equal(list.some(l=>l.preferred),false);
 assert.match(html,/<details class="shop-searches" >/);
 assert.match(html,/12 retailers/);
 assert.equal(selected(html),'');
 const open=shop.render(plain);
 assert.match(open,/<details class="shop-searches" open>/);
 assert.equal(links(open)[0].name,'Disc Golf Center');
});

test('a chosen retailer is listed first, visible and marked; every other retailer stays in order',()=>{
 const {shop}=load('armory');
 const before=names(links(load().shop.render(buzzz)));
 const html=shop.render(buzzz),list=links(html);
 assert.equal(list[0].name,'Armory Disc Golf');
 assert.equal(list[0].preferred,true);
 assert.equal(list[0].folded,false);
 assert.equal(list.filter(l=>l.preferred).length,1);
 assert.deepEqual(names(list.slice(1)),before.filter(n=>n!=='Armory Disc Golf'));
 assert.deepEqual(list.filter(l=>!l.folded).map(l=>l.name),['Armory Disc Golf','Infinite Discs','Reaper Discs']);
 assert.match(html,/12 retailers/);
 assert.match(html,/Explore 9 more retailers/);
 assert.match(html,/<details class="shop-searches" >/,'the other search links keep their collapsed group');
 assert.equal(selected(html),'armory');
 // With no exact links the search list stays open, as it is without a preference.
 const open=shop.render(plain);
 assert.equal(links(open)[0].name,'Armory Disc Golf');
 assert.match(open,/<details class="shop-searches" open>/);
});

test('a matched retailer can be preferred and moves ahead of the other matched links',()=>{
 const {shop}=load('reaper');
 const list=links(shop.render(buzzz));
 assert.deepEqual(list.filter(l=>!l.folded).map(l=>l.name),['Reaper Discs','Infinite Discs']);
 assert.equal(list[0].preferred,true);
 assert.equal(list.length,12);
});

test('an unknown stored id falls back to the default order',()=>{
 for(const stored of ['amazon','','__proto__','toString']){
  const {shop}=load(stored);
  assert.equal(shop.preferred(),'',stored);
  assert.deepEqual(names(links(shop.render(buzzz))),names(links(load().shop.render(buzzz))),stored);
  assert.equal(selected(shop.render(buzzz)),'',stored);
 }
});

test('a preferred retailer without a link for this disc keeps the default order and stays selected',()=>{
 const {shop}=load('infinite');
 const html=shop.render(plain);
 assert.deepEqual(names(links(html)),names(links(load().shop.render(plain))));
 assert.equal(links(html).some(l=>l.preferred),false);
 assert.equal(selected(html),'infinite');
 // Where Infinite has an exact link it is marked preferred.
 assert.equal(links(shop.render(buzzz))[0].preferred,true);
});

test('the choice is written to and read back from localStorage; Default clears it',()=>{
 const {shop,items}=load();
 shop.setPreferred('1010');
 assert.equal(items.get(KEY),'1010');
 assert.equal(shop.preferred(),'1010');
 assert.equal(links(shop.render(buzzz))[0].name,'1010 Discs');
 shop.setPreferred('');
 assert.equal(items.has(KEY),false);
 assert.equal(shop.preferred(),'');
 shop.setPreferred('nope');
 assert.equal(items.has(KEY),false);
});

test('storage that throws reads as no preference',()=>{
 const runtime={URL,URLSearchParams,get localStorage(){throw new Error('SecurityError');}};
 runtime.window=runtime;vm.createContext(runtime);
 vm.runInContext(fs.readFileSync('public/shopping.js','utf8'),runtime);
 assert.equal(runtime.AtlasShopping.preferred(),'');
 assert.doesNotThrow(()=>runtime.AtlasShopping.setPreferred('armory'));
 assert.ok(runtime.AtlasShopping.render(buzzz).includes('Find this disc'));
});

test('the picker is labelled and lists Default plus all 12 retailers',()=>{
 const {shop}=load();
 const html=shop.render(buzzz);
 const select=html.match(/<select[^>]*>([\s\S]*?)<\/select>/);
 assert.ok(select,'a select is rendered');
 assert.match(select[0],/data-preferred-retailer/);
 const id=select[0].match(/id="([^"]+)"/)[1];
 assert.match(html,new RegExp(`<label for="${id}"[^>]*>Preferred retailer</label>`));
 const options=[...select[1].matchAll(/<option value="([^"]*)"[^>]*>([^<]*)<\/option>/g)].map(m=>[m[1],m[2]]);
 assert.deepEqual(options[0],['','Default (Infinite Discs)']);
 assert.deepEqual(options.slice(1).map(o=>o[0]),['infinite','dgc','paxi','otb','marshall','deals','g3t','reaper','foundation','discstore','1010','armory']);
});

test('links keep target="_blank" and the existing rel; affiliate links add sponsored only',()=>{
 for(const stored of [undefined,'armory','1010','reaper']){
  const {shop}=load(stored);
  for(const l of links(shop.render(buzzz))){
   assert.equal(l.target,'_blank');
   assert.equal(l.rel,'noopener');
  }
 }
 const {shop,runtime}=load('armory');
 runtime.AtlasAffiliateConfig.armory={approved:true,queryParams:{partner:'test-only'},links:{},discountCode:''};
 const [first,...rest]=links(shop.render(buzzz));
 assert.equal(first.name,'Armory Disc Golf');
 assert.equal(first.rel,'noopener sponsored');
 assert.equal(new URL(first.href).searchParams.get('partner'),'test-only');
 assert.ok(rest.every(l=>l.rel==='noopener'));
});
