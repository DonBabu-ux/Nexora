/* NEXORA frontend helpers (no framework). */
const API = {
  async request(path, { method = 'GET', body, auth = false } = {}) {
    const headers = { 'Accept': 'application/json' };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (auth) {
      const token = localStorage.getItem('nexora_access');
      if (token) headers['Authorization'] = `Bearer ${token}`;
    }
    const res = await fetch(path, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined });
    const text = await res.text();
    let data; try { data = text ? JSON.parse(text) : null; } catch { data = { raw: text }; }
    if (!res.ok) {
      const msg = data?.error?.message || data?.message || `Request failed (${res.status})`;
      const err = new Error(msg); err.status = res.status; err.data = data; throw err;
    }
    return data;
  },
  get: (p, o) => API.request(p, { ...o, method: 'GET' }),
  post: (p, b, o) => API.request(p, { ...o, method: 'POST', body: b }),
  patch: (p, b, o) => API.request(p, { ...o, method: 'PATCH', body: b }),
};

const Auth = {
  get access() { return localStorage.getItem('nexora_access'); },
  get refresh() { return localStorage.getItem('nexora_refresh'); },
  get user() { try { return JSON.parse(localStorage.getItem('nexora_user') || 'null'); } catch { return null; } },
  setSession({ accessToken, refreshToken, user }) {
    if (accessToken) localStorage.setItem('nexora_access', accessToken);
    if (refreshToken) localStorage.setItem('nexora_refresh', refreshToken);
    if (user) localStorage.setItem('nexora_user', JSON.stringify(user));
  },
  clear() { ['nexora_access','nexora_refresh','nexora_user'].forEach(k => localStorage.removeItem(k)); },
  requireAuth() { if (!Auth.access) { location.href = '/login.html?next=' + encodeURIComponent(location.pathname + location.search); return false; } return true; },
  async logout() {
    try { if (Auth.refresh) await API.post('/api/v1/auth/logout', { refreshToken: Auth.refresh }); } catch {}
    Auth.clear(); location.href = '/login.html';
  }
};

function qs(sel) { return document.querySelector(sel); }
function qsa(sel) { return Array.from(document.querySelectorAll(sel)); }
function esc(s) { return String(s ?? '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;'); }
function fmtDate(v) { if (!v) return '—'; const d = new Date(v); return isNaN(d) ? String(v) : d.toLocaleString(); }
function fmtMoney(minor, currency) { const n = Number(minor || 0); const c = currency || 'KES'; return c + ' ' + (n/100).toLocaleString(undefined,{minimumFractionDigits:0, maximumFractionDigits:2}); }
function showMsg(el, text, ok=false) { if (!el) return; el.className = 'msg ' + (ok ? 'msg-ok' : 'msg-error'); el.textContent = text; el.style.display = 'block'; }
function hideMsg(el) { if (el) el.style.display = 'none'; }

async function loadPlansInto(selectEl) {
  if (!selectEl) return;
  try {
    const data = await API.get('/api/v1/plans');
    const plans = (data.plans || []).filter(p => p.active);
    selectEl.innerHTML = plans.map(p => `<option value="${esc(p.code)}">${esc(p.name)} — ${esc(fmtMoney(p.priceMinor, p.currency))}/mo</option>`).join('');
  } catch (e) {
    selectEl.innerHTML = `<option value="ESSENTIAL">Essential (free)</option>`;
  }
}

window.NEXORA = { API, Auth, qs, qsa, esc, fmtDate, fmtMoney, showMsg, hideMsg, loadPlansInto };
