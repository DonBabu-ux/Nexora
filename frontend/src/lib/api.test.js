jest.mock('./storage', () => ({
  storage: {
    getAccess: async () => null,
    getRefresh: async () => null,
    getUser: async () => null,
    setSession: async () => {},
    clear: async () => {},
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

  test('a network failure becomes a retryable connection error', async () => {
    global.fetch = jest.fn(async () => {
      throw new TypeError('Network request failed');
    });
    await expect(api.get('/api/v1/plans')).rejects.toMatchObject({code: 'NETWORK_ERROR', retryable: true});
  });
});
