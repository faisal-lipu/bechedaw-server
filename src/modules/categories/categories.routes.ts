import { Router } from 'express';
import { optionalAuth, requireRole, verifyAuth } from '../../middlewares/auth.middleware.js';
import { validateBody } from '../../middlewares/validate.middleware.js';
import * as categoriesController from './categories.controller.js';
import { createCategorySchema, updateCategorySchema } from './categories.validation.js';

const router = Router();

router.get('/', optionalAuth, categoriesController.getCategories);
router.get('/:id', categoriesController.getCategory);

router.post(
  '/',
  verifyAuth,
  requireRole('admin'),
  validateBody(createCategorySchema),
  categoriesController.createCategory,
);
router.patch(
  '/:id',
  verifyAuth,
  requireRole('admin'),
  validateBody(updateCategorySchema),
  categoriesController.updateCategory,
);
router.delete(
  '/:id',
  verifyAuth,
  requireRole('admin'),
  categoriesController.deleteCategory,
);

export const categoriesRoutes = router;
