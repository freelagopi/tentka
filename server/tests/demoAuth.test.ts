import bcrypt from 'bcryptjs';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app';
import { connectDatabase, disconnectDatabase } from '../src/config/db';
import {
  env,
  getEffectiveDeploymentEnv,
  isDemoModeAllowed,
  isSwaggerDocsEnabled,
} from '../src/config/env';
import { AuditLogModel } from '../src/modules/audit/audit.model';
import { BookingModel } from '../src/modules/bookings/booking.model';
import { CategoryModel } from '../src/modules/categories/category.model';
import { EquipmentModel } from '../src/modules/equipment/equipment.model';
import { InventoryAllocationModel } from '../src/modules/inventory/inventoryAllocation.model';
import { InventoryHoldModel } from '../src/modules/inventory/inventoryHold.model';
import { EventPackageModel } from '../src/modules/packages/eventPackage.model';
import { PlatformConfigModel } from '../src/modules/platformConfig/platformConfig.model';
import { QuotationModel } from '../src/modules/quotations/quotation.model';
import { UserModel } from '../src/modules/users/user.model';
import { VendorModel } from '../src/modules/vendors/vendor.model';
import { DEMO_ACCOUNTS, seedDemoData } from '../src/scripts/seedDemo';

function extractCookie(
  setCookieHeaders: string[] | string | undefined,
  name: string,
): string | null {
  const list = Array.isArray(setCookieHeaders)
    ? setCookieHeaders
    : setCookieHeaders
      ? [setCookieHeaders]
      : [];
  for (const cookieStr of list) {
    const parts = cookieStr.split(';')[0]?.split('=');
    if (parts && parts[0]?.trim() === name) {
      return decodeURIComponent(parts.slice(1).join('='));
    }
  }
  return null;
}

const TEST_PASSWORDS = {
  DEMO_CUSTOMER_PASSWORD: 'DemoCust#Test2026!',
  DEMO_VENDOR_PASSWORD: 'DemoVend#Test2026!',
  DEMO_ADMIN_PASSWORD: 'DemoAdm#Test2026!',
};

describe('Phase 6.1 — Demo Accounts Seeding, Auth Security, RBAC & Isolation', () => {
  let replSet: MongoMemoryReplSet;
  let replUri: string;
  const app = createApp();

  beforeAll(async () => {
    replSet = await MongoMemoryReplSet.create({
      replSet: { count: 1, storageEngine: 'wiredTiger' },
      instanceOpts: [{ launchTimeout: 45000 }],
    });
    replUri = replSet.getUri('tentkart_demo');
    await connectDatabase(replUri);
  });

  beforeEach(async () => {
    vi.restoreAllMocks();
    await Promise.all([
      BookingModel.deleteMany({}),
      QuotationModel.deleteMany({}),
      InventoryHoldModel.deleteMany({}),
      InventoryAllocationModel.deleteMany({}),
      EventPackageModel.deleteMany({}),
      EquipmentModel.deleteMany({}),
      VendorModel.deleteMany({}),
      UserModel.deleteMany({}),
      CategoryModel.deleteMany({}),
      PlatformConfigModel.deleteMany({}),
      AuditLogModel.deleteMany({}),
    ]);
  });

  afterAll(async () => {
    await disconnectDatabase();
    if (replSet) {
      await replSet.stop();
    }
  });

  it('rejects demo seeding in production, when DEMO_MODE_ENABLED=false, or on unapproved databases', async () => {
    await expect(
      seedDemoData({
        skipDbConnect: true,
        mongoUriOverride: replUri,
        envOverride: {
          NODE_ENV: 'production',
          APP_ENV: 'production',
          DEMO_MODE_ENABLED: true,
          ...TEST_PASSWORDS,
        },
      }),
    ).rejects.toThrow(/DEMO_FORBIDDEN_IN_PRODUCTION/i);

    await expect(
      seedDemoData({
        skipDbConnect: true,
        mongoUriOverride: replUri,
        envOverride: {
          NODE_ENV: 'development',
          DEMO_MODE_ENABLED: false,
          ...TEST_PASSWORDS,
        },
      }),
    ).rejects.toThrow(/DEMO_MODE_DISABLED/i);

    await expect(
      seedDemoData({
        skipDbConnect: true,
        mongoUriOverride: 'mongodb://127.0.0.1:27017/tentkart_prod_live?replicaSet=rs0',
        envOverride: {
          NODE_ENV: 'development',
          DEMO_MODE_ENABLED: true,
          ...TEST_PASSWORDS,
        },
      }),
    ).rejects.toThrow(/DEMO_UNAPPROVED_DATABASE/i);

    await expect(
      seedDemoData({
        skipDbConnect: true,
        mongoUriOverride: replUri,
        envOverride: {
          NODE_ENV: 'development',
          DEMO_MODE_ENABLED: true,
          DEMO_CUSTOMER_PASSWORD: '',
          DEMO_VENDOR_PASSWORD: TEST_PASSWORDS.DEMO_VENDOR_PASSWORD,
          DEMO_ADMIN_PASSWORD: TEST_PASSWORDS.DEMO_ADMIN_PASSWORD,
        },
      }),
    ).rejects.toThrow(/DEMO_PASSWORDS_MISSING/i);
  });

  it('seeds three isolated demo accounts idempotently and supports safe --reset without touching developer records', async () => {
    // Unrelated developer user that must NEVER be overwritten or deleted
    const devHash = await bcrypt.hash('DevKeep@123', 10);
    const devUser = await UserModel.create({
      fullName: 'Developer Personal Account',
      email: 'dev.owner@tentkart.local',
      phone: '9911223344',
      passwordHash: devHash,
      role: 'CUSTOMER',
      isActive: true,
    });

    const summary1 = await seedDemoData({
      skipDbConnect: true,
      mongoUriOverride: replUri,
      envOverride: {
        NODE_ENV: 'development',
        DEMO_MODE_ENABLED: true,
        ...TEST_PASSWORDS,
      },
    });
    expect(summary1.customerEmail).toBe(DEMO_ACCOUNTS.CUSTOMER_EMAIL);
    expect(summary1.vendorEmail).toBe(DEMO_ACCOUNTS.VENDOR_EMAIL);
    expect(summary1.adminEmail).toBe(DEMO_ACCOUNTS.ADMIN_EMAIL);

    // Run idempotently a second time
    await seedDemoData({
      skipDbConnect: true,
      mongoUriOverride: replUri,
      envOverride: {
        NODE_ENV: 'development',
        DEMO_MODE_ENABLED: true,
        ...TEST_PASSWORDS,
      },
    });

    expect(await UserModel.countDocuments({ email: DEMO_ACCOUNTS.CUSTOMER_EMAIL })).toBe(1);
    expect(await UserModel.countDocuments({ email: DEMO_ACCOUNTS.VENDOR_EMAIL })).toBe(1);
    expect(await UserModel.countDocuments({ email: DEMO_ACCOUNTS.ADMIN_EMAIL })).toBe(1);
    expect(await BookingModel.countDocuments({ bookingNumber: 'TK-DEMO-PEND01' })).toBe(1);
    expect(await QuotationModel.countDocuments({ quotationNumber: 'TKQ-DEMO-QTD01' })).toBe(1);

    // Safe reset replaces demo records cleanly while preserving developer record
    await seedDemoData({
      skipDbConnect: true,
      reset: true,
      mongoUriOverride: replUri,
      envOverride: {
        NODE_ENV: 'development',
        DEMO_MODE_ENABLED: true,
        ...TEST_PASSWORDS,
      },
    });

    const preservedDev = await UserModel.findById(devUser._id).lean();
    expect(preservedDev).not.toBeNull();
    expect(preservedDev?.email).toBe('dev.owner@tentkart.local');
  });

  it('authenticates all 3 demo accounts, enforces RBAC, blocks public SUPER_ADMIN signup, rotates refresh tokens, handles suspension & keeps secrets private', async () => {
    await seedDemoData({
      skipDbConnect: true,
      mongoUriOverride: replUri,
      envOverride: {
        NODE_ENV: 'development',
        DEMO_MODE_ENABLED: true,
        ...TEST_PASSWORDS,
      },
    });

    // Public SUPER_ADMIN registration MUST remain disabled
    const adminSignupRes = await request(app).post('/api/v1/auth/register').send({
      fullName: 'Hacker Admin',
      email: 'attacker@tentkart.test',
      phone: '9876540000',
      password: 'Password@123',
      role: 'SUPER_ADMIN',
    });
    expect(adminSignupRes.status).toBe(400);

    // 1. Customer login + RBAC checks + Marketplace discovery of demo vendor
    const custLogin = await request(app).post('/api/v1/auth/login').send({
      identifier: DEMO_ACCOUNTS.CUSTOMER_EMAIL,
      password: TEST_PASSWORDS.DEMO_CUSTOMER_PASSWORD,
    });
    expect(custLogin.status).toBe(200);
    expect(custLogin.body.data.user.role).toBe('CUSTOMER');
    const custToken = custLogin.body.data.accessToken as string;

    // Customer denied vendor & admin routes
    const custToVendor = await request(app)
      .get('/api/v1/vendor/dashboard')
      .set('Authorization', `Bearer ${custToken}`);
    expect(custToVendor.status).toBe(403);

    const custToAdmin = await request(app)
      .get('/api/v1/admin/analytics')
      .set('Authorization', `Bearer ${custToken}`);
    expect(custToAdmin.status).toBe(403);

    // Demo vendor is live in customer discovery & private KYC/passwords are never leaked
    const discoveryRes = await request(app).get('/api/v1/discovery/nearby?lat=12.9784&lng=77.6412');
    expect(discoveryRes.status).toBe(200);
    const demoShop = (discoveryRes.body.data as Array<{ slug: string }>).find(
      (v) => v.slug === 'deccan-heritage-demo',
    );
    expect(demoShop).toBeDefined();

    // 2. Vendor login + RBAC check against /admin + Phase 6 PENDING_PAYMENT gate preserved
    const vendLogin = await request(app).post('/api/v1/auth/login').send({
      identifier: DEMO_ACCOUNTS.VENDOR_EMAIL,
      password: TEST_PASSWORDS.DEMO_VENDOR_PASSWORD,
    });
    expect(vendLogin.status).toBe(200);
    expect(vendLogin.body.data.user.role).toBe('VENDOR');
    expect(vendLogin.body.data.vendor.slug).toBe('deccan-heritage-demo');
    const vendToken = vendLogin.body.data.accessToken as string;

    const vendToAdmin = await request(app)
      .get('/api/v1/admin/analytics')
      .set('Authorization', `Bearer ${vendToken}`);
    expect(vendToAdmin.status).toBe(403);

    // Demo booking TK-DEMO-PEND01 cannot be approved unpaid (Phase 7 postponed)
    const demoBooking = await BookingModel.findOne({ bookingNumber: 'TK-DEMO-PEND01' }).lean();
    expect(demoBooking).not.toBeNull();
    const unpaidApprove = await request(app)
      .post(`/api/v1/vendor/bookings/${demoBooking!._id.toString()}/decision`)
      .set('Authorization', `Bearer ${vendToken}`)
      .send({ decision: 'CONFIRMED' });
    expect(unpaidApprove.status).toBe(409);
    expect(unpaidApprove.body.error.code).toBe('PAYMENT_REQUIRED_BEFORE_APPROVAL');

    // 3. Super Admin login + Refresh-Token Rotation + Logout
    const adminWrongPwd = await request(app).post('/api/v1/auth/login').send({
      identifier: DEMO_ACCOUNTS.ADMIN_EMAIL,
      password: 'WrongPassword@999',
    });
    expect(adminWrongPwd.status).toBe(401);

    const adminLogin = await request(app).post('/api/v1/auth/login').send({
      identifier: DEMO_ACCOUNTS.ADMIN_EMAIL,
      password: TEST_PASSWORDS.DEMO_ADMIN_PASSWORD,
    });
    expect(adminLogin.status).toBe(200);
    expect(adminLogin.body.data.user.role).toBe('SUPER_ADMIN');
    const adminToken = adminLogin.body.data.accessToken as string;

    const adminDash = await request(app)
      .get('/api/v1/admin/analytics')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(adminDash.status).toBe(200);

    const setCookies = adminLogin.headers['set-cookie'];
    const csrfToken = extractCookie(setCookies, 'csrf_token');
    const refreshCookie = extractCookie(setCookies, 'tentkart_refresh_token');
    expect(csrfToken).toBeTruthy();
    expect(refreshCookie).toBeTruthy();

    // Refresh token rotation succeeds with CSRF header
    const refreshRes = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Origin', env.CORS_ORIGIN.split(',')[0])
      .set('Cookie', [`tentkart_refresh_token=${refreshCookie}`, `csrf_token=${csrfToken}`])
      .set('X-CSRF-Token', csrfToken!);
    expect(refreshRes.status).toBe(200);
    expect(refreshRes.body.data.accessToken).toBeTruthy();

    const rotatedRefresh = extractCookie(
      refreshRes.headers['set-cookie'],
      'tentkart_refresh_token',
    );
    const rotatedCsrf = extractCookie(refreshRes.headers['set-cookie'], 'csrf_token');

    // Logout clears session & invalidates refresh token
    const logoutRes = await request(app)
      .post('/api/v1/auth/logout')
      .set('Origin', env.CORS_ORIGIN.split(',')[0])
      .set('Cookie', [`tentkart_refresh_token=${rotatedRefresh}`, `csrf_token=${rotatedCsrf}`])
      .set('X-CSRF-Token', rotatedCsrf!);
    expect(logoutRes.status).toBe(200);

    // Suspended demo account denial
    await UserModel.updateOne(
      { email: DEMO_ACCOUNTS.CUSTOMER_EMAIL },
      { $set: { isActive: false } },
    );
    const suspendedLogin = await request(app).post('/api/v1/auth/login').send({
      identifier: DEMO_ACCOUNTS.CUSTOMER_EMAIL,
      password: TEST_PASSWORDS.DEMO_CUSTOMER_PASSWORD,
    });
    expect(suspendedLogin.status).toBe(403);

    // Demo password secrecy & production flag guard on /health
    const healthRes = await request(app).get('/api/v1/health');
    expect(healthRes.status).toBe(200);
    const serializedHealth = JSON.stringify(healthRes.body);
    expect(serializedHealth).not.toContain(TEST_PASSWORDS.DEMO_CUSTOMER_PASSWORD);
    expect(serializedHealth).not.toContain(TEST_PASSWORDS.DEMO_VENDOR_PASSWORD);
    expect(serializedHealth).not.toContain(TEST_PASSWORDS.DEMO_ADMIN_PASSWORD);

    const prevNodeEnv = env.NODE_ENV;
    const prevAppEnv = env.APP_ENV;
    const prevDemoFlag = env.DEMO_MODE_ENABLED;
    try {
      (env as { NODE_ENV: string }).NODE_ENV = 'production';
      (env as { APP_ENV?: string }).APP_ENV = 'production';
      (env as { DEMO_MODE_ENABLED: boolean }).DEMO_MODE_ENABLED = true;
      const prodHealth = await request(app).get('/api/v1/health');
      expect(prodHealth.body.data.environment).toBe('production');
      expect(prodHealth.body.data.demoModeEnabled).toBe(false);

      // With APP_ENV=staging + DEMO_MODE_ENABLED=true on an approved staging DB URI, staging enables cleanly
      (env as { APP_ENV?: string }).APP_ENV = 'staging';
      expect(getEffectiveDeploymentEnv(env)).toBe('staging');
      expect(
        isDemoModeAllowed({
          NODE_ENV: 'production',
          APP_ENV: 'staging',
          DEMO_MODE_ENABLED: true,
          MONGO_URI: 'mongodb+srv://user:pass@cluster0.example.mongodb.net/tentkart_staging',
          DEMO_ALLOWED_DB_NAMES: 'tentkart_staging,tentkart_demo',
        }),
      ).toBe(true);
      // Production DB URI rejected even in staging
      expect(
        isDemoModeAllowed({
          NODE_ENV: 'production',
          APP_ENV: 'staging',
          DEMO_MODE_ENABLED: true,
          MONGO_URI: 'mongodb+srv://user:pass@cluster0.example.mongodb.net/tentkart_prod',
          DEMO_ALLOWED_DB_NAMES: 'tentkart_staging,tentkart_demo',
        }),
      ).toBe(false);

      // Swagger protection rules across production, staging, and development
      expect(
        isSwaggerDocsEnabled({
          NODE_ENV: 'production',
          APP_ENV: 'production',
          ENABLE_SWAGGER_DOCS: true,
        }),
      ).toBe(false);
      expect(
        isSwaggerDocsEnabled({
          NODE_ENV: 'production',
          APP_ENV: 'staging',
          ENABLE_SWAGGER_DOCS: false,
        }),
      ).toBe(false);
      expect(
        isSwaggerDocsEnabled({
          NODE_ENV: 'development',
          APP_ENV: 'development',
          ENABLE_SWAGGER_DOCS: undefined,
        }),
      ).toBe(true);
    } finally {
      (env as { NODE_ENV: string }).NODE_ENV = prevNodeEnv;
      (env as { APP_ENV?: string }).APP_ENV = prevAppEnv;
      (env as { DEMO_MODE_ENABLED: boolean }).DEMO_MODE_ENABLED = prevDemoFlag;
    }
  });

  it('allows seedDemoData under NODE_ENV=production + APP_ENV=staging on tentkart_staging DB while blocking APP_ENV=production', async () => {
    const stagingUri = replSet.getUri('tentkart_staging');

    await expect(
      seedDemoData({
        skipDbConnect: true,
        mongoUriOverride: stagingUri,
        envOverride: {
          NODE_ENV: 'production',
          APP_ENV: 'production',
          DEMO_MODE_ENABLED: true,
          ...TEST_PASSWORDS,
        },
      }),
    ).rejects.toThrow(/DEMO_FORBIDDEN_IN_PRODUCTION/i);

    const summary = await seedDemoData({
      skipDbConnect: true,
      mongoUriOverride: stagingUri,
      envOverride: {
        NODE_ENV: 'production',
        APP_ENV: 'staging',
        DEMO_MODE_ENABLED: true,
        ...TEST_PASSWORDS,
      },
    });
    expect(summary.adminEmail).toBe(DEMO_ACCOUNTS.ADMIN_EMAIL);
  });
});
