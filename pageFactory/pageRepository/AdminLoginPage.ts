import { BrowserContext, expect, Locator, Page } from '@playwright/test';
import { testConfig } from '../../testConfig';

export class AdminLoginPage {
  readonly page: Page;
  readonly context: BrowserContext;
  readonly usernameInput: Locator;
  readonly passwordInput: Locator;
  readonly loginButton: Locator;
  readonly errorAlert: Locator;

  constructor(page: Page, context: BrowserContext) {
    this.page = page;
    this.context = context;
    this.usernameInput = page.locator('#username');
    this.passwordInput = page.locator('#password');
    this.loginButton = page.locator('#login');
    this.errorAlert = page.locator('.alert');
  }

  async open(): Promise<void> {
    await this.page.goto('/index.php/login');
    await expect(this.loginButton).toBeVisible();
  }

  async login(
    username = testConfig.adminUsername,
    password = testConfig.adminPassword,
  ): Promise<void> {
    await this.usernameInput.fill(username);
    await this.passwordInput.fill(password);
    await this.loginButton.click();
    await this.page.waitForURL(/index\.php\/calendar/);
    await expect(this.page.locator('#calendar-page')).toBeVisible();
  }
}
