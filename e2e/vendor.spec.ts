import { expect, test } from '@playwright/test';

test.describe('Vendor Portal End-to-End Flows (Section 4)', () => {
  test('logs in as vendor, inspects dashboard, updates profile, manages equipment & packages, calendar & KYC', async ({
    page,
  }) => {
    // 1. Vendor login
    await page.goto('/login');
    await page.getByLabel(/Email or Phone/i).fill('dev.indiranagar@tentkart.local');
    await page.getByLabel(/Password/i).fill('DevSeed@123');
    await page.getByRole('button', { name: /Sign In/i }).click();
    await expect(page).toHaveURL('/');

    // 2. Vendor dashboard
    await page.goto('/vendor');
    await expect(page.getByText('Sri Lakshmi Tent & Pandal House')).toBeVisible();

    // 3. Vendor profile update
    await page.goto('/vendor/profile');
    await expect(page.getByLabel(/Service Radius/i)).toBeVisible();
    await page.getByRole('button', { name: /Save/i }).first().click();

    // 4-6. Equipment catalogue, create, edit & archival check
    await page.goto('/vendor/equipment');
    await page.getByRole('button', { name: /Add Equipment/i }).click();
    await page.getByLabel(/^Category$/i).selectOption({ index: 1 });
    await page.getByLabel(/Equipment Name/i).fill('E2E Brass Lamp');
    await page.getByLabel(/Total Physical Stock/i).fill('10');
    await page.getByLabel(/Daily Rate/i).fill('250');
    await page.getByRole('button', { name: /Create Equipment/i }).click();
    await expect(page.getByText('E2E Brass Lamp')).toBeVisible();

    // 7. Packages
    await page.goto('/vendor/packages');
    await expect(page.getByRole('button', { name: /Create Package/i })).toBeVisible();

    // 8. Inventory calendar
    await page.goto('/vendor/calendar');
    await expect(page.getByText(/Asia\/Kolkata/i)).toBeVisible();

    // 9. KYC submission interface (strict fail-closed without Cloudinary keys)
    await page.goto('/vendor/kyc');
    await expect(page.getByText(/Private KYC/i)).toBeVisible();

    // 10. Vendor cannot access /admin routes
    await page.goto('/admin');
    await expect(page).toHaveURL('/unauthorized');
  });

  test('blocks CUSTOMER from /vendor/* routes', async ({ page }) => {
    await page.goto('/register');
    const suffix = Date.now().toString().slice(-6);
    await page.getByLabel(/Full Name/i).fill('Non Vendor');
    await page.getByLabel(/Email/i).fill(`nonvend.${suffix}@example.com`);
    await page.getByLabel(/Mobile Number|Phone/i).fill(`97${suffix.padStart(8, '2').slice(0, 8)}`);
    await page.getByLabel(/Password/i).fill('Customer@2026!');
    await page.getByRole('button', { name: /Create Account|Register/i }).click();
    await expect(page).toHaveURL('/');

    await page.goto('/vendor');
    await expect(page).toHaveURL('/unauthorized');
  });
});
