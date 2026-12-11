import {createAuth} from './auth.mjs';
import {cleanupCoachUsage,createCoach} from './coach.mjs';
import {createBag} from './bag.mjs';
import {cleanupTextures} from './textures.mjs';
import {cleanupCatalogRequestEmails,cleanupDiscRequestThrottle,createDiscRequests} from './disc-requests.mjs';
import {createDiscPages, isDiscPagePath} from './disc-pages.mjs';

// Public accounts use Google-backed cookies; Sites identity headers remain untrusted.
export function createPublicWorker(options) {
 const auth = createAuth(options);
 const coach = createCoach(auth, options);
 const bag = createBag(auth);
 const discRequests = createDiscRequests(options);
 const discPages = createDiscPages(options?.discPages);
 return {
  async scheduled(event,env,ctx){
   const date = new Date(event?.scheduledTime ?? Date.now());
   ctx.waitUntil(cleanupTextures(env));
   ctx.waitUntil(cleanupDiscRequestThrottle(env, date.getTime()));
   ctx.waitUntil(cleanupCatalogRequestEmails(env));
   ctx.waitUntil(cleanupCoachUsage(env, date));
  },
  async fetch(request, env = {}) {
    const url = new URL(request.url);
    if (url.hostname === 'www.discatlas.net') {
      return Response.redirect('https://discatlas.net' + url.pathname + url.search, 301);
    }
    const path = url.pathname;
    if (path === '/api/bag' || path.startsWith('/api/bag/')) return bag.fetch(request, env);
    if (path === '/api/coach') return coach.fetch(request, env);
    if (path === '/api/disc-requests') return discRequests.fetch(request, env);
    // Crawlable disc, brand and sitemap pages, rendered from data.json (workers/disc-pages.mjs).
    if (isDiscPagePath(path)) return discPages.fetch(request, env);
    if (path === '/api/account' || path.startsWith('/auth/')) return auth.fetch(request, env);
    if (['/signin', '/profile', '/account-settings', '/account-page'].includes(path)) {
      if (!env.ASSETS) return new Response('Not found', {status: 404});
      // Use the canonical asset path so HTML handling keeps the requested account URL.
      const response = await env.ASSETS.fetch(new Request(new URL('/account-page', request.url), request));
      const headers = new Headers(response.headers);
      headers.set('Cache-Control', 'no-store');
      headers.set('X-Robots-Tag', 'noindex, nofollow');
      return new Response(response.body, {status: response.status, headers});
    }
    if (path.startsWith('/api/') || ['/signin-with-chatgpt', '/signout-with-chatgpt', '/callback'].includes(path)) {
      return Response.json({error: 'Saved bags and the AI coach are not connected on this public atlas yet.'}, {
        status: 503,
        headers: {'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff'},
      });
    }
    if (!env.ASSETS) return new Response('Not found', {status: 404});
    const response = await env.ASSETS.fetch(request);
    // My Bag is a URL state of the public atlas and Directory, not a public landing page.
    if (url.searchParams.get('bag') === '1' && response.headers.get('Content-Type')?.startsWith('text/html')) {
      const headers = new Headers(response.headers);
      headers.set('X-Robots-Tag', 'noindex, nofollow');
      return new Response(response.body, {status: response.status, statusText: response.statusText, headers});
    }
    return response;
  },
 };
}
export default createPublicWorker();
