import test, { after, before, beforeEach, describe } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { app, createCategory, createProduct, resetDb, startDb, stopDb, withKey } from './helpers.js';

const base = (categoryId) => ({
  sku: 'LAP-001',
  name: 'Aero 14 Laptop',
  priceCents: 129900,
  stock: 12,
  categoryId,
  tags: ['laptop', 'ultrabook'],
  description: '14 inch, 16 GB RAM, 1 TB SSD.',
});

describe('products', () => {
  let category;
  before(startDb);
  beforeEach(async () => {
    await resetDb();
    category = await createCategory(request, { name: 'Laptops' });
  });
  after(stopDb);

  test('writing without the API key is refused', async () => {
    const response = await request(app).post('/api/v1/products').send(base(category.id));
    assert.equal(response.status, 401);
    assert.equal(response.body.error.code, 'unauthorized');
  });

  test('a product is created, located and readable by id', async () => {
    const created = await createProduct(request, base(category.id));
    assert.equal(created.version, 1);
    assert.equal(created.slug, 'aero-14-laptop');
    assert.equal(created.price, '1299.00');
    assert.equal(created.status, 'active');

    const fetched = await request(app).get(`/api/v1/products/${created.id}`);
    assert.equal(fetched.status, 200);
    assert.equal(fetched.body.data.sku, 'LAP-001');
    assert.equal(fetched.body.data.categoryId, category.id);
  });

  test('an unknown id returns 404', async () => {
    const response = await request(app).get('/api/v1/products/6770c1f2a4b3c4d5e6f7a8b9');
    assert.equal(response.status, 404);
    assert.equal(response.body.error.code, 'not_found');
  });

  test('a malformed body returns field level validation errors', async () => {
    const response = await withKey(request(app).post('/api/v1/products')).send({ name: '', priceCents: -5, categoryId: 'nope' });
    assert.equal(response.status, 400);
    assert.equal(response.body.error.code, 'validation_error');
    const paths = response.body.error.details.map((detail) => detail.path);
    assert.ok(paths.includes('sku'));
    assert.ok(paths.includes('priceCents'));
    assert.ok(paths.includes('categoryId'));
  });

  test('a duplicate SKU is refused', async () => {
    await createProduct(request, base(category.id));
    const response = await withKey(request(app).post('/api/v1/products')).send({ ...base(category.id), name: 'Aero 14 Laptop v2' });
    assert.equal(response.status, 409);
    assert.equal(response.body.error.code, 'duplicate_key');
  });

  test('a product cannot point at a category that does not exist', async () => {
    const response = await withKey(request(app).post('/api/v1/products')).send({ ...base(category.id), categoryId: '6770c1f2a4b3c4d5e6f7a8b9' });
    assert.equal(response.status, 400);
    assert.match(response.body.error.message, /categoryId/);
  });

  test('patching a product bumps its version', async () => {
    const created = await createProduct(request, base(category.id));
    const patched = await withKey(request(app).patch(`/api/v1/products/${created.id}`)).send({ priceCents: 119900, version: created.version });
    assert.equal(patched.status, 200);
    assert.equal(patched.body.data.priceCents, 119900);
    assert.equal(patched.body.data.version, 2);
  });

  test('patching with a stale version is a 409 and changes nothing', async () => {
    const created = await createProduct(request, base(category.id));
    await withKey(request(app).patch(`/api/v1/products/${created.id}`)).send({ stock: 3, version: created.version });
    const stale = await withKey(request(app).patch(`/api/v1/products/${created.id}`)).send({ stock: 99, version: created.version });
    assert.equal(stale.status, 409);
    assert.equal(stale.body.error.details.currentVersion, 2);

    const current = await request(app).get(`/api/v1/products/${created.id}`);
    assert.equal(current.body.data.stock, 3);
  });

  test('archiving hides a product from the default list but keeps it addressable', async () => {
    const created = await createProduct(request, base(category.id));
    const archived = await withKey(request(app).post(`/api/v1/products/${created.id}/archive`));
    assert.equal(archived.status, 200);
    assert.equal(archived.body.data.status, 'archived');

    const activeList = await request(app).get('/api/v1/products');
    assert.equal(activeList.body.meta.total, 0);

    const archivedList = await request(app).get('/api/v1/products?status=archived');
    assert.equal(archivedList.body.meta.total, 1);

    const direct = await request(app).get(`/api/v1/products/${created.id}`);
    assert.equal(direct.status, 200);
  });

  test('archiving twice is refused, restoring brings it back', async () => {
    const created = await createProduct(request, base(category.id));
    await withKey(request(app).post(`/api/v1/products/${created.id}/archive`));
    const again = await withKey(request(app).post(`/api/v1/products/${created.id}/archive`));
    assert.equal(again.status, 409);

    const restored = await withKey(request(app).post(`/api/v1/products/${created.id}/restore`));
    assert.equal(restored.status, 200);
    assert.equal(restored.body.data.status, 'active');
    const list = await request(app).get('/api/v1/products');
    assert.equal(list.body.meta.total, 1);
  });
});
