import test from '@lib/BaseTest';
import { expect } from '@playwright/test';

test.describe('Admin Backend Calendar Management', () => {
  test(
    'UI-09: Administrator login rejects invalid password and succeeds with valid credentials',
    { tag: ['@Regression', '@UI'] },
    async ({ adminLoginPage }) => {
      await adminLoginPage.open();

      await test.step('Verify invalid credentials show an error alert', async () => {
        await adminLoginPage.usernameInput.fill('administrator');
        await adminLoginPage.passwordInput.fill('wrong-password-123');
        await adminLoginPage.loginButton.click();
        await expect(adminLoginPage.errorAlert).toBeVisible();
      });

      await test.step('Verify valid administrator login opens calendar page', async () => {
        await adminLoginPage.login();
        await expect(adminLoginPage.page.locator('#calendar')).toBeVisible();
      });
    },
  );

  test(
    'UI-10: Administrator creates an appointment via backend calendar modal',
    { tag: ['@Regression', '@UI'] },
    async ({ adminLoginPage, adminCalendarPage, dataFactory, db }) => {
      const customer = dataFactory.buildCustomer('admincreate');
      const targetDate = dataFactory.getFutureWeekday(6, 8);
      const range = dataFactory.buildDateTimeRange(targetDate, '14:30', 30);

      await adminLoginPage.open();
      await adminLoginPage.login();
      await adminCalendarPage.openDefaultView();

      await adminCalendarPage.openNewAppointmentModal();
      await adminCalendarPage.createAppointmentViaModal({
        serviceId: '1',
        providerId: '2',
        startDatetimeIso: range.start,
        endDatetimeIso: range.end,
        customer,
        notes: 'Created by admin UI test',
        status: 'Booked',
      });

      const dbCustomer = await db.getCustomerByEmail(customer.email);
      expect(dbCustomer).not.toBeNull();
      if (dbCustomer) {
        dataFactory.trackCustomer(dbCustomer.id, customer.email);
      }

      const appointments = await db.getAppointmentsForProviderOnDate(2, targetDate);
      const match = appointments.find((a) => a.id_users_customer === dbCustomer?.id);
      expect(match).toBeDefined();
      if (match) {
        dataFactory.trackAppointment(match.id);
        expect(String(match.start_datetime)).toBe(range.start);
        expect(String(match.end_datetime)).toBe(range.end);
      }
    },
  );

  test(
    'UI-11: Administrator deletes an appointment from the backend calendar',
    { tag: ['@Regression', '@UI'] },
    async ({ adminLoginPage, adminCalendarPage, apiClient, dataFactory, db }) => {
      const customer = dataFactory.buildCustomer('admindel');
      const todayYmd = dataFactory.formatYmd(new Date());
      const range = dataFactory.buildDateTimeRange(todayYmd, '10:00', 30);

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
      const createdAppt = (await apptRes.json()) as { id: number };
      dataFactory.trackAppointment(createdAppt.id);

      await adminLoginPage.open();
      await adminLoginPage.login();
      await adminCalendarPage.openDefaultView();
      await adminCalendarPage.filterSelect.selectOption('2');

      await adminCalendarPage.deleteAppointmentOnCalendarByCustomerName(customer.firstName);

      const deletedRow = await db.getAppointmentById(createdAppt.id);
      expect(deletedRow).toBeNull();
    },
  );
});
