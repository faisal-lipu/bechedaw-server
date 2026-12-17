import dotenv from 'dotenv';

dotenv.config();

/**
 * Validated environment configuration for the Bechedaw.com backend server.
 */
export const env = {
  port: Number(process.env.PORT) || 5000,
  nodeEnv: process.env.NODE_ENV || 'development',
  clientUrl: process.env.CLIENT_URL || 'http://localhost:3000',
  mongodbUri: process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/bechedaw',
  mongodbDbName: process.env.MONGODB_DB_NAME || 'bechedaw',
  betterAuthSecret:
    process.env.BETTER_AUTH_SECRET || 'dev-only-insecure-secret-change-in-production-32chars',
  betterAuthUrl: process.env.BETTER_AUTH_URL || 'http://localhost:5000',
  googleClientId: process.env.GOOGLE_CLIENT_ID || '',
  googleClientSecret: process.env.GOOGLE_CLIENT_SECRET || '',
  geminiApiKey: process.env.GEMINI_API_KEY || '',
  stripeSecretKey: process.env.STRIPE_SECRET_KEY || '',
  stripeWebhookSecret: process.env.STRIPE_WEBHOOK_SECRET || '',
  sslcommerzStoreId: process.env.SSLCOMMERZ_STORE_ID || '',
  sslcommerzStorePassword: process.env.SSLCOMMERZ_STORE_PASSWORD || '',
  sslcommerzIsSandbox: process.env.SSLCOMMERZ_IS_SANDBOX !== 'false',
} as const;
