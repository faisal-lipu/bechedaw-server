import { Router } from 'express';
import {
  optionalAuth,
  requireApprovedSeller,
  requireRole,
  verifyAuth,
} from '../../middlewares/auth.middleware.js';
import { validateBody } from '../../middlewares/validate.middleware.js';
import * as listingsController from './listings.controller.js';
import {
  createListingSchema,
  featureListingSchema,
  reviewListingStatusSchema,
  updateListingSchema,
} from './listings.validation.js';

const router = Router();

// Public search/filter/sort/pagination & seller own listings (note: /seller/me before /:id)
router.get('/', listingsController.getPublicListings);
router.get('/seller/me', verifyAuth, requireApprovedSeller, listingsController.getMySellerListings);
router.get('/:id', optionalAuth, listingsController.getListingById);

// Approved seller CRUD & promotion
router.post(
  '/',
  verifyAuth,
  requireApprovedSeller,
  validateBody(createListingSchema),
  listingsController.createListing,
);
router.patch(
  '/:id',
  verifyAuth,
  requireApprovedSeller,
  validateBody(updateListingSchema),
  listingsController.updateListing,
);
router.patch(
  '/:id/feature',
  verifyAuth,
  validateBody(featureListingSchema),
  listingsController.featureListing,
);
router.delete('/:id', verifyAuth, listingsController.deleteListing);

// Admin listing moderation routes
const adminRouter = Router();
adminRouter.use(verifyAuth, requireRole('admin'));
adminRouter.get('/', listingsController.adminGetAllListings);
adminRouter.patch(
  '/:id/status',
  validateBody(reviewListingStatusSchema),
  listingsController.adminReviewListing,
);
adminRouter.patch(
  '/:id/feature',
  validateBody(featureListingSchema),
  listingsController.featureListing,
);
adminRouter.delete('/:id', listingsController.deleteListing);

export const listingsRoutes = router;
export const adminListingsRoutes = adminRouter;
