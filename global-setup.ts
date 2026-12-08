import fs from 'fs';
import path from 'path';
import { DBActions } from '@lib/DBActions';
import { testConfig } from './testConfig';

export function clearRateLimitCache(): void {
  const cacheDir = process.env.EA_STORAGE_CACHE_DIR;
  if (!cacheDir) {
    return;
  }
  const resolvedDir = path.resolve(__dirname, cacheDir);
  if (!fs.existsSync(resolvedDir)) {
    return;
  }
  for (const entry of fs.readdirSync(resolvedDir)) {
    if (entry.startsWith('rate_limit_') || entry.startsWith('cancellation_attempts_')) {
      fs.rmSync(path.join(resolvedDir, entry), { force: true });
    }
  }
}

async function globalSetup(): Promise<void> {
  const allureDir = path.resolve(__dirname, 'allure-results');
  if (fs.existsSync(allureDir)) {
    fs.rmSync(allureDir, { recursive: true, force: true });
  }

  const logsDir = path.resolve(__dirname, 'logs');
  if (!fs.existsSync(logsDir)) {
    fs.mkdirSync(logsDir, { recursive: true });
  }

  clearRateLimitCache();

  // Verify MySQL connectivity and clean up any orphaned QA test records from aborted runs
  const db = new DBActions();
  try {
    await db.connect();
    const versionRows = await db.query<{ version: string }>('SELECT VERSION() AS version');
    await db.execute(
      `DELETE a FROM ea_appointments a
       INNER JOIN ea_users u ON u.id = a.id_users_customer
       WHERE u.email LIKE '%@qa-reliability.local'`,
    );
    await db.execute(`DELETE FROM ea_users WHERE email LIKE '%@qa-reliability.local'`);
    await db.execute(`DELETE FROM ea_working_plan_exceptions`);
    console.log(
      `[global-setup] Connected to MySQL ${versionRows[0]?.version ?? 'unknown'} (${testConfig.dbHost}:${testConfig.dbPort}/${testConfig.dbName})`,
    );
  } finally {
    await db.close();
  }
}

export default globalSetup;
