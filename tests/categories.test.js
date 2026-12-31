import test, { after, before, beforeEach, describe } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { app, createCategory, createProduct, resetDb, startDb, stopDb, withKey } from './helpers.js';

describe('categories', () => {
  before(startDb);
  beforeEach(resetDb);
  after(stopDb);

  test('creating a category needs the API key', async () => {
    const response = await request(app).post('/api/v1/categories').send({ name: 'Books' });
    assert.equal(response.status, 401);
    assert.equal(response.body.error.code, 'unauthorized');
  });

  test('creating a category derives the slug and returns it', async () => {
    const category = await createCategory(request, { name: 'Home & Kitchen' });
    assert.equal(category.slug, 'home-kitchen');
    assert.equal(category.name, 'Home & Kitchen');
    assert.equal(category.productCount, 0);
  });

  test('a duplicate slug is refused with 409', async () => {
    await createCategory(request, { name: 'Sports' });
    const response = await withKey(request(app).post('/api/v1/categories')).send({ name: 'Sports' });
    assert.equal(response.status, 409);
    assert.equal(response.body.error.code, 'duplicate_key');
  });

  test('listing returns product counts per category', async () => {
    const electronics = await createCategory(request, { name: 'Electronics' });
    await createProduct(request, { sku: 'A-1', name: 'Charger', priceCents: 1900, categoryId: electronics.id });
    await createProduct(request, { sku: 'A-2', name: 'Cable', priceCents: 900, categoryId: electronics.id });

    const response = await request(app).get('/api/v1/categories');
    assert.equal(response.status, 200);
    assert.equal(response.body.count, 1);
    assert.equal(response.body.data[0].productCount, 2);
  });

  test('the tree view nests children under their parent', async () => {
    const electronics = await createCategory(request, { name: 'Electronics' });
    await createCategory(request, { name: 'Laptops', parentId: electronics.id });
    await createCategory(request, { name: 'Books' });

    const response = await request(app).get('/api/v1/categories?tree=true');
    assert.equal(response.status, 200);
    const roots = response.body.data.map((node) => node.name).sort();
    assert.deepEqual(roots, ['Books', 'Electronics']);
    const parent = response.body.data.find((node) => node.name === 'Electronics');
    assert.equal(parent.children.length, 1);
    assert.equal(parent.children[0].name, 'Laptops');
  });

  test('a category can be read by slug and renamed', async () => {
    const category = await createCategory(request, { name: 'Books' });
    const bySlug = await request(app).get('/api/v1/categories/books');
    assert.equal(bySlug.status, 200);
    assert.equal(bySlug.body.data.id, category.id);

    const patched = await withKey(request(app).patch(`/api/v1/categories/${category.id}`)).send({ name: 'Books and Audio' });
    assert.equal(patched.status, 200);
    assert.equal(patched.body.data.name, 'Books and Audio');
  });

  test('deleting a category that still has products is refused', async () => {
    const category = await createCategory(request, { name: 'Sports' });
    await createProduct(request, { sku: 'S-1', name: 'Mat', priceCents: 3400, categoryId: category.id });

    const response = await withKey(request(app).delete(`/api/v1/categories/${category.id}`));
    assert.equal(response.status, 409);
    assert.equal(response.body.error.code, 'conflict');
    assert.equal(response.body.error.details.products, 1);
  });

  test('an empty category is deleted with 204', async () => {
    const category = await createCategory(request, { name: 'Temporary' });
    const deleted = await withKey(request(app).delete(`/api/v1/categories/${category.id}`));
    assert.equal(deleted.status, 204);
    const gone = await request(app).get('/api/v1/categories/temporary');
    assert.equal(gone.status, 404);
  });
});
