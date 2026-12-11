import catalog from '../public/data.json' with {type: 'json'};
import plastics from '../source-data/bag-plastics.json' with {type: 'json'};
import models from '../source-data/bag-models.json' with {type: 'json'};
import {BAG_COLORWAY, DEFAULT_BAG_SETTINGS, validateBagBuilder, validateBagPreferences, validateDiscDetails, validateBagSettings} from '../public/bag-values.js';
import {photoRoute,cleanupTextures} from './textures.mjs';
import {stampsRoute,stampRoute} from './stamps.mjs';

const json = (data, status = 200) => Response.json(data, {status, headers: {'Cache-Control':'no-store', 'X-Content-Type-Options':'nosniff'}});
const byId = new Map(catalog.discs.map(d => [d.id, d]));
// A saved disc may still name an approval a reviewed merge folded into another record (source-data/merged-records.json).
const idAliases = new Map(Object.entries(catalog.meta.idAliases));
const currentId = id => idAliases.get(id) ?? id;
const colorFields=Object.keys(BAG_COLORWAY);
const structureFields=['bag_model','capacity','main_capacity','putter_capacity','extra_capacity'];
const settingFields=[...structureFields,'bag_color','sort_mode','rack_style',...colorFields,'updated_at'];
async function readBody(request,limit=4096) {
 if (!request.headers.get('Content-Type')?.startsWith('application/json')) throw new Error('Send JSON.');
 const reader = request.body?.getReader(); if (!reader) throw new Error('Send a bag update.');
 let size = 0, text = ''; const decoder = new TextDecoder();
 while (true) {const {done,value} = await reader.read(); if (done) break; size += value.length; if (size > limit) {await reader.cancel();throw new Error('Bag update is too large.');} text += decoder.decode(value,{stream:true});}
 const data = JSON.parse(text + decoder.decode());
 if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('Send an object.');
 return data;
}
export function createBag(auth) {
 return {async fetch(request, env) {
  if (!env.DB) return json({error:'Bag storage is unavailable. Please try again.'},503);
  try {
   const user = await auth.session(request,env);
   if (!user) return json({error:'Sign in to save your discs.',code:'sign_in_required'},401);
   const path = new URL(request.url).pathname, method = request.method;
   const photo=/^\/api\/bag\/discs\/([^/]+)\/photo$/.exec(path);
   if(photo)return await photoRoute(request,env,user,photo[1]);
   // Photo stamps v3 (stamps.mjs): the generated stamp assets and Look, with the account.
   if(path==='/api/bag/stamps')return await stampsRoute(request,env,user);
   const stamp=/^\/api\/bag\/discs\/([^/]+)\/stamp(?:\/(ink|color))?$/.exec(path);
   if(stamp)return await stampRoute(request,env,user,stamp[1],stamp[2]);
   const single = /^\/api\/bag\/discs\/([^/]+)$/.exec(path), id = single?.[1];
   const root = path === '/api/bag', collection = path === '/api/bag/discs', order=path==='/api/bag/order';
   if (!root && !collection && !single && !order) return json({error:'Not found.'},404);
   if (!(root ? ['GET','PUT','PATCH'] : order?['PUT']:collection ? ['GET','POST'] : ['GET','PUT','PATCH','DELETE']).includes(method)) return json({error:'Method not allowed.'},405);
   if (method !== 'GET' && (request.headers.get('Origin') !== new URL(request.url).origin || request.headers.get('X-Atlas-CSRF') !== user.csrf_token)) return json({error:'Refresh the page and try again.'},403);
   const fields='id,mold_id,plastic,wear,weight_g,notes,color,rim_color,finish,finish_opacity,rim_opacity,stamp_ink,stamp_finish,photo_rim_color,photo_halo,photo_true_color,texture_key,in_bag,pocket,stability_bias,sort_order,added_at,status,lostDate,lostCourse,lostHole,lostStory';
   const physical=row=>row?{...row,mold_id:currentId(row.mold_id),in_bag:!!row.in_bag}:row;
   const list = async () => (await env.DB.prepare(`SELECT ${fields} FROM bag_discs WHERE user_id=? ORDER BY added_at,id`).bind(user.id).all()).results.map(physical);
   const settings=async()=>await env.DB.prepare(`SELECT ${settingFields.join(',')} FROM bags WHERE user_id=?`).bind(user.id).first() || DEFAULT_BAG_SETTINGS;
   if (method === 'GET') {
    if (root) return json({bag:await settings(),discs:await list()});
    if (collection) return json({discs:await list()});
    const disc = physical(await env.DB.prepare(`SELECT ${fields} FROM bag_discs WHERE user_id=? AND id=?`).bind(user.id,id).first());
    return disc ? json({disc}) : json({error:'Saved disc not found.'},404);
   }
   let data;
   if (method !== 'DELETE') {try {data = await readBody(request,order?32768:8192);} catch {return json({error:'Send a valid bag update.'},400);}}
   if(order){
    if(!Array.isArray(data.ids)||data.ids.length>500||data.ids.some(id=>typeof id!=='string'))return json({error:'Send the ordered bag disc IDs.'},400);
    const owned=(await list()).filter(i=>i.in_bag),ids=new Set(data.ids);
    if(ids.size!==data.ids.length||ids.size!==owned.length||owned.some(i=>!ids.has(i.id)))return json({error:'Your bag changed. Refresh it before reordering.'},409);
    if(data.ids.length)await env.DB.batch(data.ids.map((id,index)=>env.DB.prepare('UPDATE bag_discs SET sort_order=? WHERE user_id=? AND id=? AND in_bag=1').bind(index,user.id,id)));
    return json({discs:await list()});
   }
   if (root) {
    const saved=await settings();
    // PATCH changes one thing at a time: the sort order, or the racks' finish.
    if(method==='PATCH' && (Object.keys(data).length!==1||!(['speed','stability','custom'].includes(data.sort_mode)||'rack_style' in data)))return json({error:'Choose Speed, Stability or Custom order, or a rack finish.'},400);
    let changes,fields;
    try {
     if(method==='PATCH'){
      changes=validateBagPreferences({...saved,...data});
      fields=['rack_style' in data?'rack_style':'sort_mode'];
     }else if(data.bag_builder===true || colorFields.some(field=>Object.hasOwn(data,field))){
      changes=validateBagBuilder(data,saved);
      fields=[...structureFields,...colorFields.filter(field=>Object.hasOwn(changes,field))];
     }else{
      const preferences=['bag_color','sort_mode','rack_style'];
      const fallback=Object.fromEntries(preferences.map(field=>[field,saved[field]]));
      changes=validateBagSettings({...fallback,...data},models,saved);
      fields=[...structureFields,...preferences.filter(field=>field in data)];
     }
    }catch(error){return json({error:error.message},400);}
    // Write only the fields this request owns so overlapping appearance and sort saves can coexist.
    const bag={...saved,...changes,updated_at:new Date().toISOString()};
    const updates=[...fields,'updated_at'].map(field=>`${field}=excluded.${field}`);
    const placeholders=Array(settingFields.length+1).fill('?').join(',');
    await env.DB.prepare(`INSERT INTO bags(user_id,${settingFields.join(',')}) VALUES (${placeholders})
     ON CONFLICT(user_id) DO UPDATE SET ${updates.join(',')}`).bind(user.id,...settingFields.map(field=>bag[field])).run();
    return json({bag:await settings()});
   }
   if (method === 'DELETE') {
    const result = await env.DB.prepare('DELETE FROM bag_discs WHERE user_id=? AND id=?').bind(user.id,id).run();
    await cleanupTextures(env);
    return result.meta.changes ? json({removed:id}) : json({error:'Saved disc not found.'},404);
   }
   // Check ownership before validating an edit; never reveal another user's row.
   const existing=single?physical(await env.DB.prepare(`SELECT ${fields} FROM bag_discs WHERE user_id=? AND id=?`).bind(user.id,id).first()):null;
   if (single && !existing) return json({error:'Saved disc not found.'},404);
   // Only an explicit Found it! transition can restore a lost copy. Other edits preserve it.
   if(existing?.status==='lost' && data.status!=='active' && data.in_bag===true)return json({error:'Use Found it! to return this disc to your bag.'},400);
   if(existing?.status==='lost' && data.status==='active')data={...data,in_bag:true,lostDate:null,lostCourse:null,lostHole:null,lostStory:null};
   if(method==='PATCH'){
    if(!Object.keys(data).length||Object.keys(data).some(k=>!['in_bag','pocket','stability_bias','status','lostDate','lostCourse','lostHole','lostStory'].includes(k)))return json({error:'Choose a disc location, pocket, stability note or lost status.'},400);
    let value;try{value=validateDiscDetails({...existing,...data},byId.get(existing.mold_id),plastics);}catch(error){return json({error:error.message},400);}
    const result=await env.DB.prepare('UPDATE bag_discs SET in_bag=?,pocket=?,stability_bias=?,status=?,lostDate=?,lostCourse=?,lostHole=?,lostStory=? WHERE user_id=? AND id=?').bind(Number(value.in_bag),value.pocket,value.stability_bias,value.status,value.lostDate,value.lostCourse,value.lostHole,value.lostStory,user.id,id).run();
    if(!result.meta.changes)return json({error:'Saved disc not found.'},404);
    return json({disc:physical(await env.DB.prepare(`SELECT ${fields} FROM bag_discs WHERE user_id=? AND id=?`).bind(user.id,id).first())});
   }
   let value; try {value = validateDiscDetails({...existing,...data},byId.get(currentId(data.mold_id)),plastics,method === 'POST');} catch (error) {return json({error:error.message},400);}
   const discId = id || crypto.randomUUID(), added_at = new Date().toISOString();
   if (single) {
    const result = await env.DB.prepare('UPDATE bag_discs SET mold_id=?,plastic=?,wear=?,weight_g=?,notes=?,color=?,rim_color=?,finish=?,finish_opacity=?,rim_opacity=?,stamp_ink=?,stamp_finish=?,in_bag=?,pocket=?,stability_bias=?,status=?,lostDate=?,lostCourse=?,lostHole=?,lostStory=? WHERE user_id=? AND id=?').bind(value.mold_id,value.plastic,value.wear,value.weight_g,value.notes,value.color,value.rim_color,value.finish,value.finish_opacity,value.rim_opacity,value.stamp_ink,value.stamp_finish,Number(value.in_bag),value.pocket,value.stability_bias,value.status,value.lostDate,value.lostCourse,value.lostHole,value.lostStory,user.id,discId).run();
    if (!result.meta.changes) return json({error:'Saved disc not found.'},404);
   } else await env.DB.prepare('INSERT INTO bag_discs(id,user_id,mold_id,plastic,wear,weight_g,notes,color,rim_color,finish,finish_opacity,rim_opacity,stamp_ink,stamp_finish,in_bag,pocket,stability_bias,sort_order,added_at,status,lostDate,lostCourse,lostHole,lostStory) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,(SELECT COALESCE(MAX(sort_order)+1,0) FROM bag_discs WHERE user_id=?),?,?,?,?,?,?)').bind(discId,user.id,value.mold_id,value.plastic,value.wear,value.weight_g,value.notes,value.color,value.rim_color,value.finish,value.finish_opacity,value.rim_opacity,value.stamp_ink,value.stamp_finish,Number(value.in_bag),value.pocket,value.stability_bias,user.id,added_at,value.status,value.lostDate,value.lostCourse,value.lostHole,value.lostStory).run();
   const disc = physical(await env.DB.prepare(`SELECT ${fields} FROM bag_discs WHERE user_id=? AND id=?`).bind(user.id,discId).first());
   return json({disc},single ? 200 : 201);
  } catch {return json({error:'Bag storage is unavailable. Please try again.'},503);}
 }};
}
