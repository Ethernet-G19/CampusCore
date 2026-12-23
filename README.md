# CampusCore

University Management Platform.

## Project Structure

```
CampusCore/
├── backend/    # Spring Boot 3.5.5 · Java 25 · Maven
└── frontend/   # Next.js 14 · TypeScript · App Router · Tailwind CSS
```

## Backend

**Stack:** Spring Boot 3.5.5, Java 25, Maven, PostgreSQL, Spring Security, Spring Data JPA

```bash
cd backend
./mvnw spring-boot:run
```

> Database configuration is handled in Ticket #1.

## Frontend

**Stack:** Next.js 14, TypeScript, App Router, Tailwind CSS

```bash
cd frontend
npm install
npm run dev
```

Runs on [http://localhost:3000](http://localhost:3000).

## API

All REST endpoints are prefixed with `/api/v1/`.

Backend runs on port `8080`.

### Passwordless IAM

- `POST /api/v1/admin/appoint-faculty-admin` — System Admin invites a Faculty Admin.
- `POST /api/v1/admin/appoint-rep` — Faculty Admin appoints a Main Rep; Main Rep appoints a Sub Rep.
- `POST /api/v1/admin/invite-student` — Main Rep invites a student to their assigned batch.
- `POST /api/v1/admin/invite-students/bulk` — Authorized onboarding managers send scoped bulk student invitations.
- `POST /api/v1/admin/invitations/resend` and `/api/v1/admin/invitations/cancel` — Resend or invalidate an active pending invitation by email. Resending rotates the token, so the prior link stops working.
- `POST /api/v1/auth/magic-link/redeem` — Redeems the email link and returns access and refresh tokens.
- `POST /api/v1/auth/refresh` — Rotates an active refresh token and returns a new token pair.

Set `JWT_SECRET_KEY` to a private Base64-encoded key of at least 256 bits before starting the backend. Configure `MAIL_HOST`, `MAIL_PORT`, `MAIL_USERNAME`, and `MAIL_PASSWORD` for the SMTP provider. SMTP connection, read, and write timeouts default to 10 seconds and can be overridden with `MAIL_SMTP_CONNECTION_TIMEOUT`, `MAIL_SMTP_READ_TIMEOUT`, and `MAIL_SMTP_WRITE_TIMEOUT` (milliseconds).

Resend and cancel use the same role-specific invitation permissions and organizational scope as the original invite.
