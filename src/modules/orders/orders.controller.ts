import { Request, Response } from 'express';
import { asyncHandler } from '../../middlewares/asyncHandler.js';
import { sendSuccess } from '../../utils/apiResponse.js';
import * as ordersService from './orders.service.js';

export const createOrder = asyncHandler(async (req: Request, res: Response) => {
  const created = await ordersService.createOrder(req.user!.id, req.body);
  return sendSuccess(res, 201, 'Order created. Proceed to payment.', created);
});

export const getMyBuyerOrders = asyncHandler(async (req: Request, res: Response) => {
  const items = await ordersService.getOrdersForBuyer(req.user!.id);
  return sendSuccess(res, 200, 'Buyer orders fetched successfully', items);
});

export const getMySellerOrders = asyncHandler(async (req: Request, res: Response) => {
  const items = await ordersService.getOrdersForSeller(req.user!.id);
  return sendSuccess(res, 200, 'Seller sales orders fetched successfully', items);
});

export const getOrderDetails = asyncHandler(async (req: Request, res: Response) => {
  const order = await ordersService.getOrderDetails(String(req.params.id), req.user!);
  return sendSuccess(res, 200, 'Order details fetched successfully', order);
});

export const markShipped = asyncHandler(async (req: Request, res: Response) => {
  const updated = await ordersService.markOrderShipped(String(req.params.id), req.user!.id);
  return sendSuccess(res, 200, 'Order marked as shipped', updated);
});

export const markDelivered = asyncHandler(async (req: Request, res: Response) => {
  const updated = await ordersService.markOrderDelivered(String(req.params.id), req.user!);
  return sendSuccess(res, 200, 'Order marked as delivered', updated);
});

export const cancelOrder = asyncHandler(async (req: Request, res: Response) => {
  const updated = await ordersService.cancelBuyerOrder(String(req.params.id), req.user!.id);
  return sendSuccess(res, 200, 'Order cancelled successfully', updated);
});

export const adminListOrders = asyncHandler(async (req: Request, res: Response) => {
  const result = await ordersService.adminListOrders({
    search: req.query.search ? String(req.query.search) : undefined,
    status: req.query.status ? String(req.query.status) : undefined,
    paymentStatus: req.query.paymentStatus ? String(req.query.paymentStatus) : undefined,
    startDate: req.query.startDate ? String(req.query.startDate) : undefined,
    endDate: req.query.endDate ? String(req.query.endDate) : undefined,
    page: req.query.page ? Number(req.query.page) : undefined,
    limit: req.query.limit ? Number(req.query.limit) : undefined,
  });
  return sendSuccess(res, 200, 'All orders fetched successfully', result);
});

export const adminRefundOrder = asyncHandler(async (req: Request, res: Response) => {
  const updated = await ordersService.adminRefundOrder(String(req.params.id));
  return sendSuccess(res, 200, 'Order refunded successfully', updated);
});
