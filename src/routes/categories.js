import { Router } from 'express';
import { categoryBody, categoryListQuery, categoryPatch, idParam, slugParam } from '../validation.js';
import {
  createCategory,
  deleteCategory,
  getCategoryBySlug,
  listCategories,
  updateCategory,
} from '../repositories/categories.js';
import { categoryOut } from '../serializers.js';
import { requireApiKey } from '../middleware/auth.js';

export const categoriesRouter = Router();

categoriesRouter.get('/categories', async (req, res) => {
  const query = categoryListQuery.parse(req.query);
  const result = await listCategories(query);
  if (result.tree) return res.json({ data: result.tree.map(categoryOut) });
  return res.json({ data: result.flat.map(categoryOut), count: result.flat.length });
});

categoriesRouter.get('/categories/:slug', async (req, res) => {
  const { slug } = slugParam.parse(req.params);
  const doc = await getCategoryBySlug(slug);
  if (!doc) return res.status(404).json({ error: { code: 'not_found', message: 'Category not found', requestId: req.id } });
  return res.json({ data: categoryOut(doc) });
});

categoriesRouter.post('/categories', requireApiKey, async (req, res) => {
  const body = categoryBody.parse(req.body);
  const created = await createCategory(body);
  res.status(201).location(`/api/v1/categories/${created.slug}`).json({ data: categoryOut(created) });
});

categoriesRouter.patch('/categories/:id', requireApiKey, async (req, res) => {
  const { id } = idParam.parse(req.params);
  const patch = categoryPatch.parse(req.body);
  const updated = await updateCategory(id, patch);
  res.json({ data: categoryOut(updated) });
});

categoriesRouter.delete('/categories/:id', requireApiKey, async (req, res) => {
  const { id } = idParam.parse(req.params);
  await deleteCategory(id);
  res.status(204).end();
});
