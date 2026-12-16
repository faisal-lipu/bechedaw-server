import { Request, Response } from 'express';
import { asyncHandler } from '../../middlewares/asyncHandler.js';
import { sendSuccess } from '../../utils/apiResponse.js';
import * as reviewsService from './reviews.service.js';

export const createReview = asyncHandler(async (req: Request, res: Response) => {
  const created = await reviewsService.createReview(req.user!.id, req.body);
  return sendSuccess(res, 201, 'Review submitted successfully', created);
});

export const getMyReviews = asyncHandler(async (req: Request, res: Response) => {
  const result = await reviewsService.getMyReviews(req.user!.id);
  return sendSuccess(res, 200, 'User reviews fetched successfully', result);
});

export const getSellerReviews = asyncHandler(async (req: Request, res: Response) => {
  const items = await reviewsService.getReviewsForSeller(String(req.params.sellerId));
  return sendSuccess(res, 200, 'Seller reviews fetched successfully', items);
});

export const getListingReviews = asyncHandler(async (req: Request, res: Response) => {
  const items = await reviewsService.getReviewsForListing(String(req.params.listingId));
  return sendSuccess(res, 200, 'Listing reviews fetched successfully', items);
});

export const getTestimonials = asyncHandler(async (_req: Request, res: Response) => {
  const items = await reviewsService.getPublicTestimonials(6);
  return sendSuccess(res, 200, 'Testimonials fetched successfully', items);
});

export const adminListReviews = asyncHandler(async (req: Request, res: Response) => {
  const result = await reviewsService.adminListReviews(
    req.query.page ? Number(req.query.page) : 1,
    req.query.limit ? Number(req.query.limit) : 20,
  );
  return sendSuccess(res, 200, 'All reviews fetched successfully', result);
});

export const adminDeleteReview = asyncHandler(async (req: Request, res: Response) => {
  await reviewsService.adminDeleteReview(String(req.params.id));
  return sendSuccess(res, 200, 'Review removed successfully');
});
