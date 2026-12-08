# Test Strategy

## 1. Objectives & Quality Goals

The **Automated Booking Reliability Framework** verifies functional correctness, API contract conformance, MySQL data integrity, and concurrency safety for **Easy!Appointments v1.6.1** configured for an Irish clinical/consulting domain (`Europe/Dublin`, `EUR`, `DMY`, 24-hour `military` time format).

Key quality risks addressed:

- **Double-Booking & Race Conditions**: Concurrent customers booking the last available slot for a single-attendant service.
- **Cross-Layer State Drift**: UI confirmation displaying success while API or MySQL stores mismatched timestamps, missing relations, or orphaned customer rows.
- **Availability & Working-Hours Bypass**: Bookings outside provider hours, during breaks, on non-working weekends, or across overlapping service durations (e.g., 30-min vs 60-min services).
- **Rescheduling & Cancellation Integrity**: Hash validation, date/time preselection, immediate slot reclamation after cancellation, and clean DB deletion.
- **API Security & Input Validation**: Authentication enforcement (Basic & Bearer), protection of sensitive settings (`api_token`), IDOR prevention (`PUT` body `id` hijacking), and schema validation.

## 2. Test Pyramid & Scope

| Layer                            | Suite               | Target Count | Execution Mode                                                          | Purpose                                                                                     |
| :------------------------------- | :------------------ | :----------: | :---------------------------------------------------------------------- | :------------------------------------------------------------------------------------------ |
| **E2E Cross-Layer**              | `tests/e2e`         |      1       | Parallel-safe (Chromium)                                                | Full customer journey verified across UI, REST API, and MySQL                               |
| **UI Functional & Admin**        | `tests/ui`          |      11      | Parallel (Chromium) + `@Smoke` on Firefox/WebKit                        | Wizard navigation, Flatpickr calendar, validation, admin calendar CRUD                      |
| **REST API v1**                  | `tests/api`         |      10      | Parallel (`API` project)                                                | CRUD, auth, negative payloads, OpenAPI Ajv schema validation                                |
| **Database Integrity**           | `tests/db`          |      5       | Serial (`DB` project)                                                   | Foreign keys, duration math, reschedule/cancel state, interval overlap SQL                  |
| **Concurrency & Reliability**    | `tests/concurrency` |      6       | Serial (`Concurrency` project, parallel inside tests via `Promise.all`) | Dual-browser race, 5-way burst TOCTOU probe, duplicate submit, reschedule race, DST/overlap |
| **Historical Defect Regression** | `tests/regression`  |      3       | Parallel (Chromium)                                                     | Real GitHub issue verification (#1940, #1420, #1958)                                        |

## 3. Environment & Test Data Strategy

- **Application Under Test**: Easy!Appointments pinned to tag `1.6.1` (`d30cba6d`).
- **Database**: MySQL 8.0.33 (`easyappointments` schema, `ea_*` tables).
- **External Integrations Disabled**: `customer_notifications = 0`, `google_sync_feature = 0`, `caldav_sync = 0`, and PHP `sendmail_path = /usr/bin/true` to keep tests fast, offline-safe, and deterministic.
- **Synthetic Entities**:
  - **Services**: `General Consultation` (30m, 1 attendant), `Extended Assessment` (60m, 1 attendant), `Group Workshop` (45m, 2 attendants).
  - **Providers**: `Jane Doe` (Services 1, 2, 3) and `Liam Murphy` (Services 1, 2), Mon–Fri `09:00–17:00` with `13:00–14:00` lunch break, Sat–Sun off (`Europe/Dublin`).
  - **Per-Test Isolation**: Every test creates unique customers (`@qa-reliability.local`) and allocates dedicated future weekday dates via `TestDataFactory`.

## 4. Defect Classification & Honesty Policy

- **Application Defect (`BUG-*`)**: Behaviour contradicting Easy!Appointments invariants or HTTP standards (e.g., `CONC-06` persisting 3 overlapping single-capacity appointments under 5-way burst; `API-10` returning HTTP `500` instead of `400` when `serviceId` & `end` are omitted). Tracked explicitly with `test.fail(...)` and full evidence in `BUG_REPORTS.md`—never masked or patched in SUT code.
- **Test Defect**: Brittle locators, race conditions in test setup, or incorrect expected strings—fixed in the framework.
- **Environmental Problem**: Proxy interference (`HTTP_PROXY` hijacking `127.0.0.1`), global IP rate limiting (`429`), or missing PHP extensions—handled via clean test-environment configuration (`NO_PROXY`, rate-limit cache reset).

## 5. Cross-Browser & CI/CD Policy

- **PR / Local Gate**: `npm run typecheck`, `npm run lint`, `npm run format:check`, and `npm test` (Chromium + API + DB + Concurrency).
- **Cross-Browser Smoke**: `npm run test:cross-browser` runs `@Smoke` UI scenarios across **Chromium**, **Firefox**, and **WebKit**.
- **Artifacts**: Screenshots, video recordings, Playwright traces (`retain-on-failure`), HTML report, Ortoni report, and Allure results.
