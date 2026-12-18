import { createRemoteJWKSet, jwtVerify, SignJWT } from 'jose';

const jwksByUrl = new Map();
const ADMIN_ISSUER = 'goldledger-admin';
const ADMIN_AUDIENCE = 'goldledger-api';

const adminSessionKey = (config) => {
  if (!config.adminSessionSecret) {
    throw new Error('Admin session authentication is not configured.');
  }
  return new TextEncoder().encode(config.adminSessionSecret);
};

export const createAdminSessionToken = async (identity, config) =>
  new SignJWT({
    email: identity.email,
    name: identity.name,
    emailVerified: true,
    authProvider: 'env-admin',
  })
    .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
    .setIssuer(ADMIN_ISSUER)
    .setAudience(ADMIN_AUDIENCE)
    .setSubject(identity.sub)
    .setIssuedAt()
    .setExpirationTime('8h')
    .sign(adminSessionKey(config));

export const verifyAdminSessionToken = async (token, config) => {
  const { payload } = await jwtVerify(token, adminSessionKey(config), {
    issuer: ADMIN_ISSUER,
    audience: ADMIN_AUDIENCE,
  });
  if (payload.authProvider !== 'env-admin') {
    throw new Error('Invalid admin session token.');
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
