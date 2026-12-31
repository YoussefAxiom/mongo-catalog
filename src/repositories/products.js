import { ObjectId } from 'mongodb';
import { getDb } from '../db.js';
import { ApiError } from '../errors.js';
import { slugify, descendantCategoryIds } from './categories.js';

const products = () => getDb().collection('products');

async function buildFilter(query) {
  const filter = {};
  if (query.status !== 'all') filter.status = query.status;
  if (query.category) {
    const category = ObjectId.isValid(query.category)
      ? await getDb().collection('categories').findOne({ _id: new ObjectId(query.category) })
      : await getDb().collection('categories').findOne({ slug: query.category });
    if (!category) throw ApiError.badRequest(`No category matches "${query.category}"`);
    filter.categoryId = { $in: await descendantCategoryIds(category._id.toString()) };
  }
  if (query.minPrice !== undefined || query.maxPrice !== undefined) {
    filter.priceCents = {};
    if (query.minPrice !== undefined) filter.priceCents.$gte = query.minPrice;
    if (query.maxPrice !== undefined) filter.priceCents.$lte = query.maxPrice;
  }
  if (query.tag) filter.tags = query.tag;
  if (query.inStock === 'true') filter.stock = { $gt: 0 };
  return filter;
}

function buildSort(sort, hasText) {
  switch (sort) {
    case 'name':
      return { name: 1 };
    case 'newest':
      return { createdAt: -1 };
    case 'price_asc':
      return { priceCents: 1 };
    case 'price_desc':
      return { priceCents: -1 };
    case 'relevance':
    default:
      return hasText ? { score: { $meta: 'textScore' } } : { updatedAt: -1 };
  }
}

export async function listProducts(query) {
  const filter = await buildFilter(query);
  const hasText = Boolean(query.q);
  if (hasText) filter.$text = { $search: query.q };

  const skip = (query.page - 1) * query.limit;
  const sort = buildSort(query.sort, hasText);

  // A text search needs the computed score, so it runs as an aggregation; every
  // other listing is a plain find. Both return the same shape.
  let items;
  if (hasText) {
    items = await products()
      .aggregate([
        { $match: filter },
        { $addFields: { score: { $meta: 'textScore' } } },
        { $sort: sort },
        { $skip: skip },
        { $limit: query.limit },
      ])
      .toArray();
  } else {
    items = await products().find(filter).sort(sort).skip(skip).limit(query.limit).toArray();
  }

  const total = await products().countDocuments(filter);
  return {
    items,
    total,
    page: query.page,
    limit: query.limit,
    pages: Math.max(1, Math.ceil(total / query.limit)),
  };
}

export async function getProduct(id) {
  const doc = await products().findOne({ _id: new ObjectId(id) });
  if (!doc) throw ApiError.notFound('Product not found');
  return doc;
}

export async function createProduct(input) {
  const now = new Date();
  const slug = input.slug ?? slugify(input.name);
  const doc = {
    sku: input.sku,
    name: input.name,
    slug,
    description: input.description ?? null,
    priceCents: input.priceCents,
    currency: input.currency,
    stock: input.stock,
    categoryId: new ObjectId(input.categoryId),
    tags: input.tags,
    status: input.status,
    version: 1,
    createdAt: now,
    updatedAt: now,
  };

  const category = await getDb().collection('categories').findOne({ _id: doc.categoryId });
  if (!category) throw ApiError.badRequest('categoryId does not match an existing category');

  const result = await products().insertOne(doc);
  return { ...doc, _id: result.insertedId };
}

export async function updateProduct(id, patch) {
  const { version: rawVersion, ...fields } = patch;
  // The route validates this, but the query below must never be built from a
  // value that reached the database without being forced to an integer first.
  const version = typeof rawVersion === 'number' ? rawVersion : Number.parseInt(String(rawVersion), 10);
  if (!Number.isInteger(version) || version < 1) {
    throw ApiError.badRequest('version must be a positive integer');
  }
  const set = { updatedAt: new Date() };
  for (const key of ['name', 'slug', 'description', 'priceCents', 'currency', 'stock', 'tags', 'status']) {
    if (fields[key] !== undefined) set[key] = fields[key];
  }
  if (fields.categoryId !== undefined) {
    const category = await getDb().collection('categories').findOne({ _id: new ObjectId(fields.categoryId) });
    if (!category) throw ApiError.badRequest('categoryId does not match an existing category');
    set.categoryId = category._id;
  }

  const result = await products().findOneAndUpdate(
    { _id: new ObjectId(id), version },
    { $set: set, $inc: { version: 1 } },
    { returnDocument: 'after' },
  );
  if (result) return result;

  // Either the product is gone or someone else changed it first. Say which.
  const current = await products().findOne({ _id: new ObjectId(id) });
  if (!current) throw ApiError.notFound('Product not found');
  throw ApiError.conflict('This product changed since you read it; re-read and retry', {
    expectedVersion: version,
    currentVersion: current.version,
  });
}

export async function archiveProduct(id) {
  const result = await products().findOneAndUpdate(
    { _id: new ObjectId(id), status: 'active' },
    { $set: { status: 'archived', updatedAt: new Date() }, $inc: { version: 1 } },
    { returnDocument: 'after' },
  );
  if (result) return result;
  const current = await products().findOne({ _id: new ObjectId(id) });
  if (!current) throw ApiError.notFound('Product not found');
  throw ApiError.conflict('Product is already archived');
}

export async function restoreProduct(id) {
  const result = await products().findOneAndUpdate(
    { _id: new ObjectId(id), status: 'archived' },
    { $set: { status: 'active', updatedAt: new Date() }, $inc: { version: 1 } },
    { returnDocument: 'after' },
  );
  if (result) return result;
  const current = await products().findOne({ _id: new ObjectId(id) });
  if (!current) throw ApiError.notFound('Product not found');
  throw ApiError.conflict('Product is already active');
}

// Every number here is about the same population: the catalog as a whole is
// counted (products, active, archived), and the stock figures and the category
// breakdown are about active products only, because an archived product is not
// stock anyone can sell.
export async function catalogStats() {
  const [totals] = await products()
    .aggregate([
      {
        $group: {
          _id: null,
          products: { $sum: 1 },
          active: { $sum: { $cond: [{ $eq: ['$status', 'active'] }, 1, 0] } },
          archived: { $sum: { $cond: [{ $eq: ['$status', 'archived'] }, 1, 0] } },
          outOfStock: {
            $sum: { $cond: [{ $and: [{ $eq: ['$status', 'active'] }, { $eq: ['$stock', 0] }] }, 1, 0] },
          },
          inventoryValueCents: {
            $sum: {
              $cond: [{ $eq: ['$status', 'active'] }, { $multiply: ['$priceCents', '$stock'] }, 0],
            },
          },
        },
      },
    ])
    .toArray();

  const byCategory = await products()
    .aggregate([
      { $match: { status: 'active' } },
      { $group: { _id: '$categoryId', products: { $sum: 1 }, valueCents: { $sum: { $multiply: ['$priceCents', '$stock'] } } } },
      { $lookup: { from: 'categories', localField: '_id', foreignField: '_id', as: 'category' } },
      { $unwind: { path: '$category', preserveNullAndEmptyArrays: true } },
      { $project: { _id: 0, categoryId: { $toString: '$_id' }, name: { $ifNull: ['$category.name', 'uncategorised'] }, slug: '$category.slug', products: 1, valueCents: 1 } },
      { $sort: { products: -1 } },
    ])
    .toArray();

  const categoryCount = await getDb().collection('categories').countDocuments();

  return {
    products: totals?.products ?? 0,
    active: totals?.active ?? 0,
    archived: totals?.archived ?? 0,
    outOfStock: totals?.outOfStock ?? 0,
    inventoryValueCents: totals?.inventoryValueCents ?? 0,
    inventoryValue: ((totals?.inventoryValueCents ?? 0) / 100).toFixed(2),
    categories: categoryCount,
    byCategory,
  };
}
