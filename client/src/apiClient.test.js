
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi
} from 'vitest';

import {
  API_URL,
  ApiError,
  request
} from './apiClient';

function createMockToken(expiresIn = 3600) {
  const header = btoa(JSON.stringify({
    alg: 'HS256',
    typ: 'JWT'
  }));

  const payload = btoa(JSON.stringify({
    sub: 1,
    role: 'job_seeker',
    exp: Math.floor(Date.now() / 1000) + expiresIn
  }));

  return `${header}.${payload}.mock-signature`;
}

function mockResponse(data, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: vi.fn().mockResolvedValue(data)
  };
}

describe('Shared API Client - RF-01.8', () => {
  let fetchMock;
  let token;

  beforeEach(() => {
    localStorage.clear();

    token = createMockToken();

    localStorage.setItem('token', token);

    localStorage.setItem('user', JSON.stringify({
      id: 1,
      role: 'job_seeker'
    }));

    fetchMock = vi.fn();

    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    localStorage.clear();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  // 1. Authenticated GET request
  it('automatically includes the authentication token', async () => {
    fetchMock.mockResolvedValue(
      mockResponse({ profile: { full_name: 'Test User' } })
    );

    const data = await request('/api/profile');

    expect(data.profile.full_name).toBe('Test User');

    expect(fetchMock).toHaveBeenCalledWith(
      `${API_URL}/api/profile`,
      expect.objectContaining({
        method: 'GET',
        headers: expect.objectContaining({
          Authorization: `Bearer ${token}`
        })
      })
    );
  });

  // 2. Public endpoint
  it('does not send authentication for public requests', async () => {
    fetchMock.mockResolvedValue(
      mockResponse({ jobs: [] })
    );

    await request('/api/jobs', {
      auth: false
    });

    const options = fetchMock.mock.calls[0][1];

    expect(options.headers).not.toHaveProperty(
      'Authorization'
    );
  });

  // 3. Missing token
  it('does not send an invalid authorization header when signed out', async () => {
    localStorage.clear();

    fetchMock.mockResolvedValue(
      mockResponse({})
    );

    await request('/api/profile');

    const options = fetchMock.mock.calls[0][1];

    expect(options.headers).not.toHaveProperty(
      'Authorization'
    );
  });

  // 4. JSON request body
  it('serializes JSON request bodies correctly', async () => {
    fetchMock.mockResolvedValue(
      mockResponse({ message: 'Profile updated.' })
    );

    const profile = {
      fullName: 'Test User',
      headline: 'Software Developer'
    };

    await request('/api/profile', {
      method: 'PUT',
      body: profile
    });

    expect(fetchMock).toHaveBeenCalledWith(
      `${API_URL}/api/profile`,
      expect.objectContaining({
        method: 'PUT',
        body: JSON.stringify(profile),
        headers: expect.objectContaining({
          'Content-Type': 'application/json'
        })
      })
    );
  });

  // 5. Resume upload
  it('supports FormData without overriding the multipart content type', async () => {
    const formData = new FormData();

    const file = new File(
      ['resume content'],
      'resume.pdf',
      { type: 'application/pdf' }
    );

    formData.append('resume', file);

    fetchMock.mockResolvedValue(
      mockResponse({ message: 'Resume uploaded.' }, 201)
    );

    await request('/api/resume', {
      method: 'POST',
      body: formData
    });

    const options = fetchMock.mock.calls[0][1];

    expect(options.body).toBe(formData);

    expect(options.headers).not.toHaveProperty(
      'Content-Type'
    );

    expect(options.headers.Authorization)
      .toBe(`Bearer ${token}`);
  });

  // 6. Raw response for downloads and previews
  it('returns the raw response when requested', async () => {
    const response = {
      ok: true,
      status: 200,
      json: vi.fn(),
      blob: vi.fn()
    };

    fetchMock.mockResolvedValue(response);

    const result = await request(
      '/api/resume/7/download',
      {
        responseType: 'response'
      }
    );

    expect(result).toBe(response);
    expect(response.json).not.toHaveBeenCalled();
  });

  // 7. Empty successful response
  it('handles HTTP 204 without attempting to parse JSON', async () => {
    const response = {
      ok: true,
      status: 204,
      json: vi.fn()
    };

    fetchMock.mockResolvedValue(response);

    const result = await request('/api/resume/7', {
      method: 'DELETE'
    });

    expect(result).toBeNull();
    expect(response.json).not.toHaveBeenCalled();
  });

  // 8. Structured API error
  it('preserves server error messages and metadata', async () => {
    fetchMock.mockResolvedValue(
      mockResponse({
        error: 'Validation failed.',
        errors: {
          email: 'Invalid email.'
        },
        retryAfterSeconds: 30
      }, 400)
    );

    await expect(
      request('/api/profile')
    ).rejects.toMatchObject({
      name: 'ApiError',
      message: 'Validation failed.',
      status: 400,
      fieldErrors: {
        email: 'Invalid email.'
      },
      retryAfterSeconds: 30
    });
  });

  // 9. Unauthorized session
  it('clears the session after an authenticated 401 response', async () => {
    fetchMock.mockResolvedValue(
      mockResponse({
        error: 'Session expired.'
      }, 401)
    );

    await expect(
      request('/api/profile')
    ).rejects.toBeInstanceOf(ApiError);

    expect(localStorage.getItem('token')).toBeNull();
    expect(localStorage.getItem('user')).toBeNull();
  });

  // 10. Public authentication error
  it('does not clear the session when a public request returns 401', async () => {
    fetchMock.mockResolvedValue(
      mockResponse({
        error: 'Invalid credentials.'
      }, 401)
    );

    await expect(
      request('/api/auth/login', {
        method: 'POST',
        auth: false
      })
    ).rejects.toMatchObject({
      status: 401,
      message: 'Invalid credentials.'
    });

    expect(localStorage.getItem('token')).toBe(token);
    expect(localStorage.getItem('user')).not.toBeNull();
  });

  // 11. Network failure
  it('converts network failures into an ApiError', async () => {
    fetchMock.mockRejectedValue(
      new TypeError('Failed to fetch')
    );

    await expect(
      request('/api/jobs')
    ).rejects.toMatchObject({
      name: 'ApiError',
      status: 0,
      message: 'Cannot reach the server. Make sure the backend is running.'
    });
  });

  // 12. Request cancellation
  it('preserves AbortError and forwards the abort signal', async () => {
    const controller = new AbortController();

    const abortError = new Error('Request aborted.');
    abortError.name = 'AbortError';

    fetchMock.mockRejectedValue(abortError);

    controller.abort();

    await expect(
      request('/api/jobs', {
        signal: controller.signal
      })
    ).rejects.toBe(abortError);

    expect(fetchMock).toHaveBeenCalledWith(
      `${API_URL}/api/jobs`,
      expect.objectContaining({
        signal: controller.signal
      })
    );
  });

  // 13. Fallback error message
  it('uses the provided fallback when the server has no error message', async () => {
    fetchMock.mockResolvedValue(
      mockResponse({}, 500)
    );

    await expect(
      request('/api/applications', {
        errorMessage: 'Unable to load applications.'
      })
    ).rejects.toMatchObject({
      status: 500,
      message: 'Unable to load applications.'
    });
  });

  // 14. Expired JWT
  it('removes an expired token and does not send it to the server', async () => {
    localStorage.setItem(
      'token',
      createMockToken(-3600)
    );

    fetchMock.mockResolvedValue(
      mockResponse({})
    );

    await request('/api/profile');

    const options = fetchMock.mock.calls[0][1];

    expect(options.headers).not.toHaveProperty(
      'Authorization'
    );

    expect(localStorage.getItem('token')).toBeNull();
    expect(localStorage.getItem('user')).toBeNull();
  });
});
