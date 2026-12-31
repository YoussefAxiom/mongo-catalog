export function categoryOut(doc) {
  if (!doc) return null;
  return {
    id: doc._id.toString(),
    name: doc.name,
    slug: doc.slug,
    description: doc.description ?? null,
    parentId: doc.parentId ? doc.parentId.toString() : null,
    productCount: doc.productCount ?? 0,
    ...(doc.children ? { children: doc.children.map(categoryOut) } : {}),
    createdAt: doc.createdAt?.toISOString(),
    updatedAt: doc.updatedAt?.toISOString(),
  };
}

export function productOut(doc) {
  if (!doc) return null;
  return {
    id: doc._id.toString(),
    sku: doc.sku,
    name: doc.name,
    slug: doc.slug,
    description: doc.description ?? null,
    priceCents: doc.priceCents,
    price: (doc.priceCents / 100).toFixed(2),
    currency: doc.currency,
    stock: doc.stock,
    categoryId: doc.categoryId ? doc.categoryId.toString() : null,
    tags: doc.tags ?? [],
    status: doc.status,
    version: doc.version,
    createdAt: doc.createdAt?.toISOString(),
    updatedAt: doc.updatedAt?.toISOString(),
    score: doc.score,
  };
}
