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
