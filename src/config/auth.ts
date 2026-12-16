import { betterAuth } from 'better-auth';
import { APIError, createAuthMiddleware } from 'better-auth/api';
import { jwt } from 'better-auth/plugins';
import { mongodbAdapter } from '@better-auth/mongo-adapter';
import { db, getCollections, mongoClient } from './db.js';
import { env } from './env.js';
import { buildUserIdFilter } from '../utils/objectId.js';

const usesReplicaSet =
  env.mongodbUri.startsWith('mongodb+srv://') || env.mongodbUri.includes('replicaSet=');

const trustedOrigins = env.clientUrl
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);

const hasGoogleOAuth = Boolean(env.googleClientId && env.googleClientSecret);

export const auth = betterAuth({
  database: mongodbAdapter(db, usesReplicaSet ? { client: mongoClient } : undefined),
  secret: env.betterAuthSecret,
  baseURL: env.betterAuthUrl,
  trustedOrigins,
  emailAndPassword: {
    enabled: true,
    minPasswordLength: 6,
    maxPasswordLength: 128,
  },
  ...(hasGoogleOAuth
    ? {
        socialProviders: {
          google: {
            clientId: env.googleClientId,
            clientSecret: env.googleClientSecret,
          },
        },
      }
    : {}),
  user: {
    modelName: 'users',
    fields: {
      image: 'profileImage',
    },
    additionalFields: {
      role: {
        type: ['admin', 'user', 'seller'],
        required: false,
        defaultValue: 'user',
        input: false,
      },
      sellerStatus: {
        type: ['pending', 'approved', 'rejected'],
        required: false,
        input: false,
      },
      accountType: {
        type: ['buy', 'sell'],
        required: false,
        defaultValue: 'buy',
        input: true,
        returned: false,
      },
      phone: {
        type: 'string',
        required: false,
        defaultValue: '',
      },
      address: {
        type: 'string',
        required: false,
        defaultValue: '',
      },
      businessName: {
        type: 'string',
        required: false,
        defaultValue: '',
      },
      businessDescription: {
        type: 'string',
        required: false,
        defaultValue: '',
      },
      isBanned: {
        type: 'boolean',
        required: false,
        defaultValue: false,
        input: false,
      },
    },
  },
  hooks: {
    before: createAuthMiddleware(async (ctx) => {
      if (ctx.path === '/sign-up/email') {
        const body = ctx.body as { password?: string; name?: string } | undefined;
        const password = body?.password ?? '';

        if (password.length < 6 || !/[A-Z]/.test(password) || !/[a-z]/.test(password)) {
          throw new APIError('BAD_REQUEST', {
            message:
              'Password must be at least 6 characters and include at least one uppercase and one lowercase letter.',
          });
        }
      }
    }),
  },
  databaseHooks: {
    user: {
      create: {
        before: async (user) => {
          const raw = user as Record<string, unknown>;
          const wantsToSell = raw.accountType === 'sell';

          return {
            data: {
              ...user,
              role: wantsToSell ? 'seller' : 'user',
              sellerStatus: wantsToSell ? 'pending' : null,
              isBanned: false,
              wishlist: [],
              phone: typeof raw.phone === 'string' ? raw.phone : '',
              address: typeof raw.address === 'string' ? raw.address : '',
              businessName: typeof raw.businessName === 'string' ? raw.businessName : '',
              businessDescription:
                typeof raw.businessDescription === 'string' ? raw.businessDescription : '',
            },
          };
        },
      },
    },
    session: {
      create: {
        before: async (session) => {
          const { users } = getCollections();
          const userDoc = await users.findOne(buildUserIdFilter(session.userId));

          if (userDoc?.isBanned) {
            throw new APIError('FORBIDDEN', {
              message: 'Your account has been suspended. Please contact Bechedaw.com support.',
            });
          }

          return { data: session };
        },
      },
    },
  },
  plugins: [
    jwt({
      jwt: {
        issuer: env.betterAuthUrl,
        audience: env.betterAuthUrl,
        expirationTime: '1h',
        definePayload: ({ user }) => {
          const typed = user as Record<string, unknown>;
          return {
            id: user.id,
            email: user.email,
            name: user.name,
            role: (typed.role as string) || 'user',
            sellerStatus: (typed.sellerStatus as string | null) ?? null,
            isBanned: Boolean(typed.isBanned),
          };
        },
      },
    }),
  ],
  advanced: {
    defaultCookieAttributes:
      env.nodeEnv === 'production'
        ? {
            sameSite: 'none',
            secure: true,
          }
        : undefined,
  },
});
