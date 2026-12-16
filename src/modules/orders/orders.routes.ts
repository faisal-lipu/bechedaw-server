import { Router } from 'express';
import {
  requireApprovedSeller,
  requireRole,
  verifyAuth,
} from '../../middlewares/auth.middleware.js';
import { validateBody } from '../../middlewares/validate.middleware.js';
import * as ordersController from './orders.controller.js';
import { createOrderSchema } from './orders.validation.js';

const router = Router();
router.use(verifyAuth);

router.post('/', validateBody(createOrderSchema), ordersController.createOrder);
router.get('/buyer/me', ordersController.getMyBuyerOrders);
router.get('/seller/me', requireApprovedSeller, ordersController.getMySellerOrders);
router.get('/:id', ordersController.getOrderDetails);
router.patch('/:id/ship', requireApprovedSeller, ordersController.markShipped);
router.patch('/:id/deliver', ordersController.markDelivered);
router.patch('/:id/cancel', ordersController.cancelOrder);

const adminRouter = Router();
adminRouter.use(verifyAuth, requireRole('admin'));
adminRouter.get('/', ordersController.adminListOrders);
adminRouter.patch('/:id/refund', ordersController.adminRefundOrder);

export const ordersRoutes = router;
export const adminOrdersRoutes = adminRouter;
