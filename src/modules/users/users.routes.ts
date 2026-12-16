import { Router } from 'express';
import { requireRole, verifyAuth } from '../../middlewares/auth.middleware.js';
import { validateBody } from '../../middlewares/validate.middleware.js';
import * as usersController from './users.controller.js';
import {
  toggleBanSchema,
  updateProfileSchema,
  updateSellerStatusSchema,
} from './users.validation.js';

const userRouter = Router();
userRouter.use(verifyAuth);
userRouter.patch('/profile', validateBody(updateProfileSchema), usersController.updateProfile);
userRouter.get('/wishlist', usersController.getWishlist);
userRouter.post('/wishlist/:listingId', usersController.toggleWishlist);

const adminUserRouter = Router();
adminUserRouter.use(verifyAuth, requireRole('admin'));
adminUserRouter.get('/users', usersController.adminListUsers);
adminUserRouter.get('/users/:id', usersController.adminGetUserDetails);
adminUserRouter.patch('/users/:id/ban', validateBody(toggleBanSchema), usersController.adminBanUser);
adminUserRouter.patch('/users/:id/promote', usersController.adminPromoteUser);
adminUserRouter.get('/sellers', usersController.adminListSellers);
adminUserRouter.patch(
  '/sellers/:id/status',
  validateBody(updateSellerStatusSchema),
  usersController.adminUpdateSellerStatus,
);

export const usersRoutes = userRouter;
export const adminUsersRoutes = adminUserRouter;
