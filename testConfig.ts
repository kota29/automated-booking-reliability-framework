import dotenv from 'dotenv';
import path from 'path';

dotenv.config({ path: path.resolve(__dirname, '.env'), quiet: true });

export type TestEnvironment = 'local' | 'docker' | 'ci';

const envName = (process.env.ENV || 'local') as TestEnvironment;

const environmentDefaults: Record<
  TestEnvironment,
  { baseUrl: string; apiBaseUrl: string; dbHost: string }
> = {
  local: {
    baseUrl: 'http://127.0.0.1:8088',
    apiBaseUrl: 'http://127.0.0.1:8088/index.php/api/v1',
    dbHost: '127.0.0.1',
  },
  docker: {
    baseUrl: 'http://easyappointments:80',
    apiBaseUrl: 'http://easyappointments:80/index.php/api/v1',
    dbHost: 'mysql',
  },
  ci: {
    baseUrl: 'http://127.0.0.1:8080',
    apiBaseUrl: 'http://127.0.0.1:8080/index.php/api/v1',
    dbHost: '127.0.0.1',
  },
};

const activeDefaults = environmentDefaults[envName] || environmentDefaults.local;

export interface FrameworkConfig {
  env: TestEnvironment;
  baseUrl: string;
  apiBaseUrl: string;
  adminUsername: string;
  adminPassword: string;
  apiToken: string;
  dbHost: string;
  dbPort: number;
  dbUser: string;
  dbPassword: string;
  dbName: string;
  appTimezone: string;
  waitForElementMs: number;
}

export const testConfig: FrameworkConfig = {
  env: envName,
  baseUrl: (process.env.BASE_URL || activeDefaults.baseUrl).replace(/\/+$/, ''),
  apiBaseUrl: (process.env.API_BASE_URL || activeDefaults.apiBaseUrl).replace(/\/+$/, ''),
  adminUsername: process.env.EA_ADMIN_USERNAME || 'administrator',
  adminPassword: process.env.EA_ADMIN_PASSWORD || 'administrator',
  apiToken: process.env.EA_API_TOKEN || '',
  dbHost: process.env.DB_HOST || activeDefaults.dbHost,
  dbPort: Number(process.env.DB_PORT || 3306),
  dbUser: process.env.DB_USER || 'user',
  dbPassword: process.env.DB_PASSWORD || 'password',
  dbName: process.env.DB_NAME || 'easyappointments',
  appTimezone: process.env.APP_TIMEZONE || 'Europe/Dublin',
  waitForElementMs: 30000,
};
