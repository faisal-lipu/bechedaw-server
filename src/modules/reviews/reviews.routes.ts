import { Router } from 'express';
import { requireRole, verifyAuth } from '../../middlewares/auth.middleware.js';
import { validateBody } from '../../middlewares/validate.middleware.js';
import * as reviewsController from './reviews.controller.js';
import { createReviewSchema } from './reviews.validation.js';

const router = Router();

router.get('/testimonials', reviewsController.getTestimonials);
router.get('/seller/:sellerId', reviewsController.getSellerReviews);
router.get('/listing/:listingId', reviewsController.getListingReviews);

router.get('/my', verifyAuth, reviewsController.getMyReviews);
router.post('/', verifyAuth, validateBody(createReviewSchema), reviewsController.createReview);

const adminRouter = Router();
adminRouter.use(verifyAuth, requireRole('admin'));
adminRouter.get('/', reviewsController.adminListReviews);
adminRouter.delete('/:id', reviewsController.adminDeleteReview);

export const reviewsRoutes = router;
export const adminReviewsRoutes = adminRouter;
