import { BrowserContext, expect, Locator, Page } from '@playwright/test';
import { CustomerTestData } from '@utils/TestDataFactory';

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

export class BookingPage {
  readonly page: Page;
  readonly context: BrowserContext;

  // Step 1: Service & Provider
  readonly wizardFrame1: Locator;
  readonly selectService: Locator;
  readonly selectProvider: Locator;
  readonly serviceDescription: Locator;
  readonly nextStep1Button: Locator;
  readonly servicePromptError: Locator;

  // Step 2: Date & Time
  readonly wizardFrame2: Locator;
  readonly calendarContainer: Locator;
  readonly timezoneSelect: Locator;
  readonly availableHoursContainer: Locator;
  readonly availableHourButtons: Locator;
  readonly selectedHourButton: Locator;
  readonly nextStep2Button: Locator;
  readonly backStep2Button: Locator;
  readonly selectHourPrompt: Locator;

  // Step 3: Customer Info
  readonly wizardFrame3: Locator;
  readonly firstNameInput: Locator;
  readonly lastNameInput: Locator;
  readonly emailInput: Locator;
  readonly phoneInput: Locator;
  readonly addressInput: Locator;
  readonly cityInput: Locator;
  readonly zipInput: Locator;
  readonly notesTextarea: Locator;
  readonly formMessage: Locator;
  readonly nextStep3Button: Locator;
  readonly backStep3Button: Locator;

  // Step 4: Confirmation
  readonly wizardFrame4: Locator;
  readonly appointmentDetailsBox: Locator;
  readonly customerDetailsBox: Locator;
  readonly confirmSubmitButton: Locator;
  readonly backStep4Button: Locator;

  // Confirmation & Cancellation
  readonly confirmationHeading: Locator;
  readonly cancelAppointmentButton: Locator;
  readonly cancellationReasonInput: Locator;
  readonly cancellationHeading: Locator;
  readonly bookingHeaderSelection: Locator;

  constructor(page: Page, context: BrowserContext) {
    this.page = page;
    this.context = context;

    this.wizardFrame1 = page.locator('#wizard-frame-1');
    this.selectService = page.locator('#select-service');
    this.selectProvider = page.locator('#select-provider');
    this.serviceDescription = page.locator('#service-description');
    this.nextStep1Button = page.locator('#button-next-1');
    this.servicePromptError = page.locator('#select-service-prompt');

    this.wizardFrame2 = page.locator('#wizard-frame-2');
    this.calendarContainer = this.wizardFrame2.locator('.flatpickr-calendar');
    this.timezoneSelect = page.locator('#select-timezone');
    this.availableHoursContainer = page.locator('#available-hours');
    this.availableHourButtons = page.locator('#available-hours button.available-hour');
    this.selectedHourButton = page.locator('#available-hours button.available-hour.selected-hour');
    this.nextStep2Button = page.locator('#button-next-2');
    this.backStep2Button = page.locator('#button-back-2');
    this.selectHourPrompt = page.locator('#select-hour-prompt');

    this.wizardFrame3 = page.locator('#wizard-frame-3');
    this.firstNameInput = page.locator('#first-name');
    this.lastNameInput = page.locator('#last-name');
    this.emailInput = page.locator('#email');
    this.phoneInput = page.locator('#phone-number');
    this.addressInput = page.locator('#address');
    this.cityInput = page.locator('#city');
    this.zipInput = page.locator('#zip-code');
    this.notesTextarea = page.locator('#notes');
    this.formMessage = page.locator('#form-message');
    this.nextStep3Button = page.locator('#button-next-3');
    this.backStep3Button = page.locator('#button-back-3');

    this.wizardFrame4 = page.locator('#wizard-frame-4');
    this.appointmentDetailsBox = page.locator('#appointment-details');
    this.customerDetailsBox = page.locator('#customer-details');
    this.confirmSubmitButton = page.locator('#book-appointment-submit');
    this.backStep4Button = page.locator('#button-back-4');

    this.confirmationHeading = page.getByRole('heading', {
      name: /Your appointment has been successfully registered/i,
    });
    this.cancelAppointmentButton = page.locator('#cancel-appointment');
    this.cancellationReasonInput = page.locator('#cancellation-reason');
    this.cancellationHeading = page.getByRole('heading', {
      name: /Appointment Cancelled/i,
    });
    this.bookingHeaderSelection = page.locator('.display-booking-selection');
  }

  async open(): Promise<void> {
    await this.page.goto('/');
    await expect(this.wizardFrame1).toBeVisible();
  }

  async openReschedule(appointmentHash: string): Promise<void> {
    const unavailablePromise = this.page.waitForResponse(
      (res) => res.url().includes('booking/get_unavailable_dates') && res.status() === 200,
    );
    await this.page.goto(`/index.php/booking/reschedule/${appointmentHash}`);
    await expect(this.wizardFrame1).toBeVisible();
    await unavailablePromise;
  }

  async chooseServiceAndProvider(serviceName: string, providerName: string): Promise<void> {
    await this.selectService.selectOption({ label: serviceName });
    await expect(this.selectProvider).toBeVisible();
    await this.selectProvider.selectOption({ label: providerName });
  }

  async proceedFromStep1(): Promise<void> {
    const unavailablePromise = this.page.waitForResponse(
      (res) => res.url().includes('booking/get_unavailable_dates') && res.status() === 200,
    );
    await this.nextStep1Button.click();
    await unavailablePromise;
    await expect(this.wizardFrame2).toBeVisible();
    await expect(this.calendarContainer).toBeVisible();
    await expect(this.availableHoursContainer).not.toBeEmpty();
  }

  private toFlatpickrAriaLabel(dateYmd: string): string {
    const [year, monthStr, dayStr] = dateYmd.split('-');
    const monthName = MONTHS[Number(monthStr) - 1];
    const dayNum = Number(dayStr);
    return `${monthName} ${dayNum}, ${year}`;
  }

  private async navigateCalendarToDate(dateYmd: string): Promise<Locator> {
    const ariaLabel = this.toFlatpickrAriaLabel(dateYmd);
    const dayLocator = this.calendarContainer.locator(`.flatpickr-day[aria-label="${ariaLabel}"]`);

    for (let attempt = 0; attempt < 6; attempt += 1) {
      if ((await dayLocator.count()) > 0 && (await dayLocator.first().isVisible())) {
        return dayLocator.first();
      }
      const nextMonthBtn = this.calendarContainer.locator('.flatpickr-next-month');
      const unavailableResponsePromise = this.page.waitForResponse(
        (res) => res.url().includes('booking/get_unavailable_dates') && res.status() === 200,
      );
      await nextMonthBtn.click();
      await unavailableResponsePromise;
      // Wait for jQuery fadeTo(400, 1) and Flatpickr set('disable', ...) redraw to finish
      await this.page.waitForFunction(() => {
        const parent = document.querySelector('#select-date')?.parentElement;
        return parent ? parseFloat(getComputedStyle(parent).opacity) >= 0.99 : true;
      });
      await expect(this.availableHoursContainer).not.toBeEmpty();
    }

    throw new Error(`Calendar day "${ariaLabel}" (${dateYmd}) was not reachable within 6 months.`);
  }

  async isDateDisabled(dateYmd: string): Promise<boolean> {
    const dayLocator = await this.navigateCalendarToDate(dateYmd);
    const classes = (await dayLocator.getAttribute('class')) ?? '';
    return classes.includes('flatpickr-disabled');
  }

  async selectDate(dateYmd: string): Promise<void> {
    const dayLocator = await this.navigateCalendarToDate(dateYmd);
    await expect(dayLocator).not.toHaveClass(/flatpickr-disabled/);

    const classes = (await dayLocator.getAttribute('class')) ?? '';
    if (!classes.includes('selected')) {
      const hoursResponsePromise = this.page.waitForResponse(
        (res) =>
          res.url().includes('booking/get_available_hours') &&
          res.status() === 200 &&
          (res.request().postData()?.includes(dateYmd) ?? false),
      );
      await dayLocator.click();
      await expect(dayLocator).toHaveClass(/selected/);
      await hoursResponsePromise;
    }
    await expect(this.availableHoursContainer).not.toBeEmpty();
  }

  async selectTimezone(timezone: string): Promise<void> {
    const hoursResponsePromise = this.page.waitForResponse(
      (res) => res.url().includes('booking/get_available_hours') && res.status() === 200,
    );
    await this.timezoneSelect.selectOption(timezone);
    await hoursResponsePromise;
  }

  async getAvailableHourLabels(): Promise<string[]> {
    await expect(this.availableHoursContainer).toBeVisible();
    const count = await this.availableHourButtons.count();
    const hours: string[] = [];
    for (let i = 0; i < count; i += 1) {
      const text = (await this.availableHourButtons.nth(i).innerText()).trim();
      hours.push(text);
    }
    return hours;
  }

  async selectTimeSlot(timeHm: string): Promise<void> {
    const slotButton = this.availableHourButtons.filter({ hasText: timeHm }).first();
    await expect(slotButton).toBeVisible();
    await slotButton.click();
    await expect(slotButton).toHaveClass(/selected-hour/);
  }

  async proceedFromStep2(): Promise<void> {
    await this.nextStep2Button.click();
    await expect(this.wizardFrame3).toBeVisible();
  }

  async fillCustomerDetails(customer: Partial<CustomerTestData>): Promise<void> {
    if (customer.firstName !== undefined) {
      await this.firstNameInput.fill(customer.firstName);
    }
    if (customer.lastName !== undefined) {
      await this.lastNameInput.fill(customer.lastName);
    }
    if (customer.email !== undefined) {
      await this.emailInput.fill(customer.email);
    }
    if (customer.phone !== undefined) {
      await this.phoneInput.fill(customer.phone);
    }
    if (customer.address !== undefined) {
      await this.addressInput.fill(customer.address);
    }
    if (customer.city !== undefined) {
      await this.cityInput.fill(customer.city);
    }
    if (customer.zip !== undefined) {
      await this.zipInput.fill(customer.zip);
    }
    if (customer.notes !== undefined) {
      await this.notesTextarea.fill(customer.notes);
    }
  }

  async proceedFromStep3(): Promise<void> {
    await this.nextStep3Button.click();
    await expect(this.wizardFrame4).toBeVisible();
  }

  async submitBookingAndCaptureHash(): Promise<string> {
    const registerResponsePromise = this.page.waitForResponse((res) =>
      res.url().includes('booking/register'),
    );
    await this.confirmSubmitButton.click();
    const registerResponse = await registerResponsePromise;
    expect(registerResponse.status()).toBe(200);
    await this.page.waitForURL(/booking_confirmation\/of\/([a-zA-Z0-9]+)/);
    await expect(this.confirmationHeading).toBeVisible();
    const match = this.page.url().match(/booking_confirmation\/of\/([a-zA-Z0-9]+)/);
    return match?.[1] ?? '';
  }

  async cancelCurrentAppointment(reason: string): Promise<void> {
    await expect(this.cancelAppointmentButton).toBeVisible();
    await this.cancelAppointmentButton.click();
    await expect(this.cancellationReasonInput).toBeVisible();
    await this.cancellationReasonInput.fill(reason);
    const modalConfirmBtn = this.page
      .locator('#message-modal')
      .getByRole('button', { name: /Confirm/i });
    await modalConfirmBtn.click();
    await this.page.waitForURL(/booking_cancellation\/of\/[a-zA-Z0-9]+/);
    await expect(this.cancellationHeading).toBeVisible();
  }
}
