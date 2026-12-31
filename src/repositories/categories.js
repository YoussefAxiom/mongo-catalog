import { ObjectId } from 'mongodb';
import { getDb } from '../db.js';
import { ApiError } from '../errors.js';

const categories = () => getDb().collection('categories');
const products = () => getDb().collection('products');

export function slugify(value) {
  // Built character by character instead of with overlapping regexps: the
  // input is user text, and a scan is linear no matter what it contains.
  const lowered = String(value).toLowerCase().normalize('NFKD');
  let out = '';
  for (const char of lowered) {
    const code = char.codePointAt(0);
    if (code >= 0x300 && code <= 0x36f) continue; // combining marks NFKD splits off
    if ((char >= 'a' && char <= 'z') || (char >= '0' && char <= '9')) out += char;
    else if (out.length > 0 && !out.endsWith('-')) out += '-';
  }
  if (out.endsWith('-')) out = out.slice(0, -1);
  return out.slice(0, 80);
}

export async function createCategory(input) {
  const now = new Date();
  const slug = input.slug ?? slugify(input.name);
  if (!slug) throw ApiError.badRequest('name does not produce a usable slug, send one explicitly');

  let parentId = null;
  if (input.parentId) {
    const parent = await categories().findOne({ _id: new ObjectId(input.parentId) });
    if (!parent) throw ApiError.badRequest('parentId does not match an existing category');
    parentId = parent._id;
  }

  const doc = {
    name: input.name,
    slug,
    description: input.description ?? null,
    parentId,
    createdAt: now,
    updatedAt: now,
  };
  const result = await categories().insertOne(doc);
  return { ...doc, _id: result.insertedId, productCount: 0 };
}

export async function listCategories({ parentId, tree }) {
  const filter = {};
  if (parentId === 'root') filter.parentId = null;
  else if (parentId) filter.parentId = new ObjectId(parentId);

  const docs = await categories().find(filter).sort({ name: 1 }).toArray();

  // One aggregation gives every category its product count, instead of one
  // query per category.
  const counts = await products()
    .aggregate([{ $group: { _id: '$categoryId', count: { $sum: 1 } } }])
    .toArray();
  const byId = new Map(counts.map((row) => [row._id?.toString(), row.count]));

  const withCounts = docs.map((doc) => ({ ...doc, productCount: byId.get(doc._id.toString()) ?? 0 }));
  if (tree !== 'true') return { flat: withCounts };

  const nodes = new Map(withCounts.map((doc) => [doc._id.toString(), { ...doc, children: [] }]));
  const roots = [];
  for (const node of nodes.values()) {
    const parent = node.parentId ? nodes.get(node.parentId.toString()) : null;
    if (parent) parent.children.push(node);
    else roots.push(node);
  }
  return { tree: roots };
}

export async function getCategoryById(id) {
  const doc = await categories().findOne({ _id: new ObjectId(id) });
  if (!doc) throw ApiError.notFound('Category not found');
  return doc;
}

export async function getCategoryBySlug(slug) {
  const doc = await categories().findOne({ slug });
  if (!doc) return null;
  const productCount = await products().countDocuments({ categoryId: doc._id });
  return { ...doc, productCount };
}

// A category filter matches the category and everything under it, however deep
// the tree goes. Each level is one query, and the visited set stops a cycle in
// the data from looping forever.
export async function descendantCategoryIds(id) {
  const root = new ObjectId(id);
  const seen = new Set([root.toString()]);
  const ids = [root];
  let frontier = [root];
  while (frontier.length > 0) {
    const children = await categories()
      .find({ parentId: { $in: frontier } }, { projection: { _id: 1 } })
      .toArray();
    frontier = [];
    for (const child of children) {
      const key = child._id.toString();
      if (seen.has(key)) continue;
      seen.add(key);
      ids.push(child._id);
      frontier.push(child._id);
    }
  }
  return ids;
}

// Walking up from the proposed parent must never reach the category itself.
async function assertNoCycle(id, parentId) {
  const target = parentId.toString();
  let cursor = parentId;
  const seen = new Set();
  while (cursor) {
    const key = cursor.toString();
    if (key === id) throw ApiError.badRequest('that parent would make the category its own ancestor');
    if (seen.has(key)) break;
    seen.add(key);
    const parent = await categories().findOne({ _id: new ObjectId(cursor) }, { projection: { parentId: 1 } });
    cursor = parent?.parentId ?? null;
  }
  if (target === id) throw ApiError.badRequest('a category cannot be its own parent');
}

export async function updateCategory(id, patch) {
  const set = { updatedAt: new Date() };
  if (patch.name !== undefined) set.name = patch.name;
  if (patch.slug !== undefined) set.slug = patch.slug;
  if (patch.description !== undefined) set.description = patch.description;
  if (patch.parentId !== undefined) {
    if (patch.parentId === null) {
      set.parentId = null;
    } else {
      if (patch.parentId === id) throw ApiError.badRequest('a category cannot be its own parent');
      const parent = await categories().findOne({ _id: new ObjectId(patch.parentId) });
      if (!parent) throw ApiError.badRequest('parentId does not match an existing category');
      await assertNoCycle(id, parent._id);
      set.parentId = parent._id;
    }
  }

  const result = await categories().findOneAndUpdate(
    { _id: new ObjectId(id) },
    { $set: set },
    { returnDocument: 'after' },
  );
  if (!result) throw ApiError.notFound('Category not found');
  return result;
}

export async function deleteCategory(id) {
  const inUse = await products().countDocuments({ categoryId: new ObjectId(id) }, { limit: 1 });
  if (inUse > 0) {
    throw ApiError.conflict('Category still has products; delete or move them to another category first', { products: inUse });
  }
  const children = await categories().countDocuments({ parentId: new ObjectId(id) }, { limit: 1 });
  if (children > 0) {
    throw ApiError.conflict('Category still has child categories; delete them or move them to another parent first', { children });
  }
  const result = await categories().deleteOne({ _id: new ObjectId(id) });
  if (result.deletedCount === 0) throw ApiError.notFound('Category not found');
  return true;
}

export async function countCategories() {
  return categories().countDocuments();
}
