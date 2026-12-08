import test from '@lib/BaseTest';
import { expect } from '@playwright/test';
import {
  ApiAppointment,
  ApiCustomer,
  ApiProvider,
  ApiService,
} from '@lib/EasyAppointmentsApiClient';
import {
  appointmentRecordSchema,
  availabilityArraySchema,
  customerRecordSchema,
  providerRecordSchema,
  serviceRecordSchema,
} from '@utils/schemas';
import { testConfig } from '../../testConfig';

test.describe('Easy!Appointments REST API v1 Suite', () => {
  test(
    'API-01: Retrieve services and providers and validate OpenAPI JSON schemas',
    { tag: ['@Smoke', '@API'] },
    async ({ apiClient, apiActions }) => {
      const servicesResp = await apiClient.getServices();
      await apiActions.verifyStatusCode(servicesResp, 200);
      await apiActions.verifyResponseHeaders(servicesResp, ['content-type']);

      const services = (await servicesResp.json()) as ApiService[];
      expect(services.length).toBeGreaterThanOrEqual(3);
      for (const service of services) {
        apiActions.validateJsonSchema(serviceRecordSchema, service, `service#${service.id}`);
      }

      const providersResp = await apiClient.getProviders();
      await apiActions.verifyStatusCode(providersResp, 200);
      const providers = (await providersResp.json()) as ApiProvider[];
      expect(providers.length).toBeGreaterThanOrEqual(2);
      for (const provider of providers) {
        apiActions.validateJsonSchema(providerRecordSchema, provider, `provider#${provider.id}`);
      }
    },
  );

  test(
    'API-02: Retrieve available time slots for a weekday and empty slots for a weekend',
    { tag: ['@Smoke', '@API'] },
    async ({ apiClient, apiActions, dataFactory }) => {
      const weekday = dataFactory.getFutureWeekday(2, 10);
      const weekend = dataFactory.getFutureWeekend(2);

      const weekdayResp = await apiClient.getAvailabilities({
        providerId: 2,
        serviceId: 1,
        date: weekday,
      });
      await apiActions.verifyStatusCode(weekdayResp, 200);
      const weekdaySlots = (await weekdayResp.json()) as string[];
      apiActions.validateJsonSchema(
        availabilityArraySchema,
        weekdaySlots,
        'weekday availabilities',
      );
      expect(weekdaySlots).toContain('09:00');
      expect(weekdaySlots).not.toContain('13:00');

      const weekendResp = await apiClient.getAvailabilities({
        providerId: 2,
        serviceId: 1,
        date: weekend,
      });
      await apiActions.verifyStatusCode(weekendResp, 200);
      const weekendSlots = (await weekendResp.json()) as string[];
      expect(weekendSlots).toEqual([]);
    },
  );

  test(
    'API-03: Full appointment CRUD lifecycle (POST -> GET -> PUT -> DELETE -> GET 404)',
    { tag: ['@Smoke', '@API'] },
    async ({ apiClient, apiActions, dataFactory }) => {
      const customerData = dataFactory.buildCustomer('api03');
      const targetDate = dataFactory.getFutureWeekday(3, 11);
      const initialRange = dataFactory.buildDateTimeRange(targetDate, '09:00', 30);
      const updatedRange = dataFactory.buildDateTimeRange(targetDate, '11:00', 30);

      const custResp = await apiClient.createCustomer({
        firstName: customerData.firstName,
        lastName: customerData.lastName,
        email: customerData.email,
        phone: customerData.phone,
      });
      await apiActions.verifyStatusCode(custResp, 201);
      const customer = (await custResp.json()) as ApiCustomer;
      apiActions.validateJsonSchema(customerRecordSchema, customer, 'created customer');
      dataFactory.trackCustomer(customer.id, customer.email);

      let appointmentId = 0;

      await test.step('POST /appointments creates a new appointment (201)', async () => {
        const createResp = await apiClient.createAppointment({
          start: initialRange.start,
          serviceId: 1,
          providerId: 2,
          customerId: customer.id,
          notes: 'Initial API booking',
        });
        await apiActions.verifyStatusCode(createResp, 201);
        const created = (await createResp.json()) as ApiAppointment;
        apiActions.validateJsonSchema(appointmentRecordSchema, created, 'created appointment');
        appointmentId = created.id;
        dataFactory.trackAppointment(appointmentId);
        expect(created.start).toBe(initialRange.start);
        expect(created.end).toBe(initialRange.end);
      });

      await test.step('GET /appointments/:id retrieves exact appointment details (200)', async () => {
        const getResp = await apiClient.getAppointment(appointmentId);
        await apiActions.verifyStatusCode(getResp, 200);
        const fetched = (await getResp.json()) as ApiAppointment;
        apiActions.validateJsonSchema(appointmentRecordSchema, fetched, 'fetched appointment');
        expect(fetched.id).toBe(appointmentId);
        expect(fetched.notes).toBe('Initial API booking');
      });

      await test.step('PUT /appointments/:id updates appointment time and notes (200)', async () => {
        const putResp = await apiClient.updateAppointment(appointmentId, {
          start: updatedRange.start,
          end: updatedRange.end,
          notes: 'Updated via REST API',
        });
        await apiActions.verifyStatusCode(putResp, 200);
        const updated = (await putResp.json()) as ApiAppointment;
        apiActions.validateJsonSchema(appointmentRecordSchema, updated, 'updated appointment');
        expect(updated.start).toBe(updatedRange.start);
        expect(updated.end).toBe(updatedRange.end);
        expect(updated.notes).toBe('Updated via REST API');
      });

      await test.step('DELETE /appointments/:id deletes appointment (204) and subsequent GET returns 404', async () => {
        const delResp = await apiClient.deleteAppointment(appointmentId);
        await apiActions.verifyStatusCode(delResp, 204);

        const afterDelResp = await apiClient.getAppointment(appointmentId);
        await apiActions.verifyStatusCode(afterDelResp, 404);
      });
    },
  );

  test(
    'API-04: Authentication and authorisation enforce 401/403 on unauthenticated and protected calls',
    { tag: ['@Regression', '@API'] },
    async ({ apiClient, apiActions }) => {
      await test.step('Reject unauthenticated requests with 401', async () => {
        const resp = await apiClient.getAppointments(undefined, { Accept: 'application/json' });
        await apiActions.verifyStatusCode(resp, 401);
      });

      await test.step('Reject invalid Basic Auth credentials with 401', async () => {
        const badHeaders = apiClient.getBasicAuthHeaders(
          testConfig.adminUsername,
          'definitely-wrong-password',
        );
        const resp = await apiClient.getServices(badHeaders);
        await apiActions.verifyStatusCode(resp, 401);
      });

      await test.step('Reject invalid Bearer token with 401', async () => {
        const badTokenHeaders = apiClient.getBearerAuthHeaders('invalid-token-value');
        const resp = await apiClient.getProviders(badTokenHeaders);
        await apiActions.verifyStatusCode(resp, 401);
      });

      await test.step('Accept valid Basic Auth credentials (200)', async () => {
        const validBasicHeaders = apiClient.getBasicAuthHeaders();
        const resp = await apiClient.getServices(validBasicHeaders);
        await apiActions.verifyStatusCode(resp, 200);
      });

      await test.step('Block reading protected credential setting api_token via Settings API (403)', async () => {
        const resp = await apiClient.getSetting('api_token');
        await apiActions.verifyStatusCode(resp, 403);
      });
    },
  );

  test(
    'API-05: Reject invalid payloads, missing mandatory fields and below-minimum duration with 400',
    { tag: ['@Regression', '@API'] },
    async ({ apiClient, apiActions, dataFactory }) => {
      const customerData = dataFactory.buildCustomer('api05');
      const custResp = await apiClient.createCustomer({
        firstName: customerData.firstName,
        lastName: customerData.lastName,
        email: customerData.email,
        phone: customerData.phone,
      });
      const customer = (await custResp.json()) as ApiCustomer;
      dataFactory.trackCustomer(customer.id, customer.email);

      await test.step('Missing mandatory fields (missing start with end provided, and missing customerId)', async () => {
        const missingStart = await apiClient.createAppointment({
          end: `${dataFactory.getFutureWeekday(3, 12)} 10:00:00`,
          serviceId: 1,
          providerId: 2,
          customerId: customer.id,
        });
        await apiActions.verifyStatusCode(missingStart, 400);

        const missingCustomer = await apiClient.createAppointment({
          start: `${dataFactory.getFutureWeekday(3, 12)} 09:30:00`,
          end: `${dataFactory.getFutureWeekday(3, 12)} 10:00:00`,
          serviceId: 1,
          providerId: 2,
        });
        await apiActions.verifyStatusCode(missingCustomer, 400);
      });

      await test.step('Invalid datetime string', async () => {
        const resp = await apiClient.createAppointment({
          start: '2026-02-30 09:00:00',
          end: '2026-02-30 09:30:00',
          serviceId: 1,
          providerId: 2,
          customerId: customer.id,
        });
        await apiActions.verifyStatusCode(resp, 400);
      });

      await test.step('Duration below minimum threshold (< 5 minutes)', async () => {
        const date = dataFactory.getFutureWeekday(3, 12);
        const resp = await apiClient.createAppointment({
          start: `${date} 09:00:00`,
          end: `${date} 09:02:00`,
          serviceId: 1,
          providerId: 2,
          customerId: customer.id,
        });
        await apiActions.verifyStatusCode(resp, 400);
      });
    },
  );

  test(
    'API-06: Invalid and non-existent resource identifiers return 404 or 400 appropriately',
    { tag: ['@Regression', '@API'] },
    async ({ apiClient, apiActions, dataFactory }) => {
      const nonExistentId = 9999999;

      await apiActions.verifyStatusCode(await apiClient.getAppointment(nonExistentId), 404);
      await apiActions.verifyStatusCode(
        await apiClient.updateAppointment(nonExistentId, { notes: 'Ghost update' }),
        404,
      );
      await apiActions.verifyStatusCode(await apiClient.deleteAppointment(nonExistentId), 404);

      const date = dataFactory.getFutureWeekday(3, 13);
      const badRefResp = await apiClient.createAppointment({
        start: `${date} 10:00:00`,
        end: `${date} 10:30:00`,
        serviceId: nonExistentId,
        providerId: 2,
        customerId: nonExistentId,
      });
      await apiActions.verifyStatusCode(badRefResp, 400);
    },
  );

  test(
    'API-07: Security regression ensures PUT body id cannot hijack update to a different appointment',
    { tag: ['@Regression', '@API'] },
    async ({ apiClient, apiActions, dataFactory }) => {
      const date = dataFactory.getFutureWeekday(4, 14);
      const cust1Data = dataFactory.buildCustomer('api07a');
      const cust2Data = dataFactory.buildCustomer('api07b');

      const cust1 = (await (
        await apiClient.createCustomer({
          firstName: cust1Data.firstName,
          lastName: cust1Data.lastName,
          email: cust1Data.email,
          phone: cust1Data.phone,
        })
      ).json()) as ApiCustomer;
      dataFactory.trackCustomer(cust1.id, cust1.email);

      const cust2 = (await (
        await apiClient.createCustomer({
          firstName: cust2Data.firstName,
          lastName: cust2Data.lastName,
          email: cust2Data.email,
          phone: cust2Data.phone,
        })
      ).json()) as ApiCustomer;
      dataFactory.trackCustomer(cust2.id, cust2.email);

      const range1 = dataFactory.buildDateTimeRange(date, '09:00', 30);
      const range2 = dataFactory.buildDateTimeRange(date, '10:00', 30);

      const appt1 = (await (
        await apiClient.createAppointment({
          start: range1.start,
          end: range1.end,
          serviceId: 1,
          providerId: 2,
          customerId: cust1.id,
          notes: 'Original Appt 1',
        })
      ).json()) as ApiAppointment;
      dataFactory.trackAppointment(appt1.id);

      const appt2 = (await (
        await apiClient.createAppointment({
          start: range2.start,
          end: range2.end,
          serviceId: 1,
          providerId: 2,
          customerId: cust2.id,
          notes: 'Original Appt 2',
        })
      ).json()) as ApiAppointment;
      dataFactory.trackAppointment(appt2.id);

      // Attempt to overwrite appt1 while targeting appt2's URL with id: appt1.id in body
      const putResp = await apiClient.updateAppointment(appt2.id, {
        id: appt1.id,
        notes: 'Mutated via URL ID',
      });
      await apiActions.verifyStatusCode(putResp, 200);

      const fetched1 = (await (await apiClient.getAppointment(appt1.id)).json()) as ApiAppointment;
      const fetched2 = (await (await apiClient.getAppointment(appt2.id)).json()) as ApiAppointment;

      expect(fetched1.notes).toBe('Original Appt 1');
      expect(fetched2.notes).toBe('Mutated via URL ID');
    },
  );

  test(
    'API-08: Query parameters (date, providerId, serviceId) filter GET /appointments accurately',
    { tag: ['@Regression', '@API'] },
    async ({ apiClient, apiActions, dataFactory }) => {
      const targetDate = dataFactory.getFutureWeekday(5, 15);
      const range = dataFactory.buildDateTimeRange(targetDate, '15:30', 30);
      const customerData = dataFactory.buildCustomer('api08');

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
          providerId: 4,
          customerId: cust.id,
        })
      ).json()) as ApiAppointment;
      dataFactory.trackAppointment(appt.id);

      const filteredResp = await apiClient.getAppointments({
        date: targetDate,
        providerId: 4,
        serviceId: 1,
      });
      await apiActions.verifyStatusCode(filteredResp, 200);
      const results = (await filteredResp.json()) as ApiAppointment[];
      expect(results.some((a) => a.id === appt.id)).toBe(true);
      for (const item of results) {
        expect(item.providerId).toBe(4);
        expect(item.serviceId).toBe(1);
        expect(item.start.startsWith(targetDate)).toBe(true);
      }
    },
  );

  test(
    'API-09: Documented behaviour check — REST API POST /appointments permits overlapping slots without availability guard',
    { tag: ['@Regression', '@API'] },
    async ({ apiClient, apiActions, dataFactory, db }) => {
      const targetDate = dataFactory.getFutureWeekday(6, 16);
      const range = dataFactory.buildDateTimeRange(targetDate, '16:00', 30);
      const custAData = dataFactory.buildCustomer('api09a');
      const custBData = dataFactory.buildCustomer('api09b');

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

      const firstResp = await apiClient.createAppointment({
        start: range.start,
        end: range.end,
        serviceId: 1,
        providerId: 2,
        customerId: custA.id,
      });
      await apiActions.verifyStatusCode(firstResp, 201);
      const firstAppt = (await firstResp.json()) as ApiAppointment;
      dataFactory.trackAppointment(firstAppt.id);

      const secondResp = await apiClient.createAppointment({
        start: range.start,
        end: range.end,
        serviceId: 1,
        providerId: 2,
        customerId: custB.id,
      });

      // Easy!Appointments Appointments_api_v1::store() delegates straight to Appointments_model::save()
      // without invoking Availability::get_available_hours(), allowing administrative double-booking via API.
      expect(secondResp.status()).toBe(201);
      const secondAppt = (await secondResp.json()) as ApiAppointment;
      dataFactory.trackAppointment(secondAppt.id);

      const overlapping = await db.getOverlappingAppointments(2, range.start, range.end);
      expect(overlapping.length).toBe(2);
    },
  );

  test(
    'API-10: Missing serviceId and end on POST /appointments should return 400 Bad Request (tracks BUG-02)',
    { tag: ['@Regression', '@API'] },
    async ({ apiClient, apiActions, dataFactory }) => {
      test.fail(
        true,
        'BUG-02: Easy!Appointments v1.6.1 Appointments_api_v1::store() returns HTTP 500 ("Unknown or bad format (PTM)") before validation when serviceId and end are omitted',
      );
      const customerData = dataFactory.buildCustomer('api10');
      const cust = (await (
        await apiClient.createCustomer({
          firstName: customerData.firstName,
          lastName: customerData.lastName,
          email: customerData.email,
          phone: customerData.phone,
        })
      ).json()) as ApiCustomer;
      dataFactory.trackCustomer(cust.id, customerData.email);

      const resp = await apiClient.createAppointment({
        providerId: 2,
        customerId: cust.id,
      });
      await apiActions.verifyStatusCode(resp, 400);
    },
  );
});
