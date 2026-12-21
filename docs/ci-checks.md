# Viewing CI checks on a pull request

1. Open the pull request on GitHub.
2. Scroll to the **Checks** box at the bottom of the Conversation tab.
   A green tick means passed. A red cross means failed.
3. Click **Details** next to the failed check (`Backend` or `Frontend`)
   to open the run.
4. Click the failed step (it has a red cross) to read its log.
   The first `ERROR` line is usually the cause.
5. For backend test failures, open the run summary page and download the
   `backend-test-reports` artifact from the **Artifacts** section.
6. Fix the problem, commit, and push. CI re-runs automatically.

You can also open the **Checks** tab at the top of the PR to see all jobs.

## What CI runs

- **Backend:** Java 25 (as set in `backend/pom.xml`), a disposable PostgreSQL
  service, `./mvnw -B verify`, a check that the PostgreSQL integration tests
  were not skipped, and a check that the JAR is an executable Spring Boot JAR.
- **Frontend:** `npm ci`, lint, unit tests, production build, TypeScript check.

## Excluded on purpose

These are manual opt-in runners that need Playwright, a browser, or a local
passwordless PostgreSQL, so CI does not run them:

- `frontend/tests/notice-ui.test.mjs`
- `frontend/tests/live-auth.integration.mjs`
- `frontend/tests/notice-live.integration.mjs`

A new `*.test.mjs` file is not picked up automatically. Add it to the
`node --test` step in `.github/workflows/ci.yml`.