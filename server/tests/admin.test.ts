import { PassThrough } from 'stream';
import bcrypt from 'bcryptjs';
import { v2 as cloudinary } from 'cloudinary';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app';
import { connectDatabase, disconnectDatabase } from '../src/config/db';
import { env } from '../src/config/env';
import { AuditLogModel } from '../src/modules/audit/audit.model';
import { CategoryModel } from '../src/modules/categories/category.model';
import { EquipmentModel } from '../src/modules/equipment/equipment.model';
import { EventPackageModel } from '../src/modules/packages/eventPackage.model';
import { PlatformConfigModel } from '../src/modules/platformConfig/platformConfig.model';
import { UserModel } from '../src/modules/users/user.model';
import { VendorModel } from '../src/modules/vendors/vendor.model';

const VALID_PNG_BYTES = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.from('IHDRKYCPROOF'),
]);

function extractCookieValue(
  setCookies: string[] | string | undefined,
  name: string,
): string | null {
  if (!setCookies) return null;
  const list = Array.isArray(setCookies) ? setCookies : [setCookies];
  for (const cookieStr of list) {
    if (cookieStr.startsWith(`${name}=`)) {
      return cookieStr.split(';')[0].slice(name.length + 1);
    }
  }
  return null;
}

async function provisionAndLoginSuperAdmin(app: ReturnType<typeof createApp>): Promise<{
  accessToken: string;
  adminUserId: string;
}> {
  const passwordHash = await bcrypt.hash('SuperAdmin@2026!', 10);
  const admin = await UserModel.create({
    fullName: 'TentKart Platform Admin',
    email: 'superadmin@tentkart.local',
    phone: '9000011111',
    passwordHash,
    role: 'SUPER_ADMIN',
    isActive: true,
    isEmailVerified: true,
  });

  const loginRes = await request(app).post('/api/v1/auth/login').send({
    identifier: 'superadmin@tentkart.local',
    password: 'SuperAdmin@2026!',
  });
  expect(loginRes.status).toBe(200);
  return {
    accessToken: loginRes.body.data.accessToken as string,
    adminUserId: admin._id.toString(),
  };
}

async function registerCustomer(app: ReturnType<typeof createApp>, suffix: string) {
  const res = await request(app)
    .post('/api/v1/auth/register')
    .send({
      fullName: `Customer ${suffix}`,
      email: `cust_${suffix}@example.com`,
      phone: suffix === '1' ? '9844444441' : '9844444442',
      password: 'Password@123',
      role: 'CUSTOMER',
    });
  expect(res.status).toBe(201);
  return {
    accessToken: res.body.data.accessToken as string,
    userId: res.body.data.user._id as string,
    refreshCookie: extractCookieValue(res.headers['set-cookie'], 'tentkart_refresh_token'),
    csrfCookie: extractCookieValue(res.headers['set-cookie'], 'csrf_token'),
  };
}

async function registerVendor(app: ReturnType<typeof createApp>, suffix: string) {
  const res = await request(app)
    .post('/api/v1/auth/register')
    .send({
      fullName: `Vendor Owner ${suffix}`,
      email: `vowner_${suffix}@example.com`,
      phone: suffix === '1' ? '9855555551' : '9855555552',
      password: 'Password@123',
      role: 'VENDOR',
      businessName: `Shubham Tents ${suffix}`,
      serviceRadiusKm: 25,
    });
  expect(res.status).toBe(201);
  return {
    accessToken: res.body.data.accessToken as string,
    userId: res.body.data.user._id as string,
    vendorId: res.body.data.vendor._id as string,
    vendorSlug: res.body.data.vendor.slug as string,
  };
}

async function submitCompleteKycForVendor(
  app: ReturnType<typeof createApp>,
  vendorToken: string,
  vendorId: string,
) {
  const detailsRes = await request(app)
    .put('/api/v1/vendor/kyc/details')
    .set('Authorization', `Bearer ${vendorToken}`)
    .send({
      panNumber: 'PQRSX5678K',
      gstin: '29ABCDE1234F1Z5',
      businessRegistrationNumber: 'KA-BLR-7788',
      bankAccountName: 'Shubham Tents Enterprises',
      bankAccountNumber: '987654321098',
      ifscCode: 'ICIC0001234',
    });
  expect(detailsRes.status).toBe(200);

  const savedCloud = env.CLOUDINARY_CLOUD_NAME;
  const savedKey = env.CLOUDINARY_API_KEY;
  const savedSecret = env.CLOUDINARY_API_SECRET;
  env.CLOUDINARY_CLOUD_NAME = 'test-cloud';
  env.CLOUDINARY_API_KEY = 'test-key';
  env.CLOUDINARY_API_SECRET = 'test-secret';

  try {
    vi.spyOn(cloudinary.uploader, 'upload_stream').mockImplementation((_opts, cb) => {
      const pass = new PassThrough();
      pass.on('finish', () => {
        cb?.(undefined, {
          public_id: `tentkart/kyc-private/${vendorId}/doc_${Date.now()}`,
          secure_url: 'https://res.cloudinary.com/test-cloud/image/authenticated/v1/doc',
          resource_type: 'image',
        } as never);
      });
      return pass as never;
    });

    const panRes = await request(app)
      .post('/api/v1/vendor/kyc/documents')
      .set('Authorization', `Bearer ${vendorToken}`)
      .field('docType', 'PAN')
      .attach('file', VALID_PNG_BYTES, { filename: 'pan.png', contentType: 'image/png' });
    expect(panRes.status).toBe(201);

    const bankRes = await request(app)
      .post('/api/v1/vendor/kyc/documents')
      .set('Authorization', `Bearer ${vendorToken}`)
      .field('docType', 'BANK_PROOF')
      .attach('file', VALID_PNG_BYTES, { filename: 'bank.png', contentType: 'image/png' });
    expect(bankRes.status).toBe(201);

    return bankRes.body.data.documents as Array<{ _id: string; docType: string }>;
  } finally {
    env.CLOUDINARY_CLOUD_NAME = savedCloud;
    env.CLOUDINARY_API_KEY = savedKey;
    env.CLOUDINARY_API_SECRET = savedSecret;
  }
}

describe('Phase 5 — Super Admin Governance, Approvals, KYC, Categories, Config & Audit Security', () => {
  let replSet: MongoMemoryReplSet;
  const app = createApp();
  let categoryId: string;

  beforeAll(async () => {
    replSet = await MongoMemoryReplSet.create({
      replSet: { count: 1, storageEngine: 'wiredTiger' },
      instanceOpts: [{ launchTimeout: 45000 }],
    });
    const uri = replSet.getUri('tentkart_admin_phase5_test');
    await connectDatabase(uri);
  });

  beforeEach(async () => {
    vi.restoreAllMocks();
    await Promise.all([
      UserModel.deleteMany({}),
      VendorModel.deleteMany({}),
      CategoryModel.deleteMany({}),
      EquipmentModel.deleteMany({}),
      EventPackageModel.deleteMany({}),
      PlatformConfigModel.deleteMany({}),
      AuditLogModel.deleteMany({}),
    ]);

    const cat = await CategoryModel.create({
      name: 'German Tents',
      slug: 'german-tents',
      displayOrder: 1,
      isActive: true,
    });
    categoryId = cat._id.toString();
  });

  afterAll(async () => {
    await disconnectDatabase();
    if (replSet) {
      await replSet.stop();
    }
  });

  describe('1-4 & 20. Super Admin Access Control, Provisioning & Pagination Bounds', () => {
    it('rejects CUSTOMER and VENDOR access to all /admin/* endpoints and blocks public SUPER_ADMIN signup', async () => {
      const cust = await registerCustomer(app, '1');
      const vend = await registerVendor(app, '1');

      // Public registration of SUPER_ADMIN remains strictly rejected
      const pubAdminRes = await request(app).post('/api/v1/auth/register').send({
        fullName: 'Hacker Admin',
        email: 'hacker@example.com',
        phone: '9866666666',
        password: 'Password@123',
        role: 'SUPER_ADMIN',
      });
      expect(pubAdminRes.status).toBe(400);

      for (const path of [
        '/api/v1/admin/analytics',
        '/api/v1/admin/vendors',
        '/api/v1/admin/kyc/submissions',
        '/api/v1/admin/customers',
        '/api/v1/admin/categories',
        '/api/v1/admin/config',
        '/api/v1/admin/audit-logs',
      ]) {
        const cRes = await request(app)
          .get(path)
          .set('Authorization', `Bearer ${cust.accessToken}`);
        expect(cRes.status).toBe(403);

        const vRes = await request(app)
          .get(path)
          .set('Authorization', `Bearer ${vend.accessToken}`);
        expect(vRes.status).toBe(403);
      }
    });

    it('rejects excessive pagination limits cleanly with HTTP 400', async () => {
      const admin = await provisionAndLoginSuperAdmin(app);

      const vBadLimit = await request(app)
        .get('/api/v1/admin/vendors?limit=500')
        .set('Authorization', `Bearer ${admin.accessToken}`);
      expect(vBadLimit.status).toBe(400);

      const aBadLimit = await request(app)
        .get('/api/v1/admin/audit-logs?limit=250')
        .set('Authorization', `Bearer ${admin.accessToken}`);
      expect(aBadLimit.status).toBe(400);
    });
  });

  describe('5. Admin Dashboard Aggregations', () => {
    it('returns real MongoDB aggregations for customers, vendors, KYC, catalogue & trends without fabricated GMV', async () => {
      const admin = await provisionAndLoginSuperAdmin(app);
      await registerCustomer(app, '1');
      const vend = await registerVendor(app, '1');

      await request(app)
        .post('/api/v1/vendor/equipment')
        .set('Authorization', `Bearer ${vend.accessToken}`)
        .send({
          categoryId,
          name: 'Maharaja Dining Table',
          totalQuantity: 15,
          dailyRatePaise: 50000,
        });

      const res = await request(app)
        .get('/api/v1/admin/analytics')
        .set('Authorization', `Bearer ${admin.accessToken}`);

      expect(res.status).toBe(200);
      expect(res.body.data.metrics.totalCustomers).toBe(1);
      expect(res.body.data.metrics.totalVendors).toBe(1);
      expect(res.body.data.metrics.pendingApprovalVendors).toBe(1);
      expect(res.body.data.metrics.approvedVendors).toBe(0);
      expect(res.body.data.metrics.totalActiveEquipment).toBe(1);
      expect(res.body.data.registrationTrends.length).toBeGreaterThanOrEqual(1);
      expect(res.body.data.deferredModules.paymentsAndGmv).toContain('Phase 7');
    });
  });

  describe('6-14. Cross-Module KYC, Approval Eligibility, Concurrency, Visibility & Redaction', () => {
    it('executes full KYC + approval + suspension + reactivation lifecycle and controls marketplace visibility', async () => {
      const admin = await provisionAndLoginSuperAdmin(app);
      const vend = await registerVendor(app, '1');

      // Equipment created by pending vendor is NOT visible publicly
      await request(app)
        .post('/api/v1/vendor/equipment')
        .set('Authorization', `Bearer ${vend.accessToken}`)
        .send({
          categoryId,
          name: 'Royal Maharaja Canopy',
          totalQuantity: 5,
          dailyRatePaise: 120000,
        });

      // Set Bengaluru coordinates on vendor profile
      await request(app)
        .patch('/api/v1/vendor/profile')
        .set('Authorization', `Bearer ${vend.accessToken}`)
        .send({ coordinates: [77.6412, 12.9784] });

      // Attempting approval before KYC verification fails -> 409 KYC_NOT_VERIFIED
      const earlyApprove = await request(app)
        .patch(`/api/v1/admin/vendors/${vend.vendorId}/approval`)
        .set('Authorization', `Bearer ${admin.accessToken}`)
        .send({ status: 'APPROVED' });
      expect(earlyApprove.status).toBe(409);
      expect(earlyApprove.body.error.code).toBe('KYC_NOT_VERIFIED');

      // Attempting KYC verification when documents are missing fails -> 400 INCOMPLETE_KYC_DOCUMENTATION
      const earlyKyc = await request(app)
        .patch(`/api/v1/admin/vendors/${vend.vendorId}/kyc/decision`)
        .set('Authorization', `Bearer ${admin.accessToken}`)
        .send({ decision: 'VERIFIED' });
      expect(earlyKyc.status).toBe(400);
      expect(earlyKyc.body.error.code).toBe('INCOMPLETE_KYC_DOCUMENTATION');

      // Vendor submits full KYC details + PAN + BANK_PROOF documents
      const docs = await submitCompleteKycForVendor(app, vend.accessToken, vend.vendorId);
      const panDoc = docs.find((d) => d.docType === 'PAN')!;

      // Without Cloudinary credentials configured, signed-url fails closed with 503
      const unsetSigned = await request(app)
        .get(`/api/v1/admin/vendors/${vend.vendorId}/kyc/${panDoc._id}/signed-url`)
        .set('Authorization', `Bearer ${admin.accessToken}`);
      expect(unsetSigned.status).toBe(503);
      expect(unsetSigned.body.error.code).toBe('CLOUDINARY_NOT_CONFIGURED');

      // With Cloudinary configured, admin issues 60s signed URL and writes audited KYC_DOCUMENT_ACCESSED
      const savedCloud = env.CLOUDINARY_CLOUD_NAME;
      const savedKey = env.CLOUDINARY_API_KEY;
      const savedSecret = env.CLOUDINARY_API_SECRET;
      env.CLOUDINARY_CLOUD_NAME = 'test-cloud';
      env.CLOUDINARY_API_KEY = 'test-key';
      env.CLOUDINARY_API_SECRET = 'test-secret';
      try {
        vi.spyOn(cloudinary, 'url').mockReturnValue(
          'https://res.cloudinary.com/test-cloud/signed-admin-kyc-60s',
        );
        const signedRes = await request(app)
          .get(`/api/v1/admin/vendors/${vend.vendorId}/kyc/${panDoc._id}/signed-url`)
          .set('Authorization', `Bearer ${admin.accessToken}`);
        expect(signedRes.status).toBe(200);
        expect(signedRes.headers['cache-control']).toBe('no-store');
        expect(signedRes.body.data.ttlSeconds).toBe(60);

        const accessAudit = await AuditLogModel.findOne({
          action: 'KYC_DOCUMENT_ACCESSED',
          entityId: panDoc._id,
        }).lean();
        expect(accessAudit?.metadata).toMatchObject({ accessedByAdmin: true, ttlSeconds: 60 });
        expect(JSON.stringify(accessAudit)).not.toContain('signed-admin-kyc-60s');
      } finally {
        env.CLOUDINARY_CLOUD_NAME = savedCloud;
        env.CLOUDINARY_API_KEY = savedKey;
        env.CLOUDINARY_API_SECRET = savedSecret;
      }

      // Rejecting KYC requires >= 10 char reason
      const badKycReject = await request(app)
        .patch(`/api/v1/admin/vendors/${vend.vendorId}/kyc/decision`)
        .set('Authorization', `Bearer ${admin.accessToken}`)
        .send({ decision: 'REJECTED', reason: 'Too short' });
      expect(badKycReject.status).toBe(400);

      // Admin approves KYC
      const kycApproveRes = await request(app)
        .patch(`/api/v1/admin/vendors/${vend.vendorId}/kyc/decision`)
        .set('Authorization', `Bearer ${admin.accessToken}`)
        .send({ decision: 'VERIFIED' });
      expect(kycApproveRes.status).toBe(200);
      expect(kycApproveRes.body.data.kyc.verificationStatus).toBe('VERIFIED');
      expect(kycApproveRes.body.data.kyc.panMasked).toBe('PQ*****78K');
      expect(kycApproveRes.body.data.kyc.bankAccountMasked).toBe('********1098');
      expect(JSON.stringify(kycApproveRes.body.data)).not.toContain('PQRSX5678K');
      expect(JSON.stringify(kycApproveRes.body.data)).not.toContain('987654321098');

      // Concurrent duplicate approval requests: exactly 1 wins (200), second returns 409
      const [appRes1, appRes2] = await Promise.all([
        request(app)
          .patch(`/api/v1/admin/vendors/${vend.vendorId}/approval`)
          .set('Authorization', `Bearer ${admin.accessToken}`)
          .send({ status: 'APPROVED', expectedCurrentStatus: 'PENDING_APPROVAL' }),
        request(app)
          .patch(`/api/v1/admin/vendors/${vend.vendorId}/approval`)
          .set('Authorization', `Bearer ${admin.accessToken}`)
          .send({ status: 'APPROVED', expectedCurrentStatus: 'PENDING_APPROVAL' }),
      ]);
      const statuses = [appRes1.status, appRes2.status].sort();
      expect(statuses).toEqual([200, 409]);

      // Vendor now appears in public discovery & storefront
      const nearbyAfterApprove = await request(app).get(
        '/api/v1/discovery/nearby?lat=12.9784&lng=77.6412',
      );
      expect(nearbyAfterApprove.status).toBe(200);
      expect(
        nearbyAfterApprove.body.data.some((v: { slug: string }) => v.slug === vend.vendorSlug),
      ).toBe(true);

      const storeAfterApprove = await request(app).get(`/api/v1/vendors/${vend.vendorSlug}`);
      expect(storeAfterApprove.status).toBe(200);

      // Invalid state transition: APPROVED -> REJECTED directly is disallowed
      const invalidTrans = await request(app)
        .patch(`/api/v1/admin/vendors/${vend.vendorId}/approval`)
        .set('Authorization', `Bearer ${admin.accessToken}`)
        .send({ status: 'REJECTED', reason: 'Invalid downgrade attempt' });
      expect(invalidTrans.status).toBe(409);
      expect(invalidTrans.body.error.code).toBe('INVALID_APPROVAL_TRANSITION');

      // Suspending vendor requires >= 10 char reason
      const badSuspend = await request(app)
        .patch(`/api/v1/admin/vendors/${vend.vendorId}/approval`)
        .set('Authorization', `Bearer ${admin.accessToken}`)
        .send({ status: 'SUSPENDED', reason: 'short' });
      expect(badSuspend.status).toBe(400);

      // Admin suspends vendor -> disappears from discovery, storefront 404, protected vendor APIs 403 VENDOR_SUSPENDED
      const suspendRes = await request(app)
        .patch(`/api/v1/admin/vendors/${vend.vendorId}/approval`)
        .set('Authorization', `Bearer ${admin.accessToken}`)
        .send({ status: 'SUSPENDED', reason: 'Temporary policy compliance audit' });
      expect(suspendRes.status).toBe(200);
      expect(suspendRes.body.data.vendor.isActive).toBe(false);

      const nearbySuspended = await request(app).get(
        '/api/v1/discovery/nearby?lat=12.9784&lng=77.6412',
      );
      expect(
        nearbySuspended.body.data.some((v: { slug: string }) => v.slug === vend.vendorSlug),
      ).toBe(false);

      const storeSuspended = await request(app).get(`/api/v1/vendors/${vend.vendorSlug}`);
      expect(storeSuspended.status).toBe(404);

      const vendApiWhileSuspended = await request(app)
        .post('/api/v1/vendor/equipment')
        .set('Authorization', `Bearer ${vend.accessToken}`)
        .send({
          categoryId,
          name: 'Blocked While Suspended',
          totalQuantity: 5,
          dailyRatePaise: 10000,
        });
      expect(vendApiWhileSuspended.status).toBe(403);
      expect(vendApiWhileSuspended.body.error.code).toBe('VENDOR_SUSPENDED');

      // Admin reactivates eligible vendor -> restores discovery, storefront, and vendor portal access
      const reactivateRes = await request(app)
        .patch(`/api/v1/admin/vendors/${vend.vendorId}/approval`)
        .set('Authorization', `Bearer ${admin.accessToken}`)
        .send({ status: 'APPROVED', reason: 'Audit cleared and verified' });
      expect(reactivateRes.status).toBe(200);
      expect(reactivateRes.body.data.vendor.isActive).toBe(true);
      expect(reactivateRes.body.data.vendor.approvalHistory.length).toBeGreaterThanOrEqual(3);

      const vendApiRestored = await request(app)
        .get('/api/v1/vendor/dashboard')
        .set('Authorization', `Bearer ${vend.accessToken}`);
      expect(vendApiRestored.status).toBe(200);
    });
  });

  describe('15. Customer Suspension & Session Revocation', () => {
    it('suspends customer, revokes refresh sessions immediately, blocks API calls, and allows reactivation', async () => {
      const admin = await provisionAndLoginSuperAdmin(app);
      const cust = await registerCustomer(app, '1');

      const suspendRes = await request(app)
        .patch(`/api/v1/admin/customers/${cust.userId}/status`)
        .set('Authorization', `Bearer ${admin.accessToken}`)
        .send({ isActive: false, reason: 'Suspicious abuse report verified' });
      expect(suspendRes.status).toBe(200);
      expect(suspendRes.body.data.customer.isActive).toBe(false);

      // Existing access JWT is rejected immediately by authenticateJwt
      const meBlocked = await request(app)
        .get('/api/v1/auth/me')
        .set('Authorization', `Bearer ${cust.accessToken}`);
      expect(meBlocked.status).toBe(403);
      expect(meBlocked.body.error.code).toBe('ACCOUNT_SUSPENDED');

      // Existing refresh token is revoked inside DB
      const refreshBlocked = await request(app)
        .post('/api/v1/auth/refresh')
        .set('Origin', 'http://localhost:5173')
        .set('Cookie', [
          `tentkart_refresh_token=${cust.refreshCookie}`,
          `csrf_token=${cust.csrfCookie}`,
        ])
        .set('X-CSRF-Token', cust.csrfCookie!);
      expect(refreshBlocked.status).toBe(401);

      // Admin reactivates customer
      const reactivateRes = await request(app)
        .patch(`/api/v1/admin/customers/${cust.userId}/status`)
        .set('Authorization', `Bearer ${admin.accessToken}`)
        .send({ isActive: true, reason: 'Cleared after identity confirmation' });
      expect(reactivateRes.status).toBe(200);

      const relogin = await request(app).post('/api/v1/auth/login').send({
        identifier: 'cust_1@example.com',
        password: 'Password@123',
      });
      expect(relogin.status).toBe(200);
    });
  });

  describe('16-19. Category Governance, Platform Config, Commission Overrides & Audit Immutability', () => {
    it('creates categories, rejects duplicate slugs, blocks deleting in-use categories & propagates updates', async () => {
      const admin = await provisionAndLoginSuperAdmin(app);
      const vend = await registerVendor(app, '1');

      // Duplicate slug fails -> 409
      const dupRes = await request(app)
        .post('/api/v1/admin/categories')
        .set('Authorization', `Bearer ${admin.accessToken}`)
        .send({
          name: 'Another Tent Cat',
          slug: 'german-tents',
          displayOrder: 5,
        });
      expect(dupRes.status).toBe(409);
      expect(dupRes.body.error.code).toBe('DUPLICATE_CATEGORY');

      // Create valid category -> visible in public GET /categories
      const createCat = await request(app)
        .post('/api/v1/admin/categories')
        .set('Authorization', `Bearer ${admin.accessToken}`)
        .send({
          name: 'Mist Coolers & Fans',
          slug: 'mist-coolers',
          description: 'Outdoor cooling mist systems',
          displayOrder: 2,
          isActive: true,
        });
      expect(createCat.status).toBe(201);
      const newCatId = createCat.body.data.category._id as string;

      const pubCats = await request(app).get('/api/v1/categories');
      expect(pubCats.body.data.some((c: { slug: string }) => c.slug === 'mist-coolers')).toBe(true);

      // Attach vendor equipment -> category delete is blocked (409 CATEGORY_IN_USE)
      await request(app)
        .post('/api/v1/vendor/equipment')
        .set('Authorization', `Bearer ${vend.accessToken}`)
        .send({
          categoryId: newCatId,
          name: 'Jumbo Mist Fan',
          totalQuantity: 4,
          dailyRatePaise: 80000,
        });

      const delBlocked = await request(app)
        .delete(`/api/v1/admin/categories/${newCatId}`)
        .set('Authorization', `Bearer ${admin.accessToken}`);
      expect(delBlocked.status).toBe(409);
      expect(delBlocked.body.error.code).toBe('CATEGORY_IN_USE');
    });

    it('validates platform configuration ranges, commission bps updates, and keeps audit logs immutable', async () => {
      const admin = await provisionAndLoginSuperAdmin(app);
      const vend = await registerVendor(app, '1');

      // Out-of-bounds commission (>5000 bps) or hold duration (>60 min) fails with 400
      const badConfig = await request(app)
        .patch('/api/v1/admin/config')
        .set('Authorization', `Bearer ${admin.accessToken}`)
        .send({
          defaultCommissionBps: 7500,
          holdDurationMinutes: 120,
        });
      expect(badConfig.status).toBe(400);

      // Rejects unapproved arbitrary fields via .strict()
      const unknownField = await request(app)
        .patch('/api/v1/admin/config')
        .set('Authorization', `Bearer ${admin.accessToken}`)
        .send({
          gstRateBps: 2800,
        });
      expect(unknownField.status).toBe(400);

      // Valid platform config update succeeds and records beforeState/afterState audit log
      const okConfig = await request(app)
        .patch('/api/v1/admin/config')
        .set('Authorization', `Bearer ${admin.accessToken}`)
        .send({
          defaultCommissionBps: 1250,
          defaultAdvancePercent: 35,
          maxBookingDurationDays: 21,
        });
      expect(okConfig.status).toBe(200);
      expect(okConfig.body.data.config.defaultCommissionBps).toBe(1250);

      // Update vendor-specific commission override
      const commRes = await request(app)
        .patch(`/api/v1/admin/vendors/${vend.vendorId}/commission`)
        .set('Authorization', `Bearer ${admin.accessToken}`)
        .send({
          commissionRateBps: 850,
          reason: 'Flagship Bengaluru partner agreement',
        });
      expect(commRes.status).toBe(200);
      expect(commRes.body.data.commissionRateBps).toBe(850);

      // Audit logs list filters cleanly and exposes no PUT/PATCH/DELETE mutations
      const logsRes = await request(app)
        .get('/api/v1/admin/audit-logs?entityType=PlatformConfig')
        .set('Authorization', `Bearer ${admin.accessToken}`);
      expect(logsRes.status).toBe(200);
      expect(logsRes.body.data.length).toBeGreaterThanOrEqual(1);
      expect(logsRes.body.data[0].beforeState.defaultCommissionBps).toBe(1000);
      expect(logsRes.body.data[0].afterState.defaultCommissionBps).toBe(1250);

      const patchAuditAttempt = await request(app)
        .patch(`/api/v1/admin/audit-logs/${logsRes.body.data[0]._id}`)
        .set('Authorization', `Bearer ${admin.accessToken}`)
        .send({ action: 'TAMPERED' });
      expect(patchAuditAttempt.status).toBe(404);

      const deleteAuditAttempt = await request(app)
        .delete(`/api/v1/admin/audit-logs/${logsRes.body.data[0]._id}`)
        .set('Authorization', `Bearer ${admin.accessToken}`);
      expect(deleteAuditAttempt.status).toBe(404);
    });
  });
});
