import test from '@lib/BaseTest';
import { expect } from '@playwright/test';
import { ApiAppointment, ApiCustomer } from '@lib/EasyAppointmentsApiClient';

test.describe('MySQL Database Integrity & Consistency Suite', () => {
  test(
    'DB-01: Parameterised query validates appointment persistence, foreign keys and service duration',
    { tag: ['@Smoke', '@DB'] },
    async ({ apiClient, dataFactory, db }) => {
      const targetDate = dataFactory.getFutureWeekday(3, 17);
      const range = dataFactory.buildDateTimeRange(targetDate, '09:00', 60);
      const customerData = dataFactory.buildCustomer('db01');

      const cust = (await (
        await apiClient.createCustomer({
          firstName: customerData.firstName,
          lastName: customerData.lastName,
          email: customerData.email,
          phone: customerData.phone,
        })
      ).json()) as ApiCustomer;
      dataFactory.trackCustomer(cust.id, customerData.email);

      const appt = (await (
        await apiClient.createAppointment({
          start: range.start,
          serviceId: 2, // Extended Assessment (60 min)
          providerId: 2,
          customerId: cust.id,
          notes: 'DB persistence check',
        })
      ).json()) as ApiAppointment;
      dataFactory.trackAppointment(appt.id);

      const joined = await db.getAppointmentWithRelations(appt.id);
      expect(joined).not.toBeNull();
      expect(joined?.service_id).toBe(2);
      expect(joined?.service_name).toBe('Extended Assessment');
      expect(joined?.service_duration).toBe(60);
      expect(joined?.provider_id).toBe(2);
      expect(joined?.customer_id).toBe(cust.id);
      expect(joined?.customer_email).toBe(customerData.email);
      expect(String(joined?.start_datetime)).toBe(range.start);
      expect(String(joined?.end_datetime)).toBe(range.end);
      expect(joined?.hash).toBe(appt.hash);
    },
  );

  test(
    'DB-02: Rescheduling an appointment updates start/end timestamps in MySQL while preserving hash',
    { tag: ['@Regression', '@DB'] },
    async ({ apiClient, dataFactory, db }) => {
      const date1 = dataFactory.getFutureWeekday(3, 18);
      const date2 = dataFactory.getFutureWeekday(4, 19);
      const range1 = dataFactory.buildDateTimeRange(date1, '10:00', 30);
      const range2 = dataFactory.buildDateTimeRange(date2, '14:30', 30);
      const customerData = dataFactory.buildCustomer('db02');

      const cust = (await (
        await apiClient.createCustomer({
          firstName: customerData.firstName,
          lastName: customerData.lastName,
          email: customerData.email,
          phone: customerData.phone,
        })
      ).json()) as ApiCustomer;
      dataFactory.trackCustomer(cust.id, customerData.email);

      const appt = (await (
        await apiClient.createAppointment({
          start: range1.start,
          end: range1.end,
          serviceId: 1,
          providerId: 2,
          customerId: cust.id,
        })
      ).json()) as ApiAppointment;
      dataFactory.trackAppointment(appt.id);

      const beforeRow = await db.getAppointmentById(appt.id);
      expect(String(beforeRow?.start_datetime)).toBe(range1.start);

      const updateResp = await apiClient.updateAppointment(appt.id, {
        start: range2.start,
        end: range2.end,
      });
      expect(updateResp.status()).toBe(200);

      const afterRow = await db.getAppointmentById(appt.id);
      expect(afterRow).not.toBeNull();
      expect(String(afterRow?.start_datetime)).toBe(range2.start);
      expect(String(afterRow?.end_datetime)).toBe(range2.end);
      expect(afterRow?.hash).toBe(beforeRow?.hash);
    },
  );

  test(
    'DB-03: Appointment cancellation removes the appointment record cleanly from MySQL',
    { tag: ['@Regression', '@DB'] },
    async ({ apiClient, request, dataFactory, db }) => {
      const targetDate = dataFactory.getFutureWeekday(4, 20);
      const range = dataFactory.buildDateTimeRange(targetDate, '11:30', 30);
      const customerData = dataFactory.buildCustomer('db03');

      const cust = (await (
        await apiClient.createCustomer({
          firstName: customerData.firstName,
          lastName: customerData.lastName,
          email: customerData.email,
          phone: customerData.phone,
        })
      ).json()) as ApiCustomer;
      dataFactory.trackCustomer(cust.id, customerData.email);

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

      const cancelResp = await request.post(`/index.php/booking_cancellation/of/${appt.hash}`, {
        form: {
          cancellation_reason: 'Automated DB cancellation verification',
        },
      });
      expect(cancelResp.status()).toBe(200);

      const rowById = await db.getAppointmentById(appt.id);
      const rowByHash = await db.getAppointmentByHash(appt.hash);
      expect(rowById).toBeNull();
      expect(rowByHash).toBeNull();
    },
  );

  test(
    'DB-04: Rejected public booking leaves zero appointment or customer records in MySQL',
    { tag: ['@Regression', '@DB'] },
    async ({ request, dataFactory, db }) => {
      const weekendDate = dataFactory.getFutureWeekend(2);
      const customerData = dataFactory.buildCustomer('db04');

      // Attempt to register an appointment outside provider working hours (weekend)
      const registerResp = await request.post('/index.php/booking/register', {
        form: {
          'post_data[customer][first_name]': customerData.firstName,
          'post_data[customer][last_name]': customerData.lastName,
          'post_data[customer][email]': customerData.email,
          'post_data[customer][phone_number]': customerData.phone,
          'post_data[appointment][start_datetime]': `${weekendDate} 10:00:00`,
          'post_data[appointment][end_datetime]': `${weekendDate} 10:30:00`,
          'post_data[appointment][id_users_provider]': '2',
          'post_data[appointment][id_services]': '1',
          'post_data[manage_mode]': '0',
        },
      });
      expect(registerResp.status()).toBe(500);

      const customerRow = await db.getCustomerByEmail(customerData.email);
      expect(customerRow).toBeNull();

      const appts = await db.getAppointmentsForProviderOnDate(2, weekendDate);
      expect(appts).toEqual([]);
    },
  );

  test(
    'DB-05: Interval overlap SQL query accurately detects partial overlapping appointments',
    { tag: ['@Regression', '@DB'] },
    async ({ apiClient, dataFactory, db }) => {
      const targetDate = dataFactory.getFutureWeekday(5, 21);
      const range60 = dataFactory.buildDateTimeRange(targetDate, '10:00', 60);
      const customerData = dataFactory.buildCustomer('db05');

      const cust = (await (
        await apiClient.createCustomer({
          firstName: customerData.firstName,
          lastName: customerData.lastName,
          email: customerData.email,
          phone: customerData.phone,
        })
      ).json()) as ApiCustomer;
      dataFactory.trackCustomer(cust.id, customerData.email);

      const appt = (await (
        await apiClient.createAppointment({
          start: range60.start,
          end: range60.end,
          serviceId: 2,
          providerId: 4,
          customerId: cust.id,
        })
      ).json()) as ApiAppointment;
      dataFactory.trackAppointment(appt.id);

      // Probe partial overlap [10:30, 11:00) -> should find the [10:00, 11:00) appointment
      const partialOverlap = await db.getOverlappingAppointments(
        4,
        `${targetDate} 10:30:00`,
        `${targetDate} 11:00:00`,
      );
      expect(partialOverlap.map((r) => r.id)).toContain(appt.id);

      // Probe adjacent boundary [11:00, 11:30) -> half-open intervals do not overlap
      const adjacentSlot = await db.getOverlappingAppointments(
        4,
        `${targetDate} 11:00:00`,
        `${targetDate} 11:30:00`,
      );
      expect(adjacentSlot.map((r) => r.id)).not.toContain(appt.id);
    },
  );
});
