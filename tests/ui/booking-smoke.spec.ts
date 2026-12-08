import test from '@lib/BaseTest';
import { expect } from '@playwright/test';

test.describe('Public Booking UI - Smoke Suite', () => {
  test(
    'UI-01: Customer completes end-to-end appointment booking through the UI',
    { tag: ['@Smoke', '@UI'] },
    async ({ bookingPage, dataFactory, db }) => {
      const customer = dataFactory.buildCustomer('ui01');
      const targetDate = dataFactory.getFutureWeekday(2, 0);

      await test.step('Open public booking wizard and select service and provider', async () => {
        await bookingPage.open();
        await bookingPage.chooseServiceAndProvider('General Consultation', 'Jane Doe');
        await bookingPage.proceedFromStep1();
      });

      await test.step('Select weekday date and available time slot', async () => {
        await bookingPage.selectDate(targetDate);
        const hours = await bookingPage.getAvailableHourLabels();
        expect(hours.length).toBeGreaterThan(0);
        await bookingPage.selectTimeSlot(hours[0]);
        await bookingPage.proceedFromStep2();
      });

      await test.step('Fill valid customer information and review confirmation summary', async () => {
        await bookingPage.fillCustomerDetails(customer);
        await bookingPage.proceedFromStep3();
        await expect(bookingPage.appointmentDetailsBox).toContainText('General Consultation');
        await expect(bookingPage.appointmentDetailsBox).toContainText('Jane Doe');
        await expect(bookingPage.customerDetailsBox).toContainText(customer.email);
      });

      await test.step('Submit booking and verify confirmation screen and DB record', async () => {
        const hash = await bookingPage.submitBookingAndCaptureHash();
        expect(hash).toMatch(/^[a-zA-Z0-9]{12}$/);

        const dbRow = await db.getAppointmentByHash(hash);
        expect(dbRow).not.toBeNull();
        if (dbRow) {
          dataFactory.trackAppointment(dbRow.id);
        }
      });
    },
  );

  test(
    'UI-02: Selecting a service dynamically filters eligible providers and displays service metadata',
    { tag: ['@Smoke', '@UI'] },
    async ({ bookingPage }) => {
      await bookingPage.open();

      await test.step('Select Group Workshop (only served by Jane Doe)', async () => {
        await bookingPage.selectService.selectOption({ label: 'Group Workshop' });
        await expect(bookingPage.selectProvider).toBeVisible();
        await expect(bookingPage.serviceDescription).toContainText(/45 minutes/i);
        await expect(bookingPage.serviceDescription).toContainText('40.00 EUR');

        const providerOptions = await bookingPage.selectProvider.locator('option').allInnerTexts();
        expect(providerOptions).toContain('Jane Doe');
        expect(providerOptions).not.toContain('Liam Murphy');
      });

      await test.step('Switch to General Consultation (served by both Jane Doe and Liam Murphy)', async () => {
        await bookingPage.selectService.selectOption({ label: 'General Consultation' });
        const providerOptions = await bookingPage.selectProvider.locator('option').allInnerTexts();
        expect(providerOptions).toContain('Jane Doe');
        expect(providerOptions).toContain('Liam Murphy');
      });
    },
  );

  test(
    'UI-03: Selecting date, timezone and time slot updates booking summary accurately',
    { tag: ['@Smoke', '@UI'] },
    async ({ bookingPage, dataFactory }) => {
      const customer = dataFactory.buildCustomer('ui03');
      const targetDate = dataFactory.getFutureWeekday(3, 1);

      await bookingPage.open();
      await bookingPage.chooseServiceAndProvider('Extended Assessment', 'Liam Murphy');
      await bookingPage.proceedFromStep1();

      await bookingPage.selectTimezone('Europe/Dublin');
      await bookingPage.selectDate(targetDate);
      await bookingPage.selectTimeSlot('10:00');
      await bookingPage.proceedFromStep2();

      await bookingPage.fillCustomerDetails(customer);
      await bookingPage.proceedFromStep3();

      await expect(bookingPage.appointmentDetailsBox).toContainText('Extended Assessment');
      await expect(bookingPage.appointmentDetailsBox).toContainText('Liam Murphy');
      await expect(bookingPage.appointmentDetailsBox).toContainText('10:00');
      await expect(bookingPage.appointmentDetailsBox).toContainText(/60 minutes/i);
      await expect(bookingPage.customerDetailsBox).toContainText(
        `${customer.firstName} ${customer.lastName}`,
      );
    },
  );
});
