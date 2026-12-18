# Lambda Chi Alpha chapter portal

Private chapter management for Lambda Chi Alpha at Missouri S&T. The application uses Next.js, TypeScript, Tailwind, PostgreSQL, and self-hosted Supabase. PostgreSQL manages membership, workflow data, and scheduled jobs.

## Get started

- [Try the portal on your computer](docs/local-setup.md). Start with fictional data, then add a local Supabase database if you want to test real sign-in.
- [Set up the house server](docs/deployment.md). Install Docker, configure Supabase and cloud accounts, enroll the first administrators, and enable scheduled jobs.

## Development checks

Run `npm run lint`, `npm run typecheck`, `npm test`, and `npm run build`. For browser smoke tests, install Chromium with `npx playwright install chromium` and run `npm run test:browser`. The SQL checks in [supabase/tests/workflows.sql](supabase/tests/workflows.sql) use transaction-local fixtures and roll back.

## Operations

- [Backup and recovery runbook](docs/recovery.md)
- [Officer handoff and pilot checklist](docs/officer-handoff.md)
