# Automated Booking Reliability Framework (`automated-booking-reliability-framework`)

> Production-style End-to-End QA Automation, API Contract Validation, MySQL Integrity Verification, and Concurrency Reliability Suite targeting **Easy!Appointments `v1.6.1`** (`alextselegidis/easyappointments`), built with **Playwright** and **TypeScript**.

- **Author:** Karthik Kota ([github.com/kota29](https://github.com/kota29))
- **Adapted From:** [`akshayp7/playwright-typescript-playwright-test`](https://github.com/akshayp7/playwright-typescript-playwright-test) (MIT License preserved)
- **System Under Test:** [`alextselegidis/easyappointments`](https://github.com/alextselegidis/easyappointments) (`v1.6.1`, commit `d30cba6d`)

---

## 1. Project Objectives

Appointment scheduling platforms fail in subtle ways under concurrent traffic: double-booked capacity-1 slots, stale frontend availability caches, broken validation contracts, and orphaned relational records. Rather than only automating "happy path" browser clicks, this framework validates **full-stack booking reliability** across four synchronized layers:

1. **Public & Admin UI Automation (Playwright + Page Object Models):** Booking wizard flows, Flatpickr calendar rules, mandatory field & format validation, rescheduling/cancellation via customer manage links, and administrator login/calendar CRUD.
2. **REST API Contract & Security Testing (`APIRequestContext` + Ajv):** CRUD lifecycle, Basic & Bearer authentication, protected setting authorization (`403`), malformed/missing field validation (`400`), OpenAPI/JSON schema checks, and PUT ID-hijack prevention.
3. **MySQL Relational Integrity (`mysql2`):** Parameterised queries verifying foreign keys (`ea_appointments`, `ea_users`, `ea_services`), exact interval arithmetic, reschedule hash preservation, cancellation cleanup, rejected-booking non-persistence, and half-open interval overlap detection (`start < reqEnd AND end > reqStart`).
4. **Concurrency & Race-Condition Engineering:** Isolated dual-browser `Promise.all` booking races, 5-way burst HTTP concurrency probes, duplicate customer guards, simultaneous reschedule races, immediate post-cancellation slot reclamation, and historical upstream defect regression (`#1940`, `#1420`, `#1958`).

---

## 2. Technology Stack

| Layer                            | Technology                                                                                     | Purpose                                                                                         |
| :------------------------------- | :--------------------------------------------------------------------------------------------- | :---------------------------------------------------------------------------------------------- |
| **Test Runner & Browser Engine** | Playwright Test `^1.60.0` (Chromium, Firefox, WebKit)                                          | Cross-browser UI, isolated browser contexts, `APIRequestContext`, traces & video on failure     |
| **Language & Static Analysis**   | TypeScript `^6.0.3` (`strict: true`), ESLint `^9.39.2`, Prettier `^3.8.1`                      | Type-safe Page Objects, DTO interfaces, lint & formatting enforcement                           |
| **API Schema Validation**        | Ajv `^8.18.0`                                                                                  | Strict JSON Schema validation against Easy!Appointments API payloads                            |
| **Database Layer**               | `mysql2` `^3.22.0` (`mysql2/promise` pool)                                                     | Parameterised queries against MySQL `8.0.33` (`dateStrings: true` for UTC/local accuracy)       |
| **Reporting & Logging**          | Playwright HTML Report, Ortoni Report (`ortoni-report`), Allure (`allure-playwright`), Winston | Multi-format execution reports, screenshots, and structured console/file logs (`logs/info.log`) |
| **Containers & CI/CD**           | Docker, Docker Compose, GitHub Actions, Jenkinsfile                                            | Reproducible multi-service SUT + MySQL + test runner pipelines                                  |

---

## 3. Architecture Diagram

```mermaid
flowchart TB
    subgraph Framework["Playwright + TypeScript Reliability Framework"]
        Fixtures["lib/BaseTest.ts (Isolated Fixtures + Auto DB Cleanup)"]
        Factory["utils/TestDataFactory.ts (Unique Synthetic Customers & Project-Shifted Weekdays)"]
        POM["pageFactory/pageRepository/ (BookingPage, AdminLoginPage, AdminCalendarPage)"]
        APIClient["lib/EasyAppointmentsApiClient.ts + lib/APIActions.ts (Ajv Schemas)"]
        DBLib["lib/DBActions.ts (mysql2 Parameterised Pool)"]
        Tests["tests/{ui,api,db,concurrency,e2e,regression}/*.spec.ts (36 Scenarios)"]

        Tests --> Fixtures
        Fixtures --> Factory
        Fixtures --> POM
        Fixtures --> APIClient
        Fixtures --> DBLib
    end

    subgraph SUT["Easy!Appointments v1.6.1 Stack"]
        App["Easy!Appointments Web & REST API (:8088)"]
        Cache["storage/cache/ (Rate-Limit Guard)"]
        MySQL[("MySQL 8.0.33 (:3306 / easyappointments)")]

        POM -->|HTTP / Browser Contexts| App
        APIClient -->|REST API v1| App
        App -->|CodeIgniter Queries| MySQL
        DBLib -->|Direct SQL Verification & Cleanup| MySQL
        Fixtures -.->|Global Setup & Per-Test Rate-Limit Reset| Cache
    end

    subgraph Reports["Execution Artifacts"]
        Ortoni["html-report/OrtoniHtmlReport.html"]
        PWReport["playwright-report/index.html"]
        Allure["allure-results/"]
        Logs["logs/info.log"]
    end

    Tests --> Ortoni
    Tests --> PWReport
    Tests --> Allure
    Tests --> Logs
```

---

## 4. Installation Instructions

### Prerequisites

- Node.js `>= 20.0.0` and `npm`
- Running **Easy!Appointments `v1.6.1`** instance + **MySQL `8.0+`** (either via Docker Compose below, or local PHP `8.2+` + MySQL `8.0`)

### Local Setup

```bash
# 1. Clone this repository
git clone https://github.com/kota29/automated-booking-reliability-framework.git
cd automated-booking-reliability-framework

# 2. Install dependencies & Playwright browsers
npm ci
npx playwright install chromium firefox webkit

# 3. Configure environment variables
cp .env.example .env
# Edit .env to match your local URL, admin credentials, API bearer token, and MySQL connection

# 4. Verify database schema & synthetic seed data before running suites
# See seed configuration & global-setup connectivity check:
npm run typecheck
npm run lint
```

### Synthetic Seeded Baseline (`easyappointments` DB)

All tests preserve seeded baseline records and isolate mutations using per-test future weekday offsets and automatic `afterEach` cleanup in [BaseTest.ts](lib/BaseTest.ts):

- **Services:** `1` (`General Consultation`, 30m, 1 attendant), `2` (`Extended Assessment`, 60m, 1 attendant), `3` (`Group Workshop`, 45m, 2 attendants)
- **Providers:** `2` (`Jane Doe`, services `[1,2,3]`), `4` (`Liam Murphy`, services `[1,2]`), Mon–Fri `09:00–17:00` with `13:00–14:00` break (`Europe/Dublin`)
- **Customers:** `5` (`Aoife Byrne`), `6` (`Conor Walsh`), plus dynamic per-test synthetic customers (`@qa-reliability.local`)

---

## 5. Docker Setup

The repository includes a multi-container [docker-compose.yml](docker-compose.yml) and Playwright test runner [Dockerfile](Dockerfile) for containerized execution:

```bash
# Start MySQL 8.0, Easy!Appointments v1.6.1, and execute tests in Docker
docker compose up --build --abort-on-container-exit --exit-code-from playwright-tests
```

_(Note: See [Known Limitations](#10-known-limitations) regarding local macOS host environment vs Docker CI execution.)_

---

## 6. Test Execution Commands

| Command                                                     | Scope                                                                        |
| :---------------------------------------------------------- | :--------------------------------------------------------------------------- |
| `npm test`                                                  | Runs all 36 tests across `Chromium`, `API`, `DB`, and `Concurrency` projects |
| `npm run test:smoke`                                        | Fast `@Smoke` subset across `Chromium`, `API`, and `DB`                      |
| `npm run test:cross-browser`                                | `@Smoke` suite across `Chromium`, `Firefox`, and `WebKit`                    |
| `npm run test:ui`                                           | Runs the 11 UI scenarios (`tests/ui/`)                                       |
| `npm run test:e2e`                                          | Runs the full cross-layer UI -> API -> MySQL lifecycle (`tests/e2e/`)        |
| `npm run test:api`                                          | Runs the 10 REST API contract & security scenarios (`tests/api/`)            |
| `npm run test:db`                                           | Runs the 5 MySQL integrity scenarios (`tests/db/`)                           |
| `npm run test:concurrency`                                  | Runs the 6 race-condition & reliability scenarios (`tests/concurrency/`)     |
| `npm run test:defect-regression`                            | Runs the 3 historical Easy!Appointments GitHub defect regressions            |
| `npm run typecheck && npm run lint && npm run format:check` | Static TypeScript, ESLint, and Prettier verification                         |
| `npm run report:html` / `npm run report:allure`             | Opens generated HTML / Allure reports                                        |

---

## 7. CI/CD Configuration

- **GitHub Actions ([playwright.yml](.github/workflows/playwright.yml)):** Installs dependencies, starts MySQL 8.0 and Easy!Appointments services, waits for health checks, runs `typecheck`, `lint`, and Playwright suites, and uploads HTML/Allure/trace artifacts on failure.
- **Jenkins ([Jenkinsfile](Jenkinsfile)):** Declarative multi-stage pipeline (`Checkout & Env` -> `Static Quality Gates` -> `Smoke` -> `Full Reliability Suite` -> `Cross-Browser` -> `Archive Reports`).

---

## 8. Actual Observed Test Execution Results

All results below were observed directly against **Easy!Appointments `v1.6.1`** (`PHP 8.5.13` with `PHP_CLI_SERVER_WORKERS=8` + `MySQL 8.0.33`). In strict adherence to honest QA reporting, **no SUT business logic was patched to hide defects**.

### Static Analysis (`npm run typecheck && npm run lint && npm run format:check`)

- `npx tsc --noEmit`: **0 errors** (TypeScript `strict: true`)
- `npx eslint .`: **0 errors, 0 warnings**
- `npx prettier --check`: Verified clean formatting across TypeScript, JSON, JS, and Markdown files

### Primary Reliability Suite (`npm test` — 36 Tests, 46s)

| Project / Suite                                | Total  | Passed | Known Defect (`test.fail`) |  Genuine Failure  | Observed Notes                                                                                                                                                                                                                          |
| :--------------------------------------------- | :----: | :----: | :------------------------: | :---------------: | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Chromium — UI** (`UI-01`..`UI-11`)           |   11   | **11** |             0              |         0         | All booking wizard, validation, reschedule/cancel, unavailable slot & admin tests passed                                                                                                                                                |
| **Chromium — E2E** (`E2E-01`)                  |   1    | **1**  |             0              |         0         | Full UI book -> MySQL -> API -> UI reschedule -> API/DB -> UI cancel -> DB cleanup (`14675ms`)                                                                                                                                          |
| **Chromium — Regression** (`REG-01`..`REG-03`) |   3    | **3**  |             0              |         0         | Historical GitHub issues `#1940`, `#1420`, `#1958` verified fixed in `v1.6.1`                                                                                                                                                           |
| **REST API** (`API-01`..`API-10`)              |   10   | **9**  |      **1** (`API-10`)      |         0         | `API-10` deterministically tracks **BUG-02** (`HTTP 500 Unknown or bad format (PTM)` when `serviceId` and `end` omitted)                                                                                                                |
| **MySQL DB** (`DB-01`..`DB-05`)                |   5    | **5**  |             0              |         0         | Foreign keys, timestamps, cancellation delete, rollback purity & interval overlap verified                                                                                                                                              |
| **Concurrency** (`CONC-01`..`CONC-06`)         |   6    | **4**  |     **1** (`CONC-06`)      | **1** (`CONC-01`) | `CONC-01` **genuinely failed (`7268ms`)** exposing **BUG-01** (`A=200, B=200; DB rows=2`). `CONC-03` also intermittently reproduces **BUG-01** under `manage_mode=1`; `CONC-06` probes **BUG-01** with a 5-way HTTP burst (`test.fail`) |
| **Total (`npm test`)**                         | **36** | **33** |           **2**            |       **1**       | **Genuine Critical race condition (`BUG-01`) caught live; zero test/env failures**                                                                                                                                                      |

### Cross-Browser `@Smoke` Execution

- **`Chromium` + `WebKit` parallel (`@Smoke`):** **8 / 8 passed (`30.0s`)** — `E2E-01`, `UI-01`, `UI-02`, `UI-03` verified across both engines using project-scoped weekday isolation.
- **`Firefox`:** Timed out during local macOS sandbox binary startup (`firefox-1522` Nightly `browserType.launch: Timeout 8000ms exceeded`); intended for Linux Docker / GitHub Actions CI execution.

> Full reproduction steps, root-cause source links, server error logs, and MySQL/HTTP evidence for `BUG-01`, `BUG-02`, and `BUG-03` are documented in [BUG_REPORTS.md](BUG_REPORTS.md).

---

## 9. Screenshots and Report Examples

| Artifact                         | Description                                                                                                          | Screenshot                                                                        |
| :------------------------------- | :------------------------------------------------------------------------------------------------------------------- | :-------------------------------------------------------------------------------- |
| **Public Booking Wizard**        | Easy!Appointments Step 2 datepicker & live slot availability (`Jane Doe`)                                            | ![Booking Wizard Step 2](docs/screenshots/booking-wizard-step2.png)               |
| **Admin Calendar UI**            | Authenticated backend calendar management view                                                                       | ![Admin Calendar](docs/screenshots/admin-calendar.png)                            |
| **BUG-01 Evidence (Customer A)** | `CONC-01` browser context A receives _"appointment has been successfully registered!"_                               | ![CONC-01 Customer A Confirmed](docs/screenshots/conc01-customer-a-confirmed.png) |
| **BUG-01 Evidence (Customer B)** | `CONC-01` simultaneous browser context B **also** receives confirmation for the same capacity-1 slot (`DB rows = 2`) | ![CONC-01 Customer B Confirmed](docs/screenshots/conc01-customer-b-confirmed.png) |
| **Ortoni HTML Report**           | Generated interactive execution summary after the 36-test suite run                                                  | ![Ortoni HTML Report](docs/screenshots/ortoni-html-report.png)                    |

---

## 10. Known Limitations

1. **Local Execution Fallback vs Docker Daemon:** The macOS sandbox environment where the framework was built and executed did not have Docker installed, so Easy!Appointments `v1.6.1` ran natively via PHP `8.5.13` (`PHP_CLI_SERVER_WORKERS=8`) + MySQL `8.0.33` while [Dockerfile](Dockerfile) and [docker-compose.yml](docker-compose.yml) remain ready for containerized Linux/CI runners.
2. **macOS Sandboxed Firefox Nightly Launch Timeout:** Playwright's `firefox-1522` Nightly build times out launching in headless mode inside this macOS sandbox (`Timeout 8000ms exceeded`). Chromium and WebKit execute cleanly locally (`8/8` `@Smoke` pass), and Firefox runs in Ubuntu CI/Docker.
3. **Rate-Limiting Test Hygiene:** Easy!Appointments enforces an IP-based `100 req / 120s` limit and `5 cancellations / 10m` limit via file cache (`storage/cache`). When `EA_STORAGE_CACHE_DIR` is configured in local `.env`, `BaseTest` clears stale rate-limit cache files between tests while keeping `$config['rate_limiting'] = true;` intact in the SUT (`BUG-03` prevents simply turning it off because `Booking::reschedule()` relies on it to initialize `$this->cache`).
4. **SUT Concurrency Non-Determinism (`CONC-03`):** Because PHP worker scheduling is non-deterministic at sub-millisecond timing, a 2-request simultaneous reschedule (`CONC-03`) may pass (`1` row, `200`/`500`) on one run and fail (`2` rows, `200`/`200`) on another when hitting the `BUG-01` TOCTOU race window.

---

## 11. Original Repository Attribution & License

- Preserves the original **MIT License** ([LICENSE](LICENSE)) from [`akshayp7/playwright-typescript-playwright-test`](https://github.com/akshayp7/playwright-typescript-playwright-test) (`Copyright (c) 2021 akshayp7`).
- **Inherited vs New Engineering:**
  - _Inherited & Adapted:_ Base Playwright configuration structure, reporter integration (`CustomReporterConfig.ts`, `ortoni-report`, `allure-playwright`), `WebActions` & `APIActions` scaffolding.
  - _New Contributions:_ Domain Page Objects (`BookingPage`, `AdminLoginPage`, `AdminCalendarPage`), parameterised `mysql2` database layer (`DBActions`), typed Easy!Appointments API client + Ajv OpenAPI schema validation, isolated `TestDataFactory` with automatic cleanup, 36 domain tests across UI/E2E/API/DB/Concurrency/Historical Regression, Docker Compose, GitHub Actions, Jenkinsfile, and genuine defect investigations (`BUG-01..BUG-03`).

---

## 12. Project Documentation

- [README.md](README.md) — Architecture overview, setup instructions, CI/CD, execution results & screenshots
- [TEST_STRATEGY.md](TEST_STRATEGY.md) — Risk-based scope, test pyramid, concurrency methodology, and defect triage rules
- [TEST_SCENARIOS.md](TEST_SCENARIOS.md) — Complete 36-scenario traceability matrix across UI, API, DB, E2E, Concurrency, and Regression
- [BUG_REPORTS.md](BUG_REPORTS.md) — Detailed defect reports (`BUG-01`, `BUG-02`, `BUG-03`) + historical upstream issues (`#1940`, `#1420`, `#1958`)
