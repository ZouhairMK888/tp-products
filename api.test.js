const test = require('node:test');
const assert = require('node:assert/strict');
const base = 'http://127.0.0.1:' + (process.env.PORT || 3000);

async function request(path, method = 'GET') {
  const response = await fetch(base + path, { method });
  assert.equal(response.status, 200);
  return response.json();
}

test('Import sans doublons et pagination avec cache par URL', async () => {
  const first = await request('/seed/products', 'POST');
  assert.ok(first.total > 0);
  assert.deepEqual(await request('/seed/products'), { inserted: 0, total: first.total });

  // Une URL inédite permet de répéter le test sans vider Redis.
  const url = '/products?limit=2&skip=0&test=' + Date.now();
  const a = await request(url);
  const b = await request(url);
  assert.equal(a.cache, 'MISS');
  assert.equal(b.cache, 'HIT');
  assert.deepEqual(a.products, b.products);
  assert.equal(a.products.length, 2);
  for (const page of [a, b]) assert.ok(Number.isFinite(page.duration) && page.duration >= 0);

  const c = await request(url.replace('skip=0', 'skip=2'));
  assert.equal(c.cache, 'MISS');
  assert.ok(c.products[0].id > a.products[1].id);
  assert.deepEqual((await request('/products?skip=' + first.total)).products, []);
});

test('Rejet des paramètres incorrects', async () => {
  for (const query of ['skip=-1', 'limit=0', 'limit=abc', 'skip=1.5', 'limit=1&limit=2']) {
    assert.equal((await fetch(base + '/products?' + query)).status, 400);
  }
});
