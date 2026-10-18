---
trigger: always_on
---

# CampusCore Development Rules

You are assisting with the CampusCore university management platform.

## Architecture

This project uses a decoupled frontend/backend architecture.

Frontend:
- Next.js 14
- App Router only
- TypeScript
- React
- Tailwind CSS

Backend:
- Java 17
- Spring Boot 3
- Spring Security
- Spring Data JPA
- PostgreSQL

Project structure:
- /frontend contains all Next.js code.
- /backend contains all Spring Boot code.
- Do not mix frontend and backend code.

## Backend Rules

- All REST endpoints must begin with /api/v1/.
- Use Controller -> Service -> Repository architecture.
- Do not place business logic directly inside controllers.
- Use Spring Data JPA.
- Use proper entity relationships.
- Use DTOs for API request/response objects where appropriate.
- Use constructor dependency injection.
- Never hardcode passwords, tokens, database credentials or secrets.
- Secrets must come from environment variables.
- Do not drop or destroy database tables unless explicitly instructed.

Academic hierarchy:

Faculty
  -> Degree
      -> Batch

## Frontend Rules

- Use Next.js App Router only.
- Use TypeScript.
- Keep components reusable and modular.
- Separate pages, components, services and types.
- API calls should not be scattered throughout UI components.
- Create reusable API/service functions.
- Use Tailwind CSS.
- Avoid unnecessary external dependencies.

## Security

- Never commit secrets.
- Never expose database credentials.
- Never hardcode JWT signing secrets.
- Never disable Spring Security just to make something work.
- Authentication and authorization must be implemented deliberately.

## Git / Development Rules

- Never modify unrelated features.
- Work only on the current GitHub issue unless explicitly instructed.
- Do not rewrite another developer's module unnecessarily.
- Before changing shared configuration files, explain why the change is required.
- Do not delete working code without explaining why.
- Prefer small, reviewable changes.

## AI Behavior

Before implementing a ticket:

1. Read the ticket requirements.
2. Inspect the existing repository structure.
3. Identify files that need to change.
4. Explain the implementation plan.
5. Wait for approval before making large architectural changes.

After implementation:

1. Check for compilation errors.
2. Check imports.
3. Check affected API routes.
4. Run relevant tests.
5. Summarize every file changed.

Do not generate large unrelated features just because they might be useful later.
Implement only what the current ticket requires.