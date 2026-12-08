import { PlaywrightTestConfig } from '@playwright/test';
import { OrtoniReportConfig } from 'ortoni-report';
import { testConfig } from './testConfig';

// Ensure local application traffic bypasses any host/sandbox HTTP proxy
process.env.NO_PROXY = process.env.NO_PROXY
  ? `${process.env.NO_PROXY},127.0.0.1,localhost`
  : '127.0.0.1,localhost';
process.env.no_proxy = process.env.NO_PROXY;

const isCI = Boolean(process.env.CI);

const ortoniConfig: OrtoniReportConfig = {
  base64Image: true,
  title: 'Automated Booking Reliability Framework',
  filename: 'OrtoniHtmlReport',
  authorName: 'Karthik Kota',
  folderPath: 'html-report',
  projectName: 'Easy!Appointments QA Reliability Suite',
};

const browserTestMatch = [
  'tests/ui/**/*.spec.ts',
  'tests/e2e/**/*.spec.ts',
  'tests/regression/**/*.spec.ts',
];

const config: PlaywrightTestConfig = {
  globalSetup: './global-setup',
  timeout: 60000,
  expect: {
    timeout: 10000,
  },
  retries: isCI ? 1 : 0,
  workers: isCI ? 2 : 3,
  fullyParallel: false,

  reporter: isCI
    ? [
        ['./CustomReporterConfig.ts'],
        ['allure-playwright'],
        ['html', { outputFolder: 'playwright-report', open: 'never' }],
        ['junit', { outputFile: 'test-results/junit-results.xml' }],
        ['blob'],
      ]
    : [
        ['./CustomReporterConfig.ts'],
        ['allure-playwright'],
        ['html', { outputFolder: 'playwright-report', open: 'never' }],
        ['ortoni-report', ortoniConfig],
      ],

  use: {
    baseURL: testConfig.baseUrl,
    ignoreHTTPSErrors: true,
    acceptDownloads: true,
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
    trace: 'retain-on-failure',
    actionTimeout: 15000,
    navigationTimeout: 30000,
  },

  projects: [
    {
      name: 'Chromium',
      testMatch: browserTestMatch,
      use: {
        browserName: 'chromium',
        headless: true,
        viewport: { width: 1440, height: 900 },
      },
    },
    {
      name: 'Firefox',
      testMatch: browserTestMatch,
      use: {
        browserName: 'firefox',
        headless: true,
        viewport: { width: 1440, height: 900 },
      },
    },
    {
      name: 'WebKit',
      testMatch: browserTestMatch,
      use: {
        browserName: 'webkit',
        headless: true,
        viewport: { width: 1440, height: 900 },
      },
    },
    {
      name: 'API',
      testMatch: ['tests/api/**/*.spec.ts'],
      use: {
        baseURL: testConfig.baseUrl,
      },
    },
    {
      name: 'DB',
      testMatch: ['tests/db/**/*.spec.ts'],
      workers: 1,
    },
    {
      name: 'Concurrency',
      testMatch: ['tests/concurrency/**/*.spec.ts'],
      workers: 1,
      use: {
        baseURL: testConfig.baseUrl,
      },
    },
  ],
};

export default config;
