let mockTokens = {access: null, refresh: null};

jest.mock('./storage', () => ({
  storage: {
    getAccess: async () => mockTokens.access,
    getRefresh: async () => mockTokens.refresh,
    getUser: async () => null,
    setSession: async ({accessToken, refreshToken}) => {
      if (accessToken) mockTokens.access = accessToken;
      if (refreshToken) mockTokens.refresh = refreshToken;
    },
    clear: async () => { mockTokens = {access: null, refresh: null}; },
  },
}));

const {api} = require('./api');

function mockFetch(status, body, asJson = true) {
  global.fetch = jest.fn(async () => ({
    ok: status >= 200 && status < 300,
    status,
    text: async () => (asJson ? JSON.stringify(body) : String(body)),
  }));
}

describe('api error mapping', () => {
  test('an HTML 503 from the hosting layer becomes a retryable unavailable error', async () => {
    mockFetch(503, '<html><head><title>Service Suspended</title></head><body>This service has been suspended.</body></html>', false);
    await expect(api.post('/api/v1/auth/login', {email: 'a@b.co', password: 'x'})).rejects.toMatchObject({
      status: 503,
      retryable: true,
    });
    await expect(api.post('/api/v1/auth/login', {email: 'a@b.co', password: 'x'})).rejects.toThrow(/temporarily unavailable/);
  });

  test('a JSON 401 keeps the server message and is not retryable', async () => {
    mockFetch(401, {error: {code: 'INVALID_CREDENTIALS', message: 'Invalid credentials'}});
    await expect(api.post('/api/v1/auth/login', {email: 'a@b.co', password: 'x'})).rejects.toMatchObject({
      status: 401,
      code: 'INVALID_CREDENTIALS',
      retryable: false,
    });
    await expect(api.post('/api/v1/auth/login', {email: 'a@b.co', password: 'x'})).rejects.toThrow('Invalid credentials');
  });

  test('a 401 on an authenticated request refreshes once and retries', async () => {
    mockTokens = {access: 'old-access', refresh: 'refresh-1'};
    const calls = [];
    global.fetch = jest.fn(async (url, init) => {
      calls.push(String(url));
      if (String(url).includes('/auth/refresh')) {
        return {ok: true, status: 200, text: async () => JSON.stringify({accessToken: 'new-access', refreshToken: 'refresh-2'})};
      }
      if (mockTokens.access === 'old-access') {
        return {ok: false, status: 401, text: async () => JSON.stringify({error: {code: 'SESSION_INVALID', message: 'Session is invalid or expired'}})};
      }
      return {ok: true, status: 200, text: async () => JSON.stringify({gateways: []})};
    });
    const res = await api.get('/api/v1/servers', {auth: true});
    expect(res.gateways.length).toBe(0);
    expect(mockTokens.access).toBe('new-access');
    expect(mockTokens.refresh).toBe('refresh-2');
    expect(calls.filter((u) => u.includes('/auth/refresh')).length).toBe(1);
  });

  test('a 401 without a refresh token surfaces the original error (no loop)', async () => {
    mockTokens = {access: null, refresh: null};
    mockFetch(401, {error: {code: 'UNAUTHORIZED', message: 'Missing bearer token'}});
    await expect(api.get('/api/v1/servers', {auth: true})).rejects.toMatchObject({status: 401});
    expect(global.fetch.mock.calls.length).toBe(1);
  });

  test('a network failure becomes a retryable connection error', async () => {
    global.fetch = jest.fn(async () => {
      throw new TypeError('Network request failed');
    });
    await expect(api.get('/api/v1/plans')).rejects.toMatchObject({code: 'NETWORK_ERROR', retryable: true});
  });
});
