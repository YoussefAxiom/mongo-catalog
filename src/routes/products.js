import { Router } from 'express';
import { idParam, listQuery, productBody, productPatch } from '../validation.js';
import {
  archiveProduct,
  createProduct,
  getProduct,
  listProducts,
  restoreProduct,
  updateProduct,
} from '../repositories/products.js';
import { productOut } from '../serializers.js';
import { requireApiKey } from '../middleware/auth.js';

export const productsRouter = Router();

productsRouter.get('/products', async (req, res) => {
  const query = listQuery.parse(req.query);
  const result = await listProducts(query);
  res.json({
    data: result.items.map(productOut),
    meta: { total: result.total, page: result.page, limit: result.limit, pages: result.pages },
  });
});

productsRouter.get('/products/:id', async (req, res) => {
  const { id } = idParam.parse(req.params);
  const doc = await getProduct(id);
  res.json({ data: productOut(doc) });
});

productsRouter.post('/products', requireApiKey, async (req, res) => {
  const body = productBody.parse(req.body);
  const created = await createProduct(body);
  res.status(201).location(`/api/v1/products/${created._id}`).json({ data: productOut(created) });
});

productsRouter.patch('/products/:id', requireApiKey, async (req, res) => {
  const { id } = idParam.parse(req.params);
  const patch = productPatch.parse(req.body);
  const updated = await updateProduct(id, patch);
  res.json({ data: productOut(updated) });
});

productsRouter.post('/products/:id/archive', requireApiKey, async (req, res) => {
  const { id } = idParam.parse(req.params);
  const archived = await archiveProduct(id);
  res.json({ data: productOut(archived) });
});

productsRouter.post('/products/:id/restore', requireApiKey, async (req, res) => {
  const { id } = idParam.parse(req.params);
  const restored = await restoreProduct(id);
  res.json({ data: productOut(restored) });
});
