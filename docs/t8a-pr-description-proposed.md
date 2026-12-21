# Proposed PR 46 description

Refs #39. Parent #38.

## Changes

Adds a shared responsive shell for `/dashboard/*`: persistent 280px desktop sidebar, sticky 92px header, accessible mobile drawer and five-role identity from the authenticated session context. Home shows the five newest real notices in a wide 65/35 feed/glance layout; module pages retain their own composition and full workspace width.

Home and Noticeboard links work; Academic Administration is offered only to System Admin. Other modules are labeled Planned. Search/notifications and unavailable module data remain deferred. Existing Noticeboard services and publication behavior are reused.

Final regression fixes restore focus after mobile navigation, reset the drawer across the desktop breakpoint and keep the access icon at its intended size. New real-service browser tests cover these cases.

## Verification

| Suite | Passed | Failed | Skipped |
| --- | ---: | ---: | ---: |
| Frontend unit tests | 122 | 0 | 0 |
| Noticeboard Chromium UI | 25 | 0 | 0 |
| T8A real-service Chromium acceptance | 31 | 0 | 0 |
| Live Noticeboard acceptance | 23 | 0 | 0 |
| Java 25 backend with PostgreSQL/IAM integration | 225 | 0 | 0 |

TypeScript, lint, production build with original fonts and executable JAR packaging pass. All five roles pass Home/Noticeboard checks at desktop, tablet, 320px and 375px. Additional coverage includes navigation/active states, session identity, keyboard/Escape/focus, resizing, populated/empty feeds, loading, error recovery, role authorization, secure cookies and Noticeboard regression. The T8A count includes one check reproducing the separately scoped academic finding below.

**Total: 426 successful checks, zero failures and zero skips.** Evidence and commands: [T8A verification report](https://github.com/Ethernet-G19/CampusCore/blob/feature/ticket-8-desktop-shell/docs/t8a-shell-verification.md).

## Scope and limitations

No backend source, schema, migration, IAM middleware or Academic Administration module changes. All real-service checks used a dedicated local PostgreSQL cluster and separate service ports; T8B's worktree/demo environment was untouched.

The responsive web layout follows the established [desktop](https://www.figma.com/design/KAJi2GR0s7Ou4fFKbGohpb?node-id=399-3) and [mobile](https://www.figma.com/design/KAJi2GR0s7Ou4fFKbGohpb?node-id=454-3) styling. Mobile uses a drawer/stacked layout; native bottom navigation, swipeable highlights and richer future-module widgets remain outside this shell.

Existing Academic Administration data loading still fails: its client calls localhost:8080 directly without bearer authorization instead of using the secured Next proxy pattern. Isolated Spring returns 401 without authorization and 200 with the authenticated System Admin token. Academic navigation works; the API integration fix remains separately scoped for its owner.

## Review handoff

Verification is complete and the fixes, tests and evidence are included for teammate review. Teammate review is required before merge. Coordinate adding `workspace-shell.test.mjs` to the unmerged CI PR #44; integrate T8B and other navigation links separately. T6 changes overlap the Noticeboard and its contracts. The separate T9 branch contains a [frontend page-auth bypass in middleware lines 6–12](https://github.com/Ethernet-G19/CampusCore/blob/36d40c820f699a2046629c6145c11cf873a311c7/frontend/src/middleware.ts#L6-L15): calendar/slot-matcher requests return before session verification. Remove it before integrating T9. These features were not merged or tested as a combined application.
