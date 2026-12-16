import { Request, Response } from 'express';
import { asyncHandler } from '../../middlewares/asyncHandler.js';
import { sendSuccess } from '../../utils/apiResponse.js';
import * as sellerApplicationsService from './sellerApplications.service.js';

export const submitApplication = asyncHandler(async (req: Request, res: Response) => {
  const created = await sellerApplicationsService.submitSellerApplication(
    req.user!.id,
    req.user!.role,
    req.user!.sellerStatus,
    req.body,
  );
  return sendSuccess(res, 201, 'Seller application submitted for admin review', created);
});

export const getMyApplication = asyncHandler(async (req: Request, res: Response) => {
  const application = await sellerApplicationsService.getMySellerApplication(req.user!.id);
  return sendSuccess(res, 200, 'Seller application status fetched', application);
});

export const listApplications = asyncHandler(async (req: Request, res: Response) => {
  const status = req.query.status ? String(req.query.status) : undefined;
  const items = await sellerApplicationsService.listSellerApplications(status);
  return sendSuccess(res, 200, 'Seller applications fetched', items);
});

export const reviewApplication = asyncHandler(async (req: Request, res: Response) => {
  const updated = await sellerApplicationsService.reviewSellerApplication(
    String(req.params.id),
    req.user!.id,
    req.body,
  );
  return sendSuccess(res, 200, `Seller application ${req.body.status}`, updated);
});
