import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {resolve} from 'node:path';
import {test} from 'node:test';

const require = createRequire(import.meta.url);
const wranglerRequire = createRequire(require.resolve('wrangler/package.json'));
const {build} = wranglerRequire('esbuild');
const {Miniflare} = wranglerRequire('miniflare');

test('built HTML, account pages and static assets carry the security headers', async()=>{
 const config = JSON.parse(readFileSync('wrangler.public.jsonc', 'utf8'));
 const bundle = await build({entryPoints:[config.main], bundle:true, format:'esm', write:false, external:['cloudflare:*']});
 const runtime = new Miniflare({
  compatibilityDate:config.compatibility_date,
  modulesRoot:process.cwd(),
  modules:[{type:'ESModule', path:resolve(config.main), contents:bundle.outputFiles[0].text}],
  assets:{directory:config.assets.directory, binding:config.assets.binding,
   routerConfig:{has_user_worker:true, invoke_user_worker_ahead_of_assets:config.assets.run_worker_first}},
 });
 try {
  for (const path of ['/', '/privacy', '/signin', '/data.json', '/theme.js', '/discs', '/discs/kastaplast/berg', '/sitemap-discs.xml']) {
   const response = await runtime.dispatchFetch('https://discatlas.net'+path);
   assert.equal(response.status,200,path);
   assert.equal(response.headers.get('Strict-Transport-Security'),'max-age=31536000',path);
   assert.equal(response.headers.get('X-Content-Type-Options'),'nosniff',path);
   assert.equal(response.headers.get('Referrer-Policy'),'strict-origin-when-cross-origin',path);
   assert.equal(response.headers.get('X-Frame-Options'),'DENY',path);
   assert.equal(response.headers.get('Permissions-Policy'),'camera=(), microphone=(), geolocation=()',path);
  }
 } finally {await runtime.dispose();}
});
