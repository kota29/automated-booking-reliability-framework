import { BrowserContext, Page } from '@playwright/test';

export class WebActions {
  readonly page: Page;
  readonly context: BrowserContext;

  constructor(page: Page, context: BrowserContext) {
    this.page = page;
    this.context = context;
  }

  async clickByText(text: string): Promise<void> {
    await this.page.getByText(text, { exact: true }).click();
  }
}
