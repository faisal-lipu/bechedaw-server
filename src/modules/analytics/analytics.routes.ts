import { Router } from 'express';
import {
  requireApprovedSeller,
  requireRole,
  verifyAuth,
} from '../../middlewares/auth.middleware.js';
import * as analyticsController from './analytics.controller.js';

const router = Router();

router.get('/user', verifyAuth, analyticsController.getUserAnalytics);
router.get('/seller', verifyAuth, requireApprovedSeller, analyticsController.getSellerAnalytics);
router.get('/admin', verifyAuth, requireRole('admin'), analyticsController.getAdminAnalytics);

export const analyticsRoutes = router;
