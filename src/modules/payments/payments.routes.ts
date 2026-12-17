import { Router } from 'express';
import { requireRole, verifyAuth } from '../../middlewares/auth.middleware.js';
import { validateBody } from '../../middlewares/validate.middleware.js';
import * as paymentsController from './payments.controller.js';
import { initPaymentSchema } from './payments.validation.js';

const router = Router();

router.get('/methods', paymentsController.getMethods);

// Stripe Checkout routes
router.post(
  '/stripe/init',
  verifyAuth,
  validateBody(initPaymentSchema),
  paymentsController.initStripe,
);
router.get('/stripe/success', paymentsController.stripeSuccess);
router.get('/stripe/cancel', paymentsController.stripeCancel);

// SSLCommerz routes
router.post(
  '/sslcommerz/init',
  verifyAuth,
  validateBody(initPaymentSchema),
  paymentsController.initSslCommerz,
);
router.post('/sslcommerz/success', paymentsController.sslCommerzSuccess);
router.get('/sslcommerz/success', paymentsController.sslCommerzSuccess);
router.post('/sslcommerz/fail', paymentsController.sslCommerzFail);
router.get('/sslcommerz/fail', paymentsController.sslCommerzFail);
router.post('/sslcommerz/cancel', paymentsController.sslCommerzCancel);
router.get('/sslcommerz/cancel', paymentsController.sslCommerzCancel);
router.post('/sslcommerz/ipn', paymentsController.sslCommerzIpn);

router.get('/my', verifyAuth, paymentsController.getMyPayments);

const adminRouter = Router();
adminRouter.use(verifyAuth, requireRole('admin'));
adminRouter.get('/', paymentsController.adminListTransactions);

export const paymentsRoutes = router;
export const adminTransactionsRoutes = adminRouter;
