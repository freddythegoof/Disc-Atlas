import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

const read=file=>fs.readFileSync(`public/brand/${file}`,'utf8');
test('the master preserves the supplied tilted disc badge',()=>{
 const svg=read('master.svg');
 assert.match(svg,/viewBox="0 0 1024 1024"/);
 assert.match(svg,/<rect[^>]*rx="224"[^>]*fill="#0c0e11"/);
 assert.match(svg,/translate\(512[ ,]512\) rotate\(-22\)/);
 assert.match(svg,/<ellipse[^>]*rx="340"[^>]*ry="196"[^>]*stroke-width="44"/);
 assert.match(svg,/<ellipse[^>]*cx="130"[^>]*cy="50"[^>]*rx="58"[^>]*ry="38"[^>]*fill="#b8ff00"/);
});
test('every variation and theme preserves the tilted four-node identity',()=>{
 for(const folder of ['', 'light/','paper/','midnight/','charcoal/','dusk/','black/','dark/']){
  for(const id of ['primary','secondary','mark','submark']){
   const svg=read(`${folder}${id}.svg`);
   assert.match(svg,/rotate\(-22\)/,`${folder}${id} preserves the tilt`);
   assert.equal((svg.match(/data-brand-node=/g)||[]).length,4,`${folder}${id} has exactly four waypoints`);
   assert.equal((svg.match(/data-brand-axis=/g)||[]).length,['primary','secondary'].includes(id)?2:0,`${folder}${id} has the correct detail level`);
   assert.doesNotMatch(svg,/<(?:image|filter|script|text)\b/,`${folder}${id} is self-contained vector artwork with outlined type`);
  }
 }
});
test('the header mark and legacy icon keep the existing brand silhouette',()=>{
 const sprite=read('symbols.svg'),mark=sprite.match(/<symbol id="mark"[\s\S]*?<\/symbol>/)?.[0];
 assert.ok(mark);
 assert.match(mark,/rotate\(-22\)/);
 assert.equal((mark.match(/data-brand-node=/g)||[]).length,4);
 const svg=fs.readFileSync('public/icon.svg','utf8');
 assert.match(svg,/viewBox="0 0 16 16"/);
 assert.match(svg,/rotate\(-22\)/);
 assert.equal((svg.match(/data-brand-node=/g)||[]).length,4);
 assert.match(svg,/<rect[^>]*rx="3.5"[^>]*fill="#0c0e11"/);
});
test('the favicon is a transparent tilted mark with a 96 px RGBA counterpart',()=>{
 const svg=fs.readFileSync('public/favicon.svg','utf8');
 assert.match(svg,/viewBox="0 0 64 64"/);
 assert.match(svg,/rotate\(-22\)/);
 assert.equal((svg.match(/data-brand-node=/g)||[]).length,4);
 assert.match(svg,/<ellipse[^>]*fill="#eef0f3"[^>]*stroke="#1b2a4a"/);
 assert.match(svg,/<ellipse[^>]*data-brand-node="target"[^>]*fill="#4d7c0f"/);
 assert.doesNotMatch(svg,/<rect\b/);
 const png=fs.readFileSync('public/favicon-96.png');
 assert.equal(png.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
 assert.equal(png.readUInt32BE(16),96);
 assert.equal(png.readUInt32BE(20),96);
 assert.equal(png[25],6);
});
