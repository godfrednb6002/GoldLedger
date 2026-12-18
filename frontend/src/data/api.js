import { authClient } from './auth.js';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:3000';

export const checkApiHealth = async () => {
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 5000);
  try {
    const response = await fetch(new URL('/api/health', API_BASE_URL), {
      signal: controller.signal,
      cache: 'no-store',
    });
    return response.ok;
  } finally {
    window.clearTimeout(timeout);
  }
};

export const apiRequest = async (path, options = {}) => {
  const sessionResult = await authClient.getSession();

  const token = sessionResult.error ? null : sessionResult.data?.session?.token;
  const response = await fetch(new URL(path, API_BASE_URL), {
    ...options,
    credentials: 'include',
    headers: {
      'content-type': 'application/json',
      ...options.headers,
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
  });
  const result = response.status === 204 ? null : await response.json();

  if (!response.ok) {
    if (sessionResult.error && response.status === 401) throw sessionResult.error;
    const error = new Error(result?.error?.message || 'The request could not be completed.');
    error.status = response.status;
    error.code = result?.error?.code;
    error.details = result;
    throw error;
  }

  return result;
};

export const loginEnvAdmin = async (email, password) => {
  const response = await fetch(new URL('/api/auth/admin/login', API_BASE_URL), {
    method: 'POST',
    credentials: 'include',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  const result = await response.json();

  if (response.status === 404 && result?.error?.code === 'NOT_ENV_ADMIN') {
    return null;
  }
  if (!response.ok) {
    throw new Error(result?.error?.message || 'Admin sign-in failed.');
  }
  return result.user;
};

export const logoutEnvAdmin = async () => {
  const response = await fetch(new URL('/api/auth/admin/logout', API_BASE_URL), {
    method: 'POST',
    credentials: 'include',
  });
  if (!response.ok) {
    const result = await response.json();
    throw new Error(result?.error?.message || 'Could not end the admin session.');
  }
};

export const loadCurrentUser = async () => {
  const result = await apiRequest('/api/auth/me');
  return result.user;
};
