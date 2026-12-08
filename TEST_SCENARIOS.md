# Test Scenarios Catalogue

Total implemented scenarios: **36** across 6 test suites.

## 1. UI Automation (`tests/ui/`) — 11 Scenarios

| ID      | Tags              | Scenario                                                     | Verification Focus                                                            |
| :------ | :---------------- | :----------------------------------------------------------- | :---------------------------------------------------------------------------- |
| `UI-01` | `@Smoke @UI`      | Customer completes end-to-end appointment booking through UI | Step 1–4 wizard, confirmation page URL hash, MySQL row                        |
| `UI-02` | `@Smoke @UI`      | Service selection dynamically filters providers & metadata   | Group Workshop filters to Jane Doe; General Consultation shows both providers |
| `UI-03` | `@Smoke @UI`      | Date, timezone and time slot update booking summary          | Duration (`60 Minutes`), provider, customer & time rendered on Step 4         |
| `UI-04` | `@Regression @UI` | Mandatory field validation on Step 1 & Step 3                | `#select-service-prompt`, `.is-invalid` markers block advancing               |
| `UI-05` | `@Regression @UI` | Invalid customer email & phone number rejection              | Malformed email and phone flagged `.is-invalid`, blocks Step 4                |
| `UI-06` | `@Regression @UI` | Booked slot disappears from UI availability                  | API-seeded `11:00` slot excluded from `#available-hours`                      |
| `UI-07` | `@Regression @UI` | Provider working-hours, breaks & weekend restrictions        | Weekends `.flatpickr-disabled`; `08:30`, `13:00`, `13:30`, `17:00` excluded   |
| `UI-08` | `@Regression @UI` | Reschedule & cancel via customer manage link                 | `booking/reschedule/<hash>` updates time in DB, then cancels cleanly          |
| `UI-09` | `@Regression @UI` | Admin login validation & authentication                      | Invalid password shows `.alert`; valid login opens `/calendar`                |
| `UI-10` | `@Regression @UI` | Admin creates appointment in backend calendar modal          | Modal DateTimePicker + notify-users prompt persists row in MySQL              |
| `UI-11` | `@Regression @UI` | Admin deletes appointment from backend calendar              | FullCalendar popover delete removes row from MySQL                            |

## 2. REST API v1 Automation (`tests/api/`) — 10 Scenarios

| ID       | Tags               | Scenario                                                       | Expected Status & Validation                                                          |
| :------- | :----------------- | :------------------------------------------------------------- | :------------------------------------------------------------------------------------ |
| `API-01` | `@Smoke @API`      | Retrieve services & providers                                  | `200`, headers, Ajv validation against `serviceRecordSchema` & `providerRecordSchema` |
| `API-02` | `@Smoke @API`      | Retrieve weekday vs weekend availabilities                     | `200`, `HH:mm[]` schema on weekday, `[]` on weekend                                   |
| `API-03` | `@Smoke @API`      | Full Appointment CRUD (`POST -> GET -> PUT -> DELETE -> GET`)  | `201 -> 200 -> 200 -> 204 -> 404`, schema validation                                  |
| `API-04` | `@Regression @API` | Authentication & protected settings authorisation              | `401` missing/bad Basic/bad Bearer; `200` valid Basic; `403` `api_token` setting      |
| `API-05` | `@Regression @API` | Invalid payloads, missing fields & min duration                | `400` on missing `start`/`customerId`, `2026-02-30`, duration `< 5` min               |
| `API-06` | `@Regression @API` | Invalid & non-existent resource identifiers                    | `404` on `/appointments/9999999` GET/PUT/DELETE; `400` bad FK on POST                 |
| `API-07` | `@Regression @API` | Security regression: `PUT` body `id` cannot redirect update    | URL ID authoritative; separate appointment untouched                                  |
| `API-08` | `@Regression @API` | Collection filtering (`date`, `providerId`, `serviceId`)       | `200`, returned records strictly match query criteria                                 |
| `API-09` | `@Regression @API` | Documented API behaviour: `POST /appointments` overlap check   | Verifies REST API permits admin overlap (2x `201`)                                    |
| `API-10` | `@Regression @API` | Missing `serviceId` + `end` validation (`BUG-02`, `test.fail`) | Expects `400`; tracks real `500 Unknown or bad format (PTM)` bug                      |

## 3. MySQL Database Automation (`tests/db/`) — 5 Scenarios

| ID      | Tags              | Scenario                                     | Validation Focus                                                                   |
| :------ | :---------------- | :------------------------------------------- | :--------------------------------------------------------------------------------- |
| `DB-01` | `@Smoke @DB`      | Appointment persistence & FK joins           | `ea_appointments` joined with `ea_services` & `ea_users`, exact 60m duration       |
| `DB-02` | `@Regression @DB` | Database state after rescheduling            | `start_datetime`/`end_datetime` updated, `hash` preserved                          |
| `DB-03` | `@Regression @DB` | Database state after public cancellation     | Row removed by `id` and `hash`, zero residual appointment                          |
| `DB-04` | `@Regression @DB` | Zero unwanted records after rejected booking | Rejected weekend `booking/register` leaves 0 appointment & 0 customer rows         |
| `DB-05` | `@Regression @DB` | Interval overlap SQL detection               | Detects partial overlap `[10:30,11:00)` vs `[10:00,11:00)`; allows `[11:00,11:30)` |

## 4. Concurrency & Reliability (`tests/concurrency/`) — 6 Scenarios

| ID        | Tags                       | Scenario                                                   | Validation Focus                                                                  |
| :-------- | :------------------------- | :--------------------------------------------------------- | :-------------------------------------------------------------------------------- |
| `CONC-01` | `@Concurrency @Smoke`      | Dual-customer simultaneous UI booking race                 | Two isolated `BrowserContext`s click Submit via `Promise.all`; overlap & DB check |
| `CONC-02` | `@Concurrency @Regression` | Duplicate concurrent submission by same customer           | Simultaneous identical `booking/register` posts persist exactly 1 row             |
| `CONC-03` | `@Concurrency @Regression` | Simultaneous rescheduling of two appointments to same slot | Two `manage_mode=1` updates racing for same slot persist only 1                   |
| `CONC-04` | `@Concurrency @Regression` | Booking immediately after cancellation                     | Slot unavailable -> cancel -> immediately booked by Customer B                    |
| `CONC-05` | `@Concurrency @Regression` | Overlapping service durations & timezone consistency       | 60m booking blocks 30m `10:30` & 60m `09:30`; forced overlap rejected             |
| `CONC-06` | `@Concurrency @Regression` | 5-way HTTP burst TOCTOU race probe (`BUG-01`, `test.fail`) | Fires 5 concurrent `booking/register` requests; exposes 3x double-booking         |

## 5. End-to-End Integration (`tests/e2e/`) — 1 Scenario

| ID       | Tags          | Scenario                                                                                                                                                                                                                    |
| :------- | :------------ | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `E2E-01` | `@Smoke @E2E` | Customer books via UI -> MySQL verifies FKs & timestamps -> REST API verifies fields -> Customer reschedules via UI -> API & MySQL verify update -> Customer cancels via UI -> API (`404`) & MySQL (`null`) confirm removal |

## 6. Historical Defect Regression (`tests/regression/`) — 3 Scenarios

| ID       | Issue   | Scenario                                                                     | Status on v1.6.1 |
| :------- | :------ | :--------------------------------------------------------------------------- | :--------------- |
| `REG-01` | `#1940` | Rescheduling preselects existing date & hour and saves without hash error    | Fixed & Verified |
| `REG-02` | `#1420` | Same customer blocked from booking same multi-attendant slot twice           | Fixed & Verified |
| `REG-03` | `#1958` | Editing a working plan exception updates existing row instead of duplicating | Fixed & Verified |
