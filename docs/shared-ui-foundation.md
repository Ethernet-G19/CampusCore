# CampusCore shared UI foundation

Phase 1 introduces the shared tokens and primitives. Workspace Home uses them in the page heading and notice feed controls and feedback. The pilot follows the established web layout with a desktop rail, responsive drawer and stacked mobile feed, and reuses `NoticeCard`. [Issue #58](https://github.com/Ethernet-G19/CampusCore/issues/58) · [Shell agreement](t8a-shell-verification.md#figma-comparison) · [Booking UI agreement](T8B_UI_REFINEMENT_VERIFICATION.md#figma-comparison)

## Colour tokens

CSS owns the values in `frontend/src/app/globals.css`. Tailwind exposes them under `ui`, for example `bg-ui-surface`, `text-ui-ink` and `border-ui-control-border`. Prefer semantic roles in adopting components. The existing application-wide background and foreground declarations still serve routes that have yet to adopt the theme.

| Tailwind token | Value | Use and Figma source |
| --- | --- | --- |
| `ui-brand` | `#007E9B` | Main action and current selection. [Desktop active segment 399:104](https://www.figma.com/design/KAJi2GR0s7Ou4fFKbGohpb?node-id=399-104) |
| `ui-on-brand` | `#FFFFFF` | Text and icons on teal. [Selected segment text 399:108](https://www.figma.com/design/KAJi2GR0s7Ou4fFKbGohpb?node-id=399-108) |
| `ui-brand-strong`, `ui-focus` | `#006F8B` | Text actions, primary hover and keyboard outline. The focus role uses the darker teal from [desktop inactive segment text 399:103](https://www.figma.com/design/KAJi2GR0s7Ou4fFKbGohpb?node-id=399-103). |
| `ui-brand-pressed` | `#005C73` | Darker teal added for the web pointer-down state. [Primary control 98:363](https://www.figma.com/design/KAJi2GR0s7Ou4fFKbGohpb?node-id=98-363) |
| `ui-ink` | `#202B3C` | Headings and body copy. [Desktop greeting 399:96](https://www.figma.com/design/KAJi2GR0s7Ou4fFKbGohpb?node-id=399-96) · [Mobile greeting 454:18](https://www.figma.com/design/KAJi2GR0s7Ou4fFKbGohpb?node-id=454-18) |
| `ui-muted` | `#536579` | Supporting text and placeholders. The web shade darkens Figma’s `#728496` to reach 5.99:1 on white. [Desktop subheading 399:97](https://www.figma.com/design/KAJi2GR0s7Ou4fFKbGohpb?node-id=399-97) · [Mobile subheading 454:19](https://www.figma.com/design/KAJi2GR0s7Ou4fFKbGohpb?node-id=454-19) |
| `ui-surface`, `ui-canvas` | `#FFFFFF`, `#F8FAFC` | White panels, pale desktop canvas and field fill. Mobile Home uses a white frame. [Desktop Home 399:3](https://www.figma.com/design/KAJi2GR0s7Ou4fFKbGohpb?node-id=399-3) · [Mobile Home 454:3](https://www.figma.com/design/KAJi2GR0s7Ou4fFKbGohpb?node-id=454-3) · [Email field 98:347](https://www.figma.com/design/KAJi2GR0s7Ou4fFKbGohpb?node-id=98-347) |
| `ui-subtle`, `ui-tint` | `#F3F6FA`, `#DDF3F3` | Quiet fills, hover surfaces and selected navigation. [Mobile identity 454:13](https://www.figma.com/design/KAJi2GR0s7Ou4fFKbGohpb?node-id=454-13) · [Desktop active navigation 399:16](https://www.figma.com/design/KAJi2GR0s7Ou4fFKbGohpb?node-id=399-16) |
| `ui-border`, `ui-control-border` | `#E8EEF2`, `#7B8DA0` | Subtle 1px panel divider and a darker 1px control boundary. The latter raises contrast to 3.26:1 against the field fill. [Desktop notice card 399:113](https://www.figma.com/design/KAJi2GR0s7Ou4fFKbGohpb?node-id=399-113) · [Desktop field 98:347](https://www.figma.com/design/KAJi2GR0s7Ou4fFKbGohpb?node-id=98-347) |
| `ui-success`, `ui-success-surface` | `#0B6B55`, `#D1FAE5` | Confirmation. The Figma green text is darker on the web for 5.70:1 on its verified fill. [Mobile dispatch result 458:1834](https://www.figma.com/design/KAJi2GR0s7Ou4fFKbGohpb?node-id=458-1834) · [Desktop confirmation glyph 399:1590](https://www.figma.com/design/KAJi2GR0s7Ou4fFKbGohpb?node-id=399-1590) |
| `ui-error`, `ui-error-surface` | `#B4232C`, `#FFF1F2` | Validation and failed operations. The web adapts the Figma red and adds a pale fill for banners. The pair measures 5.94:1. [Mobile field error 99:914](https://www.figma.com/design/KAJi2GR0s7Ou4fFKbGohpb?node-id=99-914) · [Mobile faculty error 458:1422](https://www.figma.com/design/KAJi2GR0s7Ou4fFKbGohpb?node-id=458-1422) |

White on primary teal measures 4.71:1. The dark teal focus outline measures 5.76:1 on white and 4.99:1 on tint. Use `ui-border` for decorative divisions and `ui-control-border` for the boundary that identifies a control.

## Type, layout and geometry

- Use `font-ui` for Inter. `next/font/local` loads the official variable WOFF2 and its CSS variable. Geist and the system sans stack provide fallbacks. [Inter 4.1](https://github.com/rsms/inter/releases/tag/v4.1) · [Font license](../frontend/src/app/fonts/Inter-OFL.txt)
- Use one page `h1` with `text-ui-title-sm` (25/32px) and `sm:text-ui-title` (31/40px), weight 700. Use `h2` with `text-ui-section` (18/24px), weight 700, for sections. Place `h3` under `h2` where the content needs a subsection. Use `text-ui-body` (16/24px) for prose and editable fields, `text-ui-label` (14/20px) for controls and labels, and `text-ui-meta` (12/16px) for metadata. [Desktop greeting 399:96](https://www.figma.com/design/KAJi2GR0s7Ou4fFKbGohpb?node-id=399-96) · [Mobile greeting and sections 454:18](https://www.figma.com/design/KAJi2GR0s7Ou4fFKbGohpb?node-id=454-18) · [Mobile section title 454:38](https://www.figma.com/design/KAJi2GR0s7Ou4fFKbGohpb?node-id=454-38)
- Use Tailwind’s 4px spacing scale. Common gaps are 8, 12 and 16px inside components and 24 or 32px between sections. Workspace already supplies 16px gutters, 32px at `sm` and 40px at `lg`. Standalone pages can use `px-ui-gutter sm:px-ui-gutter-wide lg:px-ui-gutter-desktop`. Allow content to wrap and avoid nested page gutters within Workspace. Figma reference offsets are 18–22px on the 375px canvas and 53px after the rail on the 1920px canvas. [Desktop page 399:3](https://www.figma.com/design/KAJi2GR0s7Ou4fFKbGohpb?node-id=399-3) · [Mobile page 454:3](https://www.figma.com/design/KAJi2GR0s7Ou4fFKbGohpb?node-id=454-3)
- Tailwind breakpoints are `sm` 640px, `md` 768px, `lg` 1024px, `xl` 1280px and `2xl` 1536px. Workspace switches to the existing desktop rail at `lg`. Home switches from stacked content to its feed and glance columns at `xl`.
- Use `rounded-ui-control` (12px), `rounded-ui-panel` (16px) and `rounded-ui-card` (20px). Use `rounded-full` for pills and `shadow-ui-card` for optional desktop elevation (0 7px 9px, `#1A334D` at 5%). [Desktop controls and panel 399:98](https://www.figma.com/design/KAJi2GR0s7Ou4fFKbGohpb?node-id=399-98) · [Desktop card 399:113](https://www.figma.com/design/KAJi2GR0s7Ou4fFKbGohpb?node-id=399-113) · [Mobile card 454:41](https://www.figma.com/design/KAJi2GR0s7Ou4fFKbGohpb?node-id=454-41)

## Primitives and usage

### Button and ButtonLink

`Button` takes native button props and a forwarded ref. It defaults to `type="button"`. `ButtonLink` takes Next.js `Link` props and forwards an anchor ref. Both accept `variant="primary" | "secondary" | "ghost"`, `iconOnly` and `className`. Use primary for the main action, secondary for an alternate action or destination, and ghost for quiet actions or inactive selections. Native disabled buttons retain a readable label. Use `aria-pressed` for independent toggle buttons and preserve their native Tab, Space and Enter behavior.

```tsx
import { Button, ButtonLink } from '@/components/common/Button';
import { XMarkIcon } from '@/components/common/Icons';

<Button type="submit" disabled={saving}>{saving ? 'Saving…' : 'Save notice'}</Button>
<ButtonLink href="/dashboard/notices" variant="secondary">Noticeboard</ButtonLink>
<Button iconOnly variant="ghost" aria-label="Close filters" onClick={closeFilters}>
  <span aria-hidden="true"><XMarkIcon className="size-ui-icon" /></span>
</Button>
```

Interactive controls use a 44px minimum target and a 2px `:focus-visible` outline with a 2px offset. The `ui-focus` utility can provide the same outline on other interactive elements. Keep it visible at container edges and under sticky headers. In forced-colors mode, focus outlines and pressed borders use the system highlight colour. Use `size-ui-icon-sm` for inline 16px icons, `size-ui-icon` for 20px action icons and `size-ui-icon-lg` for 24px navigation icons. Existing icons can inherit `currentColor` and the hover, pressed and disabled colours from the owning button. Hide decorative glyphs from the accessibility tree. Give icon-only controls an accessible name. [Mobile menu 454:9](https://www.figma.com/design/KAJi2GR0s7Ou4fFKbGohpb?node-id=454-9) · [Desktop segment icon 399:101](https://www.figma.com/design/KAJi2GR0s7Ou4fFKbGohpb?node-id=399-101) · [Desktop compact icon 399:93](https://www.figma.com/design/KAJi2GR0s7Ou4fFKbGohpb?node-id=399-93)

### Field

`Field` takes `label`, optional `hint` and `error`, and one native `input`, `select` or `textarea` child. It uses the child’s `id` when supplied and creates one otherwise. It associates the label, marks errors with `aria-invalid` and adds the error and hint to existing `aria-describedby` IDs. Keep name, autocomplete, required, disabled, value, handlers and validation rules on the control or form as appropriate. For checkboxes and radio groups, use native labels and a `fieldset` with a `legend`. On rejected submission, focus the first invalid field or a visible error summary and make the correction clear in text.

```tsx
import { Field } from '@/components/common/Field';

<Field label="University email" hint="Use your university address." error={errors.email}>
  <input id="university-email" name="email" type="email" autoComplete="email" required />
</Field>
```

### PageHeader and StatusBanner

`PageHeader` takes a required `title` with optional `description`, `eyebrow` and `actions`. It supplies the page’s `h1`. `StatusBanner` takes `state`, either `null` or an object with `kind` (`success`, `error`, `loading`, `empty`) and optional `title`, `message` and `action`. Supply visible status text on every populated state. Keep the component mounted while state changes and place it outside the `aria-busy` results container. Success, loading and empty updates use a polite status region. Errors use an alert region. Actions stay in normal Tab order outside the announcement text, and the loading icon respects reduced motion. Focus should land on a usable control or the result when an action disappears.

```tsx
import { PageHeader } from '@/components/common/PageHeader';
import { StatusBanner } from '@/components/common/StatusBanner';

<PageHeader title="Campus notices" description="Updates for your community." />
<StatusBanner state={saved ? { kind: 'success', message: 'Notice saved.' } : null} />
```

## Phase 1 changes and verification

| Files | Purpose |
| --- | --- |
| `frontend/tailwind.config.ts`, `frontend/src/app/globals.css` | Semantic tokens, shared geometry and interaction styles |
| `frontend/src/app/layout.tsx`, `frontend/src/app/fonts/InterVariable.woff2`, `frontend/src/app/fonts/Inter-OFL.txt` | Scoped use of the self-hosted Inter font and its license |
| `frontend/src/components/common/Button.tsx`, `Field.tsx`, `PageHeader.tsx`, `StatusBanner.tsx` | Reusable controls, heading and feedback primitives |
| `frontend/src/components/workspace/DashboardHome.tsx` | Home heading and notice feed pilot |
| `frontend/package.json`, `frontend/tests/shared-ui.test.mjs`, `frontend/tests/workspace-live.integration.mjs` | Component tests in the existing test command, production browser regression and screenshot coverage |
| `docs/shared-ui-foundation.md` | Figma references, developer API, usage and verification |

The review build passed ESLint, TypeScript, the production Next.js build and `git diff --check`. `npm test` passed 393 tests, including four new component tests. `npm run test:ui` passed 67 tests, and the Workspace live suite passed 40 tests against Spring and disposable PostgreSQL in production Chromium. Seven baseline captures also passed against the base build. Each suite completed with zero failures or skips.

Home coverage includes keyboard selection and retry, the active-state border in forced colours, live-region roles and overflow at 320×640, 375×820, 390×844, 768×1024, 1024×768, 1440×900 and 1920×1080. Primitive rendering checks used the production CSS for label focus, validation associations, contrast roles and reduced motion. The live loading and error test controls request timing and injects an outage before retrying against the real services. Accessibility checks covered keyboard and browser semantics. Testing with assistive technology and other browser engines remains open.

Run `npm run lint`, `npm run build`, `npx tsc --noEmit --incremental false` and `npm run test:ui` from `frontend`. Run the production live test with the existing dedicated-cluster setup. [Workspace verification guide](t8a-shell-verification.md#reproduction-and-retained-evidence)

## Remaining work

Issue #58 still needs owner-coordinated module adoption, Ledger/Calendar dialog and notice composer focus restoration, shell branding and stale module copy, Calendar keyboard access and status announcements, and Academic toast semantics. Verify the affected screens and roles at all seven widths when those modules adopt the foundation. Product decisions for deferred Figma features stay in their existing scope. [Issue #58](https://github.com/Ethernet-G19/CampusCore/issues/58)
