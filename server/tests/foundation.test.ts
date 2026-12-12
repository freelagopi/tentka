import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import request from 'supertest';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import express from 'express';
import { z } from 'zod';
import { createApp } from '../src/app';
import { connectDatabase, disconnectDatabase, getDbStatus } from '../src/config/db';
import { redactSensitiveData } from '../src/config/logger';
import { PlatformConfigModel } from '../src/modules/platformConfig/platformConfig.model';
import { validateRequest } from '../src/middlewares/validateRequest';
import { errorHandler } from '../src/middlewares/errorHandler';
import { sanitizeInput } from '../src/middlewares/sanitizeInput';
import {
  calcAdvanceSplitPaise,
  calcBpsPaise,
  calcDeliveryFeePaise,
  calcLineRentalPaise,
  formatPaiseToINR,
} from '../src/utils/money';
import {
  expandBufferRange,
  getTodayInTimezone,
  validateBookingDateWindow,
} from '../src/utils/tzDates';
import { runWithRetryTransaction, TransactionSessionLike } from '../src/utils/transaction';

describe('Phase 1 — TentKart Server Foundation Suite', () => {
  let replSet: MongoMemoryReplSet;
  const app = createApp();

  beforeAll(async () => {
    replSet = await MongoMemoryReplSet.create({
      replSet: { count: 1, storageEngine: 'wiredTiger' },
      instanceOpts: [{ launchTimeout: 45000 }],
    });
    const uri = replSet.getUri('tentkart_test');
    await connectDatabase(uri);
  });

  afterAll(async () => {
    await disconnectDatabase();
    if (replSet) {
      await replSet.stop();
    }
  });

  describe('Health, Readiness & Swagger Endpoints', () => {
    it('returns liveness health status with X-Request-Id header', async () => {
      const res = await request(app).get('/api/v1/health');
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.status).toBe('ok');
      expect(res.body.data.timezone).toBe('Asia/Kolkata');
      expect(res.headers['x-request-id']).toBeDefined();
    });

    it('returns readiness 200 confirming MongoDB Replica Set & index verification', async () => {
      const res = await request(app).get('/api/v1/health/ready');
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.database.connected).toBe(true);
      expect(res.body.data.database.supportsTransactions).toBe(true);
      expect(res.body.data.database.indexesVerified).toBe(true);
      expect(getDbStatus().topology).toBe('replica_set');
    });

    it('serves OpenAPI Swagger specification JSON', async () => {
      const res = await request(app).get('/api/docs.json');
      expect(res.status).toBe(200);
      expect(res.body.openapi).toBe('3.0.3');
      expect(res.body.info.title).toBe('TentKart Marketplace API');
    });
  });

  describe('Validation, Error Handling & NoSQL Sanitization', () => {
    it('validates Zod payloads and strips $ NoSQL injection operators', async () => {
      const testApp = express();
      testApp.use(express.json());
      testApp.use(sanitizeInput);
      testApp.post(
        '/probe',
        validateRequest({
          body: z.object({ name: z.string().min(2), nested: z.object({ ok: z.boolean() }) }),
        }),
        (req, res) => res.json({ body: req.body }),
      );
      testApp.use(errorHandler);

      const badRes = await request(testApp)
        .post('/probe')
        .send({ name: 'A', nested: { ok: true } });
      expect(badRes.status).toBe(400);
      expect(badRes.body.error.code).toBe('VALIDATION_ERROR');

      const sanitizedRes = await request(testApp)
        .post('/probe')
        .send({ name: 'Tent House', $where: 'malicious', nested: { ok: true, $gt: '' } });
      expect(sanitizedRes.status).toBe(200);
      expect(sanitizedRes.body.body.$where).toBeUndefined();
      expect(sanitizedRes.body.body.nested.$gt).toBeUndefined();
    });
  });

  describe('Logger Redaction Rules', () => {
    it('redacts passwords, tokens, KYC numbers and masks PII email/phone', () => {
      const redacted = redactSensitiveData({
        password: 'MySecretPassword',
        panNumber: 'ABCDE1234F',
        bankAccountNumber: '123456789012',
        email: 'ramesh@tenthouse.in',
        phone: '9876543210',
        nested: { accessToken: 'jwt.abc.xyz', venueAddress: '12 MG Road, Bengaluru' },
      });

      expect(redacted.password).toBe('[REDACTED]');
      expect(redacted.panNumber).toBe('[REDACTED]');
      expect(redacted.bankAccountNumber).toBe('[REDACTED]');
      expect(redacted.email).toBe('r***@tenthouse.in');
      expect(redacted.phone).toBe('******3210');
      expect(redacted.nested.accessToken).toBe('[REDACTED]');
      expect(redacted.nested.venueAddress).toBe('[REDACTED_ADDRESS]');
    });
  });

  describe('Integer Paise / BigInt Pricing & Asia/Kolkata Calendar Dates', () => {
    it('computes paise rental, road delivery metres, GST, commission & advance splits accurately', () => {
      const line = calcLineRentalPaise(100, 3333, 3); // 999,900 paise
      expect(line).toBe(999900);

      const delivery = calcDeliveryFeePaise(50000, 1700, 4125); // 50000 + round(4.125 * 1700) = 50000 + 7013
      expect(delivery).toBe(57013);

      const gst = calcBpsPaise(1056913, 1800, 0, 2800);
      expect(gst).toBe(190244);

      const split = calcAdvanceSplitPaise(1247157, 'ADVANCE', 30);
      expect(split.advancePayablePaise + split.balancePayablePaise).toBe(1247157);
      expect(formatPaiseToINR(150000)).toContain('1,500');
    });

    it('validates booking dates in Asia/Kolkata and expands setup/pickup buffers cleanly', () => {
      const fixedNow = new Date('2026-12-11T20:00:00Z'); // 2026-12-12 01:30 AM IST
      expect(getTodayInTimezone('Asia/Kolkata', fixedNow)).toBe('2026-12-12');

      const window = validateBookingDateWindow({
        eventStartDate: '2026-12-20',
        eventEndDate: '2026-12-21',
        vendorTimezone: 'Asia/Kolkata',
        now: fixedNow,
      });
      expect(window.rentalDays).toBe(2);

      const expanded = expandBufferRange({
        eventStartDate: '2026-12-20',
        eventEndDate: '2026-12-21',
        setupBufferDays: 1,
        pickupBufferDays: 2,
      });
      expect(expanded.allocationStartDate).toBe('2026-12-19');
      expect(expanded.allocationEndDate).toBe('2026-12-23');
      expect(expanded.allocationDates).toEqual([
        '2026-12-19',
        '2026-12-20',
        '2026-12-21',
        '2026-12-22',
        '2026-12-23',
      ]);
    });
  });

  describe('MongoDB Replica Set ACID Transactions & Commit Retry Semantics', () => {
    it('commits and rolls back real MongoDB Replica Set multi-document transactions cleanly', async () => {
      await PlatformConfigModel.deleteMany({ configKey: 'TEST_ROLLBACK' });

      // Committed transaction
      await runWithRetryTransaction(async (session) => {
        await PlatformConfigModel.create([{ configKey: 'TEST_COMMIT', gstRateBps: 1800 }], {
          session,
        });
      });
      const committed = await PlatformConfigModel.findOne({ configKey: 'TEST_COMMIT' });
      expect(committed).not.toBeNull();
      expect(committed?.gstRateBps).toBe(1800);

      // Aborted / rolled-back transaction
      await expect(
        runWithRetryTransaction(async (session) => {
          await PlatformConfigModel.create([{ configKey: 'TEST_ROLLBACK', gstRateBps: 1200 }], {
            session,
          });
          throw new Error('Simulated business failure mid-transaction');
        }),
      ).rejects.toThrow('Simulated business failure mid-transaction');

      const rolledBack = await PlatformConfigModel.findOne({ configKey: 'TEST_ROLLBACK' });
      expect(rolledBack).toBeNull();
    });

    it('retries commitTransaction() WITHOUT re-running callback on UnknownTransactionCommitResult', async () => {
      let bodyExecutions = 0;
      let commitExecutions = 0;

      const mockSession: TransactionSessionLike = {
        startTransaction: vi.fn(),
        inTransaction: () => true,
        abortTransaction: vi.fn(async () => {}),
        endSession: vi.fn(async () => {}),
        commitTransaction: vi.fn(async () => {
          commitExecutions += 1;
          if (commitExecutions < 3) {
            throw { errorLabels: ['UnknownTransactionCommitResult'], message: 'Network blip' };
          }
        }),
      };

      const result = await runWithRetryTransaction(
        async () => {
          bodyExecutions += 1;
          return 'ok';
        },
        {
          startSession: async () => mockSession,
          sleep: async () => {},
        },
      );

      expect(result).toBe('ok');
      expect(bodyExecutions).toBe(1); // Callback NEVER re-executed!
      expect(commitExecutions).toBe(3); // commitTransaction retried cleanly
    });

    it('retries transaction callback on TransientTransactionError within bounded limit', async () => {
      let bodyExecutions = 0;

      const mockSession: TransactionSessionLike = {
        startTransaction: vi.fn(),
        inTransaction: () => true,
        abortTransaction: vi.fn(async () => {}),
        endSession: vi.fn(async () => {}),
        commitTransaction: vi.fn(async () => {}),
      };

      const result = await runWithRetryTransaction(
        async () => {
          bodyExecutions += 1;
          if (bodyExecutions < 2) {
            throw { errorLabels: ['TransientTransactionError'], message: 'WriteConflict' };
          }
          return mongoose.Types.ObjectId.isValid(new mongoose.Types.ObjectId().toString());
        },
        {
          startSession: async () => mockSession,
          sleep: async () => {},
        },
      );

      expect(result).toBe(true);
      expect(bodyExecutions).toBe(2);
    });
  });
});
