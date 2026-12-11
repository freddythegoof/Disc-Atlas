import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import vm from 'node:vm';
import {isHalo} from '../public/disc3d/halo.mjs';
import {isFuzed} from '../public/disc3d/fuzed.mjs';
import {keepSnapshotAsset} from '../public/disc-photo.mjs';
import {seeThroughPlastic} from '../public/bag-values.js';

// Exercise the production handler with controlled async boundaries. The DOM and
// network are doubles; neither save/retry logic nor thumbnail scheduling is copied.
const bagSource=readFileSync(new URL('../public/my-bag.js',import.meta.url),'utf8');
function sourceBetween(start,end){
 const first=bagSource.indexOf(start),last=bagSource.indexOf(end,first);
 assert.ok(first>=0&&last>first,`Production source boundary missing: ${start}`);
 return bagSource.slice(first,last);
}
const saveSource=sourceBetween("$('#addDiscForm').addEventListener('submit'",'function updateRimColor()');
const apiSource=sourceBetween('async function api(','async function loadBag()');
const closeSource=sourceBetween("$('#addDiscDialog').addEventListener('close'",'\n');
const deferred=()=>{let resolve;const promise=new Promise(r=>resolve=r);return {promise,resolve};};
const photoResponse=()=>({ok:true,json:async()=>({texture_key:'saved-photo.webp'})});

function editorFixture({photoValue=async()=> 'processed-photo',upload=async()=>photoResponse()}={}){
 const nodes=new Map(),calls=[],counts={refreshes:0,renders:0,closes:0};
 const node=selector=>{
  if(!nodes.has(selector)){
   const listeners=new Map();
   nodes.set(selector,{
    value:'bag',hidden:true,textContent:'',disabled:false,
    addEventListener(type,fn){listeners.set(type,fn);},
    emit(type,event={}){return listeners.get(type)?.(event);},
    close(){counts.closes++;this.emit('close');},
   });
  }
  return nodes.get(selector);
 };
 const context={
  DOMException,generation:0,discEditSequence:0,
  account:{user:{id:'owner-a'},csrfToken:'owner-a-token'},
  editing:null,items:[],loading:false,active:false,plastics:{},rimCustomized:false,
  photoEditor:{changed:true,value:photoValue,reset(){},pendingAsset(){return null;},async keepAsset(){return null;}},
  colorHint:()=>({textContent:''}),colorBeforePhoto:null,photoColor:null,
  mold:()=>({}),validateDiscDetails:()=>({mold_id:'mold',notes:'Owner A notes'}),isHalo,isFuzed,finishChoice:()=>'opaque',opacityChoice:()=>null,stampChoice:()=>({stamp_ink:null,stamp_finish:null}),
  render(){counts.renders++;},status(){},loadBag(){counts.refreshes++;},name:()=> 'Disc',
  async fetch(url,options){
   calls.push({url,...options});
   if(url.endsWith('/photo'))return upload();
   return {ok:true,json:async()=>({disc:{id:'saved-disc',mold_id:'mold'}})};
  },
  $:node,
 };
 vm.createContext(context);
 vm.runInContext(apiSource+'\n'+closeSource+'\n'+saveSource,context);
 return {
  context,calls,counts,node,
  submit:()=>node('#addDiscForm').emit('submit',{preventDefault(){}}),
  close:()=>node('#addDiscDialog').close(),
 };
}

test('account switch during photo compression prevents all save requests',async()=>{
 const compression=deferred(),f=editorFixture({photoValue:()=>compression.promise});
 const saving=f.submit();
 f.context.generation++;
 f.context.account={user:{id:'owner-b'},csrfToken:'owner-b-token'};
 compression.resolve('owner-a-photo');
 await saving;
 assert.equal(f.calls.length,0);
 assert.equal(f.context.items.length,0);
 assert.equal(f.counts.refreshes,0);
});

test('photo attachment keeps the captured rim sample when photo controls change during disc save',async()=>{
 for(const changedSample of ['#e4e8ec',null]){
  const wait=deferred(),started=deferred(),f=editorFixture(),fetch=f.context.fetch;
  f.context.photoEditor.photoRimColor='#101418';
  f.context.fetch=async(url,options)=>{
   if(!url.endsWith('/photo')){started.resolve();await wait.promise;}
   return fetch(url,options);
  };
  const saving=f.submit();await started.promise;
  f.context.photoEditor.photoRimColor=changedSample;wait.resolve();await saving;
  const upload=f.calls.find(c=>c.url.endsWith('/photo'));
  assert.equal(upload.headers['X-Atlas-Photo-Rim-Color'],'#101418','sample belongs to the captured blob');
 }
});

test('a one-piece photo sends its band sample only for a Halo copy, and an overmold rim sample wins',async()=>{
 for(const [plastic,rim,expected] of [['Halo Star',null,'#2f5fb8'],['Star',null,''],['Halo Star','#101418','#101418']]){
  const f=editorFixture();
  f.context.validateDiscDetails=()=>({mold_id:'mold',plastic,notes:''});
  Object.assign(f.context.photoEditor,{photoRimColor:rim,bandColor:'#2f5fb8'});
  await f.submit();
  assert.equal(f.calls.find(c=>c.url.endsWith('/photo')).headers['X-Atlas-Photo-Rim-Color'],expected,plastic+' / '+rim);
 }
});

// FuZed (docs/fuzed-construction.md): the band is the rim plastic, so a FuZed copy sends its saw sample (the band's most
// saturated group) and never the band as its plate's true colour.
test('a FuZed photo sends its saw sample as its rim and no true colour; other copies keep theirs',async()=>{
 for(const [plastic,rim,truth] of [['Jawbreaker Z FuZed','#e4ef1c',''],['Z FuZed','#e4ef1c',''],['Z','','#c0c4be']]){
  const f=editorFixture();
  f.context.validateDiscDetails=()=>({mold_id:'mold',plastic,notes:''});
  Object.assign(f.context.photoEditor,{photoRimColor:null,bandColor:'#d0d2ce',sawColor:'#e4ef1c',photoTrueColor:'#c0c4be'});
  await f.submit();
  const headers=f.calls.find(c=>c.url.endsWith('/photo')).headers;
  assert.equal(headers['X-Atlas-Photo-Rim-Color'],rim,plastic);assert.equal(headers['X-Atlas-Photo-True-Color'],truth,plastic);
 }
});

test('network failure preserves the saved copy and successful retry updates exactly one item',async()=>{
 let attempts=0;
 const f=editorFixture({upload:async()=>{
  if(++attempts===1)throw Error('Connection lost');
  return photoResponse();
 }});
 await f.submit();
 assert.equal(f.context.items.length,1);
 assert.equal(f.context.items[0].id,'saved-disc');
 assert.equal(f.context.editing.id,'saved-disc');
 assert.equal(f.node('#addDiscStatus').textContent,'Disc saved. Its photo could not save; try again.');
 assert.equal(f.counts.closes,0);
 await f.submit();
 assert.equal(f.context.items.length,1);
 assert.equal(f.context.items[0].texture_key,'saved-photo.webp');
 assert.deepEqual(f.calls.map(({method,url})=>`${method} ${url}`),[
  'POST /api/bag/discs','PUT /api/bag/discs/saved-disc/photo',
  'PUT /api/bag/discs/saved-disc','PUT /api/bag/discs/saved-disc/photo',
 ]);
 assert.equal(f.counts.closes,1);
});

test('closing the editor during photo compression prevents all save requests',async()=>{
 const compression=deferred(),f=editorFixture({photoValue:()=>compression.promise});
 const saving=f.submit();
 f.close();
 compression.resolve('stale-photo');
 await saving;
 assert.equal(f.calls.length,0);
 assert.equal(f.context.items.length,0);
});

test('an edge error page instead of JSON reports the saved disc and retry still updates it',async()=>{
 let attempts=0;
 const f=editorFixture({upload:async()=>++attempts===1?{ok:false,status:502,json:async()=>{throw new SyntaxError('Unexpected token <');}}:photoResponse()});
 await f.submit();
 assert.equal(f.node('#addDiscStatus').textContent,'Disc saved. Its photo could not save; try again.');
 assert.equal(f.counts.refreshes,1,'reconciles with the server copy');
 await f.submit();
 assert.equal(f.context.items.length,1);
 assert.equal(f.context.items[0].texture_key,'saved-photo.webp');
});

for(const reopen of [false,true])test(`${reopen?'reopening':'closing'} the editor during photo upload reconciles without changing the newer editor`,async()=>{
 const started=deferred(),response=deferred();
 const f=editorFixture({upload:()=>{started.resolve();return response.promise;}});
 const saving=f.submit();
 await started.promise;
 assert.equal(f.context.items.length,1,'Metadata must be visible before upload finishes');
 f.close();
 const nextDisc={id:'other-disc',mold_id:'other-mold'};
 if(reopen){
  // The next opening owns a new sequence and its own current physical copy.
  f.context.discEditSequence++;
  f.context.editing=nextDisc;
  f.node('#addDiscStatus').textContent='New editor status';
  f.node('#saveDisc').disabled=true;
 }
 response.resolve(photoResponse());
 await saving;
 assert.equal(f.counts.refreshes,1);
 assert.equal(f.counts.closes,1,'Old completion must not close the newer editor');
 if(reopen){
  assert.equal(f.context.editing,nextDisc);
  assert.equal(f.node('#addDiscStatus').textContent,'New editor status');
  assert.equal(f.node('#saveDisc').disabled,true);
 }
});

test('account switch during photo upload does not reconcile into the new account',async()=>{
 const started=deferred(),response=deferred();
 const f=editorFixture({upload:()=>{started.resolve();return response.promise;}});
 const saving=f.submit();
 await started.promise;
 f.context.generation++;
 f.context.account={user:{id:'owner-b'},csrfToken:'owner-b-token'};
 f.context.items=[];
 response.resolve(photoResponse());
 await saving;
 assert.equal(f.context.items.length,0);
 assert.equal(f.counts.refreshes,0);
 assert.equal(f.counts.closes,0);
});

// thumbnails.mjs runs as a plain script here: drop every import and stand in for what they provided.
const thumbnailsSource=()=>readFileSync(new URL('../public/disc3d/thumbnails.mjs',import.meta.url),'utf8')
 .replace(/^import[^\n]*\n/gm,'').replace('export function','function');
// No catalog stamp asset, so no stamp texture or shape lookup is needed.
const stampStubs={
 catalogStampAsset:()=>null,
 // No disc here is in its game-asset look (photo-stamps.mjs): every photo stays a photo.
 photoStampFor:()=>null,
 stampTexture:()=>{throw new Error('stampTexture is not expected here');},
 shapeForDisc:()=>{throw new Error('shapeForDisc is not expected here');},
 shapeFrame:()=>{throw new Error('shapeFrame is not expected here');},
};

test('photo readiness redraws only intersecting thumbnails with the matching URL',async()=>{
 const source=thumbnailsSource();
 let observer,onPhoto,nextFrame=0;
 const frames=new Map(),rendered=[];
 const host=(id,url)=>({
  id,dataset:{discThumbnail:id,photoUrl:url,plateColor:'red'},isConnected:true,classList:{add(){}},replaceChildren(){},
  checkVisibility:()=>true,getBoundingClientRect:()=>({width:64}),
 });
 const visible=host('visible-a','photo-a'),offscreen=host('offscreen-a','photo-a'),other=host('visible-b','photo-b');
 const context={...stampStubs,
  performance:{now:()=>0},
  document:{createElement:()=>({style:{},setAttribute(){},getContext:()=>({drawImage(){}})})},
  // Every photo here is still loading, so each render returns its placeholder.
  getAtlasArt:async()=>({render:disc=>{rendered.push(disc.id);return {canvas:{},px:64,fill:.9,pending:true};}}),
  window:{addEventListener:(type,fn)=>{if(type==='atlas-photo-ready')onPhoto=fn;},removeEventListener(){}},
  requestAnimationFrame:fn=>{frames.set(++nextFrame,fn);return nextFrame;},
  cancelAnimationFrame:id=>frames.delete(id),
  IntersectionObserver:class{constructor(fn){observer=fn;}observe(){}unobserve(){}disconnect(){}},
 };
 vm.createContext(context);vm.runInContext(source,context);
 context.observeThumbnails({querySelectorAll:()=>[visible,offscreen,other]},id=>({id}));
 const flush=async()=>{
  await Promise.resolve();await Promise.resolve();
  while(frames.size){const [id,fn]=frames.entries().next().value;frames.delete(id);fn();}
 };
 observer([{target:visible,isIntersecting:true},{target:offscreen,isIntersecting:false},{target:other,isIntersecting:true}]);
 await flush();
 rendered.length=0;
 onPhoto({detail:{url:'photo-a'}});
 await flush();
 assert.deepEqual(rendered,['visible-a']);
 rendered.length=0;
 observer([{target:visible,isIntersecting:false}]);
 onPhoto({detail:{url:'photo-a'}});
 await flush();
 assert.deepEqual(rendered,[]);
});

test('finished thumbnails stop being observed; only a loading photo stays watched',async()=>{
 const source=thumbnailsSource();
 let observer,onPhoto,nextFrame=0;const frames=new Map(),unobserved=[],rendered=[];
 const canvas=()=>({width:0,height:0,style:{},setAttribute(){},getContext:()=>({drawImage(){}})});
 const host=(id,url)=>({id,dataset:{discThumbnail:id,photoUrl:url,plateColor:'red'},isConnected:true,classList:{add(){}},replaceChildren(){},
  checkVisibility:()=>true,getBoundingClientRect:()=>({width:64})});
 const plain=host('plain',''),loading=host('loading','photo-a');let ready=false;
 const context={...stampStubs,
  performance:{now:()=>0},document:{createElement:canvas},
  getAtlasArt:async()=>({render:disc=>{rendered.push(disc.id);return {canvas:canvas(),px:64,fill:.9,pending:!!disc.photoURL&&!ready};}}),
  window:{addEventListener:(type,fn)=>{if(type==='atlas-photo-ready')onPhoto=fn;},removeEventListener(){}},
  requestAnimationFrame:fn=>{frames.set(++nextFrame,fn);return nextFrame;},cancelAnimationFrame:id=>frames.delete(id),
  IntersectionObserver:class{constructor(fn){observer=fn;}observe(){}unobserve(el){unobserved.push(el.id);}disconnect(){}},
 };
 vm.createContext(context);vm.runInContext(source,context);
 context.observeThumbnails({querySelectorAll:()=>[plain,loading]},id=>({id}));
 const flush=async()=>{await Promise.resolve();await Promise.resolve();while(frames.size){const [id,fn]=frames.entries().next().value;frames.delete(id);fn();}};
 observer([{target:plain,isIntersecting:true},{target:loading,isIntersecting:true}]);await flush();
 assert.deepEqual(unobserved,['plain'],'a finished plain disc is no longer observed');
 ready=true;rendered.length=0;onPhoto({detail:{url:'photo-a'}});await flush();
 assert.deepEqual(rendered,['loading']);assert.deepEqual(unobserved,['plain','loading'],'the photo row is released once finished');
 rendered.length=0;onPhoto({detail:{url:'photo-a'}});await flush();assert.deepEqual(rendered,[],'released rows do no further work');
});

// docs/photo-adder-rework.md: a new photo's game asset, made in the sheet, is kept once the photo is saved, under the key
// the upload returned; if it cannot be, the disc and its photo stay saved and the status says why.
test('the game asset made in the sheet is kept with the photo just saved, and its failure never undoes the save',async()=>{
 const kept=[],f=editorFixture();let said='';
 f.context.photoEditor.pendingAsset=blob=>({blob});
 f.context.photoEditor.keepAsset=async(id,key,snapshot)=>{kept.push([id,key,snapshot.blob]);return 'color';};f.context.status=text=>{said=text;};
 await f.submit();
 assert.deepEqual(kept,[['saved-disc','saved-photo.webp','processed-photo']],'kept under the saved key, after the upload');
 assert.equal(f.counts.closes,1);assert.equal(said,'Disc added to Storage.');
 const g=editorFixture();let told='';
 g.context.photoEditor.pendingAsset=blob=>({blob});
 g.context.photoEditor.keepAsset=async()=>{throw Error('No stamp showed up on this photo.');};g.context.status=text=>{told=text;};
 await g.submit();
 assert.equal(g.context.items[0].texture_key,'saved-photo.webp','the photo stays saved');assert.equal(g.counts.closes,1);
 assert.match(told,/^Disc added to Storage\. Its game asset could not be saved: No stamp showed up on this photo\./);
});

// PR #49, Codex round 1: the photo can be replaced or adjusted while its save is in flight. The asset kept is the one
// taken with the uploaded photo's bytes before the first request, never the one the sheet holds by the time the photo's
// key comes back, so photo A is never saved with photo B's stamp.
test('a photo replaced while its save is in flight keeps the uploaded photo’s own asset',async()=>{
 const upload=deferred(),kept=[],asked=[];
 const f=editorFixture({photoValue:async()=> 'photo-A',upload:()=>upload.promise});
 // The editor's live state: photo A with its asset, until the user replaces it mid-save.
 let live={blob:'photo-A',asset:'stamp-A'};
 f.context.photoEditor.pendingAsset=blob=>{asked.push({blob,requests:f.calls.length});return live.blob===blob?{blob,asset:live.asset}:null;};
 f.context.photoEditor.keepAsset=async(id,key,snapshot)=>{kept.push({id,key,snapshot,liveNow:live.asset});return 'color';};
 const saving=f.submit();
 await new Promise(r=>setTimeout(r));
 assert.deepEqual(asked,[{blob:'photo-A',requests:0}],'the asset is taken with the photo, before any save request');
 assert.equal(f.calls.at(-1)?.body,'photo-A','photo A is uploading');
 live={blob:'photo-B',asset:'stamp-B'};
 upload.resolve(photoResponse());await saving;
 assert.equal(kept.length,1);
 assert.deepEqual(kept[0].snapshot,{blob:'photo-A',asset:'stamp-A'},'photo A keeps its own stamp');
 assert.equal(kept[0].key,'saved-photo.webp');assert.equal(kept[0].liveNow,'stamp-B','even though the sheet now holds photo B');
});

// PR #50, Codex round 1: a game asset is made from two inputs besides the photo, the finish and whether the plastic is
// see-through (a Champion's pen ghost is left out, docs/stamp-look-extraction.md). Both are captured with the photo when
// Save is pressed. An asset made from other inputs is made again from the captured ones, never from the sheet as it is
// by the time the photo's key comes back. The keep step is the production one (disc-photo.mjs keepSnapshotAsset).
function assetJob(inputs){
 const job={},made=(clear,seeThrough)=>{const asset={clear,seeThrough,state:'made',result:{color:true,madeFor:seeThrough?'see-through':'opaque'}};asset.promise=Promise.resolve(asset);return asset;};
 job.asset=made(inputs.clear,inputs.seeThrough);
 const remakes=[];
 return {job,remakes,remake:(j,snapshot)=>{remakes.push({clear:snapshot.clear,seeThrough:snapshot.seeThrough});j.asset=made(snapshot.clear,snapshot.seeThrough);}};
}
test('a plastic switched between Make and Save, or during the save, keeps the asset made for the plastic Save captured',async()=>{
 // The sheet's live state: the plastic (and finish) the user has chosen right now.
 let plastic='Star',finish='opaque';
 const sheet=()=>({clear:finish==='clear',seeThrough:seeThroughPlastic(plastic,finish)});
 // The asset was made when the photo was prepared, on Star.
 const made=assetJob(sheet());
 const upload=deferred(),kept=[];
 const f=editorFixture({photoValue:async()=> 'photo-A',upload:()=>upload.promise});
 // The user switches to Proto Glow Champion, then presses Save: the snapshot captures it.
 plastic='Proto Glow Champion';
 f.context.photoEditor.pendingAsset=blob=>({job:made.job,blob,look:'color',...sheet()});
 f.context.photoEditor.keepAsset=(id,key,snapshot)=>keepSnapshotAsset(snapshot,{remake:made.remake,save:async(result,look)=>{kept.push({id,key,look,madeFor:result.madeFor});}});
 const saving=f.submit();
 await new Promise(r=>setTimeout(r));
 // Mid-upload, the user switches back to Star: the sheet no longer says see-through.
 plastic='Star';
 upload.resolve(photoResponse());await saving;
 assert.deepEqual(made.remakes,[{clear:false,seeThrough:true}],'made again once, from the captured plastic, not the live one');
 assert.deepEqual(kept,[{id:'saved-disc',key:'saved-photo.webp',look:'color',madeFor:'see-through'}],'the asset kept is the Champion one');
});
test('an asset already made for the captured plastic and finish is kept as made, whatever the sheet says later',async()=>{
 for(const inputs of [{clear:false,seeThrough:true},{clear:true,seeThrough:true},{clear:false,seeThrough:false}]){
  const made=assetJob(inputs),kept=[],before=made.job.asset;
  const look=await keepSnapshotAsset({job:made.job,blob:'photo-A',look:'color',...inputs},{remake:made.remake,save:async result=>{kept.push(result);}});
  assert.equal(look,'color');assert.deepEqual(made.remakes,[],'no remake: '+JSON.stringify(inputs));
  assert.equal(kept[0],before.result,'the asset made is the one kept');
 }
 // Either input alone differing makes it again, with both captured values.
 for(const [madeWith,captured] of [[{clear:false,seeThrough:true},{clear:false,seeThrough:false}],[{clear:false,seeThrough:false},{clear:true,seeThrough:true}],[{clear:true,seeThrough:true},{clear:false,seeThrough:true}]]){
  const made=assetJob(madeWith);
  await keepSnapshotAsset({job:made.job,blob:'photo-A',look:'asset',...captured},{remake:made.remake,save:async()=>{}});
  assert.deepEqual(made.remakes,[captured],JSON.stringify(madeWith)+' saved as '+JSON.stringify(captured));
 }
 // A failed make is not retried here: its error is reported, and the photo stays saved.
 const failed=assetJob({clear:false,seeThrough:false});failed.job.asset.state='failed';failed.job.asset.error='No stamp showed up on this photo.';
 await assert.rejects(keepSnapshotAsset({job:failed.job,blob:'photo-A',look:'color',clear:false,seeThrough:true},{remake:failed.remake,save:async()=>{}}),/No stamp showed up/);
 assert.deepEqual(failed.remakes,[]);
});
