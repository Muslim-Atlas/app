# Quran Foundation proxy

This Worker keeps Quran Foundation OAuth credentials off the mobile bundle. It exposes only the chapter catalog, verses by chapter, translation resources, and recitation resources. Upstream response bodies are cached for one day. Requests are rate-limited by the Cloudflare client IP binding.

## Required configuration

Before deployment, replace the rate-limit `namespace_id` in `wrangler.toml` with an unused positive integer in the Cloudflare account. Configure these Worker secrets with `wrangler secret put`:

- `QF_CLIENT_ID`
- `QF_CLIENT_SECRET`

Configure these non-secret Worker variables in the Cloudflare dashboard or Wrangler environment:

- `QF_CONTENT_SCOPES` with the Content read scopes approved for the Quran Foundation client. New backend apps may use `content.quran.read`. Existing clients may have the broader `content` scope.
- `ALLOWED_ORIGIN` only when serving browser clients. Native app requests do not send an Origin header.

Set `EXPO_PUBLIC_QURAN_PROXY_URL` to the deployed Worker URL in the mobile build environment. This public URL is safe to bundle. Never put the client secret or access token in Expo variables, app config, source control, or mobile logs.

The Worker fails closed with `503` when credentials, scopes, or the rate-limit binding are missing. The repository does not contain deployment credentials or an existing serverless host configuration, so a live deployment is intentionally not part of this change.

## Routes

- `GET /api/quran/chapters`
- `GET /api/quran/verses/by_chapter/:chapter`
- `GET /api/quran/translations`
- `GET /api/quran/reciters`

Unknown paths and query parameters are rejected. The Worker uses the current Content API host and obtains a client-credentials token on the server, caching it until shortly before expiry and retrying one upstream `401` once.

## Sources

- [Quran Foundation Content API quickstart](https://api-docs.quran.foundation/docs/quickstart/)
- [Migration from deprecated `api.quran.com` endpoints](https://api-docs.quran.foundation/docs/quickstart/migration/)
- [Verses by chapter API reference](https://api-docs.quran.com/docs/content_apis_versioned/4.0.0/verses-by-chapter-number/)
- [Cloudflare Workers rate limit binding](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/)
