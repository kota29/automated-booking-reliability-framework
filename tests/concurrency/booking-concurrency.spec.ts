import test from '@lib/BaseTest';
import { expect } from '@playwright/test';
import { BookingPage } from '@pages/BookingPage';
import { ApiAppointment, ApiCustomer } from '@lib/EasyAppointmentsApiClient';

test.describe('Concurrency & Booking Reliability Suite', () => {
  test(
    'CONC-01: Simultaneous dual-customer UI booking race on single-capacity slot',
    { tag: ['@Concurrency', '@Smoke'] },
    async ({ browser, dataFactory, db }) => {
      const targetDate = dataFactory.getFutureWeekday(3, 28);
      const targetTime = '10:00';
      const customerA = dataFactory.buildCustomer('conca');
      const customerB = dataFactory.buildCustomer('concb');

      // Create two completely isolated browser contexts (independent cookies, sessions, localStorage)
      const contextA = await browser.newContext();
      const contextB = await browser.newContext();
      const pageA = await contextA.newPage();
      const pageB = await contextB.newPage();

      const bookingA = new BookingPage(pageA, contextA);
      const bookingB = new BookingPage(pageB, contextB);

      try {
        await test.step('Prepare both customers up to Step 4 confirmation for the identical slot', async () => {
          await Promise.all([bookingA.open(), bookingB.open()]);
          await Promise.all([
            bookingA.chooseServiceAndProvider('General Consultation', 'Jane Doe'),
            bookingB.chooseServiceAndProvider('General Consultation', 'Jane Doe'),
          ]);
          await Promise.all([bookingA.proceedFromStep1(), bookingB.proceedFromStep1()]);
          await Promise.all([bookingA.selectDate(targetDate), bookingB.selectDate(targetDate)]);
          await Promise.all([
            bookingA.selectTimeSlot(targetTime),
            bookingB.selectTimeSlot(targetTime),
          ]);
          await Promise.all([bookingA.proceedFromStep2(), bookingB.proceedFromStep2()]);
          await Promise.all([
            bookingA.fillCustomerDetails(customerA),
            bookingB.fillCustomerDetails(customerB),
          ]);
          await Promise.all([bookingA.proceedFromStep3(), bookingB.proceedFromStep3()]);
        });

        let startA = 0;
        let endA = 0;
        let startB = 0;
        let endB = 0;
        let statusA = 0;
        let statusB = 0;
        let bodyA: Record<string, unknown> = {};
        let bodyB: Record<string, unknown> = {};

        await test.step('Fire both confirmation submissions simultaneously with Promise.all', async () => {
          const clickWithTiming = async (
            page: typeof pageA,
            booking: BookingPage,
          ): Promise<{
            start: number;
            end: number;
            status: number;
            body: Record<string, unknown>;
          }> => {
            const respPromise = page.waitForResponse((res) =>
              res.url().includes('booking/register'),
            );
            const start = Date.now();
            await booking.confirmSubmitButton.click();
            const resp = await respPromise;
            const end = Date.now();
            const body = (await resp.json().catch(() => ({}))) as Record<string, unknown>;
            return { start, end, status: resp.status(), body };
          };

          const [resA, resB] = await Promise.all([
            clickWithTiming(pageA, bookingA),
            clickWithTiming(pageB, bookingB),
          ]);

          startA = resA.start;
          endA = resA.end;
          statusA = resA.status;
          bodyA = resA.body;

          startB = resB.start;
          endB = resB.end;
          statusB = resB.status;
          bodyB = resB.body;
        });

        await test.step('Verify execution overlap and inspect MySQL capacity integrity', async () => {
          const overlapped = startA <= endB && startB <= endA;
          expect(
            overlapped,
            `Requests did not overlap: A=[${startA},${endA}], B=[${startB},${endB}]`,
          ).toBe(true);

          if (typeof bodyA.appointment_id === 'number') {
            dataFactory.trackAppointment(bodyA.appointment_id);
          }
          if (typeof bodyB.appointment_id === 'number') {
            dataFactory.trackAppointment(bodyB.appointment_id);
          }

          const slotAppointments = await db.getOverlappingAppointments(
            2,
            `${targetDate} 10:00:00`,
            `${targetDate} 10:30:00`,
          );

          // Track all persisted rows for cleanup regardless of pass/fail
          for (const row of slotAppointments) {
            dataFactory.trackAppointment(row.id);
          }

          const successes = [statusA, statusB].filter((s) => s === 200).length;
          console.log(
            `[CONC-01] Observed statuses: A=${statusA}, B=${statusB}; DB rows for slot=${slotAppointments.length}; overlap=${overlapped}`,
          );

          // Strict reliability invariant: single-attendant slot MUST NEVER allow > 1 booking
          expect(
            successes,
            `Race condition detected! Both concurrent requests succeeded (A=${statusA}, B=${statusB}).`,
          ).toBeLessThanOrEqual(1);
          expect(
            slotAppointments.length,
            `Double booking in MySQL! Found ${slotAppointments.length} overlapping rows for single-capacity slot.`,
          ).toBe(1);
        });
      } finally {
        await contextA.close();
        await contextB.close();
      }
    },
  );

  test(
    'CONC-02: Duplicate booking submissions by the same customer are rejected after initial booking',
    { tag: ['@Concurrency', '@Regression'] },
    async ({ playwright, dataFactory, db }) => {
      const targetDate = dataFactory.getFutureWeekday(3, 29);
      const range = dataFactory.buildDateTimeRange(targetDate, '11:00', 30);
      const customer = dataFactory.buildCustomer('conc02');

      const ctx1 = await playwright.request.newContext();
      const ctx2 = await playwright.request.newContext();

      try {
        const payload = {
          'post_data[customer][first_name]': customer.firstName,
          'post_data[customer][last_name]': customer.lastName,
          'post_data[customer][email]': customer.email,
          'post_data[customer][phone_number]': customer.phone,
          'post_data[appointment][start_datetime]': range.start,
          'post_data[appointment][end_datetime]': range.end,
          'post_data[appointment][id_users_provider]': '2',
          'post_data[appointment][id_services]': '1',
          'post_data[manage_mode]': '0',
        };

        const r1 = await ctx1.post('/index.php/booking/register', { form: payload });
        expect(r1.status()).toBe(200);

        const r2 = await ctx2.post('/index.php/booking/register', { form: payload });
        expect(r2.status()).toBe(500);

        const rows = await db.getOverlappingAppointments(2, range.start, range.end);
        for (const r of rows) {
          dataFactory.trackAppointment(r.id);
        }

        expect(rows.length, 'Duplicate customer submission persisted >1 appointment!').toBe(1);
      } finally {
        await ctx1.dispose();
        await ctx2.dispose();
      }
    },
  );

  test(
    'CONC-03: Simultaneous rescheduling of two appointments onto the same target slot',
    { tag: ['@Concurrency', '@Regression'] },
    async ({ apiClient, playwright, dataFactory, db }) => {
      const dateA = dataFactory.getFutureWeekday(4, 30);
      const dateB = dataFactory.getFutureWeekday(4, 31);
      const targetDate = dataFactory.getFutureWeekday(5, 32);
      const targetRange = dataFactory.buildDateTimeRange(targetDate, '14:00', 30);

      const custAData = dataFactory.buildCustomer('conc03a');
      const custBData = dataFactory.buildCustomer('conc03b');

      const custA = (await (
        await apiClient.createCustomer({
          firstName: custAData.firstName,
          lastName: custAData.lastName,
          email: custAData.email,
          phone: custAData.phone,
        })
      ).json()) as ApiCustomer;
      dataFactory.trackCustomer(custA.id, custAData.email);

      const custB = (await (
        await apiClient.createCustomer({
          firstName: custBData.firstName,
          lastName: custBData.lastName,
          email: custBData.email,
          phone: custBData.phone,
        })
      ).json()) as ApiCustomer;
      dataFactory.trackCustomer(custB.id, custBData.email);

      const apptA = (await (
        await apiClient.createAppointment({
          start: `${dateA} 09:00:00`,
          end: `${dateA} 09:30:00`,
          serviceId: 1,
          providerId: 2,
          customerId: custA.id,
        })
      ).json()) as ApiAppointment;
      dataFactory.trackAppointment(apptA.id);

      const apptB = (await (
        await apiClient.createAppointment({
          start: `${dateB} 09:00:00`,
          end: `${dateB} 09:30:00`,
          serviceId: 1,
          providerId: 2,
          customerId: custB.id,
        })
      ).json()) as ApiAppointment;
      dataFactory.trackAppointment(apptB.id);

      const ctx1 = await playwright.request.newContext();
      const ctx2 = await playwright.request.newContext();

      try {
        const makeRescheduleForm = (
          cust: typeof custAData,
          custId: number,
          appt: ApiAppointment,
        ) => ({
          'post_data[customer][id]': String(custId),
          'post_data[customer][first_name]': cust.firstName,
          'post_data[customer][last_name]': cust.lastName,
          'post_data[customer][email]': cust.email,
          'post_data[customer][phone_number]': cust.phone,
          'post_data[appointment][id]': String(appt.id),
          'post_data[appointment][start_datetime]': targetRange.start,
          'post_data[appointment][end_datetime]': targetRange.end,
          'post_data[appointment][id_users_provider]': '2',
          'post_data[appointment][id_services]': '1',
          'post_data[manage_mode]': '1',
          'post_data[appointment_hash]': appt.hash,
        });

        const [res1, res2] = await Promise.all([
          ctx1.post('/index.php/booking/register', {
            form: makeRescheduleForm(custAData, custA.id, apptA),
          }),
          ctx2.post('/index.php/booking/register', {
            form: makeRescheduleForm(custBData, custB.id, apptB),
          }),
        ]);

        const rowsAtTarget = await db.getOverlappingAppointments(
          2,
          targetRange.start,
          targetRange.end,
        );
        console.log(
          `[CONC-03] Simultaneous reschedule statuses: ${res1.status()}, ${res2.status()}; target slot DB rows=${rowsAtTarget.length}`,
        );

        expect(
          rowsAtTarget.length,
          `Simultaneous reschedule allowed ${rowsAtTarget.length} appointments into same slot!`,
        ).toBe(1);
      } finally {
        await ctx1.dispose();
        await ctx2.dispose();
      }
    },
  );

  test(
    'CONC-04: Booking immediately after cancellation reclaims slot cleanly',
    { tag: ['@Concurrency', '@Regression'] },
    async ({ apiClient, request, dataFactory, db }) => {
      const targetDate = dataFactory.getFutureWeekday(5, 33);
      const range = dataFactory.buildDateTimeRange(targetDate, '15:00', 30);
      const custA = dataFactory.buildCustomer('conc04a');
      const custB = dataFactory.buildCustomer('conc04b');

      // 1. Customer A books 15:00
      const bookAResp = await request.post('/index.php/booking/register', {
        form: {
          'post_data[customer][first_name]': custA.firstName,
          'post_data[customer][last_name]': custA.lastName,
          'post_data[customer][email]': custA.email,
          'post_data[customer][phone_number]': custA.phone,
          'post_data[appointment][start_datetime]': range.start,
          'post_data[appointment][end_datetime]': range.end,
          'post_data[appointment][id_users_provider]': '4',
          'post_data[appointment][id_services]': '1',
          'post_data[manage_mode]': '0',
        },
      });
      expect(bookAResp.status()).toBe(200);
      const bodyA = (await bookAResp.json()) as {
        appointment_id: number;
        appointment_hash: string;
      };
      dataFactory.trackAppointment(bodyA.appointment_id);

      // Confirm 15:00 is currently unavailable via API
      const availBefore = (await (
        await apiClient.getAvailabilities({ providerId: 4, serviceId: 1, date: targetDate })
      ).json()) as string[];
      expect(availBefore).not.toContain('15:00');

      // 2. Customer A cancels, and Customer B immediately books 15:00
      const cancelResp = await request.post(
        `/index.php/booking_cancellation/of/${bodyA.appointment_hash}`,
        { form: { cancellation_reason: 'Freeing slot immediately' } },
      );
      expect(cancelResp.status()).toBe(200);

      const bookBResp = await request.post('/index.php/booking/register', {
        form: {
          'post_data[customer][first_name]': custB.firstName,
          'post_data[customer][last_name]': custB.lastName,
          'post_data[customer][email]': custB.email,
          'post_data[customer][phone_number]': custB.phone,
          'post_data[appointment][start_datetime]': range.start,
          'post_data[appointment][end_datetime]': range.end,
          'post_data[appointment][id_users_provider]': '4',
          'post_data[appointment][id_services]': '1',
          'post_data[manage_mode]': '0',
        },
      });
      expect(bookBResp.status()).toBe(200);
      const bodyB = (await bookBResp.json()) as { appointment_id: number };
      dataFactory.trackAppointment(bodyB.appointment_id);

      const slotRows = await db.getOverlappingAppointments(4, range.start, range.end);
      expect(slotRows.length).toBe(1);
      expect(slotRows[0].id).toBe(bodyB.appointment_id);
    },
  );

  test(
    'CONC-05: Overlapping service durations and timezone/DST slot consistency',
    { tag: ['@Concurrency', '@Regression'] },
    async ({ apiClient, request, dataFactory, db }) => {
      const targetDate = dataFactory.getFutureWeekday(6, 34);
      const range60 = dataFactory.buildDateTimeRange(targetDate, '10:00', 60);
      const custA = dataFactory.buildCustomer('conc05a');
      const custB = dataFactory.buildCustomer('conc05b');

      // Book a 60-minute Extended Assessment (Service 2) at 10:00-11:00
      const createdCust = (await (
        await apiClient.createCustomer({
          firstName: custA.firstName,
          lastName: custA.lastName,
          email: custA.email,
          phone: custA.phone,
        })
      ).json()) as ApiCustomer;
      dataFactory.trackCustomer(createdCust.id, custA.email);

      const appt = (await (
        await apiClient.createAppointment({
          start: range60.start,
          end: range60.end,
          serviceId: 2,
          providerId: 4,
          customerId: createdCust.id,
        })
      ).json()) as ApiAppointment;
      dataFactory.trackAppointment(appt.id);

      // Verify 30-min General Consultation (Service 1) excludes both 10:00 and 10:30,
      // AND 60-min Extended Assessment also excludes 09:30 (since 09:30-10:30 overlaps 10:00-11:00)
      const avail30 = (await (
        await apiClient.getAvailabilities({ providerId: 4, serviceId: 1, date: targetDate })
      ).json()) as string[];
      expect(avail30).not.toContain('10:00');
      expect(avail30).not.toContain('10:30');
      expect(avail30).toContain('09:30');
      expect(avail30).toContain('11:00');

      const avail60 = (await (
        await apiClient.getAvailabilities({ providerId: 4, serviceId: 2, date: targetDate })
      ).json()) as string[];
      expect(avail60).not.toContain('09:30');
      expect(avail60).not.toContain('10:00');
      expect(avail60).not.toContain('10:30');
      expect(avail60).toContain('11:00');

      // Attempt to force-book a 30-min General Consultation at 10:30 via public booking/register -> must reject
      const overlapAttempt = await request.post('/index.php/booking/register', {
        form: {
          'post_data[customer][first_name]': custB.firstName,
          'post_data[customer][last_name]': custB.lastName,
          'post_data[customer][email]': custB.email,
          'post_data[customer][phone_number]': custB.phone,
          'post_data[appointment][start_datetime]': `${targetDate} 10:30:00`,
          'post_data[appointment][end_datetime]': `${targetDate} 11:00:00`,
          'post_data[appointment][id_users_provider]': '4',
          'post_data[appointment][id_services]': '1',
          'post_data[manage_mode]': '0',
        },
      });
      expect(overlapAttempt.status()).toBe(500);

      const rows = await db.getOverlappingAppointments(4, range60.start, range60.end);
      expect(rows.length).toBe(1);
    },
  );

  test(
    'CONC-06: 5-way simultaneous HTTP booking burst probes TOCTOU race window in Booking::register',
    { tag: ['@Concurrency', '@Regression'] },
    async ({ playwright, dataFactory, db }) => {
      test.fail(
        true,
        'BUG-01: Easy!Appointments v1.6.1 Booking::register has a TOCTOU race window allowing >1 concurrent appointments on a single-capacity slot',
      );
      const targetDate = dataFactory.getFutureWeekday(7, 35);
      const range = dataFactory.buildDateTimeRange(targetDate, '11:30', 30);
      const customers = Array.from({ length: 5 }, (_, idx) =>
        dataFactory.buildCustomer(`burst${idx}`),
      );
      const contexts = await Promise.all(customers.map(() => playwright.request.newContext()));

      try {
        const responses = await Promise.all(
          contexts.map((ctx, idx) => {
            const c = customers[idx];
            return ctx.post('/index.php/booking/register', {
              form: {
                'post_data[customer][first_name]': c.firstName,
                'post_data[customer][last_name]': c.lastName,
                'post_data[customer][email]': c.email,
                'post_data[customer][phone_number]': c.phone,
                'post_data[appointment][start_datetime]': range.start,
                'post_data[appointment][end_datetime]': range.end,
                'post_data[appointment][id_users_provider]': '4',
                'post_data[appointment][id_services]': '1',
                'post_data[manage_mode]': '0',
              },
            });
          }),
        );

        const statuses = responses.map((r) => r.status());
        const persisted = await db.getOverlappingAppointments(4, range.start, range.end);
        for (const row of persisted) {
          dataFactory.trackAppointment(row.id);
        }

        console.log(
          `[CONC-06] 5-way burst HTTP statuses=[${statuses.join(', ')}]; MySQL rows=${persisted.length}`,
        );

        expect(
          persisted.length,
          `TOCTOU race condition reproduced! ${persisted.length} overlapping appointments persisted for single-capacity slot.`,
        ).toBe(1);
      } finally {
        await Promise.all(contexts.map((ctx) => ctx.dispose()));
      }
    },
  );
});
