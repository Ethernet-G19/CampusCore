# Authentication UI audit remediation — #59

Addresses AUTH-01, AUTH-02, AUTH-03 and AUTH-04 under #57. Shared UI/CI coordination: #58, Binura and Senan.

## Scope and design decisions

The starting remote main was confirmed as `385011d6538c950b289e4252e73f99e54e021918`. There was no open auth PR. This branch starts from that main in a separate worktree; Calendar PR #64 is excluded.

- Mobile auth uses a compact brand header and a responsive form card. The large campus illustration and marketing copy remain desktop-only. The desktop 55/45 split is retained; forms scroll normally instead of using a fixed-height/clipped phone screen.
- Visible labels identify all login/activation controls. Username, current-password, given-name, family-name and new-password autocomplete values are supplied. Invalid fields describe their error, errors use focused alert summaries, loading uses a persistent polite status region and forms expose busy state. Password visibility has an accessible name, pressed state and controlled-field references.
- After actual successful activation, the existing `/auth/login?activated=true` destination displays a visible, focused success message. It does not log the account in automatically. Existing logout-revocation warnings remain truthful and accessible.
- Recovery remains **deferred and explicitly unavailable** at both `/auth/forgot-password` and `/auth/check-inbox`. Neither route collects an email, simulates sending, makes a delivery request or claims that instructions were sent. Both provide a working return to sign-in. No new recovery backend is introduced.
- Auth-local controls share the #58 proposed brand `#007E9B`, tint `#DDF3F3` and muted text `#475569`. Errors use dark red on a light error surface, placeholders and password controls use readable muted text, and field boundaries/focus indicators are visible. These controls are scoped to auth; no global stylesheet or workspace component is changed. Joint #58 review is requested before integration.

The four Figma frames were inspected with design and interaction context from the user's primary file `ylPgQbBda5TpvSoRr0Zk74`: login `98:253` / `98:371`, activation `98:415` / `98:546`. Reference renders are included beside the screenshots. The mobile form hierarchy and compact branding follow those frames. Existing desktop illustration, wordmark, font and accessible text-based password toggle are retained; full pixel parity of those pre-existing graphics is not claimed.

The prototype's index-number login, displayed invitation email and automatic login after setup are not implemented: the approved application accepts the existing email identifier payload, collects first/last names, keeps the invitation credential in its HttpOnly cookie and returns to sign-in after redemption. These are deliberate contract-preserving adaptations. The prototype's recovery navigation never authorizes a simulated delivery.

## Production-stack verification before commit

The new opt-in runner starts production Next.js, the actual Spring executable JAR on Java 25, a fresh PostgreSQL 17 container and installed production Chromium **156.0.8078.79**. Accounts/invitation hashes exist only in the isolated database. Activation, login and cookies use the real Next/Spring endpoints; no forged sessions or intercepted/fake HTTP responses are used. Pending submissions use Chromium network latency against the real service. Only the runner's uniquely named test container/volume is removed afterwards.

Flyway applies the complete unchanged history: `1, 2, 3, 4, 5, 6, 6.5, 7, 8, 9, 10, 11`. Both baseline and updated runs use new services and data. Baseline builds come from a clean detached worktree of audited main, not the coordinator's unavailable ZIP.

| Check | Result |
| --- | --- |
| Audited-main reproduction matrix | 7 cases pass; defects recorded at all seven sizes |
| New real-stack Chromium auth regression | 12 tests pass; no failures, cancellations or skips |
| Existing frontend tests | 389 pass; no failures or skips |
| Existing browser regression suite | 67 pass; no failures or skips |
| Focused backend auth/security/magic-link tests | 41 pass; no failures, errors or skips |
| TypeScript, ESLint, production frontend build | Pass |
| Java 25 compilation and executable-JAR packaging | Pass |
| CI YAML parse and auth-step wiring | Pass |

The existing browser suite includes controlled fixtures and is supplemental regression coverage; acceptance evidence for this issue comes from the new real-stack runner. No manual assistive-technology speech test is claimed; roles, live regions, naming and focus behavior are asserted in Chromium.

The matrix covers **1920×1080, 1440×900, 1024×768, 768×1024, 390×844, 375×820 and 320×640** for ordinary login, invalid login, ready/expired activation, activation return, unavailable recovery and direct inbox route. It records 56 before and 60 after PNG captures, including initial viewport and full-page login images plus pending/validation/missing-invitation states. All five existing roles complete keyboard-only sign-in to their authorized destinations with Secure/HttpOnly cookies.

Additional assertions cover duplicate-submit prevention, focused invalid-credential feedback, password visibility state, label click-to-focus, normal keyboard order, visible focus, first/last-name validation, password minimum length, the existing 72-byte UTF-8 limit, mismatch feedback, successful activation and subsequent login, expired/used/missing invitations, and the unconfirmed logout warning. Recovery routes issue no POST request and expose no fake success.

## Measured mobile visibility and contrast

Coordinates are CSS pixels in the initial ordinary login viewport after fonts settle, before field interaction:

| Viewport | Before email top | Before submit bottom | After email top | After password bottom | After submit bottom |
| --- | ---: | ---: | ---: | ---: | ---: |
| 390×844 | 791.9 | 1009.9 | 344 | 490 | 562 |
| 375×820 | 784.8 | 1002.8 | 344 | 490 | 562 |
| 320×640 | 805.9 | 1023.9 | 344 | 490 | 562 |

Ordinary text in the verified auth states reaches at least **4.71:1**; placeholder text reaches at least **7.24:1**; input boundaries reach at least **4.55:1** against the field background. Visible focus uses a solid two-pixel brand outline with an offset. The runner resolves computed foreground/background colors, transparency and the input background under the overlaid password toggle, and checks text at 4.5:1 and input boundaries at 3:1. Detailed per-state measurements are in `observations.json` in the evidence bundle.

## Review evidence

Representative images are committed in `docs/evidence/auth59/`; the complete matrix, redacted logs, source hashes and filterable comparison gallery are in `CampusCore-AUTH01-AUTH04-evidence.zip` in the active Cloud workspace. The new CI step uploads auth screenshots and redacted regression evidence with `actions/upload-artifact` on every applicable run.

| Screen | Before | After |
| --- | --- | --- |
| Login initial, 320px | [Before](evidence/auth59/before-login-initial-320.png) | [After](evidence/auth59/after-login-initial-320.png) |
| Login initial, 390px | [Before](evidence/auth59/before-login-initial-390.png) | [After](evidence/auth59/after-login-initial-390.png) |
| Desktop login, 1440px | [Before](evidence/auth59/before-login-full-1440.png) | [After](evidence/auth59/after-login-full-1440.png) |
| Login error, 390px | [Before](evidence/auth59/before-login-error-390.png) | [After](evidence/auth59/after-login-error-390.png) |
| Activation ready, 390px | [Before](evidence/auth59/before-activation-ready-390.png) | [After](evidence/auth59/after-activation-ready-390.png) |
| Activation return, 375px | [Before](evidence/auth59/before-activation-success-375.png) | [After](evidence/auth59/after-activation-success-375.png) |
| Direct inbox route, 390px | [Before](evidence/auth59/before-check-inbox-390.png) | [After](evidence/auth59/after-check-inbox-390.png) |

## Files and unchanged contracts

- `frontend/src/app/auth/layout.tsx`: compact mobile branding, responsive card, desktop split, one page-level heading, main/footer landmarks and readable footer.
- `frontend/src/app/auth/login/page.tsx`: associated labels/autocomplete, error focus, busy state, accessible password toggle and activation success feedback.
- `frontend/src/app/auth/activate/page.tsx`: associated fields, contextual validation/hints, focus/status feedback and a real return link; existing redemption payload, password policy and redirect remain.
- `frontend/src/app/auth/forgot-password/page.tsx` and `check-inbox/page.tsx`: render the shared unavailable recovery state.
- `frontend/src/components/auth/AuthFormControls.tsx` and `RecoveryUnavailable.tsx`: auth-local reusable controls, feedback and recovery presentation.
- `frontend/tests/auth-ui-live.integration.mjs`: opt-in, isolated production-stack acceptance and capture runner.
- `.github/workflows/ci.yml`: runs this auth regression in the existing live job and uploads its evidence; existing jobs and tests remain intact.
- This report and representative evidence files.

No backend source, API routes, middleware, auth/session libraries, dependencies, permission checks or migrations changed. Login still sends `{identifier, password}`; activation still sends `{firstName, lastName, password}` with the existing HttpOnly invitation credential. No session-renewal change is included.

## Reproduction and integration

Build `frontend` for production and package the unchanged backend using Java 25, then run from `frontend` with a local Docker daemon:

```sh
AUTH59_LIVE_TESTS=true \
AUTH59_JAVA=/path/to/java25/bin/java \
PLAYWRIGHT_EXECUTABLE_PATH=/path/to/production/chromium \
AUTH59_ARTIFACTS=/absolute/path/to/evidence \
node --test tests/auth-ui-live.integration.mjs
```

`AUTH59_JAR` optionally selects an already packaged JAR. The default is `../backend/target/backend-0.0.1-SNAPSHOT.jar`. To reproduce defects, build clean audited main in a separate worktree, run this runner with that frontend as its working directory and set `AUTH59_BASELINE=true`. Never treat baseline reproduction as acceptance.

Before independent review, re-confirm current remote main and the exact published PR head. Request Binura's review of shared auth/CI changes and Senan's #58 palette/interaction review. Final joint design review and merged-main verification remain integration steps; this report does not claim an independent review or authorize merging.
