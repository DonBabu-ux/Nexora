#!/usr/bin/env node
// End-to-end smoke test for the NEXORA / Kenya Konnect control plane.
//
// Usage:
//   node scripts/smoke-test.js https://your-service.onrender.com
//   SMOKE_BASE_URL=https://your-service.onrender.com npm run smoke
//
// What it verifies (real requests, no mocks):
//   1. GET  /health                       — service is up
//   2. GET  /ready                        — DB reachable (ready, not degraded)
//   3. POST /api/v1/auth/register         — real account creation (unique email)
//   4. POST /api/v1/auth/login            — real session issuance
//   5. GET  /api/v1/auth/me               — bearer token accepted, session active
//   6. POST /api/v1/auth/refresh          — refresh rotation works
//   7. GET  /api/v1/legal/documents       — legal centre documents served
//   8. POST /api/v1/legal/acceptances     — acceptance recorded (append-only)
//   9. GET  /api/v1/legal/acceptances/me  — acceptance listable
//  10. POST /api/v1/auth/logout           — session revoked
//
// NOTE: each run creates one real test account in the target database
// (throwaway <timestamp>@example.com address). Exit code 0 = all pass.

const BASE = String(process.argv[2] || process.env.SMOKE_BASE_URL || 'http://127.0.0.1:3000').replace(/\/+$/, '');
const STAMP = Date.now();
const EMAIL = `smoke-${STAMP}@example.com`;
const PASSWORD = `Smoke-${STAMP}-Pass!`;

let passed = 0;
let failed = 0;
const results = [];

function record(step, ok, detail) {
  const line = `${ok ? 'PASS' : 'FAIL'}  ${step}${detail ? ` — ${detail}` : ''}`;
  results.push(line);
  if (ok) passed++; else failed++;
  console.log(line);
}

async function req(path, { method = 'GET', token, body } = {}) {
  const headers = { 'content-type': 'application/json' };
  if (token) headers.authorization = `Bearer ${token}`;
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(20000),
  });
  const text = await res.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch { /* non-JSON */ }
  return { status: res.status, json, text };
}

async function main() {
  console.log(`Smoke testing: ${BASE}`);
  console.log(`Test account:  ${EMAIL}\n`);

  // 1. Liveness
  let healthOk = false;
  try {
    const r = await req('/health');
    healthOk = r.status === 200;
    record('GET /health', healthOk, healthOk ? `service=${r.json?.service || '?'}` : `HTTP ${r.status}`);
  } catch (e) {
    record('GET /health', false, `unreachable: ${e.message || e}`);
  }
  if (!healthOk) {
    console.log('\nService is not reachable — stopping. Check the Render dashboard:');
    console.log('  Root Directory: backend | Build: npm ci || npm install');
    console.log('  Start: npm run migrate && npm start | Health Check Path: /health');
    console.log(`\nResult: ${passed} passed, ${failed} failed`);
    process.exit(1);
  }

  // 2. Readiness (DB)
  let ready;
  try { ready = await req('/ready'); } catch (e) { ready = { status: 0, json: null, text: String(e) }; }
  const dbOk = ready.status === 200 && ready.json?.checks?.db?.ok === true;
  record('GET /ready (DB reachable)', dbOk, dbOk ? 'db ok' : `HTTP ${ready.status} ${JSON.stringify(ready.json?.checks || ready.json || {}).slice(0, 160)}`);

  // 3. Register
  let reg;
  try {
    reg = await req('/api/v1/auth/register', { method: 'POST', body: { email: EMAIL, password: PASSWORD, displayName: 'Smoke Test' } });
  } catch (e) { reg = { status: 0, json: null, text: String(e) }; }
  const regOk = reg.status === 201 && !!reg.json?.user?.id;
  record('POST /api/v1/auth/register', regOk, regOk ? `userId=${reg.json.user.id}` : `HTTP ${reg.status} ${(reg.text || '').slice(0, 160)}`);

  // 4. Login
  let login;
  try {
    login = await req('/api/v1/auth/login', { method: 'POST', body: { email: EMAIL, password: PASSWORD } });
  } catch (e) { login = { status: 0, json: null, text: String(e) }; }
  const at = login.json?.accessToken;
  const rt = login.json?.refreshToken;
  const loginOk = login.status === 200 && !!at && !!rt;
  record('POST /api/v1/auth/login', loginOk, loginOk ? 'accessToken+refreshToken issued' : `HTTP ${login.status} ${(login.text || '').slice(0, 160)}`);

  if (loginOk) {
    // 5. Me
    let me;
    try { me = await req('/api/v1/auth/me', { token: at }); } catch (e) { me = { status: 0, json: null, text: String(e) }; }
    record('GET /api/v1/auth/me', me.status === 200 && me.json?.user?.email === EMAIL,
      me.status === 200 ? `email=${me.json?.user?.email}` : `HTTP ${me.status}`);

    // 6. Refresh rotation
    let ref;
    try { ref = await req('/api/v1/auth/refresh', { method: 'POST', body: { refreshToken: rt } }); } catch (e) { ref = { status: 0, json: null, text: String(e) }; }
    record('POST /api/v1/auth/refresh', ref.status === 200 && !!ref.json?.accessToken,
      ref.status === 200 ? 'rotated' : `HTTP ${ref.status}`);

    // 7. Legal documents
    let docs;
    try { docs = await req('/api/v1/legal/documents'); } catch (e) { docs = { status: 0, json: null, text: String(e) }; }
    record('GET /api/v1/legal/documents', docs.status === 200 && Array.isArray(docs.json?.documents) && docs.json.documents.length > 0,
      docs.status === 200 ? `${docs.json.documents.length} documents` : `HTTP ${docs.status}`);

    // 8. Record acceptance (real DB write)
    let acc;
    try {
      acc = await req('/api/v1/legal/acceptances', {
        method: 'POST', token: at,
        body: { documentKey: 'terms', documentVersion: 'v1.0', action: 'accepted', appVersion: 'smoke-test', locale: 'en-KE' },
      });
    } catch (e) { acc = { status: 0, json: null, text: String(e) }; }
    record('POST /api/v1/legal/acceptances', acc.status === 201 && !!acc.json?.acceptance?.id,
      acc.status === 201 ? `acceptanceId=${acc.json.acceptance.id}` : `HTTP ${acc.status} ${(acc.text || '').slice(0, 160)}`);

    // 9. List acceptances
    let mine;
    try { mine = await req('/api/v1/legal/acceptances/me', { token: at }); } catch (e) { mine = { status: 0, json: null, text: String(e) }; }
    record('GET /api/v1/legal/acceptances/me', mine.status === 200 && Array.isArray(mine.json?.acceptances) && mine.json.acceptances.length >= 1,
      mine.status === 200 ? `${mine.json.acceptances.length} record(s)` : `HTTP ${mine.status}`);

    // 10. Logout
    let out;
    try { out = await req('/api/v1/auth/logout', { method: 'POST', body: { refreshToken: rt } }); } catch (e) { out = { status: 0, json: null, text: String(e) }; }
    record('POST /api/v1/auth/logout', out.status === 200, out.status === 200 ? 'session revoked' : `HTTP ${out.status}`);
  } else {
    record('auth-dependent steps', false, 'skipped — login failed');
  }

  console.log(`\nResult: ${passed} passed, ${failed} failed${failed ? '  <-- ACTION NEEDED' : '  (all good)'}`);
  process.exit(failed ? 1 : 0);
}

main().catch((e) => {
  console.error('smoke-test crashed:', e);
  process.exit(1);
});
