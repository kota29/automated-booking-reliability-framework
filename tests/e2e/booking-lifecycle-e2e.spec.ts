import test from '@lib/BaseTest';
import { expect } from '@playwright/test';
import { ApiAppointment } from '@lib/EasyAppointmentsApiClient';

test.describe('End-to-End Business Workflow (UI + REST API + MySQL)', () => {
  test(
    'E2E-01: Customer books via UI -> API & MySQL verify -> Reschedules via UI -> Cancels via UI -> API & MySQL confirm final state',
    { tag: ['@Smoke', '@E2E'] },
    async ({ bookingPage, apiClient, dataFactory, db }) => {
      const customer = dataFactory.buildCustomer('e2e01');
      const initialDate = dataFactory.getFutureWeekday(2, 22);
      const rescheduledDate = dataFactory.getFutureWeekday(3, 23);

      let appointmentId = 0;
      let appointmentHash = '';

      await test.step('1. Customer books an appointment through the UI', async () => {
        await bookingPage.open();
        await bookingPage.chooseServiceAndProvider('General Consultation', 'Jane Doe');
        await bookingPage.proceedFromStep1();
        await bookingPage.selectDate(initialDate);
        await bookingPage.selectTimeSlot('10:00');
        await bookingPage.proceedFromStep2();
        await bookingPage.fillCustomerDetails(customer);
        await bookingPage.proceedFromStep3();
        appointmentHash = await bookingPage.submitBookingAndCaptureHash();
        expect(appointmentHash).toMatch(/^[a-zA-Z0-9]{12}$/);
      });

      await test.step('2. MySQL independently verifies persisted row, customer, service & provider relations', async () => {
        const dbByHash = await db.getAppointmentByHash(appointmentHash);
        expect(dbByHash).not.toBeNull();
        appointmentId = dbByHash!.id;
        dataFactory.trackAppointment(appointmentId);

        const joined = await db.getAppointmentWithRelations(appointmentId);
        expect(joined).not.toBeNull();
        expect(joined?.service_name).toBe('General Consultation');
        expect(joined?.provider_id).toBe(2);
        expect(joined?.customer_email).toBe(customer.email);
        expect(String(joined?.start_datetime)).toBe(`${initialDate} 10:00:00`);
        expect(String(joined?.end_datetime)).toBe(`${initialDate} 10:30:00`);
        if (joined) {
          dataFactory.trackCustomer(joined.customer_id, customer.email);
        }
      });

      await test.step('3. REST API independently verifies appointment details match UI and DB', async () => {
        const apiResp = await apiClient.getAppointment(appointmentId);
        expect(apiResp.status()).toBe(200);
        const apiAppt = (await apiResp.json()) as ApiAppointment;
        expect(apiAppt.hash).toBe(appointmentHash);
        expect(apiAppt.serviceId).toBe(1);
        expect(apiAppt.providerId).toBe(2);
        expect(apiAppt.start).toBe(`${initialDate} 10:00:00`);
        expect(apiAppt.end).toBe(`${initialDate} 10:30:00`);
      });

      await test.step('4. Customer reschedules the appointment via the manage UI link', async () => {
        await bookingPage.openReschedule(appointmentHash);
        await bookingPage.proceedFromStep1();
        await bookingPage.selectDate(rescheduledDate);
        await bookingPage.selectTimeSlot('15:30');
        await bookingPage.proceedFromStep2();
        await bookingPage.proceedFromStep3();
        const returnedHash = await bookingPage.submitBookingAndCaptureHash();
        expect(returnedHash).toBe(appointmentHash);
      });

      await test.step('5. REST API and MySQL confirm updated rescheduled timestamps', async () => {
        const apiResp = await apiClient.getAppointment(appointmentId);
        expect(apiResp.status()).toBe(200);
        const updatedApiAppt = (await apiResp.json()) as ApiAppointment;
        expect(updatedApiAppt.start).toBe(`${rescheduledDate} 15:30:00`);
        expect(updatedApiAppt.end).toBe(`${rescheduledDate} 16:00:00`);

        const dbRow = await db.getAppointmentById(appointmentId);
        expect(String(dbRow?.start_datetime)).toBe(`${rescheduledDate} 15:30:00`);
        expect(String(dbRow?.end_datetime)).toBe(`${rescheduledDate} 16:00:00`);
      });

      await test.step('6. Customer cancels the appointment via UI and API + MySQL confirm removal', async () => {
        await bookingPage.openReschedule(appointmentHash);
        await bookingPage.cancelCurrentAppointment('Customer completed E2E verification');

        const afterCancelApi = await apiClient.getAppointment(appointmentId);
        expect(afterCancelApi.status()).toBe(404);

        const afterCancelDb = await db.getAppointmentById(appointmentId);
        expect(afterCancelDb).toBeNull();
      });
    },
  );
});
