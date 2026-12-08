import test from '@lib/BaseTest';
import { expect } from '@playwright/test';
import { ApiAppointment, ApiCustomer } from '@lib/EasyAppointmentsApiClient';

test.describe('Historical Easy!Appointments Defect Regression Suite', () => {
  test(
    'REG-01 (Issue #1940): Rescheduling preselects existing date & time and saves without hash error',
    { tag: ['@Regression', '@DefectRegression'] },
    async ({ bookingPage, apiClient, dataFactory, db }) => {
      const targetDate = dataFactory.getFutureWeekday(3, 24);
      const range = dataFactory.buildDateTimeRange(targetDate, '11:00', 30);
      const customer = dataFactory.buildCustomer('reg1940');

      const cust = (await (
        await apiClient.createCustomer({
          firstName: customer.firstName,
          lastName: customer.lastName,
          email: customer.email,
          phone: customer.phone,
        })
      ).json()) as ApiCustomer;
      dataFactory.trackCustomer(cust.id, customer.email);

      const appt = (await (
        await apiClient.createAppointment({
          start: range.start,
          end: range.end,
          serviceId: 1,
          providerId: 2,
          customerId: cust.id,
        })
      ).json()) as ApiAppointment;
      dataFactory.trackAppointment(appt.id);

      await bookingPage.openReschedule(appt.hash);
      await bookingPage.proceedFromStep1();

      // Issue #1940 regression check: the existing appointment's date and hour must be preselected
      await expect(bookingPage.selectedHourButton).toHaveText('11:00');

      // Change only the time slot without manually re-picking the calendar date
      await bookingPage.selectTimeSlot('14:30');
      await bookingPage.proceedFromStep2();
      await bookingPage.proceedFromStep3();

      const updatedHash = await bookingPage.submitBookingAndCaptureHash();
      expect(updatedHash).toBe(appt.hash);

      const updatedDb = await db.getAppointmentById(appt.id);
      expect(String(updatedDb?.start_datetime)).toBe(`${targetDate} 14:30:00`);
    },
  );

  test(
    'REG-02 (Issue #1420): Same customer cannot book the same multi-attendant slot twice',
    { tag: ['@Regression', '@DefectRegression'] },
    async ({ request, apiClient, dataFactory, db }) => {
      const targetDate = dataFactory.getFutureWeekday(4, 25);
      const range = dataFactory.buildDateTimeRange(targetDate, '10:30', 45);
      const repeatCustomer = dataFactory.buildCustomer('reg1420a');
      const distinctCustomer = dataFactory.buildCustomer('reg1420b');

      // Service 3 = Group Workshop (attendantsNumber = 2)
      const firstResp = await request.post('/index.php/booking/register', {
        form: {
          'post_data[customer][first_name]': repeatCustomer.firstName,
          'post_data[customer][last_name]': repeatCustomer.lastName,
          'post_data[customer][email]': repeatCustomer.email,
          'post_data[customer][phone_number]': repeatCustomer.phone,
          'post_data[appointment][start_datetime]': range.start,
          'post_data[appointment][end_datetime]': range.end,
          'post_data[appointment][id_users_provider]': '2',
          'post_data[appointment][id_services]': '3',
          'post_data[manage_mode]': '0',
        },
      });
      expect(firstResp.status()).toBe(200);
      const firstBody = (await firstResp.json()) as { appointment_id: number };
      dataFactory.trackAppointment(firstBody.appointment_id);

      // Attempt duplicate booking by the SAME customer email for the exact same slot
      const duplicateSameCustomerResp = await request.post('/index.php/booking/register', {
        form: {
          'post_data[customer][first_name]': repeatCustomer.firstName,
          'post_data[customer][last_name]': repeatCustomer.lastName,
          'post_data[customer][email]': repeatCustomer.email,
          'post_data[customer][phone_number]': repeatCustomer.phone,
          'post_data[appointment][start_datetime]': range.start,
          'post_data[appointment][end_datetime]': range.end,
          'post_data[appointment][id_users_provider]': '2',
          'post_data[appointment][id_services]': '3',
          'post_data[manage_mode]': '0',
        },
      });
      expect(duplicateSameCustomerResp.status()).toBe(500);
      const errJson = (await duplicateSameCustomerResp.json()) as { message?: string };
      expect(errJson.message?.toLowerCase()).toContain('already');

      // Meanwhile, a SECOND distinct customer CAN still book the remaining 2nd seat
      const secondCustomerResp = await request.post('/index.php/booking/register', {
        form: {
          'post_data[customer][first_name]': distinctCustomer.firstName,
          'post_data[customer][last_name]': distinctCustomer.lastName,
          'post_data[customer][email]': distinctCustomer.email,
          'post_data[customer][phone_number]': distinctCustomer.phone,
          'post_data[appointment][start_datetime]': range.start,
          'post_data[appointment][end_datetime]': range.end,
          'post_data[appointment][id_users_provider]': '2',
          'post_data[appointment][id_services]': '3',
          'post_data[manage_mode]': '0',
        },
      });
      expect(secondCustomerResp.status()).toBe(200);
      const secondBody = (await secondCustomerResp.json()) as { appointment_id: number };
      dataFactory.trackAppointment(secondBody.appointment_id);

      const slotsInDb = await db.getOverlappingAppointments(2, range.start, range.end);
      expect(slotsInDb.length).toBe(2);

      // Clean up via API if needed (DB fixture also cleans up)
      const custRows = await apiClient.getCustomers({ q: repeatCustomer.email });
      expect(custRows.status()).toBe(200);
    },
  );

  test(
    'REG-03 (Issue #1958): Updating a working plan exception edits existing record instead of duplicating it',
    { tag: ['@Regression', '@DefectRegression'] },
    async ({ adminLoginPage, page, dataFactory, db }) => {
      const exceptionDate = dataFactory.getFutureWeekend(21);

      await adminLoginPage.open();
      await adminLoginPage.login();
      await page.goto('/index.php/providers');
      await expect(page.locator('#providers-page')).toBeVisible();

      // Select Jane Doe in providers list (automatically enters edit mode in v1.6+)
      await page
        .locator('#filter-providers .provider-row', { hasText: 'Jane Doe' })
        .first()
        .click();
      await page.locator('a.nav-link[href="#working-plan"]').click();

      // 1. Add a working plan exception for the weekend date
      await page.locator('.add-working-plan-exception').click();
      const modal = page.locator('#working-plan-exceptions-modal');
      await expect(modal).toBeVisible();

      await page.evaluate((dateYmd) => {
        const win = window as unknown as {
          App: { Utils: { UI: { setDateTimePickerValue: (el: unknown, dt: Date) => void } } };
          $: (sel: string) => unknown;
        };
        win.App.Utils.UI.setDateTimePickerValue(
          win.$('#working-plan-exceptions-start-date'),
          new Date(`${dateYmd}T00:00:00`),
        );
        win.App.Utils.UI.setDateTimePickerValue(
          win.$('#working-plan-exceptions-end-date'),
          new Date(`${dateYmd}T00:00:00`),
        );
        win.App.Utils.UI.setDateTimePickerValue(
          win.$('#working-plan-exceptions-start-time'),
          new Date(`${dateYmd}T10:00:00`),
        );
        win.App.Utils.UI.setDateTimePickerValue(
          win.$('#working-plan-exceptions-end-time'),
          new Date(`${dateYmd}T14:00:00`),
        );
      }, exceptionDate);

      await modal.locator('#working-plan-exceptions-save').click();
      await expect(modal).toBeHidden();

      const saveProviderPromise1 = page.waitForResponse(
        (res) => res.url().includes('providers/update') && res.status() === 200,
      );
      await page.locator('#save-provider').click();
      await saveProviderPromise1;

      const rowsAfterCreate = await db.getWorkingPlanExceptionsByProvider(2);
      const createdMatches = rowsAfterCreate.filter((r) => String(r.start_date) === exceptionDate);
      expect(createdMatches.length).toBe(1);
      dataFactory.trackWorkingPlanException(createdMatches[0].id);

      // 2. Edit the same exception and verify it updates the existing DB row rather than duplicating it
      await page
        .locator('#filter-providers .provider-row', { hasText: 'Jane Doe' })
        .first()
        .click();
      await page.locator('a.nav-link[href="#working-plan"]').click();
      const exceptionRow = page
        .locator('.working-plan-exceptions tbody tr', {
          hasText: exceptionDate.split('-').reverse().join('/'),
        })
        .first();
      await exceptionRow.locator('.edit-working-plan-exception').click();
      await expect(modal).toBeVisible();

      await page.evaluate((dateYmd) => {
        const win = window as unknown as {
          App: { Utils: { UI: { setDateTimePickerValue: (el: unknown, dt: Date) => void } } };
          $: (sel: string) => unknown;
        };
        win.App.Utils.UI.setDateTimePickerValue(
          win.$('#working-plan-exceptions-end-time'),
          new Date(`${dateYmd}T16:00:00`),
        );
      }, exceptionDate);

      await modal.locator('#working-plan-exceptions-save').click();
      await expect(modal).toBeHidden();

      const saveProviderPromise2 = page.waitForResponse(
        (res) => res.url().includes('providers/update') && res.status() === 200,
      );
      await page.locator('#save-provider').click();
      await saveProviderPromise2;

      const rowsAfterUpdate = await db.getWorkingPlanExceptionsByProvider(2);
      const updatedMatches = rowsAfterUpdate.filter((r) => String(r.start_date) === exceptionDate);
      for (const r of updatedMatches) {
        dataFactory.trackWorkingPlanException(r.id);
      }

      expect(
        updatedMatches.length,
        'Issue #1958 regression: editing working plan exception created a duplicate row!',
      ).toBe(1);
      expect(String(updatedMatches[0].end_time)).toBe('16:00:00');
    },
  );
});
