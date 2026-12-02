
import { request } from './apiClient';

// Sign in using email and password.
export function login(credentials) {
  return request('/api/auth/login', {
    method: 'POST',
    body: credentials,
    auth: false,
    errorMessage: 'Unable to sign in.'
  });
}

// Register a new CareerConnect account.
export function register(userData) {
  return request('/api/auth/register', {
    method: 'POST',
    body: userData,
    auth: false,
    errorMessage: 'Unable to create your account.'
  });
}
