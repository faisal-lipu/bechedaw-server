import { NextFunction, Request, Response } from 'express';
import { createLocalJWKSet, jwtVerify } from 'jose';
import { auth } from '../config/auth.js';
import { connectToDatabase, getCollections } from '../config/db.js';
import { env } from '../config/env.js';
import type { SellerStatus, UserRole } from '../types/domain.js';
import { sendError } from '../utils/apiResponse.js';
import { buildUserIdFilter } from '../utils/objectId.js';

let cachedJwks: ReturnType<typeof createLocalJWKSet> | null = null;

async function getLocalJwks(forceRefresh = false) {
  if (!cachedJwks || forceRefresh) {
    const jwksData = await auth.api.getJwks();
    cachedJwks = createLocalJWKSet(jwksData);
  }
  return cachedJwks;
}

async function verifyBetterAuthJwt(token: string) {
  const verifyOptions = {
    issuer: env.betterAuthUrl,
    audience: env.betterAuthUrl,
  };

  try {
    const jwks = await getLocalJwks(false);
    return await jwtVerify(token, jwks, verifyOptions);
  } catch (error) {
    // Refresh local JWKS once in case a new key pair was generated/rotated
    const errCode = (error as { code?: string })?.code;
    if (errCode === 'ERR_JWKS_NO_MATCHING_KEY') {
      const freshJwks = await getLocalJwks(true);
      return await jwtVerify(token, freshJwks, verifyOptions);
    }
    throw error;
  }
}

function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    return null;
  }
  const token = header.slice(7).trim();
  return token || null;
}

/**
 * Verifies the BetterAuth JWT Bearer token and attaches the live user record to req.user.
 */
export async function verifyAuth(req: Request, res: Response, next: NextFunction) {
  try {
    const token = extractBearerToken(req);
    if (!token) {
      return sendError(res, 401, 'Authentication required. Missing Bearer token.');
    }

    await connectToDatabase();
    const { payload } = await verifyBetterAuthJwt(token);

    const userId = String(payload.id || payload.sub || '');
    if (!userId) {
      return sendError(res, 401, 'Invalid authentication token payload.');
    }

    const { users } = getCollections();
    const dbUser = await users.findOne(buildUserIdFilter(userId));
    if (!dbUser) {
      return sendError(res, 401, 'User account not found.');
    }

    if (dbUser.isBanned) {
      return sendError(res, 403, 'Your account has been banned. Access denied.');
    }

    req.user = {
      id: dbUser.id || String(dbUser._id),
      email: dbUser.email,
      name: dbUser.name,
      role: dbUser.role as UserRole,
      sellerStatus: (dbUser.sellerStatus as SellerStatus | null) ?? null,
      isBanned: Boolean(dbUser.isBanned),
    };

    return next();
  } catch (error) {
    console.error('[verifyAuth error]:', (error as Error).message);
    return sendError(res, 401, 'Invalid or expired authentication token.');
  }
}

/**
 * Attaches req.user when a valid Bearer token is provided, without blocking unauthenticated requests.
 */
export async function optionalAuth(req: Request, _res: Response, next: NextFunction) {
  try {
    const token = extractBearerToken(req);
    if (!token) {
      return next();
    }

    await connectToDatabase();
    const { payload } = await verifyBetterAuthJwt(token);
    const userId = String(payload.id || payload.sub || '');
    if (!userId) {
      return next();
    }

    const { users } = getCollections();
    const dbUser = await users.findOne(buildUserIdFilter(userId));
    if (dbUser && !dbUser.isBanned) {
      req.user = {
        id: dbUser.id || String(dbUser._id),
        email: dbUser.email,
        name: dbUser.name,
        role: dbUser.role as UserRole,
        sellerStatus: (dbUser.sellerStatus as SellerStatus | null) ?? null,
        isBanned: false,
      };
    }
  } catch {
    // Ignore invalid optional tokens on public endpoints
  }

  return next();
}

/**
 * Restricts route access to users holding one of the specified roles.
 */
export function requireRole(...allowedRoles: UserRole[]) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (!req.user) {
      return sendError(res, 401, 'Authentication required.');
    }

    if (!allowedRoles.includes(req.user.role)) {
      return sendError(res, 403, 'You do not have permission to access this resource.');
    }

    return next();
  };
}

/**
 * Ensures the authenticated user is an approved seller before accessing seller-only endpoints.
 */
export function requireApprovedSeller(req: Request, res: Response, next: NextFunction) {
  if (!req.user) {
    return sendError(res, 401, 'Authentication required.');
  }

  if (req.user.role !== 'seller') {
    return sendError(res, 403, 'Seller account required.');
  }

  if (req.user.sellerStatus !== 'approved') {
    return sendError(
      res,
      403,
      `Seller account is currently ${req.user.sellerStatus ?? 'pending'}. Admin approval is required.`,
    );
  }

  return next();
}
