import http from 'http';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { io as ioc, Socket as ClientSocket } from 'socket.io-client';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app';
import { connectDatabase, disconnectDatabase } from '../src/config/db';
import { env } from '../src/config/env';
import { AuditLogModel } from '../src/modules/audit/audit.model';
import { UserModel } from '../src/modules/users/user.model';
import { VendorModel } from '../src/modules/vendors/vendor.model';
import { initializeSocketServer } from '../src/socket/socketServer';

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

describe('Phase 2 — Authentication, RBAC, Tenant Isolation, Refresh Rotation & Socket.IO Security', () => {
  let replSet: MongoMemoryReplSet;
  const app = createApp();
  let httpServer: http.Server;
  let serverUrl: string;

  beforeAll(async () => {
    replSet = await MongoMemoryReplSet.create({
      replSet: { count: 1, storageEngine: 'wiredTiger' },
      instanceOpts: [{ launchTimeout: 45000 }],
    });
    const uri = replSet.getUri('tentkart_auth_test');
    await connectDatabase(uri);

    httpServer = http.createServer(app);
    initializeSocketServer(httpServer);
    await new Promise<void>((resolve) => {
      httpServer.listen(0, '127.0.0.1', () => {
        const addr = httpServer.address() as { port: number };
        serverUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });
  });

  beforeEach(async () => {
    await Promise.all([
      UserModel.deleteMany({}),
      VendorModel.deleteMany({}),
      AuditLogModel.deleteMany({}),
    ]);
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => httpServer.close(() => resolve()));
    await disconnectDatabase();
    if (replSet) {
      await replSet.stop();
    }
  });

  describe('Registration, Validation & Transaction Rollback', () => {
    it('registers a Customer, hashes password with bcrypt, and hides secrets', async () => {
      const res = await request(app).post('/api/v1/auth/register').send({
        fullName: 'Priya Sharma',
        email: 'priya@example.com',
        phone: '9876543210',
        password: 'Password@123',
        role: 'CUSTOMER',
      });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.accessToken).toBeDefined();
      expect(res.body.data.user.role).toBe('CUSTOMER');
      expect(res.body.data.user.passwordHash).toBeUndefined();
      expect(res.body.data.user.refreshTokenSessions).toBeUndefined();

      const refreshCookie = extractCookieValue(res.headers['set-cookie'], 'tentkart_refresh_token');
      const csrfCookie = extractCookieValue(res.headers['set-cookie'], 'csrf_token');
      expect(refreshCookie).toBeTruthy();
      expect(csrfCookie).toBeTruthy();

      const dbUser = await UserModel.findById(res.body.data.user._id).select('+passwordHash');
      expect(dbUser?.passwordHash).not.toBe('Password@123');
      expect(await bcrypt.compare('Password@123', dbUser!.passwordHash)).toBe(true);
    });

    it('registers a Vendor atomically creating User + Vendor records, and rolls back on Vendor error', async () => {
      const spy = vi
        .spyOn(VendorModel, 'create')
        .mockRejectedValueOnce(new Error('Simulated vendor creation failure'));

      const failRes = await request(app).post('/api/v1/auth/register').send({
        fullName: 'Ramesh Gowda',
        businessName: 'Bangalore Tent House',
        email: 'ramesh@tenthouse.in',
        phone: '9845012345',
        password: 'Password@123',
        role: 'VENDOR',
      });
      expect(failRes.status).toBe(500);
      spy.mockRestore();

      // Verify transaction rolled back User record completely
      const orphanedUser = await UserModel.findOne({ email: 'ramesh@tenthouse.in' });
      expect(orphanedUser).toBeNull();

      // Now register cleanly
      const okRes = await request(app).post('/api/v1/auth/register').send({
        fullName: 'Ramesh Gowda',
        businessName: 'Bangalore Tent House',
        serviceRadiusKm: 30,
        email: 'ramesh@tenthouse.in',
        phone: '9845012345',
        password: 'Password@123',
        role: 'VENDOR',
      });

      expect(okRes.status).toBe(201);
      expect(okRes.body.data.user.role).toBe('VENDOR');
      expect(okRes.body.data.vendor.businessName).toBe('Bangalore Tent House');
      expect(okRes.body.data.vendor.approvalStatus).toBe('PENDING_APPROVAL');
    });

    it('rejects duplicate email, duplicate phone, weak passwords, and public SUPER_ADMIN registration', async () => {
      await request(app).post('/api/v1/auth/register').send({
        fullName: 'Existing Customer',
        email: 'dup@example.com',
        phone: '9123456789',
        password: 'Password@123',
      });

      const dupEmail = await request(app).post('/api/v1/auth/register').send({
        fullName: 'Another User',
        email: 'dup@example.com',
        phone: '9988776655',
        password: 'Password@123',
      });
      expect(dupEmail.status).toBe(409);
      expect(dupEmail.body.error.code).toBe('DUPLICATE_EMAIL');

      const dupPhone = await request(app).post('/api/v1/auth/register').send({
        fullName: 'Another User',
        email: 'other@example.com',
        phone: '9123456789',
        password: 'Password@123',
      });
      expect(dupPhone.status).toBe(409);
      expect(dupPhone.body.error.code).toBe('DUPLICATE_PHONE');

      const weakPwd = await request(app).post('/api/v1/auth/register').send({
        fullName: 'Weak User',
        email: 'weak@example.com',
        phone: '9111222333',
        password: 'password',
      });
      expect(weakPwd.status).toBe(400);

      const adminAttempt = await request(app).post('/api/v1/auth/register').send({
        fullName: 'Hacker',
        email: 'hacker@example.com',
        phone: '9111222444',
        password: 'Password@123',
        role: 'SUPER_ADMIN',
      });
      expect(adminAttempt.status).toBe(400);
      expect(adminAttempt.body.error.code).toBe('VALIDATION_ERROR');
    });
  });

  describe('Login, Expired Tokens & Suspended Accounts', () => {
    it('logs in via email or phone, rejects wrong password, rejects expired JWT, and rejects suspended account immediately', async () => {
      const reg = await request(app).post('/api/v1/auth/register').send({
        fullName: 'Ananya Nair',
        email: 'ananya@example.com',
        phone: '9880011223',
        password: 'Password@123',
      });
      const userId = reg.body.data.user._id as string;

      const emailLogin = await request(app).post('/api/v1/auth/login').send({
        identifier: 'ananya@example.com',
        password: 'Password@123',
      });
      expect(emailLogin.status).toBe(200);
      const validAccessToken = emailLogin.body.data.accessToken as string;

      const phoneLogin = await request(app).post('/api/v1/auth/login').send({
        identifier: '9880011223',
        password: 'Password@123',
      });
      expect(phoneLogin.status).toBe(200);

      const wrongPass = await request(app).post('/api/v1/auth/login').send({
        identifier: 'ananya@example.com',
        password: 'WrongPassword@1',
      });
      expect(wrongPass.status).toBe(401);
      expect(wrongPass.body.error.code).toBe('INVALID_CREDENTIALS');

      // Expired access token
      const expiredJwt = jwt.sign({ sub: userId, role: 'CUSTOMER' }, env.JWT_ACCESS_SECRET, {
        expiresIn: -10,
      });
      const expiredRes = await request(app)
        .get('/api/v1/auth/me')
        .set('Authorization', `Bearer ${expiredJwt}`);
      expect(expiredRes.status).toBe(401);
      expect(expiredRes.body.error.code).toBe('ACCESS_TOKEN_EXPIRED');

      // Suspend account and verify both login and existing valid token are blocked
      await UserModel.findByIdAndUpdate(userId, { isActive: false });

      const suspendedMe = await request(app)
        .get('/api/v1/auth/me')
        .set('Authorization', `Bearer ${validAccessToken}`);
      expect(suspendedMe.status).toBe(403);
      expect(suspendedMe.body.error.code).toBe('ACCOUNT_SUSPENDED');

      const suspendedLogin = await request(app).post('/api/v1/auth/login').send({
        identifier: 'ananya@example.com',
        password: 'Password@123',
      });
      expect(suspendedLogin.status).toBe(403);
      expect(suspendedLogin.body.error.code).toBe('ACCOUNT_SUSPENDED');
    });
  });

  describe('Refresh Token Rotation, Reuse Detection, Logout, CSRF & Concurrency', () => {
    it('rotates refresh tokens, detects token reuse, revokes family, enforces CSRF & invalidates on logout', async () => {
      const loginRes = await request(app).post('/api/v1/auth/register').send({
        fullName: 'Karan Mehta',
        email: 'karan@example.com',
        phone: '9777666555',
        password: 'Password@123',
      });

      const refresh1 = extractCookieValue(
        loginRes.headers['set-cookie'],
        'tentkart_refresh_token',
      )!;
      const csrf1 = extractCookieValue(loginRes.headers['set-cookie'], 'csrf_token')!;

      // Missing CSRF header -> 403
      const noCsrf = await request(app)
        .post('/api/v1/auth/refresh')
        .set('Cookie', [`tentkart_refresh_token=${refresh1}`, `csrf_token=${csrf1}`]);
      expect(noCsrf.status).toBe(403);
      expect(noCsrf.body.error.code).toBe('CSRF_VALIDATION_FAILED');

      // Disallowed Origin -> 403
      const badOrigin = await request(app)
        .post('/api/v1/auth/refresh')
        .set('Origin', 'https://evil-attacker.example.com')
        .set('Cookie', [`tentkart_refresh_token=${refresh1}`, `csrf_token=${csrf1}`])
        .set('X-CSRF-Token', csrf1);
      expect(badOrigin.status).toBe(403);
      expect(badOrigin.body.error.code).toBe('CSRF_ORIGIN_REJECTED');

      // Valid Rotation T1 -> T2
      const rotateRes = await request(app)
        .post('/api/v1/auth/refresh')
        .set('Origin', 'http://localhost:5173')
        .set('Cookie', [`tentkart_refresh_token=${refresh1}`, `csrf_token=${csrf1}`])
        .set('X-CSRF-Token', csrf1);
      expect(rotateRes.status).toBe(200);
      expect(rotateRes.body.data.accessToken).toBeDefined();

      const refresh2 = extractCookieValue(
        rotateRes.headers['set-cookie'],
        'tentkart_refresh_token',
      )!;
      const csrf2 = extractCookieValue(rotateRes.headers['set-cookie'], 'csrf_token')!;
      expect(refresh2).not.toBe(refresh1);

      // Reuse detection: replay old T1 -> 401 & revokes entire family including T2!
      const reuseRes = await request(app)
        .post('/api/v1/auth/refresh')
        .set('Origin', 'http://localhost:5173')
        .set('Cookie', [`tentkart_refresh_token=${refresh1}`, `csrf_token=${csrf2}`])
        .set('X-CSRF-Token', csrf2);
      expect(reuseRes.status).toBe(401);
      expect(reuseRes.body.error.code).toBe('REFRESH_TOKEN_REUSED');

      // Descendant T2 must now ALSO fail because family was revoked!
      const familyRevokedRes = await request(app)
        .post('/api/v1/auth/refresh')
        .set('Origin', 'http://localhost:5173')
        .set('Cookie', [`tentkart_refresh_token=${refresh2}`, `csrf_token=${csrf2}`])
        .set('X-CSRF-Token', csrf2);
      expect(familyRevokedRes.status).toBe(401);
      expect(familyRevokedRes.body.error.code).toBe('REFRESH_TOKEN_REUSED');

      const reuseAudit = await AuditLogModel.findOne({ action: 'SECURITY_REFRESH_TOKEN_REUSE' });
      expect(reuseAudit).not.toBeNull();

      // Fresh login + logout invalidates session cleanly
      const login2 = await request(app).post('/api/v1/auth/login').send({
        identifier: 'karan@example.com',
        password: 'Password@123',
      });
      const r3 = extractCookieValue(login2.headers['set-cookie'], 'tentkart_refresh_token')!;
      const c3 = extractCookieValue(login2.headers['set-cookie'], 'csrf_token')!;

      const logoutRes = await request(app)
        .post('/api/v1/auth/logout')
        .set('Origin', 'http://localhost:5173')
        .set('Cookie', [`tentkart_refresh_token=${r3}`, `csrf_token=${c3}`])
        .set('X-CSRF-Token', c3);
      expect(logoutRes.status).toBe(200);

      const postLogoutRefresh = await request(app)
        .post('/api/v1/auth/refresh')
        .set('Origin', 'http://localhost:5173')
        .set('Cookie', [`tentkart_refresh_token=${r3}`, `csrf_token=${c3}`])
        .set('X-CSRF-Token', c3);
      expect(postLogoutRefresh.status).toBe(401);
    });

    it('handles 5 concurrent refresh requests atomically with at most 1 success and zero 500 errors', async () => {
      const reg = await request(app).post('/api/v1/auth/register').send({
        fullName: 'Concurrency User',
        email: 'concurrent@example.com',
        phone: '9666555444',
        password: 'Password@123',
      });
      const rToken = extractCookieValue(reg.headers['set-cookie'], 'tentkart_refresh_token')!;
      const csrf = extractCookieValue(reg.headers['set-cookie'], 'csrf_token')!;

      const results = await Promise.all(
        Array.from({ length: 5 }, () =>
          request(app)
            .post('/api/v1/auth/refresh')
            .set('Origin', 'http://localhost:5173')
            .set('Cookie', [`tentkart_refresh_token=${rToken}`, `csrf_token=${csrf}`])
            .set('X-CSRF-Token', csrf),
        ),
      );

      const statuses = results.map((r) => r.status);
      const successes = statuses.filter((s) => s === 200).length;
      const serverErrors = statuses.filter((s) => s >= 500).length;

      expect(successes).toBe(1);
      expect(serverErrors).toBe(0);
    });
  });

  describe('RBAC, Role Escalation, Profile Update & Cross-Vendor Tenant Isolation', () => {
    it('prevents role escalation, enforces RBAC boundaries, and blocks cross-vendor tenant probing', async () => {
      const custRes = await request(app).post('/api/v1/auth/register').send({
        fullName: 'Customer One',
        email: 'cust1@example.com',
        phone: '9555444333',
        password: 'Password@123',
      });
      const custToken = custRes.body.data.accessToken as string;

      const v1Res = await request(app).post('/api/v1/auth/register').send({
        fullName: 'Vendor Alpha',
        businessName: 'Alpha Tents',
        email: 'v1@example.com',
        phone: '9555444331',
        password: 'Password@123',
        role: 'VENDOR',
      });
      const v1Token = v1Res.body.data.accessToken as string;
      const v1Id = v1Res.body.data.vendor._id as string;

      const v2Res = await request(app).post('/api/v1/auth/register').send({
        fullName: 'Vendor Beta',
        businessName: 'Beta Pandals',
        email: 'v2@example.com',
        phone: '9555444332',
        password: 'Password@123',
        role: 'VENDOR',
      });
      const v2Token = v2Res.body.data.accessToken as string;

      // Controlled Super Admin provision in DB (not via public registration)
      const adminHash = await bcrypt.hash('AdminPass@123', 10);
      const adminUser = await UserModel.create({
        fullName: 'Root Super Admin',
        email: 'root@tentkart.in',
        phone: '9000011111',
        passwordHash: adminHash,
        role: 'SUPER_ADMIN',
        isActive: true,
      });
      const adminLogin = await request(app).post('/api/v1/auth/login').send({
        identifier: 'root@tentkart.in',
        password: 'AdminPass@123',
      });
      const adminToken = adminLogin.body.data.accessToken as string;
      expect(adminUser.role).toBe('SUPER_ADMIN');

      // 1. Unauthorized without token
      const unauthRes = await request(app).get('/api/v1/auth/me');
      expect(unauthRes.status).toBe(401);

      // 2. Role escalation rejected on PATCH /users/me
      const escalateRes = await request(app)
        .patch('/api/v1/users/me')
        .set('Authorization', `Bearer ${custToken}`)
        .send({ fullName: 'Customer Escalated', role: 'SUPER_ADMIN' });
      expect(escalateRes.status).toBe(400);

      // 3. Valid profile + address update
      const profileUpdate = await request(app)
        .patch('/api/v1/users/me')
        .set('Authorization', `Bearer ${custToken}`)
        .send({ fullName: 'Customer Updated' });
      expect(profileUpdate.status).toBe(200);
      expect(profileUpdate.body.data.user.fullName).toBe('Customer Updated');

      // 4. Customer denied /vendor/* and /admin/*
      const custToVendor = await request(app)
        .get('/api/v1/vendor/profile')
        .set('Authorization', `Bearer ${custToken}`);
      expect(custToVendor.status).toBe(403);

      const custToAdmin = await request(app)
        .get('/api/v1/admin/security/audit-logs')
        .set('Authorization', `Bearer ${custToken}`);
      expect(custToAdmin.status).toBe(403);

      // 5. Vendor B denied Vendor A tenant profile
      const crossTenant = await request(app)
        .get(`/api/v1/vendor/tenants/${v1Id}/profile`)
        .set('Authorization', `Bearer ${v2Token}`);
      expect(crossTenant.status).toBe(403);
      expect(crossTenant.body.error.code).toBe('VENDOR_TENANT_ISOLATION_VIOLATION');

      // 6. Vendor A accesses own tenant profile cleanly
      const ownTenant = await request(app)
        .get(`/api/v1/vendor/tenants/${v1Id}/profile`)
        .set('Authorization', `Bearer ${v1Token}`);
      expect(ownTenant.status).toBe(200);
      expect(ownTenant.body.data.vendor._id).toBe(v1Id);

      // 7. Super Admin can inspect audit logs (confirming security audit trail recorded)
      const auditRes = await request(app)
        .get('/api/v1/admin/security/audit-logs?limit=50')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(auditRes.status).toBe(200);
      const actions = (auditRes.body.data as Array<{ action: string }>).map((a) => a.action);
      expect(actions).toContain('SECURITY_CROSS_TENANT_ACCESS_ATTEMPT');
      expect(actions).toContain('SECURITY_RBAC_DENIED');
    });
  });

  describe('Socket.IO Authentication & Room Subscription Authorization', () => {
    it('rejects unauthenticated socket connections and blocks unauthorized room subscriptions', async () => {
      const custRes = await request(app).post('/api/v1/auth/register').send({
        fullName: 'Socket Customer',
        email: 'sockcust@example.com',
        phone: '9444333222',
        password: 'Password@123',
      });
      const custToken = custRes.body.data.accessToken as string;
      const custId = custRes.body.data.user._id as string;

      const vendorRes = await request(app).post('/api/v1/auth/register').send({
        fullName: 'Socket Vendor',
        businessName: 'Socket Tents',
        email: 'sockvendor@example.com',
        phone: '9444333111',
        password: 'Password@123',
        role: 'VENDOR',
      });
      const vendorId = vendorRes.body.data.vendor._id as string;

      // 1. Unauthenticated connection rejected
      await expect(
        new Promise<void>((resolve, reject) => {
          const anon: ClientSocket = ioc(serverUrl, { transports: ['websocket'] });
          anon.on('connect', () => {
            anon.disconnect();
            reject(new Error('Should not connect without token'));
          });
          anon.on('connect_error', (err) => {
            anon.disconnect();
            expect(err.message).toBe('UNAUTHORIZED');
            resolve();
          });
        }),
      ).resolves.toBeUndefined();

      // 2. Authenticated Customer blocked from vendor room & admin:alerts, allowed in own room
      const authedSocket: ClientSocket = ioc(serverUrl, {
        auth: { token: custToken },
        transports: ['websocket'],
      });

      await new Promise<void>((resolve, reject) => {
        authedSocket.on('connect', resolve);
        authedSocket.on('connect_error', reject);
      });

      const forbiddenVendorJoin = await new Promise<{ ok: boolean; code?: string }>((resolve) => {
        authedSocket.emit('room:join', { room: `vendor:${vendorId}` }, resolve);
      });
      expect(forbiddenVendorJoin.ok).toBe(false);
      expect(forbiddenVendorJoin.code).toBe('FORBIDDEN');

      const forbiddenAdminJoin = await new Promise<{ ok: boolean; code?: string }>((resolve) => {
        authedSocket.emit('room:join', { room: 'admin:alerts' }, resolve);
      });
      expect(forbiddenAdminJoin.ok).toBe(false);
      expect(forbiddenAdminJoin.code).toBe('FORBIDDEN');

      const ownJoin = await new Promise<{ ok: boolean }>((resolve) => {
        authedSocket.emit('room:join', { room: `user:${custId}` }, resolve);
      });
      expect(ownJoin.ok).toBe(true);

      authedSocket.disconnect();

      const sockAudit = await AuditLogModel.findOne({
        action: 'SECURITY_SOCKET_UNAUTHORIZED_JOIN',
      });
      expect(sockAudit).not.toBeNull();
    });
  });
});
