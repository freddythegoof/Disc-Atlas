// Overmold dual opacity (docs/overmold-dual-opacity.md), no browser: a clear overmold copy keeps a rim opacity of its own beside
// the flight plate's finish_opacity, a one-piece mold never does, a copy saved with one value draws both parts at it, and the
// migration leaves every row following its plate. Run with `node --test tests/overmold-opacity.mjs`. The sheet and the
// renderers are tests/overmold-opacity-browser.mjs.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {DatabaseSync} from 'node:sqlite';
import fs from 'node:fs';
import {createPublicWorker} from '../workers/public.mjs';
import {FINISH_OPACITY,renderFinish,rimOpacityOf,clearSplit,validateDiscDetails} from '../public/bag-values.js';
import catalog from '../public/data.json' with {type:'json'};
import plastics from '../source-data/bag-plastics.json' with {type:'json'};

const MIGRATION='migrations/accounts/0020_rim_opacity.sql';
function setup() {
 const db=new DatabaseSync(':memory:');
 for(const file of fs.readdirSync('migrations/accounts').sort())db.exec(fs.readFileSync('migrations/accounts/'+file,'utf8'));
 const DB={async batch(statements){const results=[];for(const s of statements)results.push(await s.run());return results;},prepare(sql){let args=[];return {bind(...values){args=values;return this;},async first(){return db.prepare(sql).get(...args)||null;},async all(){return {results:db.prepare(sql).all(...args)};},async run(){return {meta:{changes:db.prepare(sql).run(...args).changes}};}};}};
 const worker=createPublicWorker();
 const call=(path='/api/bag',method='GET',data,{cookie='x'.repeat(43)}={})=>worker.fetch(new Request('https://atlas.example'+path,{method,headers:{Cookie:'__Host-atlas-session='+cookie,Origin:'https://atlas.example','Content-Type':'application/json','X-Atlas-CSRF':'csrf'},...(data===undefined?{}:{body:JSON.stringify(data)})}),{DB});
 const user=async(id,token)=>{
  const hash=Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token))).toString('base64url');
  db.prepare('INSERT INTO auth_users VALUES (?,?,?,?,?,?)').run(id,'google-'+id,id+'@example.com',id,1,1);
  db.prepare('INSERT INTO auth_sessions VALUES (?,?,?,?)').run(hash,id,'csrf',2000000000);
 };
 return {db,call,user,close:()=>db.close()};
}
// MVP Volt: an overmold (disc3d/overmold.mjs). Discraft Buzzz: one piece.
const VOLT='9668fc736651',BUZZZ='7446eb39abe5';
const overmold={mold_id:VOLT,plastic:'Neutron',wear:10,weight_g:173,notes:'',color:'#d8f0ff',finish:'clear',pocket:'main'};
const onePiece={mold_id:BUZZZ,plastic:'Z',wear:10,weight_g:175,notes:'',color:'#0984a8',finish:'clear',pocket:'main'};
const row=(s,id)=>({...s.db.prepare('SELECT finish,finish_opacity,rim_opacity FROM bag_discs WHERE id=?').get(id)});
const mold=id=>catalog.discs.find(d=>d.id===id);

test('the validator keeps a rim opacity on a clear overmold only, 0 to 100', () => {
 const base={...overmold,in_bag:true};
 assert.equal(validateDiscDetails(base,mold(VOLT),plastics).rim_opacity,null);
 for(const value of [0,1,FINISH_OPACITY.today,99,100])assert.equal(validateDiscDetails({...base,finish_opacity:10,rim_opacity:value},mold(VOLT),plastics).rim_opacity,value);
 for(const value of [-1,101,50.5,'50','',true,{}])assert.throws(()=>validateDiscDetails({...base,rim_opacity:value},mold(VOLT),plastics),/rim opacity/,String(value));
 // Opaque, or a one-piece mold: always null, whatever is sent.
 assert.equal(validateDiscDetails({...base,finish:'opaque',rim_opacity:60},mold(VOLT),plastics).rim_opacity,null);
 assert.equal(validateDiscDetails({...onePiece,in_bag:true,finish_opacity:20,rim_opacity:90},mold(BUZZZ),plastics).rim_opacity,null);
 assert.equal(validateDiscDetails({...onePiece,in_bag:true,finish_opacity:20,rim_opacity:90},mold(BUZZZ),plastics).finish_opacity,20);
});

test('a rim opacity persists through edits, moves and fresh reads; an older client keeps it; going opaque clears it', async () => {
 const s=setup();try {
  await s.user('u1','x'.repeat(43));await s.user('u2','y'.repeat(43));
  const response=await s.call('/api/bag/discs','POST',{...overmold,finish_opacity:10,rim_opacity:100});
  assert.equal(response.status,201);
  const disc=(await response.json()).disc,path='/api/bag/discs/'+disc.id;
  assert.equal(disc.finish_opacity,10);assert.equal(disc.rim_opacity,100);
  assert.equal((await s.call(path,'PATCH',{in_bag:false})).status,200);
  // An edit that does not mention it (a client from before the rim slider) keeps it.
  assert.equal((await s.call(path,'PUT',{...overmold,finish_opacity:10,notes:'Storage'})).status,200);
  for(const route of ['/api/bag','/api/bag/discs',path]){
   const data=await (await s.call(route)).json(),saved=data.disc||data.discs.find(d=>d.id===disc.id);
   assert.equal(saved.rim_opacity,100,route);assert.equal(saved.finish_opacity,10,route);
  }
  for(const rim_opacity of [-1,101,1.5,'60'])assert.equal((await s.call(path,'PUT',{...overmold,rim_opacity})).status,400);
  // The reverse look: opaque plate, clear rim.
  assert.equal((await s.call(path,'PUT',{...overmold,finish_opacity:100,rim_opacity:5})).status,200);
  assert.deepEqual(row(s,disc.id),{finish:'clear',finish_opacity:100,rim_opacity:5});
  // Back to following the plate: null.
  assert.equal((await s.call(path,'PUT',{...overmold,finish_opacity:60,rim_opacity:null})).status,200);
  assert.deepEqual(row(s,disc.id),{finish:'clear',finish_opacity:60,rim_opacity:null});
  assert.equal((await s.call(path,'PUT',{...overmold,finish:'opaque',finish_opacity:60,rim_opacity:20})).status,200);
  assert.deepEqual(row(s,disc.id),{finish:'opaque',finish_opacity:null,rim_opacity:null});
  // A one-piece copy never stores one.
  const plain=(await (await s.call('/api/bag/discs','POST',{...onePiece,finish_opacity:20,rim_opacity:90})).json()).disc;
  assert.equal(plain.rim_opacity,null);assert.equal(plain.finish_opacity,20);
  assert.equal((await s.call(path,'PUT',{...overmold,rim_opacity:10},{cookie:'y'.repeat(43)})).status,404);
 }finally{s.close();}
});

test('the migration leaves every row following its plate and accepts only whole numbers from 0 to 100', () => {
 const db=new DatabaseSync(':memory:');try {
  for(const file of fs.readdirSync('migrations/accounts').sort().filter(f=>f<'0020'))db.exec(fs.readFileSync('migrations/accounts/'+file,'utf8'));
  db.prepare('INSERT INTO auth_users VALUES (?,?,?,?,?,?)').run('u','g','a@example.com','A',1,1);
  for(const [id,finish,opacity] of [['a','opaque',null],['b','clear',null],['c','clear',70]])db.prepare('INSERT INTO bag_discs(id,user_id,mold_id,plastic,wear,weight_g,color,added_at,finish,finish_opacity) VALUES (?,?,?,?,?,?,?,?,?,?)').run(id,'u',VOLT,'Neutron',10,175,'#d8f0ff','2026-12-08T00:00:00Z',finish,opacity);
  const before=db.prepare('SELECT * FROM bag_discs ORDER BY id').all();
  db.exec(fs.readFileSync(MIGRATION,'utf8'));
  const after=db.prepare('SELECT * FROM bag_discs ORDER BY id').all();
  after.forEach(({rim_opacity,...disc},index)=>{assert.equal(rim_opacity,null);assert.deepEqual(disc,{...before[index]});});
  // Read back through the app, each saved copy draws both parts at its one value.
  assert.deepEqual(after.map(rimOpacityOf),[null,null,70]);
  for(const bad of [-1,101,1.5,'high'])assert.throws(()=>db.prepare('UPDATE bag_discs SET rim_opacity=?').run(bad),String(bad));
  for(const good of [0,100,null])db.prepare('UPDATE bag_discs SET rim_opacity=?').run(good);
 }finally{db.close();}
});

test('a saved single value draws both parts at it; each part is opaque only at 100', () => {
 // Migration: no rim_opacity, so the rim takes the plate's.
 assert.equal(rimOpacityOf({finish:'clear',finish_opacity:45}),45);
 assert.equal(rimOpacityOf({finish:'clear',finish_opacity:null}),null);
 assert.equal(rimOpacityOf({finish:'clear'}),null);
 assert.equal(rimOpacityOf({finish:'clear',finish_opacity:45,rim_opacity:100}),100);
 assert.equal(rimOpacityOf({finish:'opaque',finish_opacity:45,rim_opacity:10}),null);
 // The whole disc is opaque only when both parts are at 100.
 assert.equal(renderFinish({finish:'clear',finish_opacity:100}),'opaque');
 assert.equal(renderFinish({finish:'clear',finish_opacity:100,rim_opacity:100}),'opaque');
 assert.equal(renderFinish({finish:'clear',finish_opacity:100,rim_opacity:20}),'clear');
 assert.equal(renderFinish({finish:'clear',finish_opacity:20,rim_opacity:100}),'clear');
 for(const finish_opacity of [null,undefined,0,99])assert.equal(renderFinish({finish:'clear',finish_opacity,rim_opacity:null}),'clear');
 // The renderers' split: a clear plate under an opaque rim, the reverse, and one value for both.
 assert.deepEqual(clearSplit('clear',{overmold:true,opacity:10,rimOpacity:100}),{plate:true,rim:false,opacity:10,rimOpacity:100});
 assert.deepEqual(clearSplit('clear',{overmold:true,opacity:100,rimOpacity:5}),{plate:false,rim:true,opacity:100,rimOpacity:5});
 assert.deepEqual(clearSplit('clear',{overmold:true,opacity:60}),{plate:true,rim:true,opacity:60,rimOpacity:60});
 assert.deepEqual(clearSplit('clear',{overmold:true,opacity:null,rimOpacity:null}),{plate:true,rim:true,opacity:null,rimOpacity:null});
 assert.deepEqual(clearSplit('opaque',{overmold:true,opacity:10,rimOpacity:10}),{plate:false,rim:false,opacity:10,rimOpacity:10});
 // A one-piece disc: its plate (and any band) alone, as before, whatever a rim value says.
 assert.deepEqual(clearSplit('clear',{opacity:40,rimOpacity:100}),{plate:true,rim:false,opacity:40,rimOpacity:null});
 assert.deepEqual(clearSplit('clear',{opacity:null}),{plate:true,rim:false,opacity:null,rimOpacity:null});
});
