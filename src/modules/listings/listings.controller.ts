import { Request, Response } from 'express';
import { asyncHandler } from '../../middlewares/asyncHandler.js';
import { sendSuccess } from '../../utils/apiResponse.js';
import * as listingsService from './listings.service.js';

export const getPublicListings = asyncHandler(async (req: Request, res: Response) => {
  const result = await listingsService.queryListings(
    {
      search: req.query.search ? String(req.query.search) : undefined,
      category: req.query.category ? String(req.query.category) : undefined,
      minPrice: req.query.minPrice !== undefined ? Number(req.query.minPrice) : undefined,
      maxPrice: req.query.maxPrice !== undefined ? Number(req.query.maxPrice) : undefined,
      condition: req.query.condition ? String(req.query.condition) : undefined,
      location: req.query.location ? String(req.query.location) : undefined,
      featured: req.query.featured ? String(req.query.featured) : undefined,
      sort: req.query.sort ? String(req.query.sort) : undefined,
      page: req.query.page ? Number(req.query.page) : undefined,
      limit: req.query.limit ? Number(req.query.limit) : undefined,
    },
    true,
  );

  return sendSuccess(res, 200, 'Listings fetched successfully', result);
});

export const getListingById = asyncHandler(async (req: Request, res: Response) => {
  const listing = await listingsService.getListingDetails(String(req.params.id), req.user);
  return sendSuccess(res, 200, 'Listing details fetched successfully', listing);
});

export const getMySellerListings = asyncHandler(async (req: Request, res: Response) => {
  const result = await listingsService.queryListings(
    {
      sellerId: req.user!.id,
      status: req.query.status ? String(req.query.status) : 'all',
      search: req.query.search ? String(req.query.search) : undefined,
      sort: req.query.sort ? String(req.query.sort) : 'newest',
      page: req.query.page ? Number(req.query.page) : 1,
      limit: req.query.limit ? Number(req.query.limit) : 20,
    },
    false,
  );

  return sendSuccess(res, 200, 'Seller listings fetched successfully', result);
});

export const createListing = asyncHandler(async (req: Request, res: Response) => {
  const created = await listingsService.createListing(req.user!.id, req.body);
  return sendSuccess(
    res,
    201,
    'Listing created and submitted for admin approval',
    created,
  );
});

export const updateListing = asyncHandler(async (req: Request, res: Response) => {
  const updated = await listingsService.updateSellerListing(
    String(req.params.id),
    req.user!.id,
    req.body,
  );
  return sendSuccess(res, 200, 'Listing updated successfully', updated);
});

export const deleteListing = asyncHandler(async (req: Request, res: Response) => {
  await listingsService.deleteListing(String(req.params.id), req.user!);
  return sendSuccess(res, 200, 'Listing removed successfully');
});

export const featureListing = asyncHandler(async (req: Request, res: Response) => {
  const updated = await listingsService.setListingFeatured(
    String(req.params.id),
    req.user!,
    req.body.isFeatured,
  );
  return sendSuccess(
    res,
    200,
    req.body.isFeatured ? 'Listing promoted as featured' : 'Listing removed from featured',
    updated,
  );
});

export const adminGetAllListings = asyncHandler(async (req: Request, res: Response) => {
  const result = await listingsService.queryListings(
    {
      status: req.query.status ? String(req.query.status) : 'all',
      search: req.query.search ? String(req.query.search) : undefined,
      category: req.query.category ? String(req.query.category) : undefined,
      featured: req.query.featured ? String(req.query.featured) : undefined,
      sort: req.query.sort ? String(req.query.sort) : 'newest',
      page: req.query.page ? Number(req.query.page) : 1,
      limit: req.query.limit ? Number(req.query.limit) : 20,
    },
    false,
  );
  return sendSuccess(res, 200, 'Admin listings fetched successfully', result);
});

export const adminReviewListing = asyncHandler(async (req: Request, res: Response) => {
  const updated = await listingsService.adminReviewListing(
    String(req.params.id),
    req.body.status,
  );
  return sendSuccess(res, 200, `Listing ${req.body.status} successfully`, updated);
});
