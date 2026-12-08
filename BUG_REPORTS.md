# Defect & Reliability Investigation Report

> **Application Under Test:** Easy!Appointments `v1.6.1` (Git tag `1.6.1`, commit `d30cba6d`)  
> **Runtime Environment:** Local PHP `8.5.13` (`PHP_CLI_SERVER_WORKERS=8`) + MySQL `8.0.33` (`127.0.0.1:3306`) + Playwright `1.60.0` (Chromium)  
> **Policy:** No application business logic in `easyappointments` was modified to make tests pass. All findings below reflect genuine, reproducible SUT behaviour observed during test execution against stock `1.6.1`.

---

## Executive Summary

| Defect ID  | Title                                                                                                                | Severity     | Priority | Status in v1.6.1      | Automated Test Coverage                                                                |
| :--------- | :------------------------------------------------------------------------------------------------------------------- | :----------- | :------- | :-------------------- | :------------------------------------------------------------------------------------- |
| **BUG-01** | TOCTOU Double-Booking Race Condition in Public `Booking::register()`                                                 | **Critical** | **P0**   | **Reproduced (Open)** | `CONC-01` (UI Dual Browser, strict failure), `CONC-06` (5-way HTTP burst, `test.fail`) |
| **BUG-02** | `POST /api/v1/appointments` Returns HTTP 500 (`PTM`) Instead of HTTP 400 When `serviceId` and `end` Are Omitted      | **Medium**   | **P2**   | **Reproduced (Open)** | `API-10` (`test.fail`)                                                                 |
| **BUG-03** | `Booking::reschedule()` Crashes (`Call to a member function save() on null`) When `$config['rate_limiting'] = false` | **High**     | **P1**   | **Reproduced (Open)** | Code + log verified; reproducible whenever `rate_limiting` is disabled                 |

---

## Discovered Defects in Easy!Appointments v1.6.1

### BUG-01: TOCTOU Double-Booking Race Condition in Public `Booking::register()`

- **Defect ID:** `BUG-01`
- **Title:** Time-of-Check to Time-of-Use (TOCTOU) race condition allows multiple customers to book the same single-attendant slot simultaneously
- **Severity:** Critical (Violates core booking capacity invariant; creates conflicting clinical/business appointments)
- **Priority:** P0 (Blocker for concurrent production traffic)
- **Application Version:** Easy!Appointments `v1.6.1` (`d30cba6d`)

#### Preconditions

1. Multi-worker web server running (`PHP_CLI_SERVER_WORKERS=8` or production PHP-FPM workers >= 2).
2. Service `1` (`General Consultation`, duration `30` minutes, `attendants_number = 1`).
3. Provider `2` (`Jane Doe`) assigned to Service `1` with weekday working hours `09:00–17:00` (`Europe/Dublin`).
4. Target weekday slot `10:00:00–10:30:00` is currently free (`0` rows in `ea_appointments`).

#### Reproduction Steps

1. Open two isolated Playwright browser contexts (`contextA` and `contextB` — separate cookies/sessions/storage) at `http://127.0.0.1:8088`.
2. In both contexts independently, select `General Consultation` and `Jane Doe`, advance to Step 2, select the same future weekday and `10:00` time slot, and fill in distinct valid customer details on Step 3 (`conca@qa-reliability.local` and `concb@qa-reliability.local`).
3. Advance both browsers to Step 4 confirmation (`#book-appointment-submit` visible).
4. Trigger both confirmations simultaneously using `Promise.all([waitAndClickConfirmA, waitAndClickConfirmB])` (also reproducible with 5 concurrent HTTP `POST /index.php/booking/register` requests in `CONC-06`).
5. Inspect HTTP response status codes from `/index.php/booking/register`, confirmation pages, and rows in `ea_appointments`.

#### Expected Result

- Only **one** request succeeds (`HTTP 200`, `1` appointment persisted in MySQL).
- The losing concurrent request receives a conflict/unavailability response (`HTTP 500` or `409` with _"The requested hour is no longer available"_) and displays an unavailable-slot error to the second customer.
- `COUNT(*) = 1` in `ea_appointments` for `(id_users_provider = 2, start_datetime < '10:30:00', end_datetime > '10:00:00')`.

#### Actual Result

- Both concurrent UI browser submissions returned `HTTP 200 OK` simultaneously (`[CONC-01] Observed statuses: A=200, B=200; DB rows for slot=2; overlap=true`).
- Both browser contexts navigated to `/index.php/booking_confirmation/of/<hash>` and displayed _"Your appointment has been successfully registered!"_.
- Under 5-way burst (`CONC-06`), up to 3 overlapping rows were persisted simultaneously into `ea_appointments` for a capacity-1 slot (`HTTP statuses=[200, 200, 500, 500, 200]; MySQL rows=3`).

#### Root Cause Analysis (`Booking.php`)

In [`Booking::register()`](https://github.com/alextselegidis/easyappointments/blob/1.6.1/application/controllers/Booking.php#L448-L568):

1. Line 449 calls `$this->check_datetime_availability($appointment)` using a non-locking `SELECT` via `Availability::get_available_hours()`.
2. Between line 450 and line 567, the controller performs customer lookup/insert (`customers_model->save($customer)`), consent writes (`consents_model->save`), and formatting (`calculate_end_datetime`).
3. Line 567 calls `$this->appointments_model->save($appointment)` (`INSERT INTO ea_appointments`) outside any MySQL transaction, `GET_LOCK()`, or `SELECT ... FOR UPDATE` lock. Concurrent PHP workers both pass line 449 before either commits line 567.

#### Evidence

- **Customer A Browser Confirmation Screenshot:** [conc01-customer-a-confirmed.png](docs/screenshots/conc01-customer-a-confirmed.png)
- **Customer B Browser Confirmation Screenshot:** [conc01-customer-b-confirmed.png](docs/screenshots/conc01-customer-b-confirmed.png)
- **Automated Tests:** `CONC-01` (UI dual-browser booking race, strict failure), `CONC-03` (simultaneous `manage_mode=1` reschedule race exposing the same TOCTOU window intermittently), and `CONC-06` (5-way simultaneous HTTP burst probe, `test.fail`) in [booking-concurrency.spec.ts](tests/concurrency/booking-concurrency.spec.ts).

#### Recommended Fix

Wrap availability verification and `appointments_model->save()` inside a per-provider MySQL advisory lock (`SELECT GET_LOCK(CONCAT('ea_provider_', ?), 5)`) or serializable transaction (`BEGIN` -> `SELECT ... FOR UPDATE` on provider appointments -> availability re-check -> `INSERT` -> `COMMIT`) released cleanly in a `finally` block.

---

### BUG-02: `POST /api/v1/appointments` Returns HTTP 500 Instead of HTTP 400 When `serviceId` and `end` Are Omitted

- **Defect ID:** `BUG-02`
- **Title:** Unvalidated `calculate_end_datetime()` call triggers uncaught `DateInterval::__construct()` error (`HTTP 500`) on invalid API payload
- **Severity:** Medium (Uncaught server exception leaks internal error format and breaks REST client error contracts)
- **Priority:** P2
- **Application Version:** Easy!Appointments `v1.6.1` (`d30cba6d`)

#### Preconditions

Valid REST API authentication (Basic Auth or Bearer Token) configured.

#### Reproduction Steps

1. Send `POST /index.php/api/v1/appointments` with authenticated headers and JSON body omitting both `serviceId` and `end`:
   ```json
   {
     "providerId": 2,
     "customerId": 5
   }
   ```
2. Observe HTTP status code and response JSON body.

#### Expected Result

`HTTP 400 Bad Request` validation error indicating missing required fields (`start`, `end`/`serviceId`).

#### Actual Result

Returns `HTTP 500 Internal Server Error` with body:

```json
{
  "success": false,
  "message": "Unknown or bad format (PTM)"
}
```

#### Root Cause Analysis (`Appointments_api_v1.php`)

In [`Appointments_api_v1::store()`](https://github.com/alextselegidis/easyappointments/blob/1.6.1/application/controllers/api/v1/Appointments_api_v1.php#L219-L223):
Line 220 executes `$this->appointments_model->calculate_end_datetime($appointment)` **before** `$this->appointments_model->save($appointment)` (where schema/mandatory field validation runs). When `serviceId` is absent, duration defaults to empty string, constructing `new DateInterval('PTM')` and throwing a PHP `Exception` caught by `json_exception($e)` as HTTP 500.

#### Evidence

- **Automated Test:** `API-10` (annotated `test.fail`) in [appointments-api.spec.ts](tests/api/appointments-api.spec.ts#L432-L457).

#### Recommended Fix

Validate presence of `id_services` (or explicit `end_datetime`) and `start_datetime` via `$this->appointments_model->validate($appointment)` before attempting `calculate_end_datetime()`, returning `HTTP 400` on validation errors.

---

### BUG-03: `Booking::reschedule()` Crashes (`HTTP 500`) When `$config['rate_limiting'] = false`

- **Defect ID:** `BUG-03`
- **Title:** `Booking::reschedule()` throws `Error: Call to a member function save() on null` if rate limiting is disabled
- **Severity:** High (Completely breaks customer rescheduling for any deployment disabling built-in rate limiting)
- **Priority:** P1
- **Application Version:** Easy!Appointments `v1.6.1` (`d30cba6d`)

#### Preconditions

1. In `application/config/config.php`, set `$config['rate_limiting'] = false;` (commonly used behind NGINX/Cloudflare rate limiters).
2. A valid upcoming appointment with `hash` exists.

#### Reproduction Steps

1. Navigate to `/index.php/booking/reschedule/<appointment_hash>`.
2. Observe HTTP response and `application/logs` / `storage/logs`.

#### Expected Result

Public booking wizard opens in manage/reschedule mode with the existing appointment preselected.

#### Actual Result

Returns `HTTP 500` crash. Server log at `easyappointments/storage/logs/log-2026-12-08.php` records:

```
ERROR - 2026-12-08 01:44:09 --> Severity: error --> Exception: Call to a member function save() on null easyappointments/application/controllers/Booking.php 274
```

#### Root Cause Analysis (`Booking.php`)

In [`Booking::index()` / `reschedule()`](https://github.com/alextselegidis/easyappointments/blob/1.6.1/application/controllers/Booking.php#L273-L275):
Line 274 invokes `$this->cache->save('customer-token-' . $customer_token, ...)` directly without loading `$this->load->driver('cache')` first. When `rate_limiting = true` (stock config), `rate_limit()` loads the cache driver earlier in the request as an accidental side effect; when `rate_limiting = false`, `$this->cache` remains `null`.

#### Recommended Fix

Explicitly load `$this->load->driver('cache', ['adapter' => 'file']);` inside `Booking::__construct()` or immediately before `$this->cache->save(...)` at `Booking.php:274`. (Config in our test environment was kept at stock `$config['rate_limiting'] = true;`.)

---

## Historical GitHub Defect Investigation (`alextselegidis/easyappointments/issues`)

| Upstream Issue | Summary                                                                          | Automated Verification                                                               | Status on v1.6.1                                                                                               |
| :------------- | :------------------------------------------------------------------------------- | :----------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------- |
| **#1940**      | Rescheduling booking failed / did not preselect appointment date & time properly | `REG-01` ([historical-defects.spec.ts](tests/regression/historical-defects.spec.ts)) | **Verified Fixed** (Reschedule wizard preselects slot and saves with original `hash` preserved)                |
| **#1420**      | Multi-attendant service allowed the same customer to book the same slot twice    | `REG-02` ([historical-defects.spec.ts](tests/regression/historical-defects.spec.ts)) | **Verified Fixed** (`Booking.php:501-510` rejects duplicate customer booking on capacity-2 slot with HTTP 500) |
| **#1958**      | Updating a working-plan exception in backend created duplicate exceptions        | `REG-03` ([historical-defects.spec.ts](tests/regression/historical-defects.spec.ts)) | **Verified Fixed** (Edit + save preserves `Object.keys(exceptions).length` in `ea_users.settings`)             |
