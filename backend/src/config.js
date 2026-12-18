import { randomBytes, scryptSync } from 'node:crypto';

const required = (name) => {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
};

const adminEmail = (process.env.ADMIN_EMAIL || 'admin@gmail.com').trim().toLowerCase();
const adminPassword = process.env.ADMIN_PASSWORD;
const adminSessionSecret = process.env.ADMIN_SESSION_SECRET;

if (adminPassword && !adminSessionSecret) {
  throw new Error('ADMIN_SESSION_SECRET is required when ADMIN_PASSWORD is set.');
}
if (adminSessionSecret && Buffer.byteLength(adminSessionSecret, 'utf8') < 32) {
  throw new Error('ADMIN_SESSION_SECRET must be at least 32 bytes.');
}

const adminPasswordSalt = adminPassword ? randomBytes(16) : null;
const adminPasswordHash = adminPassword
  ? scryptSync(adminPassword, adminPasswordSalt, 64)
  : null;

export const config = {
  port: Number(process.env.PORT || 3000),
  databaseUrl: required('DATABASE_URL'),
  neonAuthBaseUrl: required('NEON_AUTH_BASE_URL'),
  neonAuthJwksUrl: required('NEON_AUTH_JWKS_URL'),
  adminEmail,
  adminPasswordSalt,
  adminPasswordHash,
  adminSessionSecret,
  frontendOrigin: process.env.FRONTEND_ORIGIN || 'http://localhost:5173',
  isProduction: process.env.NODE_ENV === 'production',
};

if (!Number.isInteger(config.port) || config.port < 1 || config.port > 65535) {
  throw new Error('PORT must be a valid TCP port.');
}
