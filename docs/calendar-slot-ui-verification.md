# Calendar and Slot Matcher UI remediation — #62

Scope: CAL-01 and SLOT-01 under #57. Shared UI coordination dependency: #58.

## Revision and environment

- Remote `main` and the clean starting checkout were confirmed as `385011d6538c950b289e4252e73f99e54e021918`. There was no open PR when work began. Branch: `fix/62-calendar-slot-accessibility`.
- Baseline screenshots use a production build of that unchanged revision. After screenshots use a production build of this branch's two view changes. The test runner seeds equivalent disposable data for each run.
- Actual `/usr/bin/chromium`, version **156.0.8078.79**, headless Playwright; production Next.js 14.2.35; real Spring Boot executable JAR on Java 25; fresh PostgreSQL 17 container for each run. Login goes through real Next/Spring authentication. No HTTP interception or fixture backend is used by the new live runner.
- Flyway applied `1, 2, 3, 4, 5, 6, 6.5, 7, 8, 9, 10, 11` to each fresh database. The runner removes its uniquely named test container and volume after verification. No backend, service, DTO, permission, migration, dependency or shared stylesheet changes are included.
- Accounts cover System Admin, Faculty Admin, Main Rep, Sub Rep and Student. Events include campus-wide, two differently owned batch events, an unbroken long title, and a separate faculty event. Scoped UI controls are compared with real Spring `canModify` responses.

## Changes

- `AcademicCalendarView.tsx`: native day buttons with full date/event-count names, pressed state, current-date semantics, a named details region and visible keyboard focus. Compact tiles use dots; desktop tiles keep contained title previews. Full labels/descriptions wrap in details and authorized event actions have event-specific names. Month/Week/Agenda exposes pressed state. Persistent status announcements cover create/update/delete. The calendar stays mounted during refresh so an edit trigger survives saving; dialog close returns to a connected trigger, with the period heading as fallback. Deleting an event moves focus to that heading.
- `SlotMatcherView.tsx`: associates Day, Start, End, From and To labels with stable control IDs. Errors are alerts described by the relevant controls; native required/min/max/step validation remains active. Busy-block and consent notices use a persistent status region. All six duration presets expose pressed state.
- `calendar-slot-live.integration.mjs`: opt-in production-stack regression and screenshot runner. Baseline mode explicitly reproduces defects; it is not reported as a passing acceptance run.

## Verification results

| Check | Result |
| --- | --- |
| Baseline production Chromium | 5 reproduction cases passed; 70 before captures |
| Updated production Chromium | 8 tests passed; 0 failures, cancellations or skips; 70 matched after captures plus 6 phone dialog captures |
| Existing frontend suite | 389 tests passed; 0 failures or skips |
| Focused backend Calendar/Slot Matcher suite | 28 tests passed; 0 failures, errors or skips |
| TypeScript, ESLint, production Next build | Passed |
| Java 25 compilation and executable-JAR packaging | Passed |

Seven viewport pairs: **1920×1080, 1440×900, 1024×768, 768×1024, 390×844, 375×820, 320×640**. Both modules are captured for all five roles at every size. Phone dialog lifecycle is additionally exercised at 320, 375 and 390px. These are 35 role/viewport combinations per module, not 70 independent test cases.

Browser assertions cover keyboard activation of empty/populated days with Space/Enter, normal Tab order, selected modes/days, visible focus, contained tile contents, no document overflow, complete event labels, scoped edit/delete controls, touch selection, dialog initial focus/Tab wrapping/Escape, create/edit/delete success status and focus restoration. Slot assertions cover visible label activation, associated error messages, native invalid durations, valid 15/16/30/45/60/90/120/1440-minute searches, and aggregate-only result fields. Adding a busy block does not grant consent. Two consented members receive suppressed results; three members receive aggregate results even when two have no busy blocks. Withdrawal clears old results and retains private busy blocks. No uncaught Chromium errors were recorded.

## Before / after captures

Representative Main Rep captures are checked in beside this report. Full five-role/seven-width captures and redacted logs are in the accompanying `CampusCore-CAL01-SLOT01-evidence.zip`, with a filterable `gallery.html`.

| View | Before | After |
| --- | --- | --- |
| Calendar 320px | [Before](evidence/cal62/before-calendar-320.png) | [After](evidence/cal62/after-calendar-320.png) |
| Calendar 375px | [Before](evidence/cal62/before-calendar-375.png) | [After](evidence/cal62/after-calendar-375.png) |
| Calendar 1920px | [Before](evidence/cal62/before-calendar-1920.png) | [After](evidence/cal62/after-calendar-1920.png) |
| Slot Matcher 320px | [Before](evidence/cal62/before-slot-320.png) | [After](evidence/cal62/after-slot-320.png) |
| Slot Matcher 375px | [Before](evidence/cal62/before-slot-375.png) | [After](evidence/cal62/after-slot-375.png) |
| Slot Matcher 1920px | [Before](evidence/cal62/before-slot-1920.png) | [After](evidence/cal62/after-slot-1920.png) |

These are newly generated baseline screenshots, not files extracted from the coordinator's unavailable audit archive. The long-title stress case additionally reproduces page overflow in the baseline; complete labels wrap in the updated view.

## Figma comparison and #58 coordination

Read all four supplied frame nodes from the user's primary design file `ylPgQbBda5TpvSoRr0Zk74` using the connected Figma service:

- Calendar desktop `399:393`: [frame](evidence/cal62/figma-calendar-desktop.png).
- Calendar mobile `454:112`: [frame](evidence/cal62/figma-calendar-mobile.png).
- Slot desktop `399:2068`: [frame](evidence/cal62/figma-slot-desktop.png).
- Slot mobile `454:380`: [frame](evidence/cal62/figma-slot-mobile.png).

The Calendar mobile frame uses compact day numbers/dots and full event cards below; the fix follows that information hierarchy. Desktop retains the existing rounded teal calendar and preview labels. Existing module padding, type scale, shell geometry, sidebar/drawer and wide-page composition are retained for #58 coordination. They are not a claim of pixel parity with Figma's desktop side panel or native mobile bottom tabs.

The Slot frames depict a personal timetable/free-busy editor (desktop modal and mobile grid). The approved application is a dedicated weekly busy-block and consent-based aggregate matcher. Labels, consent, duration controls and privacy behavior remain intact; no illustrative timetable controls or fake actions were added. This is an existing functional adaptation, not a new matcher contract.

At the time of inspection #58 had no published shared component contract, comments or open implementation PR. No shared files were changed. The module-local focus behavior proposed for joint review is: focus Title on open; trap Tab within the dialog; Escape/close restores the connected opener; successful save refreshes without unmounting that opener; a removed opener falls back to the visible period heading; mutation outcomes use persistent polite status regions and errors use alerts. **Joint #58 review and final integrated-main sign-off remain pending.** DOM live-region semantics were verified in Chromium; no manual screen-reader speech test is claimed.

## Reproduction

From `frontend`, after building the frontend and packaging the backend with Java 25:

```sh
CAL62_LIVE_TESTS=true \
CAL62_JAVA=/path/to/java25/bin/java \
PLAYWRIGHT_EXECUTABLE_PATH=/usr/bin/chromium \
CAL62_ARTIFACTS=/absolute/path/to/evidence \
node --test tests/calendar-slot-live.integration.mjs
```

Requires a reachable local Docker daemon and the `postgres:17` image. The runner starts isolated services on free loopback ports and uses fresh random authentication secrets. To reproduce baseline captures, build unchanged audited main separately and set `CAL62_BASELINE=true`. Never run baseline mode against the fixed build.

Before independent review, re-confirm remote main and the published PR head and record their exact SHAs. This local verification is implementation evidence, not an independent PR review or permission to merge.
