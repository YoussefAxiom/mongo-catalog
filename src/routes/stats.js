import { Router } from 'express';
import { catalogStats } from '../repositories/products.js';

export const statsRouter = Router();

statsRouter.get('/stats', async (_req, res) => {
  res.json({ data: await catalogStats() });
});
