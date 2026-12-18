import express, { Application, NextFunction, Request, RequestHandler, Response } from 'express';
import cors from 'cors';
import * as helmetModule from 'helmet';
import type { HelmetOptions } from 'helmet';
import morgan from 'morgan';
import { toNodeHandler } from 'better-auth/node';
import { auth } from './config/auth.js';
import { connectToDatabase, getCollections } from './config/db.js';
import { env } from './config/env.js';
import { asyncHandler } from './middlewares/asyncHandler.js';
import { verifyAuth } from './middlewares/auth.middleware.js';
import { aiRoutes } from './modules/ai/ai.routes.js';
import { analyticsRoutes } from './modules/analytics/analytics.routes.js';
import { categoriesRoutes } from './modules/categories/categories.routes.js';
import { adminListingsRoutes, listingsRoutes } from './modules/listings/listings.routes.js';
import { notificationsRoutes } from './modules/notifications/notifications.routes.js';
import { adminOrdersRoutes, ordersRoutes } from './modules/orders/orders.routes.js';
import { adminTransactionsRoutes, paymentsRoutes } from './modules/payments/payments.routes.js';
import { adminReviewsRoutes, reviewsRoutes } from './modules/reviews/reviews.routes.js';
import { sellerApplicationsRoutes } from './modules/sellerApplications/sellerApplications.routes.js';
import { adminUsersRoutes, usersRoutes } from './modules/users/users.routes.js';
import { sendError, sendSuccess } from './utils/apiResponse.js';
import { AppError } from './utils/appError.js';
import { buildUserIdFilter } from './utils/objectId.js';

const app: Application = express();
app.set('trust proxy', 1);

const allowedOrigins = env.clientUrl
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);

type HelmetCallable = (options?: Readonly<HelmetOptions>) => RequestHandler;
const helmetMiddleware: HelmetCallable =
  typeof (helmetModule as unknown) === 'function'
    ? (helmetModule as unknown as HelmetCallable)
    : (helmetModule.default as unknown as HelmetCallable);

app.use(
  helmetMiddleware({
    crossOriginResourcePolicy: { policy: 'cross-origin' },
  }),
);

app.use(
  cors({
    origin: allowedOrigins,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    credentials: true,
    exposedHeaders: ['set-auth-jwt'],
  }),
);

if (env.nodeEnv !== 'test') {
  app.use(morgan('dev'));
}

// Root & health check endpoints so deployment probes and landing requests return 200 OK
app.get('/', (_req: Request, res: Response) => {
  res.status(200).json({
    success: true,
    message: 'Bechedaw.com API server is running',
    health: '/api/health',
    environment: env.nodeEnv,
  });
});

// Health check works even before database middleware so deployment probes succeed
app.get('/api/health', (_req: Request, res: Response) => {
  res.status(200).json({
    success: true,
    message: 'Bechedaw.com API server is running',
    environment: env.nodeEnv,
    timestamp: new Date().toISOString(),
  });
});

// Ensure MongoDB connection is established before handling API or auth requests (serverless-safe).
app.use('/api', async (_req: Request, res: Response, next: NextFunction) => {
  try {
    await connectToDatabase();
    return next();
  } catch (error) {
    console.error('[Database Connection Error]:', (error as Error).message);
    return sendError(res, 503, 'Database connection unavailable. Please try again shortly.');
  }
});

// Mount BetterAuth handler BEFORE express.json() so request body streams are preserved.
app.all('/api/auth/*', toNodeHandler(auth));

app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ extended: true }));

app.get(
  '/api/me',
  verifyAuth,
  asyncHandler(async (req: Request, res: Response) => {
    const { users } = getCollections();
    const userDoc = await users.findOne(buildUserIdFilter(req.user!.id), {
      projection: { password: 0 },
    });

    if (!userDoc) {
      return sendError(res, 404, 'User profile not found.');
    }

    return sendSuccess(res, 200, 'Authenticated profile fetched', {
      id: userDoc.id || String(userDoc._id),
      name: userDoc.name,
      email: userDoc.email,
      profileImage: userDoc.profileImage || '',
      phone: userDoc.phone || '',
      address: userDoc.address || '',
      role: userDoc.role,
      sellerStatus: userDoc.sellerStatus ?? null,
      businessName: userDoc.businessName || '',
      businessDescription: userDoc.businessDescription || '',
      isBanned: Boolean(userDoc.isBanned),
      wishlist: Array.isArray(userDoc.wishlist) ? userDoc.wishlist : [],
      createdAt: userDoc.createdAt,
      updatedAt: userDoc.updatedAt,
    });
  }),
);

// Marketplace Feature Modules
app.use('/api/categories', categoriesRoutes);
app.use('/api/listings', listingsRoutes);
app.use('/api/users', usersRoutes);
app.use('/api/seller-applications', sellerApplicationsRoutes);
app.use('/api/notifications', notificationsRoutes);
app.use('/api/orders', ordersRoutes);
app.use('/api/payments', paymentsRoutes);
app.use('/api/reviews', reviewsRoutes);
app.use('/api/analytics', analyticsRoutes);
app.use('/api/ai', aiRoutes);

// Admin Moderation Modules
app.use('/api/admin/listings', adminListingsRoutes);
app.use('/api/admin/orders', adminOrdersRoutes);
app.use('/api/admin/transactions', adminTransactionsRoutes);
app.use('/api/admin/reviews', adminReviewsRoutes);
app.use('/api/admin', adminUsersRoutes);

app.use((req: Request, res: Response) => {
  return sendError(res, 404, `Route not found: ${req.method} ${req.originalUrl}`);
});

app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
  if (err instanceof AppError) {
    return sendError(res, err.statusCode, err.message);
  }

  console.error('[Server Error]:', err);
  return sendError(
    res,
    500,
    env.nodeEnv === 'production' ? 'Internal server error' : err.message,
  );
});

export default app;
