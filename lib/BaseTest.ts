import { test as baseTest } from '@playwright/test';
import { clearRateLimitCache } from '../global-setup';
import { BookingPage } from '@pages/BookingPage';
import { AdminLoginPage } from '@pages/AdminLoginPage';
import { AdminCalendarPage } from '@pages/AdminCalendarPage';
import { WebActions } from '@lib/WebActions';
import { APIActions } from '@lib/APIActions';
import { EasyAppointmentsApiClient } from '@lib/EasyAppointmentsApiClient';
import { DBActions } from '@lib/DBActions';
import { TestDataFactory } from '@utils/TestDataFactory';

type FrameworkFixtures = {
  webActions: WebActions;
  apiActions: APIActions;
  apiClient: EasyAppointmentsApiClient;
  bookingPage: BookingPage;
  adminLoginPage: AdminLoginPage;
  adminCalendarPage: AdminCalendarPage;
  db: DBActions;
  dataFactory: TestDataFactory;
};

const test = baseTest.extend<FrameworkFixtures>({
  webActions: async ({ page, context }, use) => {
    await use(new WebActions(page, context));
  },

  apiActions: async ({}, use) => {
    await use(new APIActions());
  },

  apiClient: async ({ request }, use) => {
    await use(new EasyAppointmentsApiClient(request));
  },

  bookingPage: async ({ page, context }, use) => {
    await use(new BookingPage(page, context));
  },

  adminLoginPage: async ({ page, context }, use) => {
    await use(new AdminLoginPage(page, context));
  },

  adminCalendarPage: async ({ page, context }, use) => {
    await use(new AdminCalendarPage(page, context));
  },

  dataFactory: async ({}, use, testInfo) => {
    const shiftByProject: Record<string, number> = {
      Firefox: 18,
      WebKit: 32,
    };
    await use(new TestDataFactory(shiftByProject[testInfo.project.name] ?? 0));
  },

  db: async ({ dataFactory }, use) => {
    clearRateLimitCache();
    const db = new DBActions();
    await db.connect();
    try {
      await use(db);
    } finally {
      // Controlled cleanup of any appointments/customers tracked during the test
      for (const apptId of dataFactory.getTrackedAppointments()) {
        await db.deleteAppointmentById(apptId).catch(() => undefined);
      }
      for (const customerId of dataFactory.getTrackedCustomerIds()) {
        await db.deleteCustomerById(customerId).catch(() => undefined);
      }
      for (const email of dataFactory.getTrackedCustomerEmails()) {
        await db.deleteCustomerByEmail(email).catch(() => undefined);
      }
      for (const exId of dataFactory.getTrackedWorkingPlanExceptionIds()) {
        await db
          .execute('DELETE FROM ea_working_plan_exceptions WHERE id = ?', [exId])
          .catch(() => undefined);
      }
      await db.close();
    }
  },
});

export default test;
