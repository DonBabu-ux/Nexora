import {storage} from './storage';
import {CONFIG} from './config';

const BASE_URL = CONFIG.API_BASE_URL;

type ReqOpts = { method?: string; body?: unknown; auth?: boolean };

async function request<T = any>(path: string, {method = 'GET', body, auth = false}: ReqOpts = {}): Promise<T> {
  const headers: Record<string, string> = {Accept: 'application/json'};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (auth) {
    const token = await storage.getAccess();
    if (token) headers.Authorization = `Bearer ${token}`;
  }
  const res = await fetch(`${BASE_URL}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let data: any;
  try { data = text ? JSON.parse(text) : null; } catch { data = {raw: text}; }
  if (!res.ok) {
    const err: any = new Error(data?.error?.message || data?.message || `Request failed (${res.status})`);
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data as T;
}

export const api = {
  get: <T = any>(p: string, o: Omit<ReqOpts, 'method' | 'body'> = {}) => request<T>(p, {...o, method: 'GET'}),
  post: <T = any>(p: string, b?: unknown, o: Omit<ReqOpts, 'method' | 'body'> = {}) => request<T>(p, {...o, method: 'POST', body: b}),
  patch: <T = any>(p: string, b?: unknown, o: Omit<ReqOpts, 'method' | 'body'> = {}) => request<T>(p, {...o, method: 'PATCH', body: b}),
  baseUrl: BASE_URL,
};
