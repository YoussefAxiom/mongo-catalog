import { getDb } from './db.js';

const categories = [
  { name: 'Electronics', slug: 'electronics', description: 'Devices and accessories' },
  { name: 'Laptops', slug: 'laptops', parent: 'electronics', description: 'Portable computers' },
  { name: 'Phones', slug: 'phones', parent: 'electronics', description: 'Smartphones and feature phones' },
  { name: 'Home', slug: 'home', description: 'Kitchen and living' },
  { name: 'Books', slug: 'books', description: 'Paper and audio' },
  { name: 'Sports', slug: 'sports', description: 'Training and outdoors' },
];

const products = [
  { sku: 'LAP-001', name: 'Aero 14 Laptop', category: 'laptops', priceCents: 129900, stock: 12, tags: ['laptop', 'ultrabook', 'work'], description: '14 inch, 16 GB RAM, 1 TB SSD, 1.2 kg.' },
  { sku: 'LAP-002', name: 'Aero 16 Laptop Pro', category: 'laptops', priceCents: 189900, stock: 4, tags: ['laptop', 'creator'], description: '16 inch mini-LED display, 32 GB RAM, discrete GPU.' },
  { sku: 'LAP-003', name: 'Nimbus 13 Chromebook', category: 'laptops', priceCents: 39900, stock: 25, tags: ['laptop', 'budget', 'student'], description: '13 inch, fanless, 10 hour battery, perfect for classes.' },
  { sku: 'PHN-001', name: 'Pixel 9a', category: 'phones', priceCents: 49900, stock: 18, tags: ['phone', 'android', 'camera'], description: '6.1 inch OLED, 128 GB, seven years of updates.' },
  { sku: 'PHN-002', name: 'Pixel 9a 256GB', category: 'phones', priceCents: 59900, stock: 0, tags: ['phone', 'android', 'camera'], description: 'Same phone with more storage.' },
  { sku: 'PHN-003', name: 'Feature Phone F2', category: 'phones', priceCents: 2900, stock: 60, tags: ['phone', 'basic'], description: 'Two week battery, no apps, calls and texts.' },
  { sku: 'HOM-001', name: 'Pour-Over Kettle', category: 'home', priceCents: 6900, stock: 30, tags: ['kitchen', 'coffee'], description: 'Gooseneck spout, temperature hold, 1 litre.' },
  { sku: 'HOM-002', name: 'Cast Iron Pan 26cm', category: 'home', priceCents: 4500, stock: 22, tags: ['kitchen', 'cooking'], description: 'Pre-seasoned, oven safe, lasts decades.' },
  { sku: 'HOM-003', name: 'Linen Bedsheet Set', category: 'home', priceCents: 8900, stock: 14, tags: ['bedroom', 'linen'], description: 'Stone-washed linen, queen size, two pillowcases.' },
  { sku: 'BOK-001', name: 'Designing Data-Intensive Applications', category: 'books', priceCents: 5400, stock: 9, tags: ['book', 'engineering', 'distributed-systems'], description: 'The systems book every backend engineer keeps on the desk.' },
  { sku: 'BOK-002', name: 'Refactoring, 2nd Edition', category: 'books', priceCents: 4700, stock: 7, tags: ['book', 'engineering', 'craft'], description: 'Small steps, safer changes, better designs.' },
  { sku: 'BOK-003', name: 'MongoDB: The Definitive Guide', category: 'books', priceCents: 4200, stock: 11, tags: ['book', 'database', 'mongodb'], description: 'Schema design, indexing and aggregation in MongoDB.' },
  { sku: 'SPT-001', name: 'Adjustable Dumbbell 24kg', category: 'sports', priceCents: 21900, stock: 6, tags: ['gym', 'strength'], description: 'Replaces fifteen pairs, dial from 2 to 24 kg.' },
  { sku: 'SPT-002', name: 'Yoga Mat 6mm', category: 'sports', priceCents: 3400, stock: 40, tags: ['yoga', 'mobility'], description: 'Natural rubber, non-slip, 183 by 66 cm.' },
  { sku: 'SPT-003', name: 'Trail Running Shoe', category: 'sports', priceCents: 11900, stock: 0, tags: ['running', 'shoe'], description: 'Grippy outsole, rock plate, 8 mm drop.' },
  { sku: 'ELE-001', name: 'USB-C Charger 100W', category: 'electronics', priceCents: 5900, stock: 35, tags: ['charger', 'travel'], description: 'Two USB-C and one USB-A port, charges a laptop and a phone at once.' },
  { sku: 'ELE-002', name: 'Mechanical Keyboard TKL', category: 'electronics', priceCents: 8900, stock: 16, tags: ['keyboard', 'desk'], description: 'Tenkeyless, hot-swap switches, PBT keycaps.' },
  { sku: 'ELE-003', name: 'Noise Cancelling Headphones', category: 'electronics', priceCents: 24900, stock: 8, tags: ['audio', 'travel', 'focus'], description: 'Over-ear, 30 hour battery, best-in-class isolation.' },
];

export async function seed({ force = false } = {}) {
  const db = getDb();
  const productCount = await db.collection('products').estimatedDocumentCount();
  const categoryCount = await db.collection('categories').estimatedDocumentCount();
  if (!force && productCount > 0 && categoryCount > 0) {
    return { skipped: true, products: productCount, categories: categoryCount };
  }
  if (force) {
    await db.collection('products').deleteMany({});
    await db.collection('categories').deleteMany({});
  }

  const now = new Date();
  const ids = new Map();
  for (const category of categories.filter((entry) => !entry.parent)) {
    const doc = { name: category.name, slug: category.slug, description: category.description ?? null, parentId: null, createdAt: now, updatedAt: now };
    const result = await db.collection('categories').insertOne(doc);
    ids.set(category.slug, result.insertedId);
  }
  for (const category of categories.filter((entry) => entry.parent)) {
    const doc = {
      name: category.name,
      slug: category.slug,
      description: category.description ?? null,
      parentId: ids.get(category.parent),
      createdAt: now,
      updatedAt: now,
    };
    const result = await db.collection('categories').insertOne(doc);
    ids.set(category.slug, result.insertedId);
  }

  const docs = products.map((product) => ({
    sku: product.sku,
    name: product.name,
    slug: product.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, ''),
    description: product.description,
    priceCents: product.priceCents,
    currency: 'USD',
    stock: product.stock,
    categoryId: ids.get(product.category),
    tags: product.tags,
    status: 'active',
    version: 1,
    createdAt: now,
    updatedAt: now,
  }));
  await db.collection('products').insertMany(docs);
  return { skipped: false, products: docs.length, categories: categories.length };
}
