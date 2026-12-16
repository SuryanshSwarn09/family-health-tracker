# SPEC — Family Health & Medication Tracker

Status: FINALIZED
Last Updated: 2026-12-16

> Approved by user via `implementation_plan.md`. All implementation follows this spec and `PROJECT_RULES.md`.

## 1. Product Goal & Safety Disclaimer
A secure, mobile-first web application where a patient and up to 3 family members (configurable limit) can:
- Record blood pressure and other vital signs over time.
- Maintain a list of current medicines, schedules, and pause periods.
- Track stock levels, days remaining, expiry dates, and refill history.
- View a read-only daily medicine timetable where doses are recorded **automatically** at their scheduled time plus grace period (zero daily taps required).
- Receive early, deduplicated alerts (in-app, email, optional SMS/WhatsApp).
- Generate A4 PDF health reports and store every report immutably in an encrypted Report Library.

Mandatory disclaimer (shown on Dashboard and every PDF report):
> "This app records information you enter and estimates medicine use. It does not replace advice from your doctor or pharmacist. In an emergency, call your local emergency number."

Mandatory pause disclaimer (shown on the Pause Medicine form):
> "Pausing here only stops automatic tracking. Follow your doctor's instructions about stopping or restarting this medicine."

Non-negotiable safety rules:
1. A normal day requires **zero action** from the patient. Never add per-dose "Taken" buttons or daily check-ins.
2. Adherence is always computed as **Estimated** and displayed with its confidence level (High / Medium / Low).
3. Auto-recorded timetable rows always display `"Recorded automatically"`.
4. Emergency symptoms and BP crisis warnings never depend on automated schedulers and show emergency guidance immediately before continuing.
5. Do not hardcode medical thresholds, secrets, API keys, or demo passwords.
6. Never auto-delete a report without a retention warning sent at least 30 days earlier.

## 2. Architecture Decisions (Locked via `/grill-me`)
- **Repository:** Dedicated `git init` inside `e:\my-health-app` (isolated from parent `E:\` repo).
- **Monorepo:** `pnpm` workspaces (`apps/web`, `apps/api`, `packages/shared`).
- **Database:** Prisma ORM with SQLite (`apps/api/prisma/schema.prisma`) for local dev/tests and a parity PostgreSQL schema (`apps/api/prisma/schema.postgres.prisma`) for production (no Postgres-only column types).
- **Tenancy:** Multi-family-ready schema scoped by `family_group_id` / `patient_id` with server-side tenant + role enforcement on every endpoint. Public self-registration disabled by default (`ALLOW_PUBLIC_SIGNUP=false`).
- **Auth & Sessions:** DB-backed opaque session tokens (`httpOnly`, `SameSite=Lax`, `Secure` in prod) HMAC-SHA256 hashed at rest using `SESSION_SECRET`, double-submit CSRF token (`X-CSRF-Token`), and `bcryptjs` password hashing (pure JS, Windows-safe). **Real biometric fingerprint / Face ID / Windows Hello login via WebAuthn / Passkeys** (`@simplewebauthn/server` + `@simplewebauthn/browser`, `userVerification: "required"`, DB-backed single-use challenges, replay/counter checks, email + password kept as primary/recovery). Browser fingerprinting (`@fingerprintjs/fingerprintjs`) is explicitly excluded because it is not biometric authentication.
- **PDF Generation:** Server-side Playwright HTML-to-PDF with inline SVG trend charts, `@page` A4 layout, exact page numbering, and `pdf-lib` page counting. Uses `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` if set (supports installed Chrome/Edge) or Playwright Chromium.
- **PDF Viewer:** `pdfjs-dist` canvas viewer inside the app (reliable on mobile and desktop).
- **Storage & Encryption:** Private storage adapter (`STORAGE_DRIVER=local|s3`) with AES-256-GCM envelope encryption using `REPORT_ENCRYPTION_KEY` for **both** PDF reports and optional medicine photos (JPG/PNG/WebP, max 5 MB). No public file URLs. Plaintext SHA-256 verified on every report download/preview.
- **Scheduler Semantics:** Timezone- and DST-aware (`luxon`). Doses generated only for `scheduled_at >= max(medicine.start_date, medicine.created_at)` when added mid-day. On restart, catches up unrecorded doses up to `correction_window_days` (default 7 days) idempotently.
- **Pill Count Mismatch Resolution:** `PillCount` tracks `resolved_at` and `resolution_note`. `"Miscounted"` allows recount; `"Missed/Extra"` opens corrections and offers `"Mark resolved"`; `"Not sure"` stays unresolved (Low confidence) until explicitly resolved or a newer count matches within tolerance.
- **Unit Conversion:** Store original entered value + unit on every `VitalReading`. Convert automatically (`mg/dL <-> mmol/L`, `kg <-> lb`, `°C <-> °F`) for charts, stats, and PDFs in the patient's preferred unit.
- **Email & SMS:** Nodemailer SMTP when `SMTP_HOST` is configured; automatic local dev outbox (metadata logs + file outbox + dev-only preview endpoint disabled in production) when unconfigured. Twilio SMS/WhatsApp behind `TWILIO_ENABLED=false`.
- **UI Design:** Calm, high-contrast family-healthcare palette (clean light canvas, deep teal/slate primary, 44–48px tap targets, clear AHA semantic BP badges, Standard/Large/XL text size toggle, `react-i18next` structure with English strings).
- **PWA:** Installable PWA in Phase 9 (manifest + icons + app-shell service worker that **never** caches health API responses or PDFs).
- **Review Cadence:** Pause after each of Phases 1–9 with test results, summary, and how-to-test steps before starting the next phase.

## 3. Core Functional Scope
Covers all sections of the brief:
- Section 3: Users, login, roles (`patient`, `caregiver`, `viewer`), configurable family cap (default 4), email invites, forgot password, change password, rate limiting, audit trail.
- Section 5: Vitals (BP bundled with pulse, HR, weight, blood sugar, temp, SpO2, plus custom types), plausible-range confirmation warnings, AHA 2017 BP classification from configurable thresholds, quick-entry BP button, sorted/filtered history table, CSV export.
- Section 6: Dashboard (today summary, alerts panel, report-a-symptom button, medicine summary), trend charts (7/30/90/custom, normal bands, avg/min/max).
- Sections 7 & 7A: Server-side A4 PDF report builder + immutable Report Library (versioning, AES-256-GCM storage, SHA-256 download check, preview/download/ZIP/rename/note/share/pin/soft-delete 30-day trash/restore/retention with 30-day advance warning, idempotent monthly auto report with 3×1h retry, backup & restore scripts).
- Sections 8 & 9: Medicines CRUD, schedule entries, duplicate name+strength warning, optional encrypted photo upload, pause (all or single medicine), stop, soft delete.
- Section 10: Fully automatic idempotent dose scheduler (`scheduled`, `due`, `auto_taken`, `missed`, `skipped`, `late`, `extra`, `paused`), grace period (default 60m), once-only corrections with stock ledger reversal (`correction_window_days`, default 7), read-only timetable & weekly calendar, optional weekly stock count (`±2 units` or `±5%`), estimated adherence & confidence level, symptom log with emergency-first modal gate, doctor visit prep notes.
- Section 11: Inventory & restock, daily usage, days remaining, run-out date, mark as ordered, record refill, manual adjustments, full `StockLedger`, expiry tracking (default 30 days).
- Section 12: Alerts engine (13 alert types, severities, dedupe keys, hourly + post-stock-change execution, auto-resolve on refill), notification center, per-user preferences, alert log & acknowledge.
- Section 13: Patient profile & settings, per-user settings, family member management, audit log, full data export & account deletion.

## 4. Verification & Test Matrix
- **Unit tests (Vitest):** BP classification (including boundary & Crisis precedence), unit conversion, stock & days-remaining calculation, auto-taken grace rule, mid-day add & catch-up window, idempotent double-run, once-only stock reversal on correction, pause period suppression, pill count tolerance & resolution, estimated adherence excluding pauses, confidence level transitions, alert deduplication, AES-256-GCM round-trip & SHA-256 integrity check.
- **API integration tests (Supertest + isolated SQLite DB):** auth/CSRF/rate-limit, WebAuthn challenge expiry / single-use replay rejection / owner-only passkey delete / `must_change_password` gate, Viewer read+download / no delete, Caregiver generate / no delete, Patient delete/restore, cross-family tenant isolation, emergency symptom creates Critical alert, report download writes AuditLog & catches tampered file, encrypted medicine photo route requires auth.
- **End-to-end test (Playwright):** login → add BP reading → add medicine → trigger scheduler auto-record → stock decreases → correction reverses decrement once → generate PDF report → appears in Library → download & checksum verify.
- **Backup/restore test:** run backup script (DB + encrypted reports), verify restore into temp directory and confirm SHA-256 integrity.
