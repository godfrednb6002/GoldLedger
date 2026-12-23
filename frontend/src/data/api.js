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
  let sessionResult;
  try {
    sessionResult = await authClient.getSession();
  } catch (error) {
    sessionResult = { data: null, error };
  }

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

export const verifyAdminPassword = async (email, password) => {
  const response = await fetch(new URL('/api/auth/admin/login', API_BASE_URL), {
    method: 'POST',
    credentials: 'include',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  const result = await response.json();

  if (!response.ok) {
    throw new Error(result?.error?.message || 'Admin password verification failed.');
  }
};

export const logoutAdminPasswordProof = async () => {
  const response = await fetch(new URL('/api/auth/admin/logout', API_BASE_URL), {
    method: 'POST',
    credentials: 'include',
  });
  if (!response.ok) {
    const result = await response.json();
    throw new Error(result?.error?.message || 'Could not clear the admin password verification.');
  }
};

export const loadCurrentUser = async () => {
  const result = await apiRequest('/api/auth/me');
  return result.user;
};
