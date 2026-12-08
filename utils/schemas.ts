export const serviceRecordSchema = {
  type: 'object',
  required: ['id', 'name', 'duration', 'attendantsNumber'],
  properties: {
    id: { type: 'integer' },
    name: { type: 'string' },
    duration: { type: ['integer', 'string'] },
    price: { type: ['number', 'string', 'null'] },
    currency: { type: ['string', 'null'] },
    description: { type: ['string', 'null'] },
    location: { type: ['string', 'null'] },
    slotInterval: { type: ['integer', 'string', 'null'] },
    attendantsNumber: { type: 'integer' },
    isPrivate: { type: 'boolean' },
    serviceCategoryId: { type: ['integer', 'null'] },
  },
  additionalProperties: true,
} as const;

export const providerRecordSchema = {
  type: 'object',
  required: ['id', 'firstName', 'lastName', 'email', 'timezone', 'services'],
  properties: {
    id: { type: 'integer' },
    firstName: { type: 'string' },
    lastName: { type: 'string' },
    email: { type: 'string' },
    phone: { type: ['string', 'null'] },
    timezone: { type: 'string' },
    services: { type: 'array', items: { type: 'integer' } },
    settings: { type: 'object' },
  },
  additionalProperties: true,
} as const;

export const appointmentRecordSchema = {
  type: 'object',
  required: ['id', 'start', 'end', 'hash', 'serviceId', 'providerId', 'customerId'],
  properties: {
    id: { type: 'integer' },
    book: { type: ['string', 'null'] },
    start: { type: 'string', pattern: '^\\d{4}-\\d{2}-\\d{2} \\d{2}:\\d{2}:\\d{2}$' },
    end: { type: 'string', pattern: '^\\d{4}-\\d{2}-\\d{2} \\d{2}:\\d{2}:\\d{2}$' },
    location: { type: ['string', 'null'] },
    meetingLink: { type: ['string', 'null'] },
    notes: { type: ['string', 'null'] },
    hash: { type: 'string', minLength: 1 },
    color: { type: ['string', 'null'] },
    status: { type: ['string', 'null'] },
    serviceId: { type: 'integer' },
    providerId: { type: 'integer' },
    customerId: { type: 'integer' },
  },
  additionalProperties: true,
} as const;

export const customerRecordSchema = {
  type: 'object',
  required: ['id', 'firstName', 'lastName', 'email'],
  properties: {
    id: { type: 'integer' },
    firstName: { type: 'string' },
    lastName: { type: 'string' },
    email: { type: 'string' },
    phone: { type: ['string', 'null'] },
    timezone: { type: ['string', 'null'] },
    language: { type: ['string', 'null'] },
  },
  additionalProperties: true,
} as const;

export const availabilityArraySchema = {
  type: 'array',
  items: {
    type: 'string',
    pattern: '^\\d{2}:\\d{2}$',
  },
} as const;
