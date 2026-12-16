import { Request, Response } from 'express';
import { asyncHandler } from '../../middlewares/asyncHandler.js';
import { sendSuccess } from '../../utils/apiResponse.js';
import * as usersService from './users.service.js';

export const updateProfile = asyncHandler(async (req: Request, res: Response) => {
  const updated = await usersService.updateMyProfile(req.user!.id, req.user!.role, req.body);
  return sendSuccess(res, 200, 'Profile updated successfully', updated);
});

export const getWishlist = asyncHandler(async (req: Request, res: Response) => {
  const items = await usersService.getMyWishlist(req.user!.id);
  return sendSuccess(res, 200, 'Wishlist fetched successfully', items);
});

export const toggleWishlist = asyncHandler(async (req: Request, res: Response) => {
  const result = await usersService.toggleWishlistItem(req.user!.id, String(req.params.listingId));
  return sendSuccess(
    res,
    200,
    result.added ? 'Added to wishlist' : 'Removed from wishlist',
    result,
  );
});

export const adminListUsers = asyncHandler(async (req: Request, res: Response) => {
  const result = await usersService.adminListUsers({
    search: req.query.search ? String(req.query.search) : undefined,
    role: req.query.role ? String(req.query.role) : undefined,
    page: req.query.page ? Number(req.query.page) : undefined,
    limit: req.query.limit ? Number(req.query.limit) : undefined,
  });
  return sendSuccess(res, 200, 'Users fetched successfully', result);
});

export const adminGetUserDetails = asyncHandler(async (req: Request, res: Response) => {
  const details = await usersService.adminGetUserDetails(String(req.params.id));
  return sendSuccess(res, 200, 'User details fetched successfully', details);
});

export const adminBanUser = asyncHandler(async (req: Request, res: Response) => {
  const updated = await usersService.adminSetUserBan(
    req.user!.id,
    String(req.params.id),
    req.body.isBanned,
  );
  return sendSuccess(
    res,
    200,
    req.body.isBanned ? 'User banned successfully' : 'User unbanned successfully',
    updated,
  );
});

export const adminPromoteUser = asyncHandler(async (req: Request, res: Response) => {
  const updated = await usersService.adminPromoteToSeller(String(req.params.id));
  return sendSuccess(res, 200, 'User promoted to verified seller', updated);
});

export const adminListSellers = asyncHandler(async (req: Request, res: Response) => {
  const result = await usersService.adminListSellers({
    sellerStatus: req.query.sellerStatus ? String(req.query.sellerStatus) : undefined,
    search: req.query.search ? String(req.query.search) : undefined,
    page: req.query.page ? Number(req.query.page) : undefined,
    limit: req.query.limit ? Number(req.query.limit) : undefined,
  });
  return sendSuccess(res, 200, 'Sellers fetched successfully', result);
});

export const adminUpdateSellerStatus = asyncHandler(async (req: Request, res: Response) => {
  const updated = await usersService.adminUpdateSellerStatus(String(req.params.id), req.body);
  return sendSuccess(res, 200, 'Seller status updated successfully', updated);
});
