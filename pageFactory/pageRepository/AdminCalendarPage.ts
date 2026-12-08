import { BrowserContext, expect, Locator, Page } from '@playwright/test';
import { CustomerTestData } from '@utils/TestDataFactory';

export class AdminCalendarPage {
  readonly page: Page;
  readonly context: BrowserContext;

  readonly calendarPageRoot: Locator;
  readonly filterSelect: Locator;
  readonly addDropdownButton: Locator;
  readonly insertAppointmentMenuItem: Locator;
  readonly reloadAppointmentsButton: Locator;

  // Appointment modal
  readonly appointmentsModal: Locator;
  readonly modalServiceSelect: Locator;
  readonly modalProviderSelect: Locator;
  readonly modalStartInput: Locator;
  readonly modalEndInput: Locator;
  readonly modalStatusSelect: Locator;
  readonly modalNotesInput: Locator;
  readonly modalFirstNameInput: Locator;
  readonly modalLastNameInput: Locator;
  readonly modalEmailInput: Locator;
  readonly modalPhoneInput: Locator;
  readonly modalSaveButton: Locator;
  readonly notificationToast: Locator;

  constructor(page: Page, context: BrowserContext) {
    this.page = page;
    this.context = context;

    this.calendarPageRoot = page.locator('#calendar-page');
    this.filterSelect = page.locator('#select-filter-item');
    this.addDropdownButton = page.locator(
      '#calendar-actions .dropdown button[data-bs-toggle="dropdown"]',
    );
    this.insertAppointmentMenuItem = page.locator('#insert-appointment');
    this.reloadAppointmentsButton = page.locator('#reload-appointments');

    this.appointmentsModal = page.locator('#appointments-modal');
    this.modalServiceSelect = this.appointmentsModal.locator('#select-service');
    this.modalProviderSelect = this.appointmentsModal.locator('#select-provider');
    this.modalStartInput = this.appointmentsModal.locator('#start-datetime');
    this.modalEndInput = this.appointmentsModal.locator('#end-datetime');
    this.modalStatusSelect = this.appointmentsModal.locator('#appointment-status');
    this.modalNotesInput = this.appointmentsModal.locator('#appointment-notes');
    this.modalFirstNameInput = this.appointmentsModal.locator('#first-name');
    this.modalLastNameInput = this.appointmentsModal.locator('#last-name');
    this.modalEmailInput = this.appointmentsModal.locator('#email');
    this.modalPhoneInput = this.appointmentsModal.locator('#phone-number');
    this.modalSaveButton = this.appointmentsModal.locator('#save-appointment');
    this.notificationToast = page.locator('#notification');
  }

  async openTableView(): Promise<void> {
    await this.page.goto('/index.php/calendar?view=table');
    await expect(this.calendarPageRoot).toBeVisible();
  }

  async openDefaultView(): Promise<void> {
    await this.page.goto('/index.php/calendar?view=default');
    await expect(this.calendarPageRoot).toBeVisible();
  }

  async openNewAppointmentModal(): Promise<void> {
    await this.addDropdownButton.click();
    await expect(this.insertAppointmentMenuItem).toBeVisible();
    await this.insertAppointmentMenuItem.click();
    await expect(this.appointmentsModal).toBeVisible();
  }

  async createAppointmentViaModal(params: {
    serviceId: string;
    providerId: string;
    startDatetimeIso: string;
    endDatetimeIso: string;
    customer: Partial<CustomerTestData>;
    notes?: string;
    status?: string;
  }): Promise<void> {
    await this.modalServiceSelect.selectOption(params.serviceId);
    await this.modalProviderSelect.selectOption(params.providerId);

    // Use the app's own Flatpickr helper so the DateTimePicker instance stays synchronised
    await this.page.evaluate(
      ({ startIso, endIso }) => {
        const win = window as unknown as {
          App: { Utils: { UI: { setDateTimePickerValue: (el: unknown, dt: Date) => void } } };
          $: (sel: string) => unknown;
        };
        win.App.Utils.UI.setDateTimePickerValue(
          win.$('#start-datetime'),
          new Date(startIso.replace(' ', 'T')),
        );
        win.App.Utils.UI.setDateTimePickerValue(
          win.$('#end-datetime'),
          new Date(endIso.replace(' ', 'T')),
        );
      },
      { startIso: params.startDatetimeIso, endIso: params.endDatetimeIso },
    );

    if (params.status) {
      await this.modalStatusSelect.selectOption(params.status);
    }
    if (params.notes) {
      await this.modalNotesInput.fill(params.notes);
    }

    await this.modalFirstNameInput.fill(params.customer.firstName ?? 'AdminTest');
    await this.modalLastNameInput.fill(params.customer.lastName ?? 'Customer');
    await this.modalEmailInput.fill(params.customer.email ?? 'admintest@qa-reliability.local');
    await this.modalPhoneInput.fill(params.customer.phone ?? '+353871234567');

    await this.modalSaveButton.click();

    // Easy!Appointments v1.6.1 prompts whether to send email notifications before saving
    const messageModal = this.page.locator('#message-modal');
    await expect(messageModal).toBeVisible();
    const noNotifyBtn = messageModal.getByRole('button', { name: /^No$/i });

    const saveResponsePromise = this.page.waitForResponse(
      (res) => res.url().includes('calendar/save_appointment') && res.status() === 200,
    );
    await noNotifyBtn.click();
    await saveResponsePromise;
    await expect(this.appointmentsModal).toBeHidden();
  }

  async deleteAppointmentOnCalendarByCustomerName(customerName: string): Promise<void> {
    const eventCard = this.page.locator('.fc-event', { hasText: customerName }).first();
    await expect(eventCard).toBeVisible();
    await eventCard.click();

    const deletePopoverBtn = this.page.locator('.popover .delete-popover');
    await expect(deletePopoverBtn).toBeVisible();
    await deletePopoverBtn.click();

    // Easy!Appointments v1.6.1 prompts whether to notify users on delete ("Cancel" | "No" | "Yes")
    const messageModal = this.page.locator('#message-modal');
    await expect(messageModal).toBeVisible();
    const noNotifyBtn = messageModal.getByRole('button', { name: /^No$/i });

    const deleteResponsePromise = this.page.waitForResponse(
      (res) => res.url().includes('calendar/delete_appointment') && res.status() === 200,
    );
    await noNotifyBtn.click();
    await deleteResponsePromise;
  }
}
