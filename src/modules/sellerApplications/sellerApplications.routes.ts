import { Router } from 'express';
import { requireRole, verifyAuth } from '../../middlewares/auth.middleware.js';
import { validateBody } from '../../middlewares/validate.middleware.js';
import * as controller from './sellerApplications.controller.js';
import {
  createSellerApplicationSchema,
  reviewSellerApplicationSchema,
} from './sellerApplications.validation.js';

const router = Router();

router.use(verifyAuth);

router.post(
  '/',
  requireRole('user', 'seller'),
  validateBody(createSellerApplicationSchema),
  controller.submitApplication,
);
router.get('/me', controller.getMyApplication);

router.get('/', requireRole('admin'), controller.listApplications);
router.patch(
  '/:id/review',
  requireRole('admin'),
  validateBody(reviewSellerApplicationSchema),
  controller.reviewApplication,
);

export const sellerApplicationsRoutes = router;
