import { createRemoteJWKSet, jwtVerify } from 'jose';

const jwksByUrl = new Map();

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
