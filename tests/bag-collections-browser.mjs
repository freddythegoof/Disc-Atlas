// Gallery and the Lost graveyard, end to end on local Wrangler + D1.
// Placement changes keep the collection intact, a loss gets a headstone with its story and
// Found it! brings it home, the one-at-a-time list picker, and phone checks (rendering, overflow, frame
// times, draw calls). Screenshots: outputs/bag-collections/.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import https from 'node:https';
import {createRequire} from 'node:module';
import {spawn,execFileSync} from 'node:child_process';

const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE || 'playwright');
const config='tests/auth.wrangler.jsonc',state='work/bag-collections/d1-qa',base='https://localhost:8824',dir='outputs/bag-collections';
const wrangler='node_modules/wrangler/wrangler-dist/cli.js';
// Real GPU by default (like bag-3d-browser): SwiftShader would make the frame-time check meaningless.
const gpuArgs=process.env.BAG3D_CHROMIUM_ARGS?process.env.BAG3D_CHROMIUM_ARGS.split(' ').filter(Boolean):process.platform==='win32'?['--use-angle=d3d11','--enable-gpu']:['--enable-gpu'];
fs.mkdirSync(dir,{recursive:true});
execFileSync(process.execPath,['scripts/build-workers.mjs'],{windowsHide:true,stdio:'inherit'});
const command=args=>execFileSync(process.execPath,[wrangler,...args,'--config',config,'--persist-to',state],{windowsHide:true,stdio:'pipe'});
command(['d1','migrations','apply','disc-atlas-accounts','--local']);
command(['d1','execute','disc-atlas-accounts','--local','--command','DELETE FROM auth_users;']);
const server=spawn(process.execPath,[wrangler,'dev','--config',config,'--local','--port','8824','--ip','127.0.0.1','--local-protocol','https','--inspector-port','0','--persist-to',state],{windowsHide:true,stdio:['ignore','pipe','pipe']});
let logs='',browser,page;
for(const stream of [server.stdout,server.stderr])stream.on('data',d=>logs+=d);
const ready=()=>new Promise(resolve=>{const r=https.get(base,{rejectUnauthorized:false,family:4},res=>{res.resume();resolve(res.statusCode===200);});r.on('error',()=>resolve(false));r.setTimeout(500,()=>r.destroy());});
const errors=[],shots=[],report={};
// A spread of molds: drivers to putters, overmold (Atlas, Envy, Hex) and one-piece, so racks show real shapes.
const MOLDS=['3d60892b6812','e70f48273d7f','ba675aed468a','9668fc736651','f6267498c9d2','7446eb39abe5','850e9dc7104d','582b538be71e','5f22688f2ee3','761c90d342f5','ff4bf9e7743c','3ea9734a60f7','3200f16f97df','683fcbcd529c'];
const COLORS=['#e99678','#f2c14e','#7cc6a4','#6aa7e8','#b48ce0','#ef7d8f','#e8e3d8','#9fd356','#f08a4b','#4fb3bf','#d9b8f2','#ffd166'];
const PLASTICS={'3d60892b6812':'Star','e70f48273d7f':'Star','ba675aed468a':'Champion','9668fc736651':'Neutron','f6267498c9d2':'Lucid','7446eb39abe5':'ESP','850e9dc7104d':'ESP','582b538be71e':'Star','5f22688f2ee3':'Neutron','761c90d342f5':'Electron','ff4bf9e7743c':'Jawbreaker','3ea9734a60f7':'DX','3200f16f97df':'Zero Medium','683fcbcd529c':'K1'};
try {
 const deadline=Date.now()+45000;while(!await ready()){if(Date.now()>deadline||server.exitCode!==null)throw Error(logs);await new Promise(r=>setTimeout(r,200));}
 browser=await chromium.launch({headless:true,executablePath:process.env.PLAYWRIGHT_EXECUTABLE_PATH,args:gpuArgs});
 const context=await browser.newContext({ignoreHTTPSErrors:true,viewport:{width:1440,height:1000},timezoneId:'America/New_York'});
 page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push('console: '+m.text());});
 await context.route(/^https:\/\/accounts\.google\.com\//,async route=>{
  const u=new URL(route.request().url()),code=Buffer.from(JSON.stringify({nonce:u.searchParams.get('nonce'),challenge:u.searchParams.get('code_challenge')})).toString('base64');
  const cb=new URL(u.searchParams.get('redirect_uri'));cb.search=new URLSearchParams({code,state:u.searchParams.get('state')}).toString();
  await route.fulfill({contentType:'text/html',body:`<a href="${cb.href.replaceAll('&','&amp;')}">Continue as Atlas Player</a>`});
 });
 const setTheme=theme=>page.evaluate(t=>document.querySelector(`[data-theme-choice="${t}"]`).click(),theme);
 const shot=async(name,locator=page.locator('.collection-scene:not([hidden])'))=>{await page.evaluate(()=>document.fonts.ready);await locator.screenshot({path:`${dir}/${name}.png`});shots.push(name);};
 const api=async(path='',method='GET',body)=>{
  const response=await page.request.fetch(base+'/api/bag'+path,{method,headers:await page.evaluate(()=>({'Content-Type':'application/json',Origin:location.origin,'X-Atlas-CSRF':window.AtlasAccount.current.csrfToken})),...(body?{data:body}:{})});
  assert.ok(response.ok(),await response.text());return response.json();
 };
 const add=(i,extra={})=>{const mold_id=MOLDS[i%MOLDS.length];return api('/discs','POST',{mold_id,plastic:PLASTICS[mold_id],weight_g:172+i%4,wear:6+i%5,color:COLORS[i%COLORS.length],...extra});};
 const tab=name=>page.getByRole('radio',{name,exact:true}).and(page.locator('[data-bag-view]'));
 const list=name=>page.locator(`#bagListPicker [data-bag-list="${name}"]`);
 const counts=()=>page.evaluate(()=>({
  meter:document.querySelector('#bagSlotMeter').textContent,
  bag:+document.querySelector('[data-list-count="bag"]').textContent,lost:+document.querySelector('[data-list-count="lost"]').textContent,
  rows:{bag:document.querySelectorAll('#bagLineup .my-bag-disc').length,lost:document.querySelectorAll('#bagMemorial [data-memorial-id]').length},
  shown:[...document.querySelectorAll('#myBagContents>section')].filter(s=>s.checkVisibility()).map(s=>s.id),
  graves:document.querySelector('#lostScene [data-collection-canvas]').dataset.graves,
 }));
 const settled=which=>page.waitForFunction(w=>{const v=window.BagApp.scenes[w];return v&&!v.state.moving;},which,{timeout:15000});
 // Each tab has its own header: Bag keeps My Bag and the slot meter; Gallery and Lost have their own headers.
 const header=()=>page.evaluate(()=>({eyebrow:document.querySelector('#myBagEyebrow').textContent,title:document.querySelector('#myBagTitle').textContent,meter:document.querySelector('#bagSlotMeter').checkVisibility()}));
 // Billboard name tags, in canvas px: on screen while the view turns.
 const tagsOf=which=>page.evaluate(w=>window.BagApp.scenes[w].tags,which);

 // --- Sign in -------------------------------------------------------------------------------------
 await page.goto(base+'/?bag=1');await page.locator('#myBagSignIn').waitFor();await page.locator('#myBagSignIn').click();
 await page.getByRole('link',{name:'Continue with Google',exact:true}).waitFor();
 const href=await page.getByRole('link',{name:'Continue with Google',exact:true}).getAttribute('href');
 const redirect=await page.request.get(base+href,{maxRedirects:0});await page.goto(redirect.headers().location);await page.getByRole('link',{name:'Continue as Atlas Player'}).click();
 await page.waitForFunction(()=>window.AtlasAccount?.current?.user);await page.locator('#myBagEmpty').waitFor();

 // --- Tabs and the one-at-a-time list -----------------------------------------------------------------

 assert.deepEqual(await page.locator('#myBagViews [data-bag-view]').allInnerTexts(),['Bag','My Map','Gallery','Lost']);
 assert.deepEqual((await counts()).shown,['bagLineup'],'Only the Bag list shows at first');
 await list('bag').press('ArrowRight');assert.deepEqual((await counts()).shown,['bagMemorial']);assert.ok(await list('lost').evaluate(n=>n===document.activeElement));
 await list('lost').press('ArrowRight');assert.deepEqual((await counts()).shown,['bagLineup'],'Arrow keys wrap');
 assert.deepEqual(await header(),{eyebrow:'YOUR EVERYDAY LINEUP',title:'My Bag',meter:true});
 await tab('Gallery').click();
 assert.deepEqual(await header(),{eyebrow:'YOUR COLLECTION',title:'Gallery',meter:false});
 assert.ok(await page.getByText('No discs in the collection yet').isVisible());

 // A large collection still includes every off-bag copy and loads only static card art.
 const bag=[];for(let i=0;i<6;i++)bag.push((await add(i)).disc);
 const stored=[];for(let i=0;i<80;i++)stored.push((await add(i+6,{in_bag:false})).disc);
 await page.reload();await page.locator('#bagLineup [data-disc-id]').first().waitFor();
 await tab('Gallery').click();
 assert.equal(await page.locator('[data-gallery-disc]').count(),86);
 assert.equal(await page.locator('#allDiscsGallery canvas').count(),0);
 assert.deepEqual(await page.locator('[data-gallery-disc]').evaluateAll(nodes=>nodes.map(n=>n.dataset.galleryDisc).sort()),[...bag,...stored].map(d=>d.id).sort());
 const move=page.locator('[data-gallery-action="move"]');
 await page.locator(`[data-gallery-disc="${stored[0].id}"]`).click();
 await move.click();
 await page.waitForFunction(()=>document.querySelector('#bagSlotMeter').textContent.startsWith('7 /'));
 assert.equal((await api('/discs/'+stored[0].id)).disc.in_bag,true);

 // Taking out a disc leaves the exact same inventory, with nearby keyboard focus in Bag.
 await tab('Bag').click();
 await page.locator(`[data-bag-move="${bag[0].id}"]`).click();
 await page.waitForFunction(()=>document.querySelector('#bagSlotMeter').textContent.startsWith('6 /'));
 assert.ok(await page.locator(`[data-bag-move="${bag[1].id}"]`).evaluate(n=>n===document.activeElement));
 await tab('Gallery').click();
 assert.equal(await page.locator('[data-gallery-disc]').count(),86);
 await page.locator(`[data-gallery-disc="${bag[0].id}"]`).click();
 await move.click();
 await page.waitForFunction(()=>document.querySelector('#bagSlotMeter').textContent.startsWith('7 /'));
 assert.equal((await api()).discs.length,86);
 let c=await counts();
 // --- Lost: a headstone with its story, then Found it! -----------------------------------------------
 await tab('Bag').click();assert.deepEqual((await counts()).shown,['bagLineup']);
 const loseOne=async(id,{date,course='',hole='',story=''})=>{
  await page.locator(`[data-bag-lost="${id}"]`).click();await page.locator('#lostDiscDialog').waitFor();
  await page.locator('#lostDate').fill(date);await page.locator('#lostCourse').fill(course);await page.locator('#lostHole').fill(hole);await page.locator('#lostStory').fill(story);
  await page.locator('#confirmLostDisc').click();await page.locator('#lostDiscDialog').waitFor({state:'hidden'});
 };
 const story='Big hyzer over the creek. One skip, then the current took it.';
 await loseOne(bag[1].id,{date:'2026-10-08',course:'Maple Hill',hole:'8',story});
 assert.match(await page.locator('#myBagStatus').innerText(),/Gone But Not Forgotten/);
 await loseOne(bag[2].id,{date:'2026-09-01'});
 c=await counts();assert.deepEqual([c.lost,c.bag,c.rows.lost],[2,5,2]);assert.match(c.meter,/^5 \//);
 await tab('Lost').click();
 await page.locator('#lostScene[data-engine="ready"]').waitFor({timeout:30000});
 assert.deepEqual(await header(),{eyebrow:'IN MEMORIAM',title:'Lost',meter:false},'Lost has its own memorial header');
 await page.waitForFunction(()=>window.BagApp.scenes.lost?.state.graves===2);await settled('lost');
 assert.deepEqual((await counts()).shown,['bagMemorial'],'The list follows the Lost tab');
 const epitaphCard=page.locator('#lostScene .epitaph-card');
 assert.equal(await epitaphCard.getAttribute('data-epitaph'),bag[1].id,'The newest loss is selected first');
 assert.equal(await epitaphCard.locator('.bag-memorial-story').innerText(),story);
 assert.match(await epitaphCard.innerText(),/Here lies/i);assert.match(await epitaphCard.innerText(),/Maple Hill/);assert.match(await epitaphCard.innerText(),/Hole 8/);
 assert.match(await epitaphCard.locator('.epitaph-line').innerText(),/swim|pond|Skipped/,'A creek gets a water epitaph');
 assert.match(await page.locator('#lostScene [data-collection-summary]').innerText(),/^2 discs remembered/);
 await shot('lost-2-1440');
 // The selected stone's name is a billboard over it, and it stays readable as the yard turns.
 {const name=await epitaphCard.locator('h3').innerText();let t=await tagsOf('lost');assert.deepEqual(t.map(x=>x.text),[name]);
  await page.evaluate(()=>window.BagApp.scenes.lost.turnBy(.6));await page.waitForTimeout(80);t=await tagsOf('lost');assert.equal(t[0]?.text,name);assert.ok(t[0].visible);
  await page.evaluate(()=>window.BagApp.scenes.lost.turnBy(-.6));}
 for(const theme of ['midnight','black']){await setTheme(theme);await settled('lost');await shot(`lost-2-1440-${theme}`);}
 await setTheme('light');
 // Keyboard: the headstones are one tab stop; arrows move between them.
 await page.locator('#lostScene .grave-target[tabindex="0"]').focus();await page.keyboard.press('ArrowRight');
 await page.waitForFunction(id=>document.querySelector('#lostScene .epitaph-card')?.dataset.epitaph===id,bag[2].id);
 assert.ok(await page.locator(`#lostScene .grave-target[data-grave="${bag[2].id}"]`).evaluate(n=>n===document.activeElement));
 assert.match(await epitaphCard.innerText(),/No story yet/);
 // Found it! from the headstone's card: back in the bag, and the stone sinks away.
 await epitaphCard.getByRole('button',{name:'Found it!'}).click();
 await page.waitForFunction(()=>window.BagApp.scenes.lost.state.graves===1);
 await page.locator('#myBagStatus').filter({hasText:'is back in your bag. Welcome home.'}).waitFor();
 c=await counts();assert.deepEqual([c.lost,c.bag,c.rows.lost],[1,6,1]);assert.match(c.meter,/^6 \//);
 assert.equal((await api('/discs/'+bag[2].id)).disc.status,'active');assert.equal((await api('/discs/'+bag[2].id)).disc.in_bag,true);
 await settled('lost');assert.equal(await page.evaluate(()=>window.BagApp.scenes.lost.state.leaving),0,'The found stone is gone');
 assert.ok(await epitaphCard.getByRole('button',{name:'Found it!'}).evaluate(n=>n===document.activeElement),'Focus lands on the next headstone card');
 // The last one, from the Lost list: no ghosts left.
 await page.locator(`#bagMemorial [data-bag-found="${bag[1].id}"]`).click();
 await page.locator('#lostScene [data-collection-empty]').waitFor();
 assert.match(await page.locator('#lostScene .lost-empty').innerText(),/No ghosts here yet\./);
 assert.ok(await page.locator('#lostScene [data-collection-canvas]').isHidden());
 c=await counts();assert.deepEqual([c.lost,c.bag],[0,7]);
 await shot('lost-empty-1440');
 // Add to -> Lost from the Directory: a new disc goes straight to a headstone, story and all.
 await page.locator('#listTab').click();await page.locator('#rows .directory-add').first().click();
 await page.locator('#addDestinationMenu').getByRole('menuitem',{name:'Lost',exact:true}).click();await page.locator('#addDiscDialog').waitFor();
 assert.equal(await page.locator('#bagDestination').inputValue(),'lost');assert.ok(await page.locator('#bagLostFields').isVisible());assert.ok(await page.locator('.bag-pocket-field').isHidden());
 assert.equal(await page.locator('#saveDisc').innerText(),'Save to Lost');
 await page.locator('#addLostDate').fill('2026-10-09');await page.locator('#addLostCourse').fill('Riverside Park');await page.locator('#addLostHole').fill('3');await page.locator('#addLostStory').fill('Never even made it to the basket.');
 await page.locator('#addDiscDialog').screenshot({path:`${dir}/add-lost-sheet-1440.png`});shots.push('add-lost-sheet-1440');
 await page.locator('#saveDisc').click();await page.locator('#addDiscDialog').waitFor({state:'hidden'});
 await page.locator('#bagTab').click();await page.waitForFunction(()=>window.BagApp.scenes.lost?.state.graves===1&&!window.BagApp.scenes.lost.state.moving,null,{timeout:15000});
 c=await counts();assert.deepEqual([c.lost,c.bag],[1,7]);
 const added=(await api()).discs.find(d=>d.status==='lost');assert.deepEqual([added.in_bag,added.lostCourse,added.lostHole,added.lostStory],[false,'Riverside Park',3,'Never even made it to the basket.']);
 assert.match(await epitaphCard.innerText(),/Riverside Park/);
 await shot('lost-added-1440');
 await api('/discs/'+added.id,'DELETE');await page.reload();await page.waitForFunction(()=>window.AtlasAccount?.current?.user);await page.locator('#bagLineup .my-bag-disc').first().waitFor();
 // Back to the Bag tab: the bag is whole again, and My Map still opens.
 await tab('Bag').click();await page.locator('#bagScene').waitFor();assert.ok(await page.locator('#allDiscsGallery').isHidden()&&await page.locator('#lostScene').isHidden());
 assert.deepEqual(await header(),{eyebrow:'YOUR EVERYDAY LINEUP',title:'My Bag',meter:true},'Back on Bag, the bag header and count return');
 // --- The bag's names stay up while it turns ------------------------------------------------------------
 {
  await page.locator('#bagScene[data-phase="open"]').waitFor({timeout:20000});
  const reachable=page.locator('#bagScene [data-physical-disc][aria-hidden="false"]');
  await reachable.first().click();await page.locator('#bagScene [data-out-name][data-shown]').first().waitFor();
  await page.locator('#bagScene[data-staging="still"]').waitFor();
  const outName=page.locator('#bagScene [data-out-name][data-shown]').first(),seen=n=>n.evaluate(x=>x.checkVisibility({visibilityProperty:true}));
  // Hover a disc still in the bag: its name shows; then drag the bag around from that disc.
  const inBag=page.locator('#bagScene [data-physical-disc][aria-hidden="false"][aria-pressed="false"]').first(),box=await inBag.boundingBox();
  await page.mouse.move(box.x+box.width/2,box.y+box.height/2);
  const tag=page.locator('#bagScene .bag-hover-name');await tag.waitFor();
  const before=await tag.boundingBox(),outBefore=await outName.boundingBox();
  await page.mouse.down();
  for(let i=1;i<=10;i++){await page.mouse.move(box.x+box.width/2+i*18,box.y+box.height/2);await page.waitForTimeout(16);}
  assert.ok(await page.locator('#bagScene[data-dragging]').count(),'The bag is turning');
  assert.ok(await seen(tag),'The hovered disc keeps its name while the bag turns');
  assert.ok(await seen(outName),'Out discs keep their names while the bag turns');
  const during=await tag.boundingBox(),outDuring=await outName.boundingBox();
  assert.ok(Math.abs(during.x-before.x)>4,`The name rides along with its disc (${before.x} -> ${during.x})`);
  assert.ok(Math.abs(outDuring.x-outBefore.x)<1&&Math.abs(outDuring.y-outBefore.y)<1,'Out names hold still: their discs rest in the room');
  await page.screenshot({path:`${dir}/bag-names-turning-1440.png`,clip:await page.locator('#bagScene').boundingBox()});shots.push('bag-names-turning-1440');
  await page.mouse.up();await page.waitForFunction(()=>!document.querySelector('#bagScene[data-dragging]'),null,{timeout:10000});
  assert.ok(await seen(outName),'and after it stops');
  await page.locator('#bagScene [data-return-all],#bagScene .bag-return-all').first().click();
 }
 await tab('My Map').click();await page.locator('#myMapPanel').waitFor();assert.ok(await page.locator('#bagListPicker').isHidden(),'My Map has no list');
 await tab('Bag').click();

 // --- Phone: lazy loading, rendering, overflow, frame times -------------------------------------------
 // Three losses for the phone's graveyard.
 for(const [i,date] of [[3,'2026-10-01'],[4,'2026-08-15'],[5,'2026-06-30']])await api('/discs/'+bag[i].id,'PATCH',{status:'lost',lostDate:date,lostCourse:i===3?'Riverside Park':null,lostHole:i===3?14:null,lostStory:i===3?'Hit the tallest pine on the course. It is still up there.':null});
 const phoneContext=await browser.newContext({ignoreHTTPSErrors:true,viewport:{width:390,height:844},deviceScaleFactor:3,isMobile:true,hasTouch:true,timezoneId:'America/New_York',storageState:await context.storageState()});
 const phone=await phoneContext.newPage();phone.on('pageerror',e=>errors.push('phone: '+e.message));phone.on('console',m=>{if(m.type()==='error')errors.push('phone console: '+m.text());});
 await phone.goto(base+'/?bag=1');await phone.waitForFunction(()=>window.AtlasAccount?.current?.user);await phone.locator('#bagLineup .my-bag-disc').first().waitFor();
 const loaded=()=>phone.evaluate(()=>performance.getEntriesByType('resource').map(e=>e.name).filter(n=>/collection3d\/(racks|graveyard)\.mjs|wooden-disc-rack\.glb/.test(n)).map(n=>n.split('/').pop()));
 assert.deepEqual(await loaded(),[],'The Bag tab never loads the racks or the graveyard');
 const phoneShot=async name=>{await phone.evaluate(()=>document.fonts.ready);await phone.screenshot({path:`${dir}/${name}.png`});shots.push(name);};
 const noOverflow=async()=>assert.ok(await phone.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'No horizontal overflow');
 const frameTimes=which=>phone.evaluate(async w=>{
  const v=window.BagApp.scenes[w],times=[];let last=performance.now();
  for(let i=0;i<48;i++){v.turnBy(i%24<12?.04:-.04);await new Promise(r=>requestAnimationFrame(r));const now=performance.now();times.push(now-last);last=now;}
  times.sort((a,b)=>a-b);return {median:+times[24].toFixed(1),p90:+times[43].toFixed(1)};
 },which);

 await phone.getByRole('radio',{name:'Gallery',exact:true}).tap();
 assert.equal(await phone.locator('[data-gallery-disc]').count(),83);
 assert.deepEqual(await loaded(),[],'Browsing the Gallery never loads the rack or graveyard');
 await noOverflow();await phoneShot('gallery-83-390');
 await phone.getByRole('radio',{name:'Lost',exact:true}).tap();
 await phone.locator('#lostScene[data-engine="ready"]').waitFor({timeout:30000});
 await phone.waitForFunction(()=>window.BagApp.scenes.lost?.state.graves===3&&!window.BagApp.scenes.lost.state.moving);
 await noOverflow();
 report.phoneLost={state:await phone.evaluate(()=>window.BagApp.scenes.lost.state),info:await phone.evaluate(()=>window.BagApp.scenes.lost.info),frames:await frameTimes('lost')};
 assert.equal(report.phoneLost.state.columns,3);
 assert.ok(report.phoneLost.frames.p90<50,`Turning the graveyard stays smooth (${JSON.stringify(report.phoneLost.frames)})`);
 assert.match(await phone.locator('#lostScene .epitaph-card').innerText(),/tallest pine/);
 assert.match(await phone.locator('#lostScene .epitaph-line').innerText(),/trees|Branched/);
 await phone.locator('#lostScene [data-collection-canvas]').scrollIntoViewIfNeeded();await phoneShot('lost-3-390');
 await phone.locator('#lostScene [data-collection-card]').scrollIntoViewIfNeeded();await phoneShot('lost-card-390');
 await phone.evaluate(()=>document.querySelector('[data-theme-choice="midnight"]').click());await phone.waitForTimeout(200);
 await phone.locator('#lostScene [data-collection-canvas]').scrollIntoViewIfNeeded();await phoneShot('lost-3-390-midnight');
 await phone.evaluate(()=>document.querySelector('[data-theme-choice="light"]').click());
 // The list picker fits a 360px phone on one row.
 await phone.setViewportSize({width:360,height:780});await noOverflow();
 assert.ok(await phone.locator('#bagListPicker').evaluate(n=>n.getBoundingClientRect().height<50),'The picker stays on one row');
 assert.ok(await phone.locator('#myBagViews').evaluate(n=>n.getBoundingClientRect().height<50),'Four tabs stay on one row');
 await phoneContext.close();

 assert.deepEqual(errors,[]);
 fs.writeFileSync(`${dir}/qa.json`,JSON.stringify({passed:true,report,shots,errors},null,2));
 fs.writeFileSync(`${dir}/screenshots.html`,`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Gallery and Lost — QA</title><style>body{font:16px/1.6 system-ui,sans-serif;margin:32px;background:#f4f5f6;color:#17202b}main{max-width:1120px;margin:auto}figure{margin:24px 0 40px}img{display:block;max-width:100%;height:auto;margin-top:12px;border:1px solid #cbd1d8;border-radius:8px}figcaption{font-weight:600}pre{white-space:pre-wrap;font-size:12px}</style><main><h1>Storage racks and the Lost graveyard</h1><pre>${JSON.stringify(report,null,1).replace(/</g,'&lt;')}</pre>${shots.map(name=>`<figure><figcaption>${name}</figcaption><img src="${name}.png" alt="${name.replaceAll('-',' ')}" loading="lazy"></figure>`).join('')}</main></html>`);
 console.log('PASS: Gallery placement and inventory, Bag, Lost memorial and Found it, and phone layout.');
}catch(error){if(page){await page.screenshot({path:`${dir}/failure.png`,fullPage:true});console.error(await page.evaluate(()=>{return {lost:window.BagApp?.scenes.lost?.state,galleryMode:document.querySelector('#bagAlbum')?.dataset.galleryMode};}));}console.error(errors);throw error;}
finally{if(browser)await browser.close();server.kill();}
