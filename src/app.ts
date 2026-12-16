import express, { Application, NextFunction, Request, Response } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import { toNodeHandler } from 'better-auth/node';
import { auth } from './config/auth.js';
import { connectToDatabase, getCollections } from './config/db.js';
import { env } from './config/env.js';
import { verifyAuth } from './middlewares/auth.middleware.js';
import { asyncHandler } from './middlewares/asyncHandler.js';
import { sendError, sendSuccess } from './utils/apiResponse.js';
import { buildUserIdFilter } from './utils/objectId.js';

const app: Application = express();

const allowedOrigins = env.clientUrl
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);

app.use(
  helmet({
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

app.get('/api/health', (_req: Request, res: Response) => {
  res.status(200).json({
    success: true,
    message: 'Bechedaw.com API server is running',
    environment: env.nodeEnv,
    timestamp: new Date().toISOString(),
  });
});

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

app.use((req: Request, res: Response) => {
  res.status(404).json({
    success: false,
    message: `Route not found: ${req.method} ${req.originalUrl}`,
  });
});

app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
  console.error('[Server Error]:', err);
  res.status(500).json({
    success: false,
    message: env.nodeEnv === 'production' ? 'Internal server error' : err.message,
  });
});

export default app;
