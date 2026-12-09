import {storage} from './storage';
import {CONFIG} from './config';
const BASE_URL = CONFIG.API_BASE_URL;

async function request(path, {method = 'GET', body, auth = false} = {}) {
  const headers = {Accept: 'application/json'};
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
  let data;
  try { data = text ? JSON.parse(text) : null; } catch { data = {raw: text}; }
  if (!res.ok) {
    const err = new Error(data?.error?.message || data?.message || `Request failed (${res.status})`);
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}

export const api = {
  get: (p, o) => request(p, {...o, method: 'GET'}),
  post: (p, b, o) => request(p, {...o, method: 'POST', body: b}),
  patch: (p, b, o) => request(p, {...o, method: 'PATCH', body: b}),
  baseUrl: BASE_URL,
};
