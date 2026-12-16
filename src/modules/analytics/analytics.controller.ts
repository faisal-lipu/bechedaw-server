import { Request, Response } from 'express';
import { asyncHandler } from '../../middlewares/asyncHandler.js';
import { sendSuccess } from '../../utils/apiResponse.js';
import * as analyticsService from './analytics.service.js';

export const getUserAnalytics = asyncHandler(async (req: Request, res: Response) => {
  const data = await analyticsService.getUserDashboardAnalytics(req.user!.id);
  return sendSuccess(res, 200, 'User analytics fetched successfully', data);
});

export const getSellerAnalytics = asyncHandler(async (req: Request, res: Response) => {
  const data = await analyticsService.getSellerDashboardAnalytics(req.user!.id);
  return sendSuccess(res, 200, 'Seller analytics fetched successfully', data);
});

export const getAdminAnalytics = asyncHandler(async (_req: Request, res: Response) => {
  const data = await analyticsService.getAdminDashboardAnalytics();
  return sendSuccess(res, 200, 'Admin analytics fetched successfully', data);
});
