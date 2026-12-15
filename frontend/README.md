This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.

## Offline academic dashboard (Ticket 2)

Set NEXT_PUBLIC_ACADEMIC_MOCK_MODE=true in frontend/.env.local. Run npm run dev
from frontend and open http://localhost:3000. Restart the dev server after changing
this value. For production, set it before npm run build and rebuild to switch modes.

Mock mode makes no Faculty/Degree/Batch API requests. It starts from
src/services/mockAcademicData.ts and persists CRUD in this browser's localStorage
under campuscore.academic.mock.v1. When storage is blocked, changes last only for
the current page session and a console warning explains why. Remove that storage
key in DevTools > Application > Local Storage and refresh to reset the dataset.
Delete linked batches before degrees and linked degrees before faculties; no cascade.

For live mode, remove the variable or set it to false, restart/rebuild, and run
Spring Boot. Academic requests use the same-origin `/api/academic` proxy, which
forwards authenticated requests to the backend. API failures never become
successful mock operations. The dashboard banner identifies mock mode.

Browser checklist: navigate academic tabs; create/edit each entity; check required
fields, name lengths, duplicate names and four-digit years; inspect submission
payloads in the console; search/filter; follow cohort links; verify parent deletion
restrictions, then delete children before parents; refresh to check persistence;
repeat at a mobile viewport. Keep the backend stopped during mock testing.


## Authentication and secure routing (Ticket 4)

Set server-only `JWT_SECRET` to the same Base64-encoded signing key as the
backend's `JWT_SECRET_KEY`. Do not use `NEXT_PUBLIC_` for signing secrets.
`BACKEND_URL` defaults to `http://localhost:8080`.

The frontend forwards credentials to `POST /api/v1/auth/login` and expects
`accessToken` and optional `refreshToken`. Access JWTs must have a signature,
expiry, subject, and recognized role. Both `ROLE_SYSTEM_ADMIN` (the current backend
claim) and `SYSTEM_ADMIN` normalize to the System Admin role. Middleware protects
`/admin/*` for System Admins and `/dashboard/*` for authenticated users.

Registration links use `/auth/activate?token=...`; `/register?token=...` is also
supported for current backend emails. The token is removed from the address bar
and retained in a separate HttpOnly invitation cookie. It is submitted only to
the redemption endpoint, never treated as a login token. Successful activation
clears it and redirects to sign-in. Cookies use Secure in production; serve the
production application over HTTPS.

Run the frontend regression tests from `frontend`:

```sh
npm test
npm run lint
npm run build
```

The test script runs the academic, authentication, notice, and onboarding suites.
For the production-browser noticeboard checks, build first and run
`npm run test:ui`; set `PLAYWRIGHT_MODULE` to an installed Playwright Core module
if it is not available in Node's module resolution path.

The tests execute frontend handlers and middleware with mocked backend responses;
they do not validate backend password storage, account creation, or mail delivery.
Real sign-in requires the backend login endpoint to be available. Refresh is implemented server-side through `/api/auth/refresh` and automatically
when protected navigation has an expired access cookie. Cookies use the exact
access and refresh expirations returned by Spring Boot. Logout revokes the current
refresh token before clearing cookies. Academic API requests also pass through
server-side routes that verify the same HttpOnly session before forwarding
requests to Spring Boot.


Backend registration accepts firstName, lastName, and an 8-character-minimum
password (up to 72 UTF-8 bytes for BCrypt). University email is the login username;
there is no separate username field. Existing-account promotions require the
existing password and preserve its hash. Login and refresh return
`refreshTokenExpiresAt` as epoch seconds, in addition to the existing token fields.
The frontend refuses incomplete token responses instead of inventing lifetimes.

See `../docs/auth-review-verification.md` for real PostgreSQL, Spring Boot,
production Next.js, and browser integration test instructions and evidence.
