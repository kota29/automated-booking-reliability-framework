import crypto from 'crypto';

export interface CustomerTestData {
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  address: string;
  city: string;
  zip: string;
  notes: string;
}

export class TestDataFactory {
  private readonly createdAppointmentIds: number[] = [];
  private readonly createdCustomerIds: number[] = [];
  private readonly createdCustomerEmails: string[] = [];
  private readonly createdWorkingPlanExceptionIds: number[] = [];

  constructor(private readonly projectShiftWeekdays = 0) {}

  trackAppointment(id: number): void {
    if (!this.createdAppointmentIds.includes(id)) {
      this.createdAppointmentIds.push(id);
    }
  }

  trackCustomer(id: number, email?: string): void {
    if (!this.createdCustomerIds.includes(id)) {
      this.createdCustomerIds.push(id);
    }
    if (email && !this.createdCustomerEmails.includes(email)) {
      this.createdCustomerEmails.push(email);
    }
  }

  trackCustomerEmail(email: string): void {
    if (!this.createdCustomerEmails.includes(email)) {
      this.createdCustomerEmails.push(email);
    }
  }

  trackWorkingPlanException(id: number): void {
    if (!this.createdWorkingPlanExceptionIds.includes(id)) {
      this.createdWorkingPlanExceptionIds.push(id);
    }
  }

  getTrackedAppointments(): number[] {
    return [...this.createdAppointmentIds];
  }

  getTrackedCustomerIds(): number[] {
    return [...this.createdCustomerIds];
  }

  getTrackedCustomerEmails(): string[] {
    return [...this.createdCustomerEmails];
  }

  getTrackedWorkingPlanExceptionIds(): number[] {
    return [...this.createdWorkingPlanExceptionIds];
  }

  buildCustomer(prefix = 'qa'): CustomerTestData {
    const suffix = crypto.randomBytes(4).toString('hex');
    const email = `${prefix}.${suffix}@qa-reliability.local`;
    this.trackCustomerEmail(email);

    return {
      firstName: `Niamh_${suffix.slice(0, 4)}`,
      lastName: `ODonnell`,
      email,
      phone: `+35387${Math.floor(1000000 + Math.random() * 8999999)}`,
      address: '25 St Stephen Green',
      city: 'Dublin',
      zip: 'D02 XY00',
      notes: `Automated QA booking (${suffix})`,
    };
  }

  /**
   * Returns a future weekday (Mon-Fri) formatted as YYYY-MM-DD, offset by at least `minDaysAhead`
   * and additionally skipping `weekdayOffset` valid weekdays so tests stay isolated by date.
   */
  getFutureWeekday(minDaysAhead = 2, weekdayOffset = 0): string {
    const cursor = new Date();
    cursor.setUTCHours(12, 0, 0, 0);
    cursor.setUTCDate(cursor.getUTCDate() + minDaysAhead);

    let remaining = weekdayOffset + this.projectShiftWeekdays;
    while (true) {
      const day = cursor.getUTCDay();
      const isWeekday = day >= 1 && day <= 5;
      if (isWeekday) {
        if (remaining === 0) {
          return this.formatYmd(cursor);
        }
        remaining -= 1;
      }
      cursor.setUTCDate(cursor.getUTCDate() + 1);
    }
  }

  /**
   * Returns the next Saturday or Sunday at least `minDaysAhead` days from today.
   */
  getFutureWeekend(minDaysAhead = 2): string {
    const cursor = new Date();
    cursor.setUTCHours(12, 0, 0, 0);
    cursor.setUTCDate(cursor.getUTCDate() + minDaysAhead);

    while (cursor.getUTCDay() !== 6 && cursor.getUTCDay() !== 0) {
      cursor.setUTCDate(cursor.getUTCDate() + 1);
    }
    return this.formatYmd(cursor);
  }

  formatYmd(date: Date): string {
    const y = date.getUTCFullYear();
    const m = String(date.getUTCMonth() + 1).padStart(2, '0');
    const d = String(date.getUTCDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  buildDateTimeRange(
    dateYmd: string,
    startHm: string,
    durationMinutes: number,
  ): {
    start: string;
    end: string;
  } {
    const [hours, minutes] = startHm.split(':').map(Number);
    const startDate = new Date(`${dateYmd}T00:00:00Z`);
    startDate.setUTCHours(hours, minutes, 0, 0);
    const endDate = new Date(startDate.getTime() + durationMinutes * 60 * 1000);

    const fmt = (dt: Date): string =>
      `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(
        dt.getUTCDate(),
      ).padStart(2, '0')} ${String(dt.getUTCHours()).padStart(2, '0')}:${String(
        dt.getUTCMinutes(),
      ).padStart(2, '0')}:00`;

    return { start: fmt(startDate), end: fmt(endDate) };
  }
}
