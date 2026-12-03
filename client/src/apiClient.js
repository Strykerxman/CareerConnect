
// RF-01.8 - Centralized API client

import { clearSession, getToken } from './auth';

export const API_URL = (
  import.meta.env.VITE_API_URL || 'http://localhost:4000'
).replace(/\/+$/, '');

export class ApiError extends Error {
  constructor(
    message,
    {
      status = 0,
      fieldErrors = null,
      retryAfterSeconds = null
    } = {}
  ) {
    super(message);

    this.name = 'ApiError';
    this.status = status;
    this.fieldErrors = fieldErrors;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

export async function request(
  path,
  {
    method = 'GET',
    body,
    signal,
    responseType = 'json',
    auth = true,
    headers: customHeaders = {},
    errorMessage = 'Something went wrong. Please try again.'
  } = {}
) {
  const headers = { ...customHeaders };

  // Add authentication only when needed.
  if (auth) {
    const token = getToken();

    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
  }

  // FormData is used for resume uploads.
  const isFormData =
    typeof FormData !== 'undefined' &&
    body instanceof FormData;

  if (body !== undefined && !isFormData) {
    headers['Content-Type'] = 'application/json';
  }

  let response;

  try {
    response = await fetch(`${API_URL}${path}`, {
      method,
      headers,
      body:
        body === undefined
          ? undefined
          : isFormData
            ? body
            : JSON.stringify(body),
      signal
    });
  } catch (error) {
    // Preserve request cancellation.
    if (error?.name === 'AbortError') {
      throw error;
    }

    throw new ApiError(
      'Cannot reach the server. Make sure the backend is running.'
    );
  }

  // Support resume downloads and document previews.
  if (response.ok && responseType === 'response') {
    return response;
  }

  let data = null;

  if (response.status !== 204) {
    try {
      data = await response.json();
    } catch (error) {
      if (error?.name === 'AbortError') {
        throw error;
      }
    }
  }

  if (!response.ok) {
    // Clear expired or invalid authenticated sessions.
    if (auth && response.status === 401) {
      clearSession();
    }

    throw new ApiError(
      data?.error || errorMessage,
      {
        status: response.status,
        fieldErrors: data?.errors || null,
        retryAfterSeconds:
          Number.isFinite(data?.retryAfterSeconds)
            ? data.retryAfterSeconds
            : null
      }
    );
  }

  return data;
}
