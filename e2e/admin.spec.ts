import { expect, test } from '@playwright/test';

const ADMIN_EMAIL = process.env.E2E_ADMIN_EMAIL || 'e2e.superadmin@tentkart.local';
const ADMIN_PASSWORD = process.env.E2E_ADMIN_PASSWORD || 'E2eAdmin@2026!';

test.describe('Super Admin End-to-End Flows (Section 5)', () => {
  test('logs in as Super Admin, inspects analytics, approvals, KYC, customers, categories, config & audit logs', async ({
    page,
  }) => {
    // 1. Secure Super Admin login
    await page.goto('/login');
    await page.getByLabel(/Email or Phone/i).fill(ADMIN_EMAIL);
    await page.getByLabel(/Password/i).fill(ADMIN_PASSWORD);
    await page.getByRole('button', { name: /Sign In/i }).click();

    // 2. Admin dashboard metrics & deferred markers
    await page.goto('/admin');
    await expect(page.getByText(/Platform Governance Overview/i)).toBeVisible();
    await expect(page.getByText(/Scheduled for Phase 6/i).or(page.getByText(/Future Phases/i))).toBeVisible();

    // 3-5. Vendor approvals & directory
    await page.goto('/admin/vendors/approvals');
    await expect(page.getByText(/Vendor Approval Queue/i)).toBeVisible();
    await page.goto('/admin/vendors');
    await expect(page.getByText('Sri Lakshmi Tent & Pandal House')).toBeVisible();

    // 6. KYC Review Queue
    await page.goto('/admin/kyc');
    await expect(page.getByText(/Private KYC Verification Queue/i)).toBeVisible();

    // 7. Customer Governance
    await page.goto('/admin/customers');
    await expect(page.getByText(/Customer Governance/i)).toBeVisible();

    // 8. Category Management
    await page.goto('/admin/categories');
    await expect(page.getByText(/Equipment Category Governance/i)).toBeVisible();

    // 9-10. Platform & Commission Configuration
    await page.goto('/admin/config');
    await expect(page.getByText(/Unresolved GST \/ Tax Policy Placeholder/i)).toBeVisible();

    // 11. Audit Logs
    await page.goto('/admin/audit-logs');
    await expect(page.getByText(/Immutable Audit Log Explorer/i)).toBeVisible();
  });
});
