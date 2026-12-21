const API_BASE = 'https://apis.quran.foundation/content/api/v4';
const AUTH_BASE = 'https://oauth2.quran.foundation';
const TOKEN_EARLY_RENEWAL_SECONDS = 60;
const CACHE_TTL_SECONDS = 86400;
const ALLOWED_QUERY_KEYS = new Set([
  'language', 'language_name', 'fields', 'word_fields', 'translation_fields',
  'translations', 'recitation', 'per_page', 'page', 'words', 'word_translation_language',
]);

const json = (body, status, headers = {}) => new Response(JSON.stringify(body), {
  status,
  headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers },
});

const resolveUpstreamPath = (pathname) => {
  if (pathname === '/api/quran/chapters') return '/chapters';
  if (pathname === '/api/quran/translations') return '/resources/translations';
  if (pathname === '/api/quran/reciters') return '/resources/recitations';
  const match = pathname.match(/^\/api\/quran\/verses\/by_chapter\/(\d+)$/);
  const chapterNumber = Number(match?.[1]);
  return match && chapterNumber >= 1 && chapterNumber <= 114
    ? `/verses/by_chapter/${chapterNumber}`
    : null;
};

export const createQuranProxy = ({ fetchImpl = fetch, cache = null } = {}) => {
  let token = null;
  let tokenExpiresAt = 0;

  const getToken = async (env, forceRenew = false) => {
    if (!forceRenew && token && Date.now() < tokenExpiresAt - TOKEN_EARLY_RENEWAL_SECONDS * 1000) {
      return token;
    }
    if (!env.QF_CLIENT_ID || !env.QF_CLIENT_SECRET || !env.QF_CONTENT_SCOPES) {
      throw new Error('Quran Foundation credentials and content scopes are not configured.');
    }
    const credentials = btoa(`${env.QF_CLIENT_ID}:${env.QF_CLIENT_SECRET}`);
    const response = await fetchImpl(`${AUTH_BASE}/oauth2/token`, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${credentials}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({
        grant_type: 'client_credentials',
        scope: env.QF_CONTENT_SCOPES,
      }),
    });
    if (!response.ok) throw new Error(`Quran Foundation token request failed (${response.status}).`);
    const payload = await response.json();
    if (typeof payload.access_token !== 'string' || !Number.isFinite(payload.expires_in)) {
      throw new Error('Quran Foundation returned an invalid token response.');
    }
    token = payload.access_token;
    tokenExpiresAt = Date.now() + payload.expires_in * 1000;
    return token;
  };

  const fetchContent = async (env, upstreamPath, searchParams) => {
    const tokenValue = await getToken(env);
    const upstreamUrl = new URL(`${API_BASE}${upstreamPath}`);
    searchParams.forEach((value, key) => upstreamUrl.searchParams.set(key, value));
    const upstreamResponse = await fetchImpl(upstreamUrl, {
      headers: { 'x-auth-token': tokenValue, 'x-client-id': env.QF_CLIENT_ID, Accept: 'application/json' },
    });
    if (upstreamResponse.status === 401) {
      const renewedToken = await getToken(env, true);
      return fetchImpl(upstreamUrl, {
        headers: { 'x-auth-token': renewedToken, 'x-client-id': env.QF_CLIENT_ID, Accept: 'application/json' },
      });
    }
    return upstreamResponse;
  };

  return {
    async fetch(request, env) {
      const url = new URL(request.url);
      const origin = request.headers.get('Origin');
      const corsHeaders = {};
      if (origin) {
        if (!env.ALLOWED_ORIGIN || origin !== env.ALLOWED_ORIGIN) return json({ error: 'Origin not allowed.' }, 403);
        corsHeaders['Access-Control-Allow-Origin'] = env.ALLOWED_ORIGIN;
        corsHeaders.Vary = 'Origin';
      }
      if (request.method === 'OPTIONS') {
        return new Response(null, {
          status: 204,
          headers: { ...corsHeaders, 'Access-Control-Allow-Methods': 'GET, OPTIONS', 'Access-Control-Allow-Headers': 'Accept' },
        });
      }
      if (request.method !== 'GET') return json({ error: 'Method not allowed.' }, 405, corsHeaders);

      const upstreamPath = resolveUpstreamPath(url.pathname);
      if (!upstreamPath) return json({ error: 'Route not found.' }, 404, corsHeaders);
      for (const key of url.searchParams.keys()) {
        if (!ALLOWED_QUERY_KEYS.has(key)) return json({ error: 'Query parameter not allowed.' }, 400, corsHeaders);
      }
      if (!env.QURAN_RATE_LIMIT) return json({ error: 'Quran proxy rate limiting is not configured.' }, 503, corsHeaders);
      const clientKey = request.headers.get('CF-Connecting-IP') || 'unknown-client';
      const rateLimit = await env.QURAN_RATE_LIMIT.limit({ key: clientKey });
      if (!rateLimit.success) return json({ error: 'Rate limit exceeded.' }, 429, corsHeaders);

      const cacheKey = new Request(`${url.origin}${url.pathname}${url.search}`, { method: 'GET' });
      if (cache) {
        const cached = await cache.match(cacheKey);
        if (cached) return new Response(cached.body, { status: cached.status, headers: { ...Object.fromEntries(cached.headers), ...corsHeaders } });
      }

      try {
        const upstream = await fetchContent(env, upstreamPath, url.searchParams);
        if (!upstream.ok) {
          return json({ error: 'Quran Foundation request failed.' }, upstream.status === 429 ? 429 : 502, corsHeaders);
        }
        const response = new Response(await upstream.text(), {
          status: 200,
          headers: {
            'Content-Type': 'application/json; charset=utf-8',
            'Cache-Control': `public, max-age=${CACHE_TTL_SECONDS}`,
            'X-Quran-Attribution': 'Quran data provided by Quran Foundation',
            ...corsHeaders,
          },
        });
        if (cache) await cache.put(cacheKey, response.clone());
        return response;
      } catch {
        return json({ error: 'Quran proxy is not configured or temporarily unavailable.' }, 503, corsHeaders);
      }
    },
  };
};

const worker = createQuranProxy({ cache: globalThis.caches?.default || null });
export default worker;
