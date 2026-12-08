import test from '@lib/BaseTest';
import { expect } from '@playwright/test';

test.describe('Public Booking UI - Validation, Availability & Lifecycle', () => {
  test(
    'UI-04: Mandatory field validation prevents advancing without service/provider or required customer fields',
    { tag: ['@Regression', '@UI'] },
    async ({ bookingPage, dataFactory }) => {
      const targetDate = dataFactory.getFutureWeekday(3, 2);

      await bookingPage.open();

      await test.step('Attempt Step 1 Next without selecting a service', async () => {
        await bookingPage.nextStep1Button.click();
        await expect(bookingPage.servicePromptError).toBeVisible();
        await expect(bookingPage.wizardFrame1).toBeVisible();
      });

      await test.step('Complete Step 1 & Step 2 then submit empty customer fields on Step 3', async () => {
        await bookingPage.chooseServiceAndProvider('General Consultation', 'Jane Doe');
        await bookingPage.proceedFromStep1();
        await bookingPage.selectDate(targetDate);
        await bookingPage.selectTimeSlot('09:30');
        await bookingPage.proceedFromStep2();

        await bookingPage.nextStep3Button.click();
        await expect(bookingPage.firstNameInput).toHaveClass(/is-invalid/);
        await expect(bookingPage.lastNameInput).toHaveClass(/is-invalid/);
        await expect(bookingPage.emailInput).toHaveClass(/is-invalid/);
        await expect(bookingPage.phoneInput).toHaveClass(/is-invalid/);
        await expect(bookingPage.wizardFrame3).toBeVisible();
      });
    },
  );

  test(
    'UI-05: Invalid email address and invalid phone number are rejected on Step 3',
    { tag: ['@Regression', '@UI'] },
    async ({ bookingPage, dataFactory }) => {
      const customer = dataFactory.buildCustomer('ui05');
      const targetDate = dataFactory.getFutureWeekday(3, 3);

      await bookingPage.open();
      await bookingPage.chooseServiceAndProvider('General Consultation', 'Jane Doe');
      await bookingPage.proceedFromStep1();
      await bookingPage.selectDate(targetDate);
      await bookingPage.selectTimeSlot('10:30');
      await bookingPage.proceedFromStep2();

      await test.step('Reject malformed email address', async () => {
        await bookingPage.fillCustomerDetails({
          ...customer,
          email: 'invalid-email-without-at',
        });
        await bookingPage.nextStep3Button.click();
        await expect(bookingPage.emailInput).toHaveClass(/is-invalid/);
        await expect(bookingPage.wizardFrame3).toBeVisible();
      });

      await test.step('Reject malformed phone number', async () => {
        await bookingPage.fillCustomerDetails({
          email: customer.email,
          phone: 'not-a-phone-abc!!!',
        });
        await bookingPage.nextStep3Button.click();
        await expect(bookingPage.phoneInput).toHaveClass(/is-invalid/);
        await expect(bookingPage.wizardFrame3).toBeVisible();
      });
    },
  );

  test(
    'UI-06: Booked slot disappears from available appointment slots for single-attendant service',
    { tag: ['@Regression', '@UI'] },
    async ({ bookingPage, apiClient, dataFactory }) => {
      const targetDate = dataFactory.getFutureWeekday(4, 4);
      const customer = dataFactory.buildCustomer('ui06');
      const range = dataFactory.buildDateTimeRange(targetDate, '11:00', 30);

      // Seed an existing appointment via API so 11:00 is occupied
      const customerResp = await apiClient.createCustomer({
        firstName: customer.firstName,
        lastName: customer.lastName,
        email: customer.email,
        phone: customer.phone,
      });
      expect(customerResp.status()).toBe(201);
      const createdCustomer = (await customerResp.json()) as { id: number };
      dataFactory.trackCustomer(createdCustomer.id, customer.email);

      const apptResp = await apiClient.createAppointment({
        start: range.start,
        end: range.end,
        serviceId: 1,
        providerId: 2,
        customerId: createdCustomer.id,
      });
      expect(apptResp.status()).toBe(201);
      const createdAppt = (await apptResp.json()) as { id: number };
      dataFactory.trackAppointment(createdAppt.id);

      await bookingPage.open();
      await bookingPage.chooseServiceAndProvider('General Consultation', 'Jane Doe');
      await bookingPage.proceedFromStep1();
      await bookingPage.selectDate(targetDate);

      const hours = await bookingPage.getAvailableHourLabels();
      expect(hours).not.toContain('11:00');
      expect(hours).toContain('11:30');
    },
  );

  test(
    'UI-07: Non-working weekends and provider break/outside-hours slots are unavailable in UI',
    { tag: ['@Regression', '@UI'] },
    async ({ bookingPage, dataFactory }) => {
      const weekendDate = dataFactory.getFutureWeekend(2);
      const weekdayDate = dataFactory.getFutureWeekday(2, 5);

      await bookingPage.open();
      await bookingPage.chooseServiceAndProvider('General Consultation', 'Jane Doe');
      await bookingPage.proceedFromStep1();

      await test.step('Verify weekend date is disabled in Flatpickr', async () => {
        const disabled = await bookingPage.isDateDisabled(weekendDate);
        expect(disabled).toBe(true);
      });

      await test.step('Verify break (13:00-14:00) and after-hours slots are excluded on weekday', async () => {
        await bookingPage.selectDate(weekdayDate);
        const hours = await bookingPage.getAvailableHourLabels();
        expect(hours).not.toContain('08:30');
        expect(hours).not.toContain('13:00');
        expect(hours).not.toContain('13:30');
        expect(hours).not.toContain('17:00');
        expect(hours).toContain('09:00');
        expect(hours).toContain('14:00');
      });
    },
  );

  test(
    'UI-08: Customer reschedules and then cancels an appointment using the manage link',
    { tag: ['@Regression', '@UI'] },
    async ({ bookingPage, apiClient, dataFactory, db }) => {
      const initialDate = dataFactory.getFutureWeekday(5, 6);
      const rescheduledDate = dataFactory.getFutureWeekday(5, 7);
      const customer = dataFactory.buildCustomer('ui08');
      const range = dataFactory.buildDateTimeRange(initialDate, '09:30', 30);

      const custRes = await apiClient.createCustomer({
        firstName: customer.firstName,
        lastName: customer.lastName,
        email: customer.email,
        phone: customer.phone,
      });
      const createdCust = (await custRes.json()) as { id: number };
      dataFactory.trackCustomer(createdCust.id, customer.email);

      const apptRes = await apiClient.createAppointment({
        start: range.start,
        end: range.end,
        serviceId: 1,
        providerId: 2,
        customerId: createdCust.id,
      });
      const createdAppt = (await apptRes.json()) as { id: number; hash: string };
      dataFactory.trackAppointment(createdAppt.id);

      await test.step('Reschedule appointment to new weekday and time', async () => {
        await bookingPage.openReschedule(createdAppt.hash);
        await bookingPage.proceedFromStep1();
        await bookingPage.selectDate(rescheduledDate);
        await bookingPage.selectTimeSlot('15:00');
        await bookingPage.proceedFromStep2();
        await bookingPage.proceedFromStep3();
        const updatedHash = await bookingPage.submitBookingAndCaptureHash();
        expect(updatedHash).toBe(createdAppt.hash);

        const dbRow = await db.getAppointmentById(createdAppt.id);
        expect(String(dbRow?.start_datetime)).toContain(`${rescheduledDate} 15:00:00`);
      });

      await test.step('Cancel the rescheduled appointment through the UI modal', async () => {
        await bookingPage.openReschedule(createdAppt.hash);
        await bookingPage.cancelCurrentAppointment('Schedule conflict for automated QA test');

        const dbRowAfterCancel = await db.getAppointmentById(createdAppt.id);
        expect(dbRowAfterCancel).toBeNull();
      });
    },
  );
});
