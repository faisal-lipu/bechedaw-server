import dotenv from 'dotenv';

dotenv.config();

/**
 * Validated environment configuration for the Bechedaw.com backend server.
 */
export const env = {
  port: Number(process.env.PORT) || 5000,
  nodeEnv: process.env.NODE_ENV || 'development',
  clientUrl: process.env.CLIENT_URL || 'http://localhost:3000',
  mongodbUri: process.env.MONGODB_URI || '',
  mongodbDbName: process.env.MONGODB_DB_NAME || 'bechedaw',
  betterAuthSecret: process.env.BETTER_AUTH_SECRET || '',
  betterAuthUrl: process.env.BETTER_AUTH_URL || 'http://localhost:5000',
  geminiApiKey: process.env.GEMINI_API_KEY || '',
} as const;
