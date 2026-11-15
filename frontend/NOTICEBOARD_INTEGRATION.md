# Ticket 5 — Stage 3 API integration

Stage 3 provides the authenticated API integration. Stage 4 now adds the UI;
see [NOTICEBOARD_UI.md](NOTICEBOARD_UI.md) for its routes, permissions and tests.
Live end-to-end verification was subsequently completed in Stage 5A; see the
[Stage 5A verification report](../docs/noticeboard-stage5a-verification.md) for
the recorded PostgreSQL, Flyway and browser acceptance results.

## Request flow

```text
Browser code calls getNotices() or createNotice()
  -> same-origin /api/notices
  -> server verifies campuscore_token using the existing verifyToken()
  -> server forwards Authorization: Bearer <access JWT>
  -> Spring /api/v1/notices enforces roles and faculty visibility
  -> validated public DTO or safe error returns to the browser
```

The access JWT is read only on the server. Noticeboard code never reads a token
from browser storage or returns one in JSON. Only the public notice fields are
copied out of backend responses. Author identity and creation time remain owned
by Spring; request fields claiming either are rejected.

## Configuration

Use the existing server environment settings:

- `BACKEND_URL`: Spring's base URL, default `http://localhost:8080`.
- `JWT_SECRET`: the same Base64 signing key as Spring's `JWT_SECRET_KEY`.

Do not put the signing key in a `NEXT_PUBLIC_*` variable. No new environment file
or signing rule is introduced. `BACKEND_API_URL` belongs to the existing academic
rewrite and is not the Noticeboard proxy setting. `api.ts` and academic endpoints
are unchanged.

## Browser service

Import `getNotices` and `createNotice` from `@/services/noticeService` in
client-side Noticeboard code. These functions use the relative `/api/notices`
endpoint and the existing `ApiError` class (`status`, `error`, `message`, `details`).
They do not call Spring directly.

```ts
await getNotices();
await getNotices('ACADEMIC');
await createNotice({
  title: 'Campus maintenance',
  content: 'Please check the revised opening hours.',
  category: 'CAMPUS_LIFE',
  audience: 'GENERAL',
  facultyId: null,
});
```

GENERAL publication requires a System Admin. A FACULTY request instead supplies
`audience: 'FACULTY'` and a faculty UUID. Faculty Admins can publish only for their
assigned faculty. Spring remains authoritative for all permissions.

## Expiration and refresh

The proxy returns 401 when the cookie is missing or fails the existing signature,
expiry, identity, or role checks. It does not clear the refresh cookie or redirect
an API request into an HTML page.

On a 401, the browser service calls the existing same-origin POST
`/api/auth/refresh`. That existing server handler verifies the refreshed access
token and rotates both HttpOnly cookies. The service retries the notice request
once. Concurrent requests in the same loaded service module share one refresh.
A 403 is never retried. Failed refresh or a second 401 becomes an `ApiError` for
the Noticeboard UI to handle; no new login or refresh architecture is introduced.

## CSRF, caching and errors

POST requires an exact Origin match with the destination Host and request protocol and rejects
cross-site Fetch Metadata. A missing Origin also returns 403. Programmatic HTTP
clients testing POST must supply the correct Origin. Deployments behind a reverse
proxy must preserve the public Host/protocol so Next sees that same origin.
The destination Host is used because Next can normalize its internal URL to
`localhost` even when a browser connects to `127.0.0.1`. Client-supplied
`X-Forwarded-Host` is not used to authorize publication.

The route is explicitly dynamic, both browser/backend fetches use `no-store`, and
responses use the existing private response headers. Backend redirects are not
followed, and incoming Authorization headers, arbitrary cookies, and backend
response headers are not relayed.

Only the category query parameter is forwarded. Invalid or repeated categories
return 400. POST accepts JSON with the expected fields, valid enums, a title of
at most 255 characters, nonblank text, and the matching audience/faculty UUID.

Backend HTTP errors retain their status. Only known public Noticeboard messages
and validation details are relayed; other backend diagnostics are replaced with
generic errors. Invalid success DTOs become 502, and connection failures/timeouts
become 503. Browser service network failures follow the existing ApiError status-0
convention. No error includes the backend address, stack trace, or access token.

## Verification

From `frontend`, with the lockfile's dependencies installed:

```sh
node --test tests/auth.test.mjs tests/notice.test.mjs
./node_modules/.bin/tsc --noEmit --incremental false
npm run lint
npm run build
```

The Noticeboard suite executes the real TypeScript handlers, JWT verification,
service, and refresh handlers. Test credentials are cryptographically signed with
an ephemeral random key and identity; external HTTP is substituted. No test
credentials or fake accounts are used by application code. Tests compare the TS
DTO field names and enum unions with the actual Java source, exercise forwarding,
CSRF, response filtering, backend errors and expired-session refresh/retry.

These Stage 3 tests do not themselves perform a live browser -> Next -> Spring
-> PostgreSQL run. Stage 2.6 separately verified real isolated PostgreSQL, and
the Stage 4 browser suite substitutes external Spring HTTP responses. The live
check that was pending at those stages was completed in Stage 5A; consult the
[completed report](../docs/noticeboard-stage5a-verification.md). Stage 5B.1 only
hardens fixture-based browser tests and documentation; it does not rerun live
database tests or change the historical verification counts.
