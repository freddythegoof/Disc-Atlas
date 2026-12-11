import assert from 'node:assert/strict';
import {startHarness} from './display-harness.mjs';

const harness = await startHarness({port: 8891, state: 'work/photo-stamp-signout/d1-test'});
const {base, page} = harness;
const cacheName = 'disc-atlas-photo-stamps';
const texture = 'abcdef.webp';
let releaseStampResponse;
const held = new Promise((resolve) => { releaseStampResponse = resolve; });
try {
  await harness.signIn();
  await page.goto(base + '/profile');
  await page.getByRole('button', {name: 'Sign out', exact: true}).waitFor();

  await page.evaluate(async (name) => {
    localStorage.setItem(name, JSON.stringify({v: 1, discs: {}}));
    localStorage.setItem('disc-atlas-theme', 'charcoal');
    await new Promise((resolve, reject) => {
      const request = indexedDB.open(name, 1);
      request.onupgradeneeded = () => request.result.createObjectStore('assets');
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const db = request.result;
        const transaction = db.transaction('assets', 'readwrite');
        transaction.objectStore('assets').put(new Uint8Array([1, 2, 3]).buffer, 'cached-stamp');
        transaction.onerror = () => reject(transaction.error);
        transaction.oncomplete = () => { db.close(); resolve(); };
      };
    });
  }, cacheName);

  const peer = await page.context().newPage();
  await peer.route('**/api/bag/stamps', async (route) => {
    await held;
    await route.fulfill({json: {photos: [], stamps: [{
      disc_id: 'cached-stamp', texture_key: texture, rev: 'one', look: 'asset',
      placement: {diameterFraction: 0.4, assetInkFraction: 0.6},
    }]}});
  });
  await peer.goto(base + '/terms');
  await peer.waitForFunction(() => window.AtlasAccount?.current?.user);
  const pendingRequest = peer.waitForRequest('**/api/bag/stamps');
  await peer.evaluate((name) => {
    const channel = new BroadcastChannel(name);
    channel.onmessage = () => { window.cacheCleared = true; channel.close(); };
    window.stampsSynced = import('/disc3d/photo-stamps.mjs').then(({syncPhotoStamps}) => syncPhotoStamps());
  }, cacheName);
  await pendingRequest;

  await page.getByRole('button', {name: 'Sign out', exact: true}).click();
  await page.waitForURL(base + '/');
  await page.waitForFunction(() => window.AtlasAccount?.current && !window.AtlasAccount.current.user);
  await peer.waitForFunction(() => window.cacheCleared === true);
  releaseStampResponse();
  const restored = await peer.evaluate(async (key) => {
    await window.stampsSynced;
    const {photoLook} = await import('/disc3d/photo-stamps.mjs');
    return photoLook('cached-stamp', key).available;
  }, texture);
  assert.equal(restored, false, 'a sync from another tab cannot restore the signed-out cache');

  const cache = await page.evaluate(async (name) => {
    const entries = await new Promise((resolve, reject) => {
      const request = indexedDB.open(name, 1);
      request.onupgradeneeded = () => request.result.createObjectStore('assets');
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const db = request.result;
        const count = db.transaction('assets').objectStore('assets').count();
        count.onerror = () => reject(count.error);
        count.onsuccess = () => { db.close(); resolve(count.result); };
      };
    });
    return {entries, index: localStorage.getItem(name), theme: localStorage.getItem('disc-atlas-theme')};
  }, cacheName);
  assert.deepEqual(cache, {entries: 0, index: null, theme: 'charcoal'});
  console.log('PASS: Profile sign-out clears both stamp stores, preserves the theme, and prevents a delayed sync in another tab from restoring stamps.');
} finally {
  releaseStampResponse();
  await harness.stop();
}
