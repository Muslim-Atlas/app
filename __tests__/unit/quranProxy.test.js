import { createQuranProxy } from '../../serverless/quran-proxy/src/index';

const tokenPayload = (token = 'test-access-token') => new Response(JSON.stringify({ access_token: token, expires_in: 3600 }), {
  status: 200,
  headers: { 'Content-Type': 'application/json' },
});

const createEnv = (overrides = {}) => ({
  QF_CLIENT_ID: 'test-client-id',
  QF_CLIENT_SECRET: 'test-client-secret',
  QF_CONTENT_SCOPES: 'content.quran.read',
  QURAN_RATE_LIMIT: { limit: jest.fn(async () => ({ success: true })) },
  ...overrides,
});

describe('Quran Foundation proxy (MA-38)', () => {
  it('authenticates server-to-server and serves only an allowlisted content route', async () => {
    const fetchImpl = jest.fn()
      .mockResolvedValueOnce(tokenPayload())
      .mockResolvedValueOnce(new Response('{"chapters":[]}', { status: 200 }));
    const proxy = createQuranProxy({ fetchImpl });

    const result = await proxy.fetch(new Request('https://proxy.example/api/quran/chapters'), createEnv());

    expect(result.status).toBe(200);
    expect(result.headers.get('X-Quran-Attribution')).toBe('Quran data provided by Quran Foundation');
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(fetchImpl.mock.calls[0][0]).toBe('https://oauth2.quran.foundation/oauth2/token');
    expect(fetchImpl.mock.calls[0][1].headers.Authorization).toContain('Basic ');
    expect(fetchImpl.mock.calls[1][0].toString()).toBe('https://apis.quran.foundation/content/api/v4/chapters');
    expect(fetchImpl.mock.calls[1][1].headers['x-client-id']).toBe('test-client-id');
    expect(fetchImpl.mock.calls[1][1].headers['x-auth-token']).toBe('test-access-token');
    expect(await result.text()).toBe('{"chapters":[]}');
  });

  it('fails closed when credentials, scope or rate limiting are missing', async () => {
    const fetchImpl = jest.fn();
    const proxy = createQuranProxy({ fetchImpl });
    const missingRateLimit = await proxy.fetch(new Request('https://proxy.example/api/quran/chapters'), createEnv({ QURAN_RATE_LIMIT: null }));
    expect(missingRateLimit.status).toBe(503);
    expect(fetchImpl).not.toHaveBeenCalled();

    const noCredentials = await proxy.fetch(new Request('https://proxy.example/api/quran/chapters'), createEnv({ QF_CLIENT_SECRET: '' }));
    expect(noCredentials.status).toBe(503);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('rejects unknown routes, unapproved query keys and browser origins before upstream access', async () => {
    const fetchImpl = jest.fn();
    const proxy = createQuranProxy({ fetchImpl });
    const env = createEnv({ ALLOWED_ORIGIN: 'https://muslim-atlas.example' });
    const route = await proxy.fetch(new Request('https://proxy.example/api/quran/admin'), env);
    const query = await proxy.fetch(new Request('https://proxy.example/api/quran/chapters?url=https://evil.example'), env);
    const origin = await proxy.fetch(new Request('https://proxy.example/api/quran/chapters', {
      headers: { Origin: 'https://evil.example' },
    }), env);

    expect(route.status).toBe(404);
    expect(query.status).toBe(400);
    expect(origin.status).toBe(403);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('uses edge cache and applies the IP rate-limit binding', async () => {
    const values = new Map();
    const cache = {
      match: jest.fn(async (request) => values.get(request.url) || null),
      put: jest.fn(async (request, response) => values.set(request.url, response)),
    };
    const fetchImpl = jest.fn()
      .mockResolvedValueOnce(tokenPayload())
      .mockResolvedValueOnce(new Response('{"chapters":[]}', { status: 200 }));
    const env = createEnv();
    const proxy = createQuranProxy({ fetchImpl, cache });
    const request = () => new Request('https://proxy.example/api/quran/chapters', {
      headers: { 'CF-Connecting-IP': '192.0.2.10' },
    });

    await proxy.fetch(request(), env);
    const cachedResponse = await proxy.fetch(request(), env);

    expect(cachedResponse.status).toBe(200);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(env.QURAN_RATE_LIMIT.limit).toHaveBeenCalledTimes(2);
    expect(env.QURAN_RATE_LIMIT.limit).toHaveBeenCalledWith({ key: '192.0.2.10' });
  });

  it('renews one expired/rejected token and retries an upstream 401 once', async () => {
    const fetchImpl = jest.fn()
      .mockResolvedValueOnce(tokenPayload('first-token'))
      .mockResolvedValueOnce(new Response('', { status: 401 }))
      .mockResolvedValueOnce(tokenPayload('second-token'))
      .mockResolvedValueOnce(new Response('{"verses":[]}', { status: 200 }));
    const proxy = createQuranProxy({ fetchImpl });

    const result = await proxy.fetch(new Request('https://proxy.example/api/quran/verses/by_chapter/9'), createEnv());

    expect(result.status).toBe(200);
    expect(fetchImpl).toHaveBeenCalledTimes(4);
    expect(fetchImpl.mock.calls[3][1].headers['x-auth-token']).toBe('second-token');
  });
});
