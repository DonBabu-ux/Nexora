import {signGatewayRequest, newGatewayNonce} from './signing.js';

const API_BASE = '/api/v1/gateway-agent/v1';

/**
 * Signed HTTP client for the control plane. The body is JSON-stringified
 * exactly once and those bytes are both sent and signed (the server verifies
 * over the raw bytes it received). GET requests sign an empty body.
 */
export class ControlPlaneClient {
  constructor({baseUrl, gatewayId, secret = '', fetchImpl = globalThis.fetch, timeoutMs = 10000, nowFn = () => Date.now(), nonceFn = newGatewayNonce}) {
    if (!baseUrl) throw new Error('ControlPlaneClient: baseUrl is required');
    if (!gatewayId) throw new Error('ControlPlaneClient: gatewayId is required');
    // Empty secret is allowed only for the unsigned enrolment exchange;
    // signed request() refuses to run without one.
    this.baseUrl = baseUrl.replace(/\/+$/, '');
    this.gatewayId = gatewayId;
    this.secret = secret;
    this.fetchImpl = fetchImpl;
    this.timeoutMs = timeoutMs;
    this.nowFn = nowFn;
    this.nonceFn = nonceFn;
    this.lastRoundTripMs = null;
  }

  setSecret(secret) { this.secret = secret; }

  /** Unsigned one-time enrolment exchange (RouteShift Phase 4). TLS required off-loopback. */
  async enrol(payload) {
    const path = `${API_BASE}/enrol`;
    const body = JSON.stringify(payload);
    const started = this.nowFn();
    const res = await this.fetchImpl(`${this.baseUrl}${path}`, {
      method: 'POST',
      headers: {'Content-Type': 'application/json', Accept: 'application/json'},
      body,
      signal: AbortSignal.timeout(this.timeoutMs),
    });
    this.lastRoundTripMs = Math.max(0, this.nowFn() - started);
    const text = await res.text();
    let data = null;
    try { data = text ? JSON.parse(text) : null; } catch { data = {raw: text}; }
    if (!res.ok) {
      const err = new Error(data?.error?.message || `Enrolment failed (${res.status})`);
      err.status = res.status;
      err.code = data?.error?.code || 'ENROLLMENT_FAILED';
      err.data = data;
      throw err;
    }
    return data;
  }

  async request(method, suffix, bodyObj) {
    if (!this.secret) throw new Error('ControlPlaneClient: secret is required for signed requests');
    const startedAt = this.nowFn();
    const path = `${API_BASE}${suffix}`;
    const body = method === 'GET' || bodyObj === undefined ? '' : JSON.stringify(bodyObj);
    const timestamp = String(Math.floor(this.nowFn() / 1000));
    const nonce = this.nonceFn();
    const signature = signGatewayRequest(this.secret, {method, path, timestamp, nonce, body});
    const res = await this.fetchImpl(`${this.baseUrl}${path}`, {
      method,
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'x-nexora-gateway-id': this.gatewayId,
        'x-nexora-timestamp': timestamp,
        'x-nexora-nonce': nonce,
        'x-nexora-signature': signature,
        'x-nexora-contract-version': '1',
      },
      body: method === 'GET' ? undefined : body,
      signal: AbortSignal.timeout(this.timeoutMs),
    });
    this.lastRoundTripMs = Math.max(0, this.nowFn() - startedAt);
    const text = await res.text();
    let data = null;
    try { data = text ? JSON.parse(text) : null; } catch { data = {raw: text}; }
    if (!res.ok) {
      const err = new Error(data?.error?.message || `Control plane request failed (${res.status})`);
      err.status = res.status;
      err.code = data?.error?.code || 'CONTROL_PLANE_ERROR';
      err.data = data;
      throw err;
    }
    return data;
  }

  register(payload) { return this.request('POST', '/register', payload); }
  heartbeat(payload) { return this.request('POST', '/heartbeat', payload); }
  pullNextOperation() { return this.request('GET', '/operations/next'); }
  ackOperation(operationId, payload) { return this.request('POST', `/operations/${encodeURIComponent(operationId)}/ack`, payload); }
  sync(payload) { return this.request('POST', '/sync', payload); }
  reportStatus(payload) { return this.request('POST', '/status', payload); }
}
