import { createRemoteJWKSet, jwtVerify, SignJWT } from 'jose';

const jwksByUrl = new Map();
const ADMIN_ISSUER = 'goldledger-admin-password';
const ADMIN_AUDIENCE = 'goldledger-api';

const adminPasswordProofKey = (config) => {
  if (!config.adminSessionSecret) {
    throw new Error('Admin password verification is not configured.');
  }
  return new TextEncoder().encode(config.adminSessionSecret);
};

export const createAdminPasswordProofToken = async (config) =>
  new SignJWT({
    email: config.adminEmail,
    purpose: 'admin-password-verified',
  })
    .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
    .setIssuer(ADMIN_ISSUER)
    .setAudience(ADMIN_AUDIENCE)
    .setSubject(config.adminEmail)
    .setIssuedAt()
    .setExpirationTime('8h')
    .sign(adminPasswordProofKey(config));

export const verifyAdminPasswordProofToken = async (token, config) => {
  const { payload } = await jwtVerify(token, adminPasswordProofKey(config), {
    issuer: ADMIN_ISSUER,
    audience: ADMIN_AUDIENCE,
  });
  if (
    payload.purpose !== 'admin-password-verified' ||
    payload.email !== config.adminEmail
  ) {
    throw new Error('Invalid admin password proof.');
  }
  return payload;
};

export const verifyManagedAuthToken = async (token, config) => {
  const jwksUrl = new URL(config.neonAuthJwksUrl);
  let jwks = jwksByUrl.get(jwksUrl.href);
  if (!jwks) {
    jwks = createRemoteJWKSet(jwksUrl);
    jwksByUrl.set(jwksUrl.href, jwks);
  }

  const issuer = new URL(config.neonAuthBaseUrl).origin;
  const { payload } = await jwtVerify(token, jwks, {
    issuer,
    audience: issuer,
  });
  return payload;
};
