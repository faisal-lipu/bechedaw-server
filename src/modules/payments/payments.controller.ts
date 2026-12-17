import { Request, Response } from 'express';
import { asyncHandler } from '../../middlewares/asyncHandler.js';
import { sendSuccess } from '../../utils/apiResponse.js';
import * as paymentsService from './payments.service.js';

export const getMethods = asyncHandler(async (_req: Request, res: Response) => {
  return sendSuccess(
    res,
    200,
    'Payment methods fetched',
    paymentsService.getAvailablePaymentMethods(),
  );
});

export const initStripe = asyncHandler(async (req: Request, res: Response) => {
  const session = await paymentsService.initStripePayment(req.body.orderId, req.user!.id);
  return sendSuccess(res, 200, 'Stripe payment session initialized', session);
});

export const stripeSuccess = asyncHandler(async (req: Request, res: Response) => {
  const clientUrl = paymentsService.getPrimaryClientUrl();
  const sessionId = String(req.query?.session_id || '');

  try {
    const result = await paymentsService.verifyAndFinalizeStripe(sessionId);
    return res.redirect(
      `${clientUrl}/payment/success?orderId=${encodeURIComponent(result.orderId)}&tranId=${encodeURIComponent(result.transactionId)}`,
    );
  } catch (error) {
    const message = encodeURIComponent((error as Error).message || 'Stripe verification failed');
    return res.redirect(`${clientUrl}/payment/fail?reason=${message}`);
  }
});

export const stripeCancel = asyncHandler(async (req: Request, res: Response) => {
  const clientUrl = paymentsService.getPrimaryClientUrl();
  const tranId = String(req.query?.tranId || '');
  const { orderId } = await paymentsService.markPaymentFailedOrCancelled(tranId, 'cancelled');
  return res.redirect(
    `${clientUrl}/payment/cancel?orderId=${encodeURIComponent(orderId)}&tranId=${encodeURIComponent(tranId)}`,
  );
});

export const initSslCommerz = asyncHandler(async (req: Request, res: Response) => {
  const session = await paymentsService.initSslCommerzPayment(req.body.orderId, req.user!.id);
  return sendSuccess(res, 200, 'SSLCommerz payment session initialized', session);
});

export const sslCommerzSuccess = asyncHandler(async (req: Request, res: Response) => {
  const clientUrl = paymentsService.getPrimaryClientUrl();
  const payload = {
    tran_id: String(req.body?.tran_id || req.query?.tran_id || ''),
    val_id: String(req.body?.val_id || req.query?.val_id || ''),
    status: String(req.body?.status || req.query?.status || ''),
  };

  try {
    const result = await paymentsService.verifyAndFinalizeSslCommerz(payload);
    return res.redirect(
      `${clientUrl}/payment/success?orderId=${encodeURIComponent(result.orderId)}&tranId=${encodeURIComponent(result.transactionId)}`,
    );
  } catch (error) {
    const message = encodeURIComponent((error as Error).message || 'Verification failed');
    return res.redirect(`${clientUrl}/payment/fail?reason=${message}`);
  }
});

export const sslCommerzFail = asyncHandler(async (req: Request, res: Response) => {
  const clientUrl = paymentsService.getPrimaryClientUrl();
  const tranId = String(req.body?.tran_id || req.query?.tran_id || '');
  const { orderId } = await paymentsService.markPaymentFailedOrCancelled(tranId, 'failed');
  return res.redirect(
    `${clientUrl}/payment/fail?orderId=${encodeURIComponent(orderId)}&tranId=${encodeURIComponent(tranId)}`,
  );
});

export const sslCommerzCancel = asyncHandler(async (req: Request, res: Response) => {
  const clientUrl = paymentsService.getPrimaryClientUrl();
  const tranId = String(req.body?.tran_id || req.query?.tran_id || '');
  const { orderId } = await paymentsService.markPaymentFailedOrCancelled(tranId, 'cancelled');
  return res.redirect(
    `${clientUrl}/payment/cancel?orderId=${encodeURIComponent(orderId)}&tranId=${encodeURIComponent(tranId)}`,
  );
});

export const sslCommerzIpn = asyncHandler(async (req: Request, res: Response) => {
  const status = String(req.body?.status || '');
  if (status === 'VALID' || status === 'VALIDATED') {
    await paymentsService.verifyAndFinalizeSslCommerz({
      tran_id: String(req.body?.tran_id || ''),
      val_id: String(req.body?.val_id || ''),
      status,
    });
  } else {
    await paymentsService.markPaymentFailedOrCancelled(
      req.body?.tran_id ? String(req.body.tran_id) : undefined,
      'failed',
    );
  }
  return sendSuccess(res, 200, 'IPN processed');
});

export const getMyPayments = asyncHandler(async (req: Request, res: Response) => {
  const items = await paymentsService.getUserPaymentHistory(req.user!.id);
  return sendSuccess(res, 200, 'Payment history fetched', items);
});

export const adminListTransactions = asyncHandler(async (req: Request, res: Response) => {
  const result = await paymentsService.adminListTransactions({
    status: req.query.status ? String(req.query.status) : undefined,
    page: req.query.page ? Number(req.query.page) : undefined,
    limit: req.query.limit ? Number(req.query.limit) : undefined,
  });
  return sendSuccess(res, 200, 'Transactions fetched successfully', result);
});
