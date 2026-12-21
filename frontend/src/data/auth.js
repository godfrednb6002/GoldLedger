import { createAuthClient } from '@neon/neon-js/auth';
import { BetterAuthReactAdapter } from '@neon/neon-js/auth/react/adapters';

const authUrl = import.meta.env.VITE_NEON_AUTH_URL;

const noopAuthClient = {
  getSession: async () => ({ data: null, error: null }),
  signOut: async () => ({ data: null, error: null }),
  signIn: {
    email: async () => ({ data: null, error: new Error('Auth is not configured.') }),
    emailOtp: async () => ({ data: null, error: new Error('Auth is not configured.') }),
    social: async () => ({ data: null, error: new Error('Auth is not configured.') }),
  },
  signUp: {
    email: async () => ({ data: null, error: new Error('Auth is not configured.') }),
  },
  emailOtp: {
    sendVerificationOtp: async () => ({ data: null, error: new Error('Auth is not configured.') }),
  },
};

if (!authUrl && !import.meta.env.DEV) {
  throw new Error('Set NEON_AUTH_BASE_URL in the root .env.local file.');
}

export const authClient = authUrl
  ? createAuthClient(authUrl, {
      adapter: BetterAuthReactAdapter({
        fetchOptions: { credentials: 'include' },
      }),
    })
  : noopAuthClient;
