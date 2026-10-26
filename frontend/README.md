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
Spring Boot. NEXT_PUBLIC_API_URL optionally sets the API URL (default:
http://localhost:8080/api/v1). API failures never become successful mock operations.
The dashboard banner identifies mock mode.

Browser checklist: navigate academic tabs; create/edit each entity; check required
fields, name lengths, duplicate names and four-digit years; inspect submission
payloads in the console; search/filter; follow cohort links; verify parent deletion
restrictions, then delete children before parents; refresh to check persistence;
repeat at a mobile viewport. Keep the backend stopped during mock testing.
