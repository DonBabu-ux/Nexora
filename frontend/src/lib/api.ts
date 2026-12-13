import {storage} from './storage';
import {CONFIG} from './config';

const BASE_URL = CONFIG.API_BASE_URL;
const REQUEST_TIMEOUT_MS = 20000;

type ReqOpts = {method?: string; body?: unknown; auth?: boolean};

export class ApiError extends Error {
  status?: number;
  code?: string;
  data?: unknown;
  retryable: boolean;

  constructor(message: string, options: {status?: number; code?: string; data?: unknown; retryable?: boolean} = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = options.status;
    this.code = options.code;
    this.data = options.data;
    this.retryable = options.retryable ?? (options.status === undefined || options.status >= 500 || options.status === 429);
  }
}

export function getApiErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof Error && error.message.trim()) return error.message;
  return fallback;
}

export function isRetryableApiError(error: unknown): boolean {
  return error instanceof ApiError ? error.retryable : true;
}

function errorMessageForStatus(status: number, rawBody: string, data: any): {message: string; code?: string} {
  const serverMessage = data?.error?.message || data?.message;
  const serverCode = data?.error?.code || data?.code;

  if (status === 429) {
    return {message: 'Too many attempts. Please wait a moment and try again.', code: serverCode};
  }
  if (status >= 500) {
    // Some deployments return an infrastructure HTML page (for example a
    // suspended/unavailable host) instead of the API's JSON error shape. Do
    // not surface that markup or a bare “Request failed (503)” to the user.
    const looksLikeHtml = /^\s*</.test(rawBody) || /service suspended/i.test(rawBody);
    return {
      message: looksLikeHtml
        ? 'Kenya Konnect is temporarily unavailable. Please try again shortly.'
        : serverMessage || 'Kenya Konnect is temporarily unavailable. Please try again shortly.',
      code: serverCode || 'SERVICE_UNAVAILABLE',
    };
  }
  if (typeof serverMessage === 'string' && serverMessage.trim()) {
    return {message: serverMessage, code: serverCode};
  }
  if (/^\s*</.test(rawBody)) {
    return {message: `Request failed (${status}). Please try again.`, code: serverCode};
  }
  return {message: `Request failed (${status})`, code: serverCode};
}

async function request<T = any>(path: string, {method = 'GET', body, auth = false}: ReqOpts = {}): Promise<T> {
  const headers: Record<string, string> = {Accept: 'application/json'};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (auth) {
    const token = await storage.getAccess();
    if (token) headers.Authorization = `Bearer ${token}`;
  }

  const hasAbortController = typeof AbortController !== 'undefined';
  const controller = hasAbortController ? new AbortController() : null;
  const timeout = controller ? setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS) : null;
  let res: Response;
  try {
    res = await fetch(`${BASE_URL}${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: controller?.signal,
    });
  } catch (error: any) {
    if (timeout) clearTimeout(timeout);
    if (error?.name === 'AbortError') {
      throw new ApiError('The request timed out. Check your connection and try again.', {
        code: 'REQUEST_TIMEOUT',
        retryable: true,
      });
    }
    throw new ApiError('Could not reach Kenya Konnect. Check your connection and try again.', {
      code: 'NETWORK_ERROR',
      retryable: true,
    });
  }
  if (timeout) clearTimeout(timeout);

  const text = await res.text();
  let parsed: any = null;
  if (text.trim()) {
    try {
      const trimmed = text.trim();
      if (trimmed.startsWith('{') || trimmed.startsWith('[')) parsed = JSON.parse(trimmed);
    } catch {
      parsed = null;
    }
  }

  if (!res.ok) {
    const {message, code} = errorMessageForStatus(res.status, text, parsed);
    throw new ApiError(message, {
      status: res.status,
      code,
      data: parsed ?? {raw: text},
      retryable: res.status >= 500 || res.status === 429,
    });
  }

  return parsed as T;
}

export const api = {
  get: <T = any>(p: string, o: Omit<ReqOpts, 'method' | 'body'> = {}) => request<T>(p, {...o, method: 'GET'}),
  post: <T = any>(p: string, b?: unknown, o: Omit<ReqOpts, 'method' | 'body'> = {}) => request<T>(p, {...o, method: 'POST', body: b}),
  patch: <T = any>(p: string, b?: unknown, o: Omit<ReqOpts, 'method' | 'body'> = {}) => request<T>(p, {...o, method: 'PATCH', body: b}),
  delete: <T = any>(p: string, o: Omit<ReqOpts, 'method' | 'body'> = {}) => request<T>(p, {...o, method: 'DELETE'}),
  baseUrl: BASE_URL,
};
