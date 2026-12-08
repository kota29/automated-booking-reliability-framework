import Ajv from 'ajv';
import { APIResponse, expect } from '@playwright/test';

const ajv = new Ajv({ allErrors: true, strict: false });

export class APIActions {
  async verifyStatusCode(response: APIResponse, expectedStatus = 200): Promise<void> {
    const bodyText = await response.text().catch(() => '');
    expect(
      response.status(),
      `Expected HTTP ${expectedStatus}, received ${response.status()} for ${response.url()}. Body: ${bodyText.slice(0, 400)}`,
    ).toBe(expectedStatus);
  }

  validateJsonSchema(schema: object, payload: unknown, label = 'response'): void {
    const validate = ajv.compile(schema);
    const valid = validate(payload);
    expect(
      valid,
      `JSON schema validation failed for ${label}: ${ajv.errorsText(validate.errors)}`,
    ).toBe(true);
  }

  async verifyResponseHeaders(response: APIResponse, expectedHeaders: string[]): Promise<void> {
    const actualHeaders = new Set(
      response.headersArray().map((header) => header.name.trim().toLowerCase()),
    );
    const missing = expectedHeaders
      .map((h) => h.trim().toLowerCase())
      .filter((h) => !actualHeaders.has(h));
    expect(missing, `Missing expected response headers: ${missing.join(', ')}`).toEqual([]);
  }
}
