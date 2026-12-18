import { authClient } from './auth.js';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:3000';

export const apiRequest = async (path, options = {}) => {
  const { data, error } = await authClient.getSession();
  if (error) throw error;

  const token = data?.session?.token;
  if (!token) {
    const unauthenticated = new Error('Sign in is required.');
    unauthenticated.status = 401;
    throw unauthenticated;
  }

  const response = await fetch(new URL(path, API_BASE_URL), {
    ...options,
    headers: {
      'content-type': 'application/json',
      ...options.headers,
      authorization: `Bearer ${token}`,
    },
  });
  const result = response.status === 204 ? null : await response.json();

  if (!response.ok) {
    const error = new Error(result?.error?.message || 'The request could not be completed.');
    error.status = response.status;
    error.code = result?.error?.code;
    throw error;
  }

  return result;
};

export const loadCurrentUser = async () => {
  const result = await apiRequest('/api/auth/me');
  return result.user;
};
