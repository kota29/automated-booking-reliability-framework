import { APIRequestContext, APIResponse } from '@playwright/test';
import { testConfig } from '../testConfig';

export interface ApiService {
  id: number;
  name: string;
  duration: number;
  price: number;
  currency: string;
  description: string | null;
  location: string | null;
  slotInterval: number;
  attendantsNumber: number;
  isPrivate: boolean;
  serviceCategoryId: number | null;
}

export interface ApiProvider {
  id: number;
  firstName: string;
  lastName: string;
  email: string;
  phone: string | null;
  timezone: string;
  services: number[];
  settings?: Record<string, unknown>;
}

export interface ApiCustomer {
  id: number;
  firstName: string;
  lastName: string;
  email: string;
  phone: string | null;
  address?: string | null;
  city?: string | null;
  zip?: string | null;
  timezone?: string | null;
  language?: string | null;
}

export interface ApiAppointment {
  id: number;
  book: string | null;
  start: string;
  end: string;
  location: string | null;
  meetingLink: string | null;
  notes: string | null;
  hash: string;
  color: string | null;
  status: string | null;
  serviceId: number;
  providerId: number;
  customerId: number;
}

export interface CreateAppointmentPayload {
  start: string;
  end?: string;
  serviceId: number;
  providerId: number;
  customerId: number;
  location?: string;
  notes?: string;
  status?: string;
}

export interface CreateCustomerPayload {
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  address?: string;
  city?: string;
  zip?: string;
  timezone?: string;
  language?: string;
}

export class EasyAppointmentsApiClient {
  private readonly request: APIRequestContext;
  private readonly apiBaseUrl: string;

  constructor(request: APIRequestContext, apiBaseUrl = testConfig.apiBaseUrl) {
    this.request = request;
    this.apiBaseUrl = apiBaseUrl.replace(/\/+$/, '');
  }

  getBasicAuthHeaders(
    username = testConfig.adminUsername,
    password = testConfig.adminPassword,
  ): Record<string, string> {
    const encoded = Buffer.from(`${username}:${password}`).toString('base64');
    return {
      Authorization: `Basic ${encoded}`,
      Accept: 'application/json',
      'Content-Type': 'application/json',
    };
  }

  getBearerAuthHeaders(token = testConfig.apiToken): Record<string, string> {
    if (!token) {
      throw new Error('EA_API_TOKEN is not configured.');
    }
    return {
      Authorization: `Bearer ${token}`,
      Accept: 'application/json',
      'Content-Type': 'application/json',
    };
  }

  private getDefaultAuthHeaders(): Record<string, string> {
    return testConfig.apiToken ? this.getBearerAuthHeaders() : this.getBasicAuthHeaders();
  }

  async getServices(headers = this.getDefaultAuthHeaders()): Promise<APIResponse> {
    return this.request.get(`${this.apiBaseUrl}/services`, { headers });
  }

  async getService(
    id: number | string,
    headers = this.getDefaultAuthHeaders(),
  ): Promise<APIResponse> {
    return this.request.get(`${this.apiBaseUrl}/services/${id}`, { headers });
  }

  async getProviders(headers = this.getDefaultAuthHeaders()): Promise<APIResponse> {
    return this.request.get(`${this.apiBaseUrl}/providers`, { headers });
  }

  async getProvider(
    id: number | string,
    headers = this.getDefaultAuthHeaders(),
  ): Promise<APIResponse> {
    return this.request.get(`${this.apiBaseUrl}/providers/${id}`, { headers });
  }

  async getAvailabilities(
    params: { providerId: number; serviceId: number; date: string },
    headers = this.getDefaultAuthHeaders(),
  ): Promise<APIResponse> {
    return this.request.get(`${this.apiBaseUrl}/availabilities`, {
      headers,
      params: {
        providerId: String(params.providerId),
        serviceId: String(params.serviceId),
        date: params.date,
      },
    });
  }

  async getAppointments(
    params?: Record<string, string | number>,
    headers = this.getDefaultAuthHeaders(),
  ): Promise<APIResponse> {
    const stringParams = params
      ? Object.fromEntries(Object.entries(params).map(([k, v]) => [k, String(v)]))
      : undefined;
    return this.request.get(`${this.apiBaseUrl}/appointments`, {
      headers,
      params: stringParams,
    });
  }

  async getAppointment(
    id: number | string,
    headers = this.getDefaultAuthHeaders(),
  ): Promise<APIResponse> {
    return this.request.get(`${this.apiBaseUrl}/appointments/${id}`, { headers });
  }

  async createAppointment(
    payload: CreateAppointmentPayload | Record<string, unknown>,
    headers = this.getDefaultAuthHeaders(),
  ): Promise<APIResponse> {
    return this.request.post(`${this.apiBaseUrl}/appointments`, {
      headers,
      data: payload,
    });
  }

  async updateAppointment(
    id: number | string,
    payload: Partial<CreateAppointmentPayload> | Record<string, unknown>,
    headers = this.getDefaultAuthHeaders(),
  ): Promise<APIResponse> {
    return this.request.put(`${this.apiBaseUrl}/appointments/${id}`, {
      headers,
      data: payload,
    });
  }

  async deleteAppointment(
    id: number | string,
    headers = this.getDefaultAuthHeaders(),
  ): Promise<APIResponse> {
    return this.request.delete(`${this.apiBaseUrl}/appointments/${id}`, { headers });
  }

  async getCustomers(
    params?: Record<string, string | number>,
    headers = this.getDefaultAuthHeaders(),
  ): Promise<APIResponse> {
    const stringParams = params
      ? Object.fromEntries(Object.entries(params).map(([k, v]) => [k, String(v)]))
      : undefined;
    return this.request.get(`${this.apiBaseUrl}/customers`, {
      headers,
      params: stringParams,
    });
  }

  async createCustomer(
    payload: CreateCustomerPayload | Record<string, unknown>,
    headers = this.getDefaultAuthHeaders(),
  ): Promise<APIResponse> {
    return this.request.post(`${this.apiBaseUrl}/customers`, {
      headers,
      data: payload,
    });
  }

  async deleteCustomer(
    id: number | string,
    headers = this.getDefaultAuthHeaders(),
  ): Promise<APIResponse> {
    return this.request.delete(`${this.apiBaseUrl}/customers/${id}`, { headers });
  }

  async getWorkingPlanExceptions(
    params?: Record<string, string | number>,
    headers = this.getDefaultAuthHeaders(),
  ): Promise<APIResponse> {
    const stringParams = params
      ? Object.fromEntries(Object.entries(params).map(([k, v]) => [k, String(v)]))
      : undefined;
    return this.request.get(`${this.apiBaseUrl}/working_plan_exceptions`, {
      headers,
      params: stringParams,
    });
  }

  async createWorkingPlanException(
    payload: Record<string, unknown>,
    headers = this.getDefaultAuthHeaders(),
  ): Promise<APIResponse> {
    return this.request.post(`${this.apiBaseUrl}/working_plan_exceptions`, {
      headers,
      data: payload,
    });
  }

  async deleteWorkingPlanException(
    id: number | string,
    headers = this.getDefaultAuthHeaders(),
  ): Promise<APIResponse> {
    return this.request.delete(`${this.apiBaseUrl}/working_plan_exceptions/${id}`, { headers });
  }

  async getSettings(headers = this.getDefaultAuthHeaders()): Promise<APIResponse> {
    return this.request.get(`${this.apiBaseUrl}/settings`, { headers });
  }

  async getSetting(name: string, headers = this.getDefaultAuthHeaders()): Promise<APIResponse> {
    return this.request.get(`${this.apiBaseUrl}/settings/${name}`, { headers });
  }
}
