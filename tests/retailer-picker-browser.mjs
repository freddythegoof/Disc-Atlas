import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import {createRequire} from 'node:module';
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE || 'playwright');
// Preferred retailer in the real detail panel (Dec 18). The picker in "Find this disc" moves the chosen store
// first and marks it; the choice is stored on this device only and survives Compare (a morph re-render),
// switching discs and reload. The select keeps focus while the links rebuild, works from the keyboard, and the
// section never overflows the panel on phones.
const dir='outputs/retailer-picker';
fs.rmSync(dir,{recursive:true,force:true});fs.mkdirSync(dir,{recursive:true});
const types={'.html':'text/html; charset=utf-8','.js':'application/javascript','.mjs':'application/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.woff2':'font/woff2','.png':'image/png'};
const server=http.createServer((req,res)=>{
 const url=new URL(req.url,'http://localhost'),file=url.pathname==='/'?'web/index.html':['/bag-plastics.json','/bag-models.json'].includes(url.pathname)?'source-data'+url.pathname:'public'+url.pathname;
 if(file.includes('..')){res.writeHead(400);res.end();return;}
 if(url.pathname.startsWith('/api/')){res.writeHead(503,{'Content-Type':'application/json'});res.end('{"error":"Frontend test: backend excluded"}');return;}
 try{const data=fs.readFileSync(file);res.writeHead(200,{'Content-Type':types[path.extname(file)]||'application/octet-stream'});res.end(data);}catch{res.writeHead(404);res.end();}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const base='http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch({headless:true,executablePath:process.env.PLAYWRIGHT_EXECUTABLE_PATH});
const errors=[],checks=[];
const check=label=>{checks.push(label);console.log('ok -',label);};
const KEY='disc-atlas-preferred-retailer';
try{
 const page=await browser.newPage({viewport:{width:1440,height:900}});
 page.on('pageerror',e=>errors.push(e.message));
 page.on('console',m=>{if(m.type()==='error'&&!/503|Failed to load resource/.test(m.text()))errors.push(m.text());});
 const ready=async()=>{await page.waitForFunction(()=>typeof filtered!=='undefined'&&filtered.length>0&&window.AtlasShopping);};
 const openDisc=async name=>{
  await page.evaluate(n=>{const d=discs.find(d=>(d.catalogName||d.name)===n&&(n!=='Buzzz'||d.brand==='Discraft'));select(d);},name);
  // A disc swap crossfades through inert, id-less ghosts of the old blocks: wait for them to leave.
  await page.waitForFunction(id=>document.querySelector('#detail .disc-shopping')?.dataset.shopDisc===id&&!document.querySelector('#detail .detail-ghosts'),await page.evaluate(()=>selected.id));
 };
 const state=()=>page.evaluate(()=>{
  const s=document.querySelector('#detail .disc-shopping'),links=[...s.querySelectorAll('.shop-link')],group=s.querySelector('.shop-searches');
  return {
   names:links.map(a=>a.querySelector('strong').textContent),
   preferred:links.filter(a=>a.classList.contains('is-preferred')).map(a=>a.querySelector('strong').textContent),
   badge:links[0].querySelector('.shop-preferred')?.textContent||'',
   visible:links.filter(a=>!a.closest('details')).map(a=>a.querySelector('strong').textContent),
   open:group?.open,count:s.querySelector('.shop-heading>span').textContent,
   value:s.querySelector('[data-preferred-retailer]').value,
   rel:[...new Set(links.map(a=>a.rel))],target:[...new Set(links.map(a=>a.target))],
   focus:document.activeElement?.matches('[data-preferred-retailer]')||false
  };
 });
 await page.goto(base);await ready();
 await page.evaluate(k=>localStorage.removeItem(k),KEY);await page.reload();await ready();
 await openDisc('Buzzz');
 let s=await state();
 assert.deepEqual(s.names.slice(0,2),['Infinite Discs','Reaper Discs']);
 assert.equal(s.names.length,12);assert.equal(s.count,'12 retailers');
 assert.deepEqual(s.preferred,[]);assert.equal(s.value,'');assert.equal(s.open,false);
 assert.deepEqual(s.rel,['noopener']);assert.deepEqual(s.target,['_blank']);
 check('default: today\'s order, 12 retailers, nothing marked, links noopener + _blank');
 const defaultOrder=s.names;

 // Pick Armory: first, visible, marked; the others keep their order; the select keeps focus.
 await page.locator('#detail [data-preferred-retailer]').focus();
 await page.selectOption('#detail [data-preferred-retailer]','armory');
 s=await state();
 assert.equal(s.names[0],'Armory Disc Golf');assert.deepEqual(s.preferred,['Armory Disc Golf']);assert.equal(s.badge,'Preferred');
 assert.deepEqual(s.names.slice(1),defaultOrder.filter(n=>n!=='Armory Disc Golf'));
 assert.deepEqual(s.visible,['Armory Disc Golf','Infinite Discs','Reaper Discs']);
 assert.equal(s.count,'12 retailers');assert.equal(s.open,false);assert.ok(s.focus,'the select keeps focus');
 assert.equal(await page.evaluate(k=>localStorage.getItem(k),KEY),'armory');
 check('choosing Armory lists it first and marked, stores it, keeps focus and the others\' order');
 await page.screenshot({path:`${dir}/1440-armory.png`});

 // The search group keeps the state the visitor gave it across a picker change.
 await page.evaluate(()=>{document.querySelector('#detail .shop-searches').open=true;});
 await page.selectOption('#detail [data-preferred-retailer]','1010');
 s=await state();assert.equal(s.names[0],'1010 Discs');assert.equal(s.open,true);
 check('a picker change keeps the search group open when the visitor opened it');

 // Keyboard: arrow keys on the focused select change the choice.
 await page.locator('#detail [data-preferred-retailer]').focus();
 await page.keyboard.press('ArrowDown');
 s=await state();assert.equal(s.value,'armory');assert.equal(s.names[0],'Armory Disc Golf');assert.ok(s.focus);
 check('keyboard: ArrowDown on the select moves to the next retailer and keeps focus');

 // Compare re-renders the panel by morphing it: the choice holds and the delegated listener still works.
 await page.locator('#compare').click();
 s=await state();assert.equal(s.names[0],'Armory Disc Golf');assert.equal(s.value,'armory');
 await page.selectOption('#detail [data-preferred-retailer]','reaper');
 s=await state();assert.deepEqual(s.visible,['Reaper Discs','Infinite Discs']);assert.deepEqual(s.preferred,['Reaper Discs']);
 check('after Compare re-renders the panel the choice holds and the picker still works');

 // Another disc (no exact links), then reload.
 await page.selectOption('#detail [data-preferred-retailer]','armory');
 await openDisc('Lynx');
 s=await state();assert.equal(s.names[0],'Armory Disc Golf');assert.equal(s.value,'armory');assert.equal(s.open,true);
 check('switching discs keeps the choice; with no exact links the search group stays open');
 await page.reload();await ready();await openDisc('Buzzz');
 s=await state();assert.equal(s.names[0],'Armory Disc Golf');assert.equal(s.value,'armory');
 check('the choice survives reload');

 // Infinite with no exact link: default order, choice still selected.
 await page.selectOption('#detail [data-preferred-retailer]','infinite');
 await openDisc('Lynx');
 s=await state();
 // Lynx has no exact Infinite link: Infinite is absent, nothing is marked, the search stores keep list order.
 assert.equal(s.value,'infinite');assert.deepEqual(s.preferred,[]);
 assert.deepEqual(s.names,['Disc Golf Center','Paxi Disc Golf','OTB Discs','Marshall Street','Disc Golf Deals USA','Gotta Go Gotta Throw','Reaper Discs','Foundation','Disc Store','1010 Discs','Armory Disc Golf']);
 // An unknown stored id reads as Default.
 await page.evaluate(k=>localStorage.setItem(k,'amazon'),KEY);await page.reload();await ready();await openDisc('Buzzz');
 s=await state();assert.equal(s.value,'');assert.deepEqual(s.names,defaultOrder);assert.deepEqual(s.preferred,[]);
 // Default clears the stored choice.
 await page.selectOption('#detail [data-preferred-retailer]','armory');
 await page.selectOption('#detail [data-preferred-retailer]','');
 assert.equal(await page.evaluate(k=>localStorage.getItem(k),KEY),null);
 s=await state();assert.deepEqual(s.names,defaultOrder);
 check('unmapped preference and unknown ids keep the default order; Default clears the choice');

 // Phones: the section fits the panel.
 for(const width of [360,390]){
  await page.setViewportSize({width,height:800});
  await page.evaluate(k=>localStorage.setItem(k,'armory'),KEY);
  await page.reload();await ready();await openDisc('Buzzz');
  await page.locator('#detail .shop-preference').scrollIntoViewIfNeeded();await page.waitForTimeout(300);
  const box=await page.evaluate(()=>{
   const panel=document.querySelector('#detail'),s=panel.querySelector('.disc-shopping'),p=panel.getBoundingClientRect();
   const parts=[s,...s.querySelectorAll('.shop-preference,.shop-preference select,.shop-link')].map(e=>e.getBoundingClientRect());
   return {left:Math.min(...parts.map(r=>r.left)),right:Math.max(...parts.map(r=>r.right)),panelLeft:p.left,panelRight:p.right,viewport:innerWidth,scroll:s.scrollWidth-s.clientWidth,doc:document.documentElement.scrollWidth-innerWidth,select:panel.querySelector('[data-preferred-retailer]').getBoundingClientRect().height};
  });
  assert.ok(box.left>=box.panelLeft-0.5&&box.right<=box.panelRight+0.5,`${width}: section inside panel ${JSON.stringify(box)}`);
  assert.ok(box.right<=box.viewport+0.5,`${width}: inside viewport`);
  assert.equal(box.scroll,0,`${width}: no horizontal scroll in the section`);
  assert.ok(box.select>=44,`${width}: select is a 44px target`);
  await page.locator('#detail .shop-preference').screenshot({path:`${dir}/${width}-picker.png`});
  await page.locator('#detail .disc-shopping').screenshot({path:`${dir}/${width}-section.png`});
  check(`${width}px: picker and links fit the panel, 44px select`);
 }
 assert.deepEqual(errors,[],'no page errors');
 console.log(`retailer picker browser: ${checks.length} checks passed`);
}finally{await browser.close();server.close();}
