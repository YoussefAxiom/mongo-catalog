import { z } from 'zod';

const objectId = z.string().regex(/^[0-9a-fA-F]{24}$/, 'must be a 24 character hex id');
const slug = z
  .string()
  .min(1)
  .max(80)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'must be lowercase words separated by hyphens');

export const slugParam = z.object({ slug });

export const idParam = z.object({ id: objectId });

export const categoryBody = z.object({
  name: z.string().trim().min(1).max(120),
  slug: slug.optional(),
  description: z.string().trim().max(500).optional(),
  parentId: objectId.nullish(),
});

export const categoryPatch = categoryBody.partial().refine((value) => Object.keys(value).length > 0, {
  message: 'send at least one field to update',
});

const skuField = z
  .string()
  .trim()
  .min(1)
  .max(64)
  .regex(/^[A-Za-z0-9._-]+$/, 'letters, digits, dot, dash and underscore only');
const nameField = z.string().trim().min(1).max(200);
const descriptionField = z.string().trim().max(4000);
const priceField = z.number().int().min(0).max(100_000_000);
const currencyField = z.string().trim().length(3).transform((value) => value.toUpperCase());
const stockField = z.number().int().min(0).max(1_000_000);
const tagsField = z.array(z.string().trim().min(1).max(40)).max(20);
const statusField = z.enum(['active', 'archived']);

export const productBody = z.object({
  sku: skuField,
  name: nameField,
  slug: slug.optional(),
  description: descriptionField.optional(),
  priceCents: priceField,
  currency: currencyField.default('USD'),
  stock: stockField.default(0),
  categoryId: objectId,
  tags: tagsField.default([]),
  status: statusField.default('active'),
});

// PATCH carries the version the client last read, and nothing it did not send.
// Fields stay optional without defaults here, so a price change cannot quietly
// reset the stock or the tags.
export const productPatch = z
  .object({
    name: nameField.optional(),
    slug: slug.optional(),
    description: descriptionField.optional(),
    priceCents: priceField.optional(),
    currency: currencyField.optional(),
    stock: stockField.optional(),
    categoryId: objectId.optional(),
    tags: tagsField.optional(),
    status: statusField.optional(),
    version: z.number().int().min(1),
  })
  .refine((value) => Object.entries(value).some(([key, field]) => key !== 'version' && field !== undefined), {
    message: 'send at least one field to update',
  });

export const listQuery = z.object({
  q: z.string().trim().max(200).optional(),
  category: z.string().trim().max(80).optional(),
  status: z.enum(['active', 'archived', 'all']).default('active'),
  minPrice: z.coerce.number().int().min(0).optional(),
  maxPrice: z.coerce.number().int().min(0).optional(),
  tag: z.string().trim().max(40).optional(),
  inStock: z.enum(['true', 'false']).optional(),
  sort: z.enum(['relevance', 'name', 'newest', 'price_asc', 'price_desc']).default('relevance'),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const categoryListQuery = z.object({
  parentId: z.union([objectId, z.literal('root')]).optional(),
  tree: z.enum(['true', 'false']).default('false'),
});
