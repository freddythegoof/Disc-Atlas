import assert from 'node:assert/strict';
import {test} from 'node:test';
import {DatabaseSync} from 'node:sqlite';
import fs from 'node:fs';
import {createPublicWorker} from '../workers/public.mjs';
import {bagSlots} from '../public/bag-values.js';
import catalog from '../public/data.json' with {type:'json'};

function setup() {
 const db = new DatabaseSync(':memory:');
 for (const file of fs.readdirSync('migrations/accounts').sort()) db.exec(fs.readFileSync('migrations/accounts/' + file, 'utf8'));
 const DB = {async batch(statements) {db.exec('BEGIN');try {const results=[];for(const s of statements)results.push(await s.run());db.exec('COMMIT');return results;}catch(error){db.exec('ROLLBACK');throw error;}},prepare(sql) {let args = []; return {bind(...values) {args = values; return this;}, async first() {return db.prepare(sql).get(...args) || null;}, async all() {return {results: db.prepare(sql).all(...args)};}, async run() {return {meta: {changes: db.prepare(sql).run(...args).changes}};}};}};
 const worker = createPublicWorker();
 const call = (path = '/api/bag', method = 'GET', data, {cookie = 'x'.repeat(43), csrf = 'csrf', origin = 'https://atlas.example', contentType = 'application/json'} = {}) => worker.fetch(new Request('https://atlas.example' + path, {method, headers: {Cookie: '__Host-atlas-session=' + cookie, Origin: origin, 'Content-Type': contentType, 'X-Atlas-CSRF': csrf, 'oai-authenticated-user-id': 'u2'}, ...(data === undefined ? {} : {body: JSON.stringify(data)})}), {DB});
 const user = async (id, token) => {
  const hash = Buffer.from(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token))).toString('base64url');
  db.prepare('INSERT INTO auth_users VALUES (?,?,?,?,?,?)').run(id, 'google-' + id, id + '@example.com', id, 1, 1);
  db.prepare('INSERT INTO auth_sessions VALUES (?,?,?,?)').run(hash, id, 'csrf', 2000000000);
 };
 return {db, call, user, close: () => db.close()};
}
const item = {mold_id: '7446eb39abe5', plastic: 'ESP', wear: 10, weight_g: 180, notes: ''};
async function fixture() {const s = setup(); await s.user('u1', 'x'.repeat(43)); await s.user('u2', 'y'.repeat(43)); return s;}

test('a saved disc naming a folded approval resolves to the surviving record',async()=>{
 const folded='3bd98a3bc639',surviving='3d70ef38ff0e';
 assert.equal(catalog.meta.idAliases[folded],surviving);
 assert.ok(!catalog.discs.some(d=>d.id===folded));
 const s=await fixture();try{
  const save=(id,mold)=>s.db.prepare("INSERT INTO bag_discs(id,user_id,mold_id,plastic,wear,weight_g,added_at) VALUES (?,?,?,?,?,?,?)").run(id,'u1',mold,'C-Line',10,175,'2026-01-01T00:00:00.000Z');
  save('old-fd1',folded);const path='/api/bag/discs/old-fd1',stored=()=>s.db.prepare('SELECT mold_id FROM bag_discs WHERE id=?').get('old-fd1').mold_id;
  // Reads never hand the app the folded ID, and they leave the saved row alone: no migration.
  assert.equal((await (await s.call('/api/bag')).json()).discs[0].mold_id,surviving);
  assert.equal((await (await s.call('/api/bag/discs')).json()).discs[0].mold_id,surviving);
  assert.equal((await (await s.call(path)).json()).disc.mold_id,surviving);
  assert.equal(stored(),folded);
  // A partial edit validates against the surviving mold, where a dead reference would refuse it.
  const moved=await s.call(path,'PATCH',{in_bag:false});
  assert.equal(moved.status,200);assert.equal((await moved.json()).disc.mold_id,surviving);
  // A tab opened before the merge still sends the folded ID: it saves, and the row heals.
  const edited=await s.call(path,'PUT',{...item,mold_id:folded,plastic:'C-Line',notes:'Old stamp'});
  assert.equal(edited.status,200);assert.equal((await edited.json()).disc.mold_id,surviving);
  assert.equal(stored(),surviving);
  const added=await s.call('/api/bag/discs','POST',{...item,mold_id:folded,plastic:'C-Line'});
  assert.equal(added.status,201);assert.equal((await added.json()).disc.mold_id,surviving);
  // The alias opens nothing else: an unknown ID is still refused.
  assert.equal((await s.call('/api/bag/discs','POST',{...item,mold_id:'000000000000',plastic:'C-Line'})).status,400);
 }finally{s.close();}
});

test('overmold plate and rim colors persist through edits, storage and fresh reads', async () => {
 const s=await fixture();try {
  const response=await s.call('/api/bag/discs','POST',{...item,mold_id:'761c90d342f5',plastic:'Neutron',color:'#0000FF',rim_color:'#000000'});
  assert.equal(response.status,201);
  const disc=(await response.json()).disc,path='/api/bag/discs/'+disc.id;
  assert.equal(disc.color,'#0000ff');assert.equal(disc.rim_color,'#000000');
  assert.equal(s.db.prepare('SELECT rim_color FROM bag_discs WHERE id=?').get(disc.id).rim_color,'#000000');
  assert.equal((await s.call(path,'PATCH',{in_bag:false})).status,200);
  assert.equal((await s.call(path,'PUT',{...item,mold_id:disc.mold_id,plastic:'Neutron',color:'#0000ff',notes:'Stored backup'})).status,200);
  for(const route of ['/api/bag','/api/bag/discs',path]){
   const data=await (await s.call(route)).json(),saved=data.disc || data.discs[0];
   assert.equal(saved.color,'#0000ff');assert.equal(saved.rim_color,'#000000');assert.equal(saved.in_bag,false);
  }
  assert.equal((await s.call(path,'PUT',{...item,mold_id:disc.mold_id,rim_color:'black'})).status,400);
  assert.equal((await s.call(path,'PUT',{...item,mold_id:disc.mold_id,rim_color:null})).status,200);
  assert.equal((await (await s.call(path)).json()).disc.rim_color,null);
 }finally{s.close();}
});

test('rim color migration preserves existing bag and storage copies with automatic rims', () => {
 const db=new DatabaseSync(':memory:');try {
  const files=fs.readdirSync('migrations/accounts').sort();
  for(const file of files.filter(f=>f<'0008'))db.exec(fs.readFileSync('migrations/accounts/'+file,'utf8'));
  db.prepare('INSERT INTO auth_users VALUES (?,?,?,?,?,?)').run('u','g','a@example.com','A',1,1);
  for(const inBag of [0,1])db.prepare('INSERT INTO bag_discs(id,user_id,mold_id,plastic,wear,weight_g,color,added_at,in_bag) VALUES (?,?,?,?,?,?,?,?,?)').run('d'+inBag,'u','761c90d342f5','Neutron',8,175,'#0000ff','before',inBag);
  const before=db.prepare('SELECT * FROM bag_discs ORDER BY id').all();
  db.exec(fs.readFileSync('migrations/accounts/0008_bag_rim_color.sql','utf8'));
  const after=db.prepare('SELECT * FROM bag_discs ORDER BY id').all();
  after.forEach(({rim_color,...disc},index)=>{assert.equal(rim_color,null);assert.deepEqual(disc,{...before[index]});});
  assert.throws(()=>db.prepare("UPDATE bag_discs SET rim_color='black'").run());
  db.prepare("UPDATE bag_discs SET rim_color='#000000'").run();
  db.prepare("DELETE FROM auth_users WHERE id='u'").run();assert.equal(db.prepare('SELECT COUNT(*) AS n FROM bag_discs').get().n,0);
 }finally{db.close();}
});

// Clear plastics (docs/clear-plastic-discs.md): the copy's finish, Opaque by default, Clear when chosen.
test('a clear finish persists through edits, moves, the lost flow and fresh reads; anything else is refused', async () => {
 const s=await fixture();try {
  const plain=await (await s.call('/api/bag/discs','POST',item)).json();assert.equal(plain.disc.finish,'opaque');
  const response=await s.call('/api/bag/discs','POST',{...item,mold_id:'35a861477cf9',plastic:'Z',color:'#0984A8',finish:'clear'});
  assert.equal(response.status,201);
  const disc=(await response.json()).disc,path='/api/bag/discs/'+disc.id;
  assert.equal(disc.finish,'clear');assert.equal(s.db.prepare('SELECT finish FROM bag_discs WHERE id=?').get(disc.id).finish,'clear');
  // A move, and an edit that does not mention the finish (an older client), keep it.
  assert.equal((await s.call(path,'PATCH',{in_bag:false})).status,200);
  assert.equal((await s.call(path,'PUT',{...item,mold_id:disc.mold_id,plastic:'Z',color:'#0984a8',notes:'Storage'})).status,200);
  for(const route of ['/api/bag','/api/bag/discs',path]){
   const data=await (await s.call(route)).json(),saved=data.disc || data.discs.find(d=>d.id===disc.id);
   assert.equal(saved.finish,'clear');assert.equal(saved.in_bag,false);
  }
  for(const finish of ['glass','Clear','',null,1])assert.equal((await s.call(path,'PUT',{...item,mold_id:disc.mold_id,finish})).status,400,String(finish));
  assert.equal((await (await s.call(path)).json()).disc.finish,'clear');
  assert.equal((await s.call(path,'PUT',{...item,mold_id:disc.mold_id,finish:'opaque'})).status,200);
  assert.equal((await (await s.call(path)).json()).disc.finish,'opaque');
  // Another player's request never reaches it.
  assert.equal((await s.call(path,'PUT',{...item,mold_id:disc.mold_id,finish:'clear'},{cookie:'y'.repeat(43)})).status,404);
 }finally{s.close();}
});

test('the finish migration makes every existing copy opaque and accepts only opaque or clear', () => {
 const db=new DatabaseSync(':memory:');try {
  const files=fs.readdirSync('migrations/accounts').sort();
  for(const file of files.filter(f=>f<'0014'))db.exec(fs.readFileSync('migrations/accounts/'+file,'utf8'));
  db.prepare('INSERT INTO auth_users VALUES (?,?,?,?,?,?)').run('u','g','a@example.com','A',1,1);
  for(const inBag of [0,1])db.prepare("INSERT INTO bag_discs(id,user_id,mold_id,plastic,wear,weight_g,color,added_at,in_bag,texture_key) VALUES (?,?,?,?,?,?,?,?,?,?)").run('d'+inBag,'u','35a861477cf9','Z',10,174,'#0984a8','before',inBag,inBag?null:'0cef6b2f-a6ab-4f1d-beb5-3961903f8804.webp');
  const before=db.prepare('SELECT * FROM bag_discs ORDER BY id').all();
  db.exec(fs.readFileSync('migrations/accounts/0014_disc_finish.sql','utf8'));
  const after=db.prepare('SELECT * FROM bag_discs ORDER BY id').all();
  after.forEach(({finish,...disc},index)=>{assert.equal(finish,'opaque');assert.deepEqual(disc,{...before[index]});});
  for(const bad of ['glass','Clear',''])assert.throws(()=>db.prepare('UPDATE bag_discs SET finish=?').run(bad));
  assert.throws(()=>db.prepare('UPDATE bag_discs SET finish=NULL').run());
  db.prepare("UPDATE bag_discs SET finish='clear'").run();
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM bag_discs WHERE finish='clear'").get().n,2);
 }finally{db.close();}
});

test('lost disc keeps its physical details and leaves bag slots and ordering', async () => {
 const s=await fixture();try {
  const original=(await (await s.call('/api/bag/discs','POST',{...item,notes:'First ace disc',color:'#123456',pocket:'goto',stability_bias:'less_stable'})).json()).disc;
  const path='/api/bag/discs/'+original.id;
  const memorial={status:'lost',lostDate:'2026-10-08',lostCourse:'  Maple Hill  ',lostHole:8,lostStory:'  One last skip.\nStraight into the pond.  '};
  const response=await s.call(path,'PATCH',memorial);assert.equal(response.status,200);
  const lost=(await response.json()).disc;
  for(const key of ['id','mold_id','plastic','wear','weight_g','notes','color','pocket','stability_bias','sort_order','added_at'])assert.equal(lost[key],original[key],key);
  assert.equal(lost.status,'lost');assert.equal(lost.in_bag,false);
  assert.equal(lost.lostDate,'2026-10-08');assert.equal(lost.lostCourse,'Maple Hill');assert.equal(lost.lostHole,8);assert.equal(lost.lostStory,'One last skip.\nStraight into the pond.');
  for(const route of ['/api/bag','/api/bag/discs',path]){
   const data=await (await s.call(route)).json();assert.deepEqual(data.disc || data.discs[0],lost);
  }
  const slots=bagSlots([lost],{main_capacity:2,putter_capacity:2},id=>catalog.discs.find(d=>d.id===id));
  assert.ok([...slots.main,...slots.putter].every(slot=>!slot.item));
  assert.equal((await s.call('/api/bag/order','PUT',{ids:[]})).status,200);
  assert.equal((await s.call('/api/bag/order','PUT',{ids:[lost.id]})).status,409);
  // An old edit or move request must not accidentally resurrect a memorial.
  assert.equal((await s.call(path,'PATCH',{in_bag:true})).status,400);
  assert.equal((await s.call(path,'PUT',{...item,notes:'Still my ace disc'})).status,200);
  const edited=(await (await s.call(path)).json()).disc;assert.equal(edited.status,'lost');assert.equal(edited.lostStory,lost.lostStory);assert.equal(edited.in_bag,false);
 }finally{s.close();}
});

test('found restores the same copy with original data; remove deletes only the memorial row', async () => {
 const s=await fixture();try {
  const original=(await (await s.call('/api/bag/discs','POST',{...item,notes:'Keep this note',color:'#654321',pocket:'putter',stability_bias:'more_stable'})).json()).disc,path='/api/bag/discs/'+original.id;
  assert.equal((await s.call(path,'PATCH',{status:'lost',lostDate:'2026-10-09'})).status,200);
  const lost=(await (await s.call(path)).json()).disc;
  for(const key of ['lostCourse','lostHole','lostStory'])assert.equal(lost[key],null);
  assert.equal((await s.call(path,'PATCH',{status:'active'},{cookie:'y'.repeat(43)})).status,404);
  assert.equal((await s.call(path,'DELETE',undefined,{cookie:'y'.repeat(43)})).status,404);
  const found=await s.call(path,'PATCH',{status:'active'});assert.equal(found.status,200);assert.deepEqual((await found.json()).disc,original);
  assert.equal((await s.call(path,'PATCH',{status:'lost',lostDate:'2026-10-09'})).status,200);
  assert.equal((await s.call(path,'DELETE')).status,200);assert.equal((await s.call(path)).status,404);
  assert.equal(s.db.prepare('SELECT count(*) AS n FROM bag_discs').get().n,0);
 }finally{s.close();}
});

test('lost metadata validates calendar dates and bounded optional fields without partial writes', async () => {
 const s=await fixture();try {
  const disc=(await (await s.call('/api/bag/discs','POST',item)).json()).disc,path='/api/bag/discs/'+disc.id;
  for(const patch of [{status:'missing'},{status:'lost'},{status:'lost',lostDate:''},{status:'lost',lostDate:'2026-02-29'},{status:'lost',lostDate:'2026-04-31'},{status:'lost',lostDate:'10/09/2026'},{status:'lost',lostDate:42},{status:'lost',lostDate:'2026-10-09',lostCourse:4},{status:'lost',lostDate:'2026-10-09',lostCourse:'a'.repeat(161)},{status:'lost',lostDate:'2026-10-09',lostHole:0},{status:'lost',lostDate:'2026-10-09',lostHole:1.5},{status:'lost',lostDate:'2026-10-09',lostHole:'8'},{status:'lost',lostDate:'2026-10-09',lostStory:[]},{status:'lost',lostDate:'2026-10-09',lostStory:'a'.repeat(1201)},{lostStory:'No status'}]){
   assert.equal((await s.call(path,'PATCH',patch)).status,400,JSON.stringify(patch));
   assert.deepEqual((await (await s.call(path)).json()).disc,disc);
  }
  assert.equal((await s.call(path,'PATCH',{status:'lost',lostDate:'2024-02-29',lostCourse:' ',lostHole:null,lostStory:' '})).status,200);
  const lost=(await (await s.call(path)).json()).disc;assert.equal(lost.lostCourse,null);assert.equal(lost.lostStory,null);
  assert.throws(()=>s.db.prepare('UPDATE bag_discs SET in_bag=1').run());
 }finally{s.close();}
});

test('memorial migration preserves existing bag and storage copies and account cascade', () => {
 const db=new DatabaseSync(':memory:');try {
  const files=fs.readdirSync('migrations/accounts').sort();
  for(const f of files.filter(f=>f<'0007'))db.exec(fs.readFileSync('migrations/accounts/'+f,'utf8'));
  db.prepare('INSERT INTO auth_users VALUES (?,?,?,?,?,?)').run('u','g','a@example.com','A',1,1);
  for(const inBag of [0,1])db.prepare('INSERT INTO bag_discs(id,user_id,mold_id,plastic,wear,weight_g,notes,added_at,in_bag) VALUES (?,?,?,?,?,?,?,?,?)').run('d'+inBag,'u',item.mold_id,'ESP',8,175,'Keep me','before',inBag);
  const before=db.prepare('SELECT * FROM bag_discs ORDER BY id').all();
  for(const f of files.filter(f=>f>='0007'))db.exec(fs.readFileSync('migrations/accounts/'+f,'utf8'));
  const after=db.prepare('SELECT * FROM bag_discs ORDER BY id').all();
  for(let i=0;i<before.length;i++){
   assert.equal(after[i].status,'active');for(const key of ['lostDate','lostCourse','lostHole','lostStory'])assert.equal(after[i][key],null);
   for(const key of Object.keys(before[i]))assert.equal(after[i][key],before[i][key]);
  }
  db.prepare("DELETE FROM auth_users WHERE id='u'").run();assert.equal(db.prepare('SELECT COUNT(*) AS n FROM bag_discs').get().n,0);
 }finally{db.close();}
});

test('lost stories support the full field limits in Unicode and reject null status', async () => {
 const s=await fixture();try {
  const disc=(await (await s.call('/api/bag/discs','POST',item)).json()).disc,path='/api/bag/discs/'+disc.id;
  assert.equal((await s.call(path,'PATCH',{status:null})).status,400);
  const lostCourse='松'.repeat(160),lostStory='語'.repeat(1200);
  const saved=await s.call(path,'PATCH',{status:'lost',lostDate:'2026-10-09',lostCourse,lostStory});assert.equal(saved.status,200);
  const row=(await saved.json()).disc;assert.equal(row.lostCourse,lostCourse);assert.equal(row.lostStory,lostStory);
 }finally{s.close();}
});

test('new putter defaults once, then main persists through edits and every read route', async () => {
 const s=await fixture();try {
  const created=await s.call('/api/bag/discs','POST',{mold_id:'761c90d342f5'});
  assert.equal(created.status,201);const disc=(await created.json()).disc;assert.equal(disc.pocket,'putter');
  const moved=await s.call('/api/bag/discs/'+disc.id,'PUT',{...disc,pocket:'main'});
  assert.equal(moved.status,200);assert.equal((await moved.json()).disc.pocket,'main');
  for(const [method,details] of [['PUT',{...disc,pocket:undefined,wear:5}],['PATCH',{in_bag:false}],['PATCH',{in_bag:true}],['PATCH',{stability_bias:'more_stable'}]]){
   const edited=await s.call('/api/bag/discs/'+disc.id,method,details);assert.equal(edited.status,200);assert.equal((await edited.json()).disc.pocket,'main');
  }
  // Bag-level writes (sort, reorder, settings) never touch a copy's stored pocket.
  for(const [path,method,body] of [['/api/bag','PATCH',{sort_mode:'stability'}],['/api/bag/order','PUT',{ids:[disc.id]}],['/api/bag','PUT',{bag_model:'Custom bag',main_capacity:1,putter_capacity:4}]])assert.equal((await s.call(path,method,body)).status,200,path+' '+method);
  // The inline list selector writes through the same one-field PATCH.
  assert.equal((await (await s.call('/api/bag/discs/'+disc.id,'PATCH',{pocket:'goto'})).json()).disc.pocket,'goto');
  assert.equal((await (await s.call('/api/bag/discs/'+disc.id,'PATCH',{pocket:'main'})).json()).disc.pocket,'main');
  for(const path of ['/api/bag','/api/bag/discs','/api/bag/discs/'+disc.id]){
   const body=await (await s.call(path)).json(),rows=body.discs || [body.disc];assert.equal(rows[0].pocket,'main');
   const slots=bagSlots(rows,{main_capacity:2,putter_capacity:2},id=>catalog.discs.find(d=>d.id===id));
   assert.equal(slots.main[0].item.id,disc.id);assert.ok(slots.putter.every(s=>!s.item));
  }
  assert.equal(s.db.prepare('SELECT pocket FROM bag_discs WHERE id=?').get(disc.id).pocket,'main');
 }finally{s.close();}
});

test('go-to supports create and both edits, persists on reads and remains account scoped', async () => {
 const s=await fixture();try {
  const created=await s.call('/api/bag/discs','POST',{...item,pocket:'goto'});assert.equal(created.status,201);
  const disc=(await created.json()).disc;assert.equal(disc.pocket,'goto');
  for(const pocket of ['putter','main','goto']){
   const edited=await s.call('/api/bag/discs/'+disc.id,'PATCH',{pocket});assert.equal(edited.status,200);assert.equal((await edited.json()).disc.pocket,pocket);
  }
  assert.equal((await s.call('/api/bag/discs/'+disc.id,'PUT',{...item,wear:6})).status,200);
  assert.equal((await (await s.call('/api/bag/discs/'+disc.id)).json()).disc.pocket,'goto');
  assert.equal((await (await s.call()).json()).discs[0].pocket,'goto');
  assert.equal((await s.call('/api/bag/discs/'+disc.id,'PATCH',{pocket:'main'},{cookie:'y'.repeat(43)})).status,404);
  assert.throws(()=>s.db.prepare("UPDATE bag_discs SET pocket='other'").run());
 }finally{s.close();}
});

test('go-to migration preserves every existing column, indexes and account cascade', () => {
 const db=new DatabaseSync(':memory:');try {
  for(const file of fs.readdirSync('migrations/accounts').sort().filter(f=>f<'0006'))db.exec(fs.readFileSync('migrations/accounts/'+file,'utf8'));
  db.prepare('INSERT INTO auth_users VALUES (?,?,?,?,?,?)').run('u','g','a@example.com','A',1,1);
  for(const [id,pocket] of [['p','main'],['d','putter']])db.prepare('INSERT INTO bag_discs(id,user_id,mold_id,plastic,wear,weight_g,notes,added_at,color,in_bag,pocket,stability_bias,sort_order) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)').run(id,'u','761c90d342f5','Other',5,175,'Keep me','before','#123456',0,pocket,'less_stable',7);
  const before=db.prepare('SELECT * FROM bag_discs ORDER BY id').all();
  for(const file of fs.readdirSync('migrations/accounts').sort().filter(f=>f>='0006' && f<'0007'))db.exec(fs.readFileSync('migrations/accounts/'+file,'utf8'));
  assert.deepEqual(db.prepare('SELECT * FROM bag_discs ORDER BY id').all(),before);
  db.prepare("UPDATE bag_discs SET pocket='goto' WHERE id='p'").run();
  assert.equal(db.prepare("SELECT pocket FROM bag_discs WHERE id='p'").get().pocket,'goto');
  assert.deepEqual(db.prepare("SELECT name FROM sqlite_master WHERE type='index' AND tbl_name='bag_discs' AND name NOT LIKE 'sqlite_%' ORDER BY name").all().map(r=>r.name),['bag_discs_user_added','bag_discs_user_location']);
  db.prepare("DELETE FROM auth_users WHERE id='u'").run();assert.equal(db.prepare('SELECT COUNT(*) AS n FROM bag_discs').get().n,0);
 }finally{db.close();}
});

test('bag endpoints require a session and origin + CSRF for every mutation', async () => {
 const s = await fixture(); try {
  for (const [path, method, data] of [['/api/bag','GET'],['/api/bag','PUT',{bag_model:'Custom bag',capacity:20}],['/api/bag/discs','GET'],['/api/bag/discs','POST',item],['/api/bag/discs/id','GET'],['/api/bag/discs/id','PUT',item],['/api/bag/discs/id','PATCH',{in_bag:false}],['/api/bag/discs/id','DELETE']]) {
   assert.equal((await s.call(path,method,data,{cookie:''})).status,401);
   if (method !== 'GET') {
    assert.equal((await s.call(path,method,data,{origin:'https://evil.example'})).status,403);
    assert.equal((await s.call(path,method,data,{csrf:''})).status,403);
   }
  }
  const r = await s.call(); assert.equal(r.status,200); assert.equal(r.headers.get('Cache-Control'),'no-store');
  assert.deepEqual((await r.json()).discs,[]);
 } finally {s.close();}
});

test('physical copies remain independent; CRUD and bag settings are isolated by session user', async () => {
 const s = await fixture(); try {
  const first = await s.call('/api/bag/discs','POST',item); assert.equal(first.status,201);
  const a = (await first.json()).disc;
  const b = (await (await s.call('/api/bag/discs','POST',{...item,plastic:'Z',wear:5,weight_g:175})).json()).disc;
  assert.notEqual(a.id,b.id);
  assert.equal((await (await s.call()).json()).discs.length,2);
  assert.equal((await (await s.call('/api/bag/discs/'+a.id)).json()).disc.plastic,'ESP');
  for (const method of ['GET','PUT','DELETE']) assert.equal((await s.call('/api/bag/discs/'+a.id,method,method==='PUT'?item:undefined,{cookie:'y'.repeat(43)})).status,404);
  assert.deepEqual((await (await s.call('/api/bag','GET',undefined,{cookie:'y'.repeat(43)})).json()).discs,[]);
  const edited = await s.call('/api/bag/discs/'+a.id,'PUT',{...item,plastic:'My custom blend',wear:1,weight_g:130,notes:'  water disc  ',user_id:'u2'});
  assert.equal(edited.status,200); assert.equal((await edited.json()).disc.notes,'water disc');
  assert.equal((await (await s.call('/api/bag/discs/'+b.id)).json()).disc.wear,5);
  assert.equal((await s.call('/api/bag','PUT',{bag_model:'My small bag',capacity:1,user_id:'u2'})).status,200);
  // Capacity is informational, including for additional physical copies.
  assert.equal((await s.call('/api/bag/discs','POST',item)).status,201);
  assert.equal((await (await s.call()).json()).bag.capacity,1);
  assert.equal((await (await s.call('/api/bag','GET',undefined,{cookie:'y'.repeat(43)})).json()).bag.capacity,20);
  assert.equal((await s.call('/api/bag/discs/'+a.id,'DELETE')).status,200);
  assert.equal((await s.call('/api/bag/discs/'+a.id)).status,404);
  assert.equal((await (await s.call('/api/bag/discs')).json()).discs.length,2);
  s.db.prepare('DELETE FROM auth_users WHERE id=?').run('u1');
  assert.equal(s.db.prepare('SELECT COUNT(*) AS n FROM bags').get().n,0);
  assert.equal(s.db.prepare('SELECT COUNT(*) AS n FROM bag_discs').get().n,0);
 } finally {s.close();}
});

test('wear and weight require bounded integers; plastics, notes and mold IDs are validated', async () => {
 const s = await fixture(); try {
  for (const patch of [{wear:0},{wear:11},{wear:5.5},{wear:'10'},{wear:null},{weight_g:129},{weight_g:181},{weight_g:175.5},{weight_g:'175'},{weight_g:null},{plastic:''},{plastic:' '},{plastic:4},{plastic:'a'.repeat(61)},{notes:'a'.repeat(241)},{notes:[]},{mold_id:'unknown'}]) {
   assert.equal((await s.call('/api/bag/discs','POST',{...item,...patch})).status,400,JSON.stringify(patch));
  }
  for (const patch of [{wear:1,weight_g:130},{wear:10,weight_g:180,plastic:'  Z  ',notes:null}]) assert.equal((await s.call('/api/bag/discs','POST',{...item,...patch})).status,201);
  for (const data of [{bag_model:'',capacity:20},{bag_model:'Custom bag',capacity:0},{bag_model:'Custom bag',capacity:1.5},{bag_model:'Custom bag',capacity:'20'},{bag_model:'a'.repeat(81),capacity:20}]) assert.equal((await s.call('/api/bag','PUT',data)).status,400);
  assert.equal((await s.call('/api/bag/discs','POST',item,{contentType:'text/plain'})).status,400);
  assert.equal((await s.call('/api/bag/discs','POST',{...item,notes:'x'.repeat(9000)})).status,400);
  assert.equal((await s.call('/api/bag','POST',{})).status,405);
  assert.equal((await s.call('/api/bag/discs/id','PATCH',{})).status,404);
 } finally {s.close();}
});

test('default details come from mold references and sane max weights; curated settings use model capacity', async () => {
 const s = await fixture(); try {
  const response = await s.call('/api/bag/discs','POST',{mold_id:'3d60892b6812'}); assert.equal(response.status,201);
  const d = (await response.json()).disc; assert.equal(d.plastic,'Star'); assert.equal(d.wear,10); assert.equal(d.weight_g,175);
  const response2 = await s.call('/api/bag','PUT',{bag_model:'Dynamic Discs Commander',capacity:999}); assert.equal(response2.status,200);
  assert.equal((await response2.json()).bag.capacity,24);
 } finally {s.close();}
});

test('bag builder saves slot capacity and all three colors per user',async()=>{
 const s=await fixture();
 const builder={
  bag_model:'Dynamic Discs Commander',capacity:9,
  bag_body_color:'#286454',bag_secondary_color:'#D8A958',bag_trim_color:'#E6E6DC',
 };
 try {
  const current=async()=>(await (await s.call()).json()).bag;
  const before=await current();
  assert.equal(before.capacity,20);
  assert.equal(before.bag_body_color,null);
  const legacy=await s.call('/api/bag','PUT',{bag_model:'Grip BX3',bag_color:'#436752'});
  assert.equal(legacy.status,200);
  const noColors={bag_builder:true,bag_model:'Dynamic Discs Commander',capacity:23};
  assert.equal((await s.call('/api/bag','PUT',noColors)).status,200);
  const untouched=await current();
  assert.deepEqual([untouched.main_capacity,untouched.putter_capacity,untouched.extra_capacity],[18,4,1]);
  assert.deepEqual([untouched.bag_color,untouched.bag_body_color,untouched.bag_secondary_color,untouched.bag_trim_color],['#436752',null,null,null]);
  const partial=await s.call('/api/bag','PUT',{...noColors,bag_secondary_color:'#D8A958'});
  assert.equal(partial.status,200);
  const changed=await current();
  assert.deepEqual([changed.bag_color,changed.bag_body_color,changed.bag_secondary_color,changed.bag_trim_color],['#436752',null,'#d8a958',null]);
  const recolor=await s.call('/api/bag','PUT',{...builder,bag_model:'Weekend sling',capacity:23});
  assert.equal(recolor.status,200);
  const preserved=(await recolor.json()).bag;
  assert.deepEqual([preserved.main_capacity,preserved.putter_capacity,preserved.extra_capacity],[18,4,1]);
  assert.equal(preserved.bag_color,'#436752');
  assert.equal((await s.call('/api/bag','PATCH',{sort_mode:'stability'})).status,200);
  assert.equal((await current()).extra_capacity,1);
  const update=await s.call('/api/bag','PUT',builder);
  assert.equal(update.status,200);
  const bag=(await update.json()).bag;
  assert.deepEqual(await current(),bag);
  assert.deepEqual([bag.capacity,bag.main_capacity,bag.putter_capacity,bag.extra_capacity],[9,4,4,1]);
  assert.deepEqual([bag.bag_body_color,bag.bag_secondary_color,bag.bag_trim_color],['#286454','#d8a958','#e6e6dc']);
  await Promise.all([
   s.call('/api/bag','PATCH',{rack_style:'brass'}).then(r=>assert.equal(r.status,200)),
   s.call('/api/bag','PATCH',{sort_mode:'custom'}).then(r=>assert.equal(r.status,200)),
  ]);
  const updated=await current();
  assert.deepEqual({...updated,updated_at:bag.updated_at},{...bag,rack_style:'brass',sort_mode:'custom'});
  for(const change of [{capacity:0},{capacity:53},{capacity:2.5},{bag_secondary_color:null},{bag_trim_color:'#f0a'}]){
   assert.equal((await s.call('/api/bag','PUT',{...builder,...change})).status,400);
  }
  assert.deepEqual(await current(),updated,'Invalid updates leave the saved colors and capacity alone');
  const other=(await (await s.call('/api/bag','GET',undefined,{cookie:'y'.repeat(43)})).json()).bag;
  assert.deepEqual(other,before);
  for(const [capacity,expected] of [[24,[19,4,1]],[5,[1,4,0]],[3,[1,2,0]],[10,[8,2,0]]]){
   const response=await s.call('/api/bag','PUT',{...builder,capacity});
   assert.equal(response.status,200);
   const saved=await current();
   assert.deepEqual([saved.main_capacity,saved.putter_capacity,saved.extra_capacity],expected);
  }
  assert.equal((await s.call('/api/bag','PUT',{bag_model:'Large legacy bag',capacity:97})).status,200);
  const invalidSize=await s.call('/api/bag','PUT',{...noColors,capacity:53});
  assert.equal(invalidSize.status,400);
  assert.equal((await invalidSize.json()).error,'Choose 1 to 52 slots or keep your current 97.');
  assert.equal((await s.call('/api/bag','PUT',{...builder,capacity:97})).status,200,'An existing capacity outside the builder range can still be recolored');
  assert.equal((await current()).capacity,97);
  assert.equal((await s.call('/api/bag','PUT',{...builder,capacity:52})).status,200);
  assert.equal((await current()).main_capacity,52,'A main-only legacy bag stays main-only when resized');
 }finally{s.close();}
});

test('v1.1 colors, pocket totals and storage persist without changing another account', async () => {
 const s=await fixture();try {
  const created=await s.call('/api/bag/discs','POST',{...item,color:'#AB34EF'});
  const disc=(await created.json()).disc;assert.equal(disc.color,'#ab34ef');assert.equal(disc.in_bag,true);
  const defaultColor=(await (await s.call('/api/bag/discs','POST',{...item,plastic:'Z'})).json()).disc.color;
  assert.equal(defaultColor,'#70b7cd');
  const moved=await s.call('/api/bag/discs/'+disc.id,'PATCH',{in_bag:false});assert.equal(moved.status,200);
  assert.equal((await moved.json()).disc.in_bag,false);
  assert.equal((await s.call('/api/bag/discs/'+disc.id,'PATCH',{in_bag:true},{cookie:'y'.repeat(43)})).status,404);
  for(const patch of [{in_bag:'false'},{in_bag:2},{in_bag:null},{color:null},{color:'red'},{color:'#123'},{color:'#ffffff;'}])assert.equal((await s.call('/api/bag/discs','POST',{...item,...patch})).status,400);
  assert.equal((await s.call('/api/bag/discs/'+disc.id,'PATCH',{in_bag:0})).status,400);
  assert.equal((await s.call('/api/bag/discs/'+disc.id,'PATCH',{in_bag:true},{csrf:''})).status,403);
  assert.equal((await s.call('/api/bag/discs/'+disc.id,'PUT',{...item,wear:6})).status,200);
  const updated=(await (await s.call('/api/bag/discs/'+disc.id)).json()).disc;
  assert.equal(updated.color,'#ab34ef');assert.equal(updated.in_bag,false,'legacy edits preserve storage');
  const settings=await s.call('/api/bag','PUT',{bag_model:'Grip BX3',capacity:999,bag_color:'#436752'});
  const bag=(await settings.json()).bag;assert.equal(bag.capacity,23);assert.equal(bag.main_capacity,18);assert.equal(bag.putter_capacity,4);assert.equal(bag.extra_capacity,1);assert.equal(bag.bag_color,'#436752');
  const custom=await s.call('/api/bag','PUT',{bag_model:'My bag',capacity:20,main_capacity:16,putter_capacity:4,bag_color:'#3d5a80'});
  assert.equal(custom.status,200);assert.equal((await custom.json()).bag.capacity,20);
  // Bag colors come from the palette; a free pick saved before it stays until another is chosen.
  assert.equal((await s.call('/api/bag','PUT',{bag_model:'My bag',capacity:20,main_capacity:16,putter_capacity:4,bag_color:'#223344'})).status,400);
  s.db.prepare("UPDATE bags SET bag_color='#223344'").run();
  assert.equal((await s.call('/api/bag','PUT',{bag_model:'My bag',capacity:20,main_capacity:16,putter_capacity:4,bag_color:'#223344'})).status,200,'a saved off-palette color is kept');
  assert.equal((await s.call('/api/bag','PATCH',{sort_mode:'stability'})).status,200,'and other edits still save');
  // Rack finishes: one of the palette's keys, or auto (null); PATCH sets it alone and PUT keeps it.
  let rack=await s.call('/api/bag','PATCH',{rack_style:'brass'});assert.equal(rack.status,200);assert.equal((await rack.json()).bag.rack_style,'brass');
  for(const bad of ['gold','#ff0000',3,{rack_style:'brass',sort_mode:'speed'}])assert.equal((await s.call('/api/bag','PATCH',typeof bad==='object'?bad:{rack_style:bad})).status,400);
  rack=await s.call('/api/bag','PUT',{bag_model:'My bag',capacity:20,main_capacity:16,putter_capacity:4,bag_color:'#343c49'});assert.equal((await rack.json()).bag.rack_style,'brass','PUT keeps the finish');
  rack=await s.call('/api/bag','PATCH',{rack_style:'auto'});assert.equal((await rack.json()).bag.rack_style,null);
  assert.throws(()=>s.db.prepare("UPDATE bags SET rack_style='Brass!'").run());
  assert.equal((await s.call('/api/bag','PUT',{bag_model:'My bag',main_capacity:16,putter_capacity:4,capacity:21})).status,400);
  assert.equal((await s.call('/api/bag','PUT',{bag_model:'My bag',capacity:20,bag_color:'red'})).status,400);
  assert.equal((await (await s.call('/api/bag','GET',undefined,{cookie:'y'.repeat(43)})).json()).bag.bag_color,'#343c49');
  assert.throws(()=>s.db.prepare('UPDATE bag_discs SET in_bag=2').run());
  assert.throws(()=>s.db.prepare("UPDATE bag_discs SET color='red'").run());
  assert.throws(()=>s.db.prepare('UPDATE bags SET main_capacity=-1').run());
 }finally{s.close();}
});

test('upgrade migration preserves existing copies, notes and custom capacity', () => {
 const db=new DatabaseSync(':memory:');try {
  for(const file of fs.readdirSync('migrations/accounts').sort().filter(f=>f<'0004'))db.exec(fs.readFileSync('migrations/accounts/'+file,'utf8'));
  db.prepare('INSERT INTO auth_users VALUES (?,?,?,?,?,?)').run('u','g','a@example.com','A',1,1);
  db.prepare('INSERT INTO bags VALUES (?,?,?,?)').run('u','My sling',9,'before');
  db.prepare('INSERT INTO bag_discs VALUES (?,?,?,?,?,?,?,?)').run('d','u',item.mold_id,'ESP',8,175,'Keep me','before');
  for(const file of fs.readdirSync('migrations/accounts').sort().filter(f=>f>='0004'))db.exec(fs.readFileSync('migrations/accounts/'+file,'utf8'));
  const saved=db.prepare('SELECT * FROM bag_discs').get();assert.equal(saved.in_bag,1);assert.match(saved.color,/^#[0-9a-f]{6}$/);assert.equal(saved.notes,'Keep me');
  const bag=db.prepare('SELECT * FROM bags').get();assert.equal(bag.capacity,9);assert.equal(bag.main_capacity+bag.putter_capacity,9);assert.equal(bag.bag_color,'#343c49');
 }finally{db.close();}
});

test('v1.2 fields default by mold, validate strictly and remain independent per copy', async () => {
 const s=await fixture();try {
  const a=(await (await s.call('/api/bag/discs','POST',{mold_id:'761c90d342f5'})).json()).disc;
  assert.equal(a.pocket,'putter');assert.equal(a.stability_bias,null);assert.equal(a.sort_order,0);
  const b=(await (await s.call('/api/bag/discs','POST',{mold_id:a.mold_id,pocket:'main',stability_bias:'less_stable',notes:'Putting practice'})).json()).disc;
  assert.equal(b.pocket,'main');assert.equal(b.stability_bias,'less_stable');assert.equal(b.sort_order,1);
  for(const patch of [{pocket:'storage'},{pocket:null},{stability_bias:'neutral'},{stability_bias:0},{sort_order:-1},{sort_order:1.5}])assert.equal((await s.call('/api/bag/discs','POST',{...item,...patch})).status,400,JSON.stringify(patch));
  assert.equal((await s.call('/api/bag/discs/'+b.id,'PUT',{...item,mold_id:b.mold_id})).status,200);
  const edited=(await (await s.call('/api/bag/discs/'+b.id)).json()).disc;
  assert.equal(edited.pocket,'main');assert.equal(edited.stability_bias,'less_stable');
  assert.equal((await s.call('/api/bag/discs/'+b.id,'PATCH',{pocket:'putter',stability_bias:null})).status,200);
  assert.equal((await s.call('/api/bag/discs/'+b.id,'PATCH',{pocket:'main'},{cookie:'y'.repeat(43)})).status,404);
  assert.equal((await (await s.call('/api/bag/discs/'+a.id)).json()).disc.stability_bias,null);
  assert.throws(()=>s.db.prepare("UPDATE bag_discs SET pocket='other'").run());
  assert.throws(()=>s.db.prepare("UPDATE bag_discs SET stability_bias='neutral'").run());
  assert.throws(()=>s.db.prepare('UPDATE bag_discs SET sort_order=-1').run());
 }finally{s.close();}
});
test('sort preference persists by account and reorder accepts only the complete owned bag', async () => {
 const s=await fixture();try {
  assert.equal((await (await s.call()).json()).bag.sort_mode,'speed');
  for(const sort_mode of ['stability','custom'])assert.equal((await s.call('/api/bag','PATCH',{sort_mode})).status,200);
  assert.equal((await s.call('/api/bag','PATCH',{sort_mode:'name'})).status,400);
  assert.equal((await s.call('/api/bag','PATCH',{sort_mode:'speed'},{csrf:''})).status,403);
  assert.equal((await (await s.call('/api/bag','GET',undefined,{cookie:'y'.repeat(43)})).json()).bag.sort_mode,'speed');
  await s.call('/api/bag','PUT',{bag_model:'Custom bag',capacity:20});
  assert.equal((await (await s.call()).json()).bag.sort_mode,'custom','Legacy settings edits preserve sort');
  const a=(await (await s.call('/api/bag/discs','POST',item)).json()).disc;
  const b=(await (await s.call('/api/bag/discs','POST',item)).json()).disc;
  const stored=(await (await s.call('/api/bag/discs','POST',{...item,in_bag:false})).json()).disc;
  for(const ids of [[a.id],[a.id,a.id],[a.id,stored.id]])assert.equal((await s.call('/api/bag/order','PUT',{ids})).status,409);
  assert.equal((await s.call('/api/bag/order','PUT',{ids:[b.id,a.id]},{cookie:'y'.repeat(43)})).status,409);
  assert.equal((await s.call('/api/bag/order','PUT',{ids:[b.id,a.id]},{csrf:''})).status,403);
  assert.equal((await s.call('/api/bag/order','PUT',{ids:[b.id,a.id]})).status,200);
  assert.equal((await (await s.call('/api/bag/discs/'+b.id)).json()).disc.sort_order,0);
  assert.equal((await (await s.call('/api/bag/discs/'+a.id)).json()).disc.sort_order,1);
  assert.equal((await (await s.call('/api/bag/discs/'+stored.id)).json()).disc.sort_order,2);
 }finally{s.close();}
});
test('v1.2 migration assigns existing putters and preserves notes, storage and order', () => {
 const db=new DatabaseSync(':memory:');try {
  for(const file of fs.readdirSync('migrations/accounts').sort().filter(f=>f<'0005'))db.exec(fs.readFileSync('migrations/accounts/'+file,'utf8'));
  db.prepare('INSERT INTO auth_users VALUES (?,?,?,?,?,?)').run('u','g','a@example.com','A',1,1);
  for(const [id,mold_id,date] of [['b',item.mold_id,'2026-02-01'],['a','761c90d342f5','2026-01-01']])db.prepare('INSERT INTO bag_discs(id,user_id,mold_id,plastic,wear,weight_g,notes,added_at,in_bag) VALUES (?,?,?,?,?,?,?,?,?)').run(id,'u',mold_id,'Other',5,175,'Keep this copy',date,0);
  for(const file of fs.readdirSync('migrations/accounts').sort().filter(f=>f>='0005'))db.exec(fs.readFileSync('migrations/accounts/'+file,'utf8'));
  const rows=db.prepare('SELECT * FROM bag_discs ORDER BY added_at').all();
  assert.equal(rows[0].pocket,'putter');assert.equal(rows[1].pocket,'main');
  assert.deepEqual(rows.map(r=>r.sort_order),[0,1]);assert.equal(rows[0].in_bag,0);assert.equal(rows[0].notes,'Keep this copy');assert.equal(rows[0].stability_bias,null);
 }finally{db.close();}
});
