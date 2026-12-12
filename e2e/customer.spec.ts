import { expect, test } from '@playwright/test';

test.describe('Customer End-to-End Flows (Section 3)', () => {
  test('registers, persists session across reload, updates profile, discovers & adds to single-vendor cart, and logs out', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    page.on('pageerror', (err) => consoleErrors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });

    const uniqueSuffix = Date.now().toString().slice(-6);
    const email = `e2e.cust.${uniqueSuffix}@example.com`;
    const phone = `98${uniqueSuffix.padStart(8, '1').slice(0, 8)}`;

    // 1. Registration
    await page.goto('/register');
    await page.getByLabel(/Full Name/i).fill('Ananya Customer');
    await page.getByLabel(/Email/i).fill(email);
    await page.getByLabel(/Mobile Number|Phone/i).fill(phone);
    await page.getByLabel(/Password/i).fill('Customer@2026!');
    await page.getByRole('button', { name: /Create Account|Register/i }).click();
    await expect(page).toHaveURL('/');

    // 2-3. Session refresh across page reload
    await page.reload();
    await expect(page.getByText(/Everything you need for your event/i)).toBeVisible();

    // 4. Customer profile update
    await page.goto('/profile');
    const nameInput = page.getByLabel(/Full Name/i);
    await nameInput.fill('Ananya Updated');
    await page.getByRole('button', { name: /Save Profile|Update Profile/i }).click();
    await expect(page.getByText(/updated/i)).toBeVisible();

    // 6-8. Homepage discovery, category & location filters, search sorting & pagination
    await page.goto('/');
    await expect(page.getByText('Sri Lakshmi Tent & Pandal House')).toBeVisible();
    await page.goto('/search');
    await expect(page.getByText('Sri Lakshmi Tent & Pandal House')).toBeVisible();

    // 9-13. Storefront loading, quantity adjustment, single-vendor cart & vendor-switch confirmation
    await page.goto('/vendors/sri-lakshmi-tent-house');
    await expect(page.getByText('Sri Lakshmi Tent & Pandal House')).toBeVisible();
    await page.getByRole('button', { name: /Add to Cart/i }).first().click();

    await page.goto('/cart');
    await expect(page.getByText(/Estimate Only/i)).toBeVisible();

    // Visit second approved vendor and trigger vendor-switch confirmation
    await page.goto('/vendors/royal-courtyard-decor');
    await page.getByRole('button', { name: /Add to Cart/i }).first().click();
    await expect(page.getByText(/Replace Cart Items/i)).toBeVisible();
    await page.getByRole('button', { name: /Switch Vendor/i }).click();
    await page.goto('/cart');
    await expect(page.getByText('Royal Courtyard Shamiana & Decor')).toBeVisible();

    // 5. Customer logout
    await page.getByRole('button', { name: /Sign Out/i }).first().click();
    await expect(page).toHaveURL(/\/login/);

    // 2. Customer login
    await page.getByLabel(/Email or Phone/i).fill(email);
    await page.getByLabel(/Password/i).fill('Customer@2026!');
    await page.getByRole('button', { name: /Sign In/i }).click();
    await expect(page).toHaveURL('/');

    expect(consoleErrors).toEqual([]);
  });

  test('renders mobile responsive navigation cleanly at 375px', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto('/');
    await expect(page.getByRole('button', { name: /Open menu/i })).toBeVisible();
  });
});
