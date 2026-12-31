import test, { after, before, beforeEach, describe } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { app, createCategory, createProduct, resetDb, startDb, stopDb } from './helpers.js';

describe('search, filters and stats', () => {
  let electronics;
  let laptops;
  let books;

  before(startDb);
  beforeEach(async () => {
    await resetDb();
    electronics = await createCategory(request, { name: 'Electronics' });
    laptops = await createCategory(request, { name: 'Laptops', parentId: electronics.id });
    books = await createCategory(request, { name: 'Books' });

    await createProduct(request, { sku: 'LAP-001', name: 'Aero 14 Laptop', description: '14 inch ultrabook with a fanless design', priceCents: 129900, stock: 12, categoryId: laptops.id, tags: ['laptop', 'work'] });
    await createProduct(request, { sku: 'LAP-002', name: 'Nimbus 13 Chromebook', description: 'cheap laptop for students', priceCents: 39900, stock: 25, categoryId: laptops.id, tags: ['laptop', 'budget'] });
    await createProduct(request, { sku: 'ELE-001', name: 'USB-C Charger 100W', description: 'charges a laptop and a phone at once', priceCents: 5900, stock: 35, categoryId: electronics.id, tags: ['charger'] });
    await createProduct(request, { sku: 'BOK-001', name: 'MongoDB: The Definitive Guide', description: 'schema design, indexing and aggregation', priceCents: 4200, stock: 0, categoryId: books.id, tags: ['book', 'database'] });
  });
  after(stopDb);

  test('full text search matches name, description and tags', async () => {
    const byDescription = await request(app).get('/api/v1/products?q=fanless');
    assert.equal(byDescription.status, 200);
    assert.equal(byDescription.body.meta.total, 1);
    assert.equal(byDescription.body.data[0].sku, 'LAP-001');

    const byName = await request(app).get('/api/v1/products?q=chromebook');
    assert.equal(byName.body.data[0].sku, 'LAP-002');

    const byTag = await request(app).get('/api/v1/products?q=database');
    assert.equal(byTag.body.data[0].sku, 'BOK-001');
  });

  test('a parent category filter includes its children', async () => {
    const parent = await request(app).get('/api/v1/products?category=electronics');
    assert.equal(parent.body.meta.total, 3);

    const child = await request(app).get('/api/v1/products?category=laptops');
    assert.equal(child.body.meta.total, 2);
  });

  test('an unknown category filter is a 400', async () => {
    const response = await request(app).get('/api/v1/products?category=does-not-exist');
    assert.equal(response.status, 400);
    assert.match(response.body.error.message, /No category matches/);
  });

  test('price range and stock filters narrow the list', async () => {
    const cheap = await request(app).get('/api/v1/products?maxPrice=5000');
    assert.deepEqual(cheap.body.data.map((product) => product.sku).sort(), ['BOK-001']);

    const range = await request(app).get('/api/v1/products?minPrice=5000&maxPrice=50000');
    assert.deepEqual(range.body.data.map((product) => product.sku).sort(), ['ELE-001', 'LAP-002']);

    const inStock = await request(app).get('/api/v1/products?inStock=true');
    assert.equal(inStock.body.meta.total, 3);
  });

  test('sorting by price returns the cheapest first', async () => {
    const response = await request(app).get('/api/v1/products?sort=price_asc');
    const prices = response.body.data.map((product) => product.priceCents);
    assert.deepEqual(prices, [...prices].sort((a, b) => a - b));
    assert.equal(prices[0], 4200);
  });

  test('pagination reports totals and returns a second page', async () => {
    const first = await request(app).get('/api/v1/products?limit=3&page=1&sort=price_asc');
    assert.equal(first.body.data.length, 3);
    assert.equal(first.body.meta.total, 4);
    assert.equal(first.body.meta.pages, 2);

    const second = await request(app).get('/api/v1/products?limit=3&page=2&sort=price_asc');
    assert.equal(second.body.data.length, 1);
    assert.equal(second.body.meta.page, 2);
  });

  test('a tag filter returns only tagged products', async () => {
    const response = await request(app).get('/api/v1/products?tag=budget');
    assert.equal(response.body.meta.total, 1);
    assert.equal(response.body.data[0].sku, 'LAP-002');
  });

  test('stats total the catalog and break it down by category', async () => {
    const response = await request(app).get('/api/v1/stats');
    assert.equal(response.status, 200);
    const data = response.body.data;
    assert.equal(data.products, 4);
    assert.equal(data.active, 4);
    assert.equal(data.outOfStock, 1);
    assert.equal(data.categories, 3);
    const electronicsRow = data.byCategory.find((row) => row.slug === 'electronics');
    assert.equal(electronicsRow.products, 1);
    // 12 * 129900 + 25 * 39900 + 35 * 5900 + 0
    assert.equal(data.inventoryValueCents, 1558800 + 997500 + 206500);
  });

  test('an invalid query value is a 400 with the field named', async () => {
    const response = await request(app).get('/api/v1/products?limit=1000');
    assert.equal(response.status, 400);
    assert.equal(response.body.error.details[0].path, 'limit');
  });
});
