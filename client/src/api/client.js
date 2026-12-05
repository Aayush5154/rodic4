import { apiUrl } from './base';

const TOKEN_KEY = 'rodic.token';

export class ApiError extends Error {
  constructor(message, { status, code, details } = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function getToken() {
  return localStorage.getItem(TOKEN_KEY) || '';
}

export function setToken(token) {
  if (token) {
    localStorage.setItem(TOKEN_KEY, token);
  } else {
    localStorage.removeItem(TOKEN_KEY);
  }
}

async function request(path, { method = 'GET', body, signal, timeout = 0 } = {}) {
  const headers = { Accept: 'application/json' };
  const token = getToken();

  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';

  // Only create a timeout signal when the caller asks for one. Passing
  // AbortSignal.timeout(0) would abort every request on the next tick.
  const abortSignal = signal ?? (timeout > 0 ? AbortSignal.timeout(timeout) : undefined);

  let response;
  try {
    response = await fetch(apiUrl(path), {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: abortSignal,
    });
  } catch (error) {
    if (error.name === 'AbortError') throw error;
    throw new ApiError('Cannot reach the server. Check that the backend is running.', {
      code: 'NETWORK_ERROR',
    });
  }

  if (response.status === 204) return null;

  const payload = await response.json().catch(() => null);

  if (!response.ok) {
    if (response.status === 401) {
      setToken('');
      window.dispatchEvent(new Event('rodic:auth-expired'));
    }

    const message = payload?.error?.message || `Request failed with status ${response.status}.`;
    // A 404 without our API error shape means the request never reached the
    // backend (e.g. VITE_API_BASE_URL unset on Vercel). Point that out instead
    // of the confusing "page could not be found".
    const isBackendMiss = response.status === 404 && !payload?.error?.code;

    throw new ApiError(
      isBackendMiss
        ? `${message} The app called ${apiUrl(path)}. Set VITE_API_BASE_URL to the backend URL and redeploy.`
        : message,
      {
        status: response.status,
        code: payload?.error?.code,
        details: payload?.error?.details,
      },
    );
  }

  return payload;
}

export const api = {
  get: (path, options) => request(path, options),
  post: (path, body, options) => request(path, { ...options, method: 'POST', body }),
  patch: (path, body, options) => request(path, { ...options, method: 'PATCH', body }),
  put: (path, body, options) => request(path, { ...options, method: 'PUT', body }),
};
