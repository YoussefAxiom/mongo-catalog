import test, { after, before, beforeEach, describe } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { app, createCategory, createProduct, resetDb, startDb, stopDb, withKey } from './helpers.js';

// The cases here are the ones a happy path never reaches: bad ids, empty pages,
// a filter that can never match, text that is not ASCII, and a body with
// nothing to change.
describe('edge cases', () => {
  let category;
  before(startDb);
  beforeEach(async () => {
    await resetDb();
    category = await createCategory(request, { name: 'Gear' });
    await createProduct(request, { sku: 'G-1', name: 'Tent', priceCents: 12900, stock: 4, categoryId: category.id, tags: ['camping'] });
    await createProduct(request, { sku: 'G-2', name: 'Lantern', priceCents: 3900, stock: 0, categoryId: category.id, tags: ['camping'] });
  });
  after(stopDb);

  test('a page past the last page is an empty list, not an error', async () => {
    const response = await request(app).get('/api/v1/products?page=99&limit=10');
    assert.equal(response.status, 200);
    assert.deepEqual(response.body.data, []);
    assert.equal(response.body.meta.total, 2);
    assert.equal(response.body.meta.page, 99);
  });

  test('a price range that can never match returns nothing', async () => {
    const response = await request(app).get('/api/v1/products?minPrice=50000&maxPrice=1000');
    assert.equal(response.status, 200);
    assert.equal(response.body.meta.total, 0);
  });

  test('a malformed id is a 400 naming the id, not a 500', async () => {
    const response = await request(app).get('/api/v1/products/not-an-object-id');
    assert.equal(response.status, 400);
    assert.equal(response.body.error.code, 'validation_error');
    assert.equal(response.body.error.details[0].path, 'id');
  });

  test('a search term longer than the limit is refused', async () => {
    const response = await request(app).get(`/api/v1/products?q=${'x'.repeat(201)}`);
    assert.equal(response.status, 400);
    assert.equal(response.body.error.details[0].path, 'q');
  });

  test('non-ascii text is stored and found again unchanged', async () => {
    await createProduct(request, { sku: 'G-3', name: 'خيمة صحراوية', priceCents: 19900, stock: 2, categoryId: category.id, tags: ['تخييم'] });
    const response = await request(app).get('/api/v1/products?q=خيمة');
    assert.equal(response.status, 200);
    assert.equal(response.body.meta.total, 1);
    assert.equal(response.body.data[0].name, 'خيمة صحراوية');
  });

  test('regex characters in a search term are treated as text', async () => {
    const response = await request(app).get('/api/v1/products?q=.*');
    assert.equal(response.status, 200);
    assert.equal(response.body.meta.total, 0);
  });

  test('limit=0 and an unknown sort are refused with the field named', async () => {
    const zero = await request(app).get('/api/v1/products?limit=0');
    assert.equal(zero.status, 400);
    assert.equal(zero.body.error.details[0].path, 'limit');

    const sort = await request(app).get('/api/v1/products?sort=cheapest');
    assert.equal(sort.status, 400);
    assert.equal(sort.body.error.details[0].path, 'sort');
  });

  test('a patch changes only the fields it sends', async () => {
    const before = (await request(app).get('/api/v1/products?sort=name')).body.data[0];
    const patched = await withKey(request(app).patch(`/api/v1/products/${before.id}`)).send({ priceCents: 4242, version: before.version });
    assert.equal(patched.status, 200);
    assert.equal(patched.body.data.priceCents, 4242);
    assert.equal(patched.body.data.stock, before.stock);
    assert.deepEqual(patched.body.data.tags, before.tags);
    assert.equal(patched.body.data.status, before.status);
    assert.equal(patched.body.data.name, before.name);
  });

  test('a patch with nothing but a version is refused', async () => {
    const product = (await request(app).get('/api/v1/products')).body.data[0];
    const response = await withKey(request(app).patch(`/api/v1/products/${product.id}`)).send({ version: product.version });
    assert.equal(response.status, 400);
    assert.match(response.body.error.details.map((detail) => detail.message).join(' '), /at least one field/);
  });

  test('a wrong API key is refused the same way as a missing one', async () => {
    const response = await request(app).post('/api/v1/products').set('x-api-key', 'wrong-key').send({});
    assert.equal(response.status, 401);
    assert.equal(response.body.error.code, 'unauthorized');
  });

  test('an empty body on create lists every missing field', async () => {
    const response = await withKey(request(app).post('/api/v1/products')).send({});
    assert.equal(response.status, 400);
    const paths = response.body.error.details.map((detail) => detail.path);
    assert.ok(paths.includes('sku') && paths.includes('name') && paths.includes('priceCents') && paths.includes('categoryId'));
  });

  test('a body that is not valid JSON is a 400, not a 500', async () => {
    const response = await request(app)
      .post('/api/v1/products')
      .set('x-api-key', 'test-key')
      .set('content-type', 'application/json')
      .send('{"sku": "G-9",');
    assert.equal(response.status, 400);
    assert.equal(response.body.error.code, 'invalid_json');
  });

  test('a category filter reaches grandchildren, not just children', async () => {
    const parent = await createCategory(request, { name: 'Outdoors' });
    const child = await createCategory(request, { name: 'Camping', parentId: parent.id });
    const grandchild = await createCategory(request, { name: 'Tents', parentId: child.id });
    await createProduct(request, { sku: 'G-10', name: 'Dome Tent', priceCents: 20000, stock: 1, categoryId: grandchild.id });

    const response = await request(app).get('/api/v1/products?category=outdoors');
    assert.equal(response.status, 200);
    assert.equal(response.body.meta.total, 1);
    assert.equal(response.body.data[0].sku, 'G-10');
  });

  test('a category cannot be made its own ancestor', async () => {
    const a = await createCategory(request, { name: 'A' });
    const b = await createCategory(request, { name: 'B', parentId: a.id });
    const cycle = await withKey(request(app).patch(`/api/v1/categories/${a.id}`)).send({ parentId: b.id });
    assert.equal(cycle.status, 400);
    assert.match(cycle.body.error.message, /ancestor|own parent/);

    const self = await withKey(request(app).patch(`/api/v1/categories/${a.id}`)).send({ parentId: a.id });
    assert.equal(self.status, 400);
  });

  test('deleting a category that never existed is a 404', async () => {
    const response = await withKey(request(app).delete('/api/v1/categories/6770c1f2a4b3c4d5e6f7a8b9'));
    assert.equal(response.status, 404);
  });

  test('html in a product name is stored as text and returned escaped by the client, not interpreted', async () => {
    const created = await createProduct(request, { sku: 'G-4', name: '<script>alert(1)</script>', priceCents: 100, stock: 1, categoryId: category.id });
    const response = await request(app).get(`/api/v1/products/${created.id}`);
    assert.equal(response.status, 200);
    assert.equal(response.body.data.name, '<script>alert(1)</script>');
    assert.equal(response.headers['content-type'].includes('application/json'), true);
  });
});
