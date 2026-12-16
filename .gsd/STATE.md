# STATE — Family Health & Medication Tracker

## Current Position
- **Stage:** Phase 1 complete and verified; paused for user review before Phase 2.
- **Last Completed:** Phase 1 — monorepo, Prisma SQLite+Postgres parity schemas, initial migration, demo seed, auth + CSRF + RBAC + tenant isolation + invites + WebAuthn Passkeys + responsive web shell.
- **Next Action:** Upon user go-ahead, begin Phase 2 (Vitals Tracking).

## Environment Facts
- OS: Windows (PowerShell 5.1 — no `&&` / `||` chaining)
- Workspace: `e:\my-health-app` (no own `.git` yet; parent `E:\` has one)
- Node: `v24.13.1`, npm: `11.8.0`, pnpm: `12.18.0` (run pnpm installs with `BypassSandbox: true` per terminal sandbox rules)
- Docker: Not installed locally

## Key Decisions Summary
1. SQLite (dev/test) + Postgres-parity Prisma schema (prod)
2. pnpm monorepo (`apps/web`, `apps/api`, `packages/shared`) with Express + TS + Zod + Prisma
3. Multi-family-ready tenancy (`family_group_id` / `patient_id`), public signup off by default
4. DB-backed opaque `httpOnly` sessions + CSRF double-submit header + `bcryptjs`
5. Playwright HTML-to-PDF with inline SVG charts
6. AES-256-GCM encrypted private storage (`local`/`s3` flag) for both PDFs and medicine photos
7. Mid-day medicine adds skip earlier hours today; restart catch-up up to `correction_window_days` (default 7)
8. `PillCount.resolved_at` tracks mismatch resolution explicitly
9. SMTP via Nodemailer when configured; local dev outbox + console metadata otherwise; Twilio optional flag
10. Calm high-contrast family-healthcare UI with large tap targets & text-size toggle
11. Store original value + unit on `VitalReading`; auto-convert for display/stats/charts/PDFs
12. `pdfjs-dist` in-app canvas PDF viewer
13. Installable PWA in Phase 9 (app-shell only; never cache health data/PDFs)
14. Dedicated `git init` inside `e:\my-health-app`
15. Pause after each phase for review and testing instructions
16. Biometric fingerprint / Face ID / Windows Hello login via WebAuthn / Passkeys (`@simplewebauthn`), keeping email + password as primary/recovery (FingerprintJS excluded)
