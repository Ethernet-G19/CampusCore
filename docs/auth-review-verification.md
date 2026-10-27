# Authentication review corrections

Baseline: feature/4-auth-frontend, 4cb0f2b. Java 25 is retained.

## Review items

1. Registration captures the trusted invitation, collects names/password/confirmation,
   uses BCrypt on the backend, activates the user, consumes the invitation in the
   existing transaction, and returns to email/password sign-in. Invitation role and
   organization are authoritative. No separate username exists.
2. POST /api/v1/auth/login checks activated accounts and BCrypt passwords, emits a
   generic 401 for invalid credentials, and returns the existing token fields plus
   refreshTokenExpiresAt (epoch seconds). No mock user database is used.
3. RedeemMagicLinkRequest requires a password of at least 8 characters and at most
   72 UTF-8 bytes. Existing-account promotion verifies the current password and
   preserves its hash. Active legacy accounts without a hash require a separately
   implemented recovery process; invitations cannot silently reset passwords.
   The password column already exists; no applied migration was changed.
4. Backend JWT roles are ROLE_SYSTEM_ADMIN, ROLE_FACULTY_ADMIN, ROLE_MAIN_REP,
   ROLE_SUB_REP, ROLE_STUDENT. Frontend normalizes them, requires exp/sub/role,
   decodes the shared Base64 key, and verifies HS256/384/512 signatures. Tests use
   actual Spring Boot-issued JWTs and production Next middleware. Backend security
   independently restricts faculty writes; ERROR dispatch is public only to
   preserve correct 401/403 error responses.
5. Importing jose/jwt/verify instead of the barrel prevents JWE compression code
   entering the Edge bundle. The production build has no Edge Runtime warnings.
6. Server-only refresh reads the HttpOnly refresh cookie, calls /api/v1/auth/refresh,
   verifies new access claims, and replaces both cookies using backend expirations.
   Protected navigation refreshes through /auth/refresh; return URLs are restricted
   to internal dashboards. Revoked/rotated credentials fail and clear the session.
7. Backend /api/v1/auth/logout revokes the supplied refresh credential under the
   existing user lock. Frontend clears cookies, exposes a sign-out button, and
   returns to login. If backend revocation is unavailable, local sign-out is
   reported as unconfirmed rather than claiming backend success.
8. Backend 400/401/403/404 credential errors produce the same frontend error.
   Invalid JSON, incomplete token responses, invalid signatures/claims and
   connectivity failures never create session cookies. Credential and token record
   string representations are redacted for DEBUG logging.
9. /register captures the token directly into the dedicated HttpOnly invitation
   cookie and redirects without a query token. Direct /auth/activate?token links
   remain supported and are scrubbed by the client. Auth routes use no-store and
   no-referrer protections; invitation cookies never authenticate dashboards.
   Deployment proxies/access logs must redact token query parameters: no app can
   erase an incoming URL from an independently configured gateway log.
10. The accidental .agents.code-workspace is removed; *.code-workspace is ignored.
11. Existing frontend tests are preserved and extended. Real integration runs use
    a unique iam_review_<UUID> PostgreSQL schema, apply V1-V4, and drop only that
    schema afterward. Generated credentials/JWT fixtures are written only to the
    configured temporary path. Email content is captured with a mocked mail sender
    in the database workflow; MagicLinkSmtpTest separately exercises actual JavaMail
    transport against a local SMTP sink. No real university emails are sent.
12. Remote refs are fetched; origin/main is an ancestor of this branch. No unrelated
    feature code or applied migrations are rewritten. Backend changes are separated
    in their own commit for IAM-owner review. No PR merge is performed.

## Reproduce

Frontend (Node 24):

```sh
cd frontend
node --test tests/auth.test.mjs
npm run lint
npm run build
```

Backend (Java 25): `cd backend` then `./mvnw test` (Windows: `.\mvnw.cmd test`).
For the real integration tests, set these environment variables first:

- IAM_INTEGRATION_TESTS=true
- IAM_NEXT_INTEGRATION=true (requires the frontend production build above)
- IAM_TEST_DB_URL=jdbc:postgresql://localhost:5432/postgres (or an isolated test database)
- IAM_TEST_DB_USER and IAM_TEST_DB_PASSWORD (test DB credentials supplied externally)
- IAM_TEST_FIXTURE_PATH=<absolute temporary JSON path outside the repository>

Run the full Maven test suite. IAM_NEXT_INTEGRATION starts production Next.js on
an ephemeral port while the real Spring Boot test server and PostgreSQL are alive.
It checks all five roles, cookies, registration, login, refresh replay rejection,
and logout revocation against the actual endpoints, not a mocked HTTP backend.

Optional real browser checks additionally use IAM_BROWSER_TESTS=true,
IAM_PLAYWRIGHT_MODULE=<absolute path to an installed Playwright module>, and
IAM_BROWSER_EXECUTABLE=<installed Chromium/Edge executable>. These run at
1440x1000 and 390x844 and include a fresh browser invitation registration.
The browser integration uses production cookies over localhost; deploy over HTTPS.

## Session boundaries

Logout immediately revokes refresh tokens and clears browser cookies. Existing
access JWTs remain valid until their configured expiry (default 15 minutes).
Immediate access-JWT denylisting is not implemented or claimed. JWT_SECRET (Next)
and JWT_SECRET_KEY (Spring) must contain the same Base64 signing key. DB_PASSWORD
must be supplied; the old committed database-password fallback is removed.

The generic non-System-Admin dashboard remains the existing placeholder. This
review does not implement other roles' dashboards, password recovery, or the
academic API's server-side Bearer forwarding. Browser authentication checks verify
navigation/session behavior, not academic CRUD integration.


## Verified results

```text
node --test tests/auth.test.mjs
  tests 32; pass 32; fail 0
npm run lint
  No ESLint warnings or errors
npm run build
  Compiled successfully; static generation 18/18; no Edge Runtime warnings
mvnw test (IAM_INTEGRATION_TESTS=true, IAM_NEXT_INTEGRATION=true, IAM_BROWSER_TESTS=true)
  Tests=130 Failures=0 Errors=0 Skipped=0
PASS: production Next.js + actual Spring Boot + isolated PostgreSQL:
  all five JWT roles, invalid login, secure cookies, refresh rotation/replay
  rejection, logout revocation, private invitation registration, and
  registered-password login
PASS: real production browser login, automatic refresh, and logout at
  desktop/mobile sizes; fresh-browser invitation registration and login
```

The production build uses the JWT-verification-only jose entry point. Remaining
backend tooling notices are Mockito's Java-agent notice, the existing explicit
AuthenticationProvider notice, and Flyway's PostgreSQL-18 compatibility warning;
they did not fail tests or migrations. Fresh V1-V4 migrations actually ran against
PostgreSQL 18 in the isolated integration schema. No existing application schema
or database records were modified.

Fetched main base: 098365d. `git merge-base --is-ancestor origin/main HEAD` passed
and the index contains no conflict entries. All work began from a clean checkout.
