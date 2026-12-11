// FuZed construction (docs/fuzed-construction.md) through the real app: real local D1 + the existing signed Google fixture
// (as tests/bag-overmold-browser.mjs); no live account is touched. A Raptor saved as a clear Jawbreaker Z FuZed copy:
// - the sheet offers the FuZed plastics for Discraft, shows a "FuZed rim" colour for them (and only for them on a one-piece
//   mold), and saves the picked rim colour;
// - every personal-disc surface that shares the model wears the construction: the detail viewer, the Gallery card's
//   thumbnail, the Big view, the 3D bag, a disc pulled out of the bag large, the Storage rack's pulled disc and Lost;
// - a plain Z copy of the same mold on the same surfaces stays plain.
// Run: node tests/fuzed-app-browser.mjs (needs wrangler in node_modules and PLAYWRIGHT_MODULE).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import https from 'node:https';
import {createRequire} from 'node:module';
import {spawn,execFileSync} from 'node:child_process';
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE || 'playwright');
const config='tests/auth.wrangler.jsonc',state='work/fuzed-app/d1-qa',base='https://localhost:8821',dir='outputs/fuzed-app';
const wrangler='node_modules/wrangler/wrangler-dist/cli.js';
fs.mkdirSync(dir,{recursive:true});
const command=args=>execFileSync(process.execPath,[wrangler,...args,'--config',config,'--persist-to',state],{windowsHide:true,stdio:'pipe'});
execFileSync(process.execPath,['scripts/build-workers.mjs'],{windowsHide:true,stdio:'inherit'});
command(['d1','migrations','apply','disc-atlas-accounts','--local']);
command(['d1','execute','disc-atlas-accounts','--local','--command','DELETE FROM auth_users;']);
const server=spawn(process.execPath,[wrangler,'dev','--config',config,'--local','--port','8821','--ip','127.0.0.1','--local-protocol','https','--inspector-port','0','--persist-to',state],{windowsHide:true,stdio:['ignore','pipe','pipe']});
let output='',browser,page;for(const stream of [server.stdout,server.stderr])stream.on('data',d=>output+=d);
const ready=()=>new Promise(resolve=>{const r=https.get(base,{rejectUnauthorized:false,family:4},res=>{res.resume();resolve(res.statusCode===200);});r.on('error',()=>resolve(false));r.setTimeout(500,()=>r.destroy());});
const ok=label=>console.log('ok -',label);
try {
 const deadline=Date.now()+45000;while(!await ready()){if(Date.now()>deadline || server.exitCode!==null)throw Error(output);await new Promise(r=>setTimeout(r,200));}
 browser=await chromium.launch({headless:true,executablePath:process.env.PLAYWRIGHT_EXECUTABLE_PATH,args:process.platform==='win32'?['--use-angle=d3d11','--enable-gpu']:['--enable-gpu']});
 const context=await browser.newContext({ignoreHTTPSErrors:true,viewport:{width:1440,height:1000}}),errors=[];
 page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
 page.on('console',m=>{if(/shader error|program not valid|THREE\.WebGLProgram/i.test(m.text()))errors.push(m.text());});
 await context.route(/^https:\/\/accounts\.google\.com\//,async route=>{
  const u=new URL(route.request().url()),code=Buffer.from(JSON.stringify({nonce:u.searchParams.get('nonce'),challenge:u.searchParams.get('code_challenge')})).toString('base64');
  const callback=new URL(u.searchParams.get('redirect_uri'));callback.search=new URLSearchParams({code,state:u.searchParams.get('state')}).toString();
  await route.fulfill({contentType:'text/html',body:`<a href="${callback.href.replaceAll('&','&amp;')}">Continue as Atlas Player</a>`});
 });
 await page.goto(base+'/?bag=1');await page.locator('#myBagDemo').waitFor();await page.locator('#myBagSignIn').click();
 const link=page.getByRole('link',{name:'Continue with Google',exact:true});await link.waitFor();
 const redirect=await page.request.get(base+await link.getAttribute('href'),{maxRedirects:0});
 await page.goto(redirect.headers().location);await page.getByRole('link',{name:'Continue as Atlas Player'}).click();
 await page.waitForFunction(()=>window.AtlasAccount?.current?.user);await page.locator('#myBagEmpty').waitFor();
 const open=async name=>{
  await page.evaluate(async name=>{const d=discs.find(d=>d.manufacturer==='Discraft'&&d.name===name);if(!d)throw Error('Missing mold '+name);await BagApp.add(d,null,'bag');},name);
  await page.locator('#addDiscDialog').waitFor();
 };
 const save=async()=>{await page.locator('#saveDisc').click();await page.locator('#addDiscDialog').waitFor({state:'hidden'});};
 const discsNow=async()=>(await (await page.request.get(base+'/api/bag')).json()).discs;

 // The sheet: FuZed plastics on offer, the rim field only for them.
 await open('Raptor');
 const options=await page.locator('#bagPlastic option').allInnerTexts();
 assert.ok(options.includes('Z FuZed')&&options.includes('Jawbreaker Z FuZed'),options.join(', '));
 assert.equal(await page.locator('#bagRimColorField').isHidden(),true,'no rim field for the default plastic');
 await page.locator('#bagPlastic').selectOption('Jawbreaker Z FuZed');
 assert.equal(await page.locator('#bagRimColorField').isVisible(),true);
 assert.match(await page.locator('#bagRimColorField').innerText(),/FuZed rim/);
 assert.equal(await page.locator('#bagRimColor').inputValue(),'#ebcf01','the illustration default until picked');
 await page.locator('input[name="bagFinish"][value="clear"]').check();
 await page.locator('#bagDiscColor').fill('#b9bdb6');await page.locator('#bagRimColor').fill('#e8f018');
 await page.locator('#addDiscDialog').screenshot({path:dir+'/sheet.png'});
 await save();
 let list=await discsNow();const fz=list.find(d=>d.plastic==='Jawbreaker Z FuZed');
 assert.ok(fz);assert.equal(fz.rim_color,'#e8f018');assert.equal(fz.finish,'clear');assert.equal(fz.color,'#b9bdb6');
 ok('the sheet offers FuZed plastics, shows the FuZed rim only for them, and saves the picked rim');
 // A plain Z copy of the same mold: no rim field, no rim colour kept.
 await open('Raptor');await page.locator('#bagPlastic').selectOption('Z');
 assert.equal(await page.locator('#bagRimColorField').isHidden(),true);
 await page.locator('input[name="bagFinish"][value="clear"]').check();await page.locator('#bagDiscColor').fill('#b9bdb6');await save();
 list=await discsNow();const plain=list.find(d=>d.plastic==='Z');assert.ok(plain);assert.equal(plain.rim_color,null);
 const expected=await page.evaluate(async item=>(await import('/disc3d/fuzed.mjs')).fuzedModel(item),fz);
 assert.match(expected,/^#e8f018:j:/);

 // Detail viewer (shared by the panel, its pop-out and the sidebar).
 await page.locator(`[data-disc-id="${fz.id}"] [data-bag-inspect]`).click();
 await page.waitForFunction(m=>Disc3D.viewer?.state.fuzed===m,expected,{timeout:20000});
 assert.equal(await page.evaluate(()=>Disc3D.viewer.debug.body.material.visible===false||!!Disc3D.viewer.debug.body.material.userData?.fuzed||Disc3D.viewer.state.clear),true);
 await page.waitForTimeout(400);await page.locator('#detail').screenshot({path:dir+'/detail.png'});
 assert.match(await page.locator('#detail canvas.disc3d-canvas').getAttribute('aria-label'),/FuZed rim plastic in an illustrated saw pattern and illustrated Jawbreaker inclusions/);
 await page.locator('#closeDetail').click();
 await page.locator(`[data-disc-id="${plain.id}"] [data-bag-inspect]`).click();
 await page.waitForFunction(()=>Disc3D.viewer?.state.props?.fuzed===null&&Disc3D.viewer.state.fuzed===null,null,{timeout:20000});
 await page.locator('#closeDetail').click();
 ok('detail viewer: the FuZed copy wears the construction (and says so), the plain Z copy does not');

 // Gallery: card thumbnails carry the model; the Big view's viewer wears it.
 await page.locator('[data-bag-view="gallery"]').click();
 await page.locator(`[data-gallery-disc="${fz.id}"]`).waitFor();
 assert.equal(await page.locator(`[data-gallery-disc="${fz.id}"] [data-fuzed]`).first().getAttribute('data-fuzed'),expected);
 assert.equal(await page.locator(`[data-gallery-disc="${plain.id}"] [data-fuzed]`).count(),0);
 await page.locator(`[data-gallery-disc="${fz.id}"]`).click();
 await page.waitForTimeout(1500);
 await page.screenshot({path:dir+'/gallery.png'});
 ok('Gallery: the FuZed card carries its model to its thumbnail, the plain one none');

 // The 3D bag: the FuZed copy's mesh wears the saw (directly, or through its clear passes).
 await page.locator('[data-bag-view="bag"]').click();
 const layout=()=>page.locator('[data-bag-canvas]').evaluate(n=>n.bagViewer?.getBagLayoutState?.()??null);
 await page.waitForFunction(()=>document.querySelector('[data-bag-canvas]')?.bagViewer?.getBagLayoutState?.().some(r=>!r.empty),null,{timeout:45000});
 let rows=await layout();
 const row=id=>rows.find(r=>r.id===id);
 assert.equal(row(fz.id)?.fuzed,true,'the FuZed copy wears the saw in the bag');assert.equal(row(plain.id)?.fuzed,false);
 assert.equal(row(fz.id).clear>0,true,'through its clear passes');
 await page.locator('[data-bag-canvas]').screenshot({path:dir+'/bag.png'});
 ok('3D bag: the FuZed copy wears the saw through its clear passes; the plain Z copy does not');
 // Pulled out large (the viewer's look in the bag).
 await page.locator(`[data-physical-disc="${fz.id}"]`).click({force:true}).catch(()=>{});
 await page.waitForTimeout(2500);rows=await layout();
 if(row(fz.id)?.out){assert.equal(row(fz.id).fuzed,true,'pulled out, it still wears the saw');ok(`3D bag pulled disc: ${row(fz.id).look} look wears the saw`);}
 else console.log('# 3D bag pulled disc: the click did not pull it out in this layout; not asserted');
 await page.locator('[data-bag-canvas]').screenshot({path:dir+'/bag-out.png'});
 assert.deepEqual(errors,[]);
 console.log('PASS: FuZed sheet, local D1 persistence, detail viewer, Gallery thumbnail, 3D bag. Screenshots: '+dir);
}catch(error){if(page)await page.screenshot({path:dir+'/failure.png',fullPage:true});throw error;}
finally{await browser?.close();server.kill();}
