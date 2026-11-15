# Ticket 5 — Stage 4 Noticeboard UI

Open `/dashboard/notices` using the link on `/dashboard`. The existing dashboard
middleware protects the page and handles expired sessions. No login, middleware,
JWT storage, academic dashboard or database migration was changed for this stage.
This document preserves Stage 4 implementation and verification details. The
later live end-to-end checks are complete and recorded in the
[Stage 5A verification report](../docs/noticeboard-stage5a-verification.md).

## Notice retrieval and publication

`NoticeBoardFeed` calls the existing `getNotices(category)` service for the
Academics / Campus Life buttons. It clears the previous category while loading,
ignores late responses from an older selection, and displays newest notices first.
Cards use only backend notice fields, render content as plain text, preserve line
breaks, and label timestamps explicitly in Sri Lanka time.

Loading, empty and error states have accessible feedback. Errors offer retry.
`NoticeComposer` validates required text, title length and faculty selection,
then calls `createNotice`. An unsuccessful submission preserves the draft.
Successful publication closes the composer, announces success, selects the
published category and reloads the live feed. A feed reload failure has its own
retry and does not offer to republish an already successful notice.

The browser sends no author identity or timestamp. Spring assigns them from the
authenticated account. Application code contains no notice fixtures or mock
academic data. Reloading the page retrieves saved notices from the backend.

## Trusted current account and faculty options

The existing JWT contains a role but no faculty ID. The new read-only
`GET /api/v1/session` follows Controller -> Service -> Repository conventions.
Spring's existing security configuration protects it as an authenticated route.
It looks up the principal's current account and returns only `displayName`,
`role`, `facultyId` and `facultyName`, with `Cache-Control: no-store`. It accepts
no client-selected identity and exposes no entity, email, password or token.

The Noticeboard-specific `GET /api/notices/context` server route reads and
verifies the existing HttpOnly cookie, calls that endpoint with a Bearer token,
and validates its public response. Only for a live System Admin account does it
also call the existing authorized `GET /api/v1/faculties`. Both backend requests
disable caching and redirects. Only valid IDs/names cross into the UI.
The browser's `getNoticeContext()` shares the existing refresh-and-retry path.

- System Admin: General, or Faculty using the real faculty picker.
- Faculty Admin: Faculty only; the exact assigned ID comes from the session.
  There is no audience or faculty picker. Missing assignment disables publishing.
- Main Rep, Sub Rep, Student: read-only, with no composer action.
- Failed context lookup: publishing stays hidden; permission lookup can be retried.

These UI controls are for usability. The existing Spring Notice API still
enforces all reading, publishing, faculty isolation and author identity rules.
Role or faculty changes while the page is open can be rejected by Spring;
reloading fetches the current account context.

## Figma references

The design context and screenshots were accessed for all three supplied nodes:

- [Desktop student feed, 399:3](https://www.figma.com/design/KAJi2GR0s7Ou4fFKbGohpb?node-id=399-3)
- [Desktop composer, 399:5687](https://www.figma.com/design/KAJi2GR0s7Ou4fFKbGohpb?node-id=399-5687)
- [Mobile composer, 454:3127](https://www.figma.com/design/KAJi2GR0s7Ou4fFKbGohpb?node-id=454-3127)

The UI adapts their segmented controls, rounded white cards, navy/slate text,
cyan accents and pale form fields to the existing Tailwind project. It uses an
inline responsive composer rather than a modal. The Figma Main Rep publishing,
polls, degree/batch controls, sample notices and unrelated campus widgets are
outside this Sprint 1 scope. The implemented permissions take priority.

SVG downloads failed because of network/DNS access. Decorative Figma icons are
therefore absent; no temporary Figma URLs appear in application code. This is an
adaptation of the references, not an exact visual reproduction.

## Repeatable checks

From `frontend`, with the repository's normal dependencies installed:

```sh
node --test tests/auth.test.mjs tests/notice.test.mjs tests/notice-context.test.mjs
./node_modules/.bin/tsc --noEmit --incremental false
npm run lint
npm run build
```

The browser suite uses Playwright Core and an existing Chromium installation.
It does not install browsers automatically. Supply the module path and executable
path for your installed tools (or omit these variables if Playwright Core is on
Node's module path and its matching browser is already installed):

```sh
PLAYWRIGHT_MODULE="<absolute path to playwright-core>" \
PLAYWRIGHT_EXECUTABLE_PATH="<absolute path to Chromium executable>" \
node --test tests/notice-ui.test.mjs
```

Build first: the browser test starts a production Next server and a temporary
loopback HTTP fixture server on unused ports. Its key and identities are random
and test-only. It uses neither your environment's backend nor any database.
Both servers and browser contexts are closed afterward. Viewport screenshots
are written as `campuscore-stage4-*.png` in Node's `os.tmpdir()`, outside the
repository; the operating system chooses the temporary directory.
Restricted IDE sandboxes may require permission for this local command.

The loading-to-empty and stale-category tests use a controlled fixture response:
the server signals request arrival, waits for the test to release it, and reports
response completion. The loading test checks the loading UI before release,
then a completed HTTP 200/empty JSON response and the final empty UI. There is
no fixed response delay in these cases. On failure, diagnostics include fixture
events, browser API statuses/request failures, page errors, current feed text and
recent server output. Credentials and signing keys are not recorded.

The original intermittent empty-state timeout had no network diagnostics, so its
precise cause could not be established retrospectively. A diagnostic run with
the original timing also passed. Stage 5B.1 removes the timing assumptions and
adds diagnostic evidence for any recurrence; it does not claim a proven cause
for that historical failure or a guarantee that failures cannot recur.

The unit tests cover the context boundary, five roles, runtime contracts,
credential forwarding, error handling and CSRF. The Chromium tests cover all
five roles, category switching, stale response handling, empty/loading/error
states, required fields, scoped publication, success/failure, draft retention,
feed refresh, plain-text rendering and widths 320/375/768/1440px.

Backend session/security checks (no PostgreSQL connection required):

```sh
./mvnw -DskipTests compile
./mvnw -DargLine="-javaagent:${HOME}/.m2/repository/org/mockito/mockito-core/5.17.0/mockito-core-5.17.0.jar" \
  -Dtest=CurrentSessionSecurityTest,NoticeEndpointSecurityTest,SecurityRegressionTest,NoticeServiceTest,NoticeControllerTest,NoticeValidationExceptionHandlerTest,AuthControllerTest,AuthServiceTest,JwtServiceTest test
```

## Historical Stage 4 checks and subsequent live verification

Stage 4 verification on 28 October 2026:

| Check | Passed | Failed | Skipped |
| --- | ---: | ---: | ---: |
| Frontend authentication/API/context tests | 119 | 0 | 0 |
| Chromium UI tests | 25 | 0 | 0 |
| Focused backend session/Noticeboard/authentication tests | 87 | 0 | 0 |
| Total | 231 | 0 | 0 |

Frontend TypeScript, lint and production build passed. Backend compilation
passed. Screenshots were reviewed at desktop and narrow mobile widths. An
initial browser run found the same-origin host comparison bug; it was corrected
and the final suites above passed. The installed Chromium executable was
supplied explicitly; no software or browser download was needed.

The Stage 4 browser suite substitutes external Spring HTTP responses. At that
stage, the live Spring/PostgreSQL round trip was still pending. It was later
completed with matching signing keys, real accounts across all five roles and
two faculties, and a dedicated local test database. See the
[Stage 5A report](../docs/noticeboard-stage5a-verification.md) for the recorded
visibility, publication, persistence, refresh, database and migration evidence.
No database operation or Flyway migration was run during Stage 4 or Stage 5B.1.
The counts above remain the historical Stage 4 results.
