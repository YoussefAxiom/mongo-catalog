import { MongoClient } from 'mongodb';
import { logger } from './log.js';

let client;
let db;

export async function connect({ uri, dbName }) {
  client = new MongoClient(uri, { serverSelectionTimeoutMS: 5000 });
  await client.connect();
  db = client.db(dbName);
  await db.command({ ping: 1 });
  await ensureIndexes(db);
  logger.info({ dbName }, 'connected to MongoDB');
  return db;
}

export function getDb() {
  if (!db) throw new Error('Database is not connected yet');
  return db;
}

export async function close() {
  if (client) {
    await client.close();
    client = undefined;
    db = undefined;
  }
}

// Indexes are created at startup, so a fresh database is never slower or less
// safe than a seeded one. Creating an existing index is a no-op.
export async function ensureIndexes(database) {
  const products = database.collection('products');
  await products.createIndexes([
    { key: { sku: 1 }, unique: true, name: 'sku_unique' },
    { key: { slug: 1 }, unique: true, name: 'slug_unique' },
    { key: { name: 'text', description: 'text', tags: 'text' }, name: 'catalog_text', weights: { name: 10, tags: 5, description: 1 } },
    { key: { categoryId: 1, status: 1 }, name: 'category_status' },
    { key: { priceCents: 1 }, name: 'price' },
    { key: { updatedAt: -1 }, name: 'updated_desc' },
  ]);

  const categories = database.collection('categories');
  await categories.createIndexes([
    { key: { slug: 1 }, unique: true, name: 'slug_unique' },
    { key: { parentId: 1 }, name: 'parent' },
  ]);
}
