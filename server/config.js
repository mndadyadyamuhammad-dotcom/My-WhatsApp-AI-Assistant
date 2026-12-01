import path from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const env = process.env;

/**
 * Central configuration. Secrets are read from the environment only and are
 * never bundled into the client build.
 */
export const config = {
  rootDir,
  distDir: path.join(rootDir, 'dist'),
  dataDir: env.DATA_DIR ? path.resolve(env.DATA_DIR) : path.join(rootDir, 'data'),
  port: Number(env.PORT || 3000),
  host: '0.0.0.0',
  nodeEnv: env.NODE_ENV || 'development',
  version: '1.0.0',
  appSecret: env.APP_SECRET || '',
  session: {
    cookieName: 'abumusa_session',
    ttlMs: 7 * 24 * 60 * 60 * 1000,
  },
  bootstrap: {
    email: env.ADMIN_EMAIL || '',
    password: env.ADMIN_PASSWORD || '',
    name: env.ADMIN_NAME || 'Administrator',
  },
  env: {
    gemini: {
      apiKey: env.GEMINI_API_KEY || '',
      model: env.GEMINI_MODEL || 'gemini-2.5-flash',
    },
    whatsapp: {
      phoneNumberId: env.WHATSAPP_PHONE_NUMBER_ID || '',
      businessAccountId: env.WHATSAPP_BUSINESS_ACCOUNT_ID || '',
      accessToken: env.WHATSAPP_ACCESS_TOKEN || '',
      verifyToken: env.WHATSAPP_VERIFY_TOKEN || '',
      appSecret: env.WHATSAPP_APP_SECRET || '',
      apiVersion: env.WHATSAPP_API_VERSION || 'v21.0',
    },
    supabase: {
      url: env.SUPABASE_URL || '',
      databaseUrl: env.DATABASE_URL || '',
      caCert: (env.SUPABASE_DB_CA_CERT || '').replace(/\\n/g, '\n'),
    },
  },
};

export const GEMINI_MODELS = [
  'gemini-2.5-flash',
  'gemini-2.5-pro',
  'gemini-2.0-flash',
  'gemini-1.5-flash',
];
