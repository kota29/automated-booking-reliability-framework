import fs from 'fs';
import path from 'path';
import { Reporter, TestCase, TestError, TestResult, TestStep } from '@playwright/test/reporter';
import winston from 'winston';

const logsDir = path.resolve(__dirname, 'logs');
if (!fs.existsSync(logsDir)) {
  fs.mkdirSync(logsDir, { recursive: true });
}

const logger = winston.createLogger({
  level: 'info',
  format: winston.format.combine(winston.format.timestamp(), winston.format.json()),
  transports: [
    new winston.transports.File({ filename: path.join(logsDir, 'info.log'), level: 'info' }),
    new winston.transports.Console({
      format: winston.format.combine(
        winston.format.colorize(),
        winston.format.printf(({ level, message }) => `[${level}] ${String(message)}`),
      ),
    }),
  ],
});

export default class CustomReporterConfig implements Reporter {
  onTestBegin(test: TestCase): void {
    logger.info(`Test Started: ${test.title}`);
  }

  onTestEnd(test: TestCase, result: TestResult): void {
    const label =
      test.expectedStatus === 'failed'
        ? `${result.status} (expected: failed / known defect)`
        : result.status;
    logger.info(`Test Completed: ${test.title} | Status: ${label} (${result.duration}ms)`);
  }

  onStepBegin(_test: TestCase, _result: TestResult, step: TestStep): void {
    if (step.category === 'test.step') {
      logger.info(`Step: ${step.title}`);
    }
  }

  onError(error: TestError): void {
    logger.error(error.message ?? 'Unknown test error');
  }
}
