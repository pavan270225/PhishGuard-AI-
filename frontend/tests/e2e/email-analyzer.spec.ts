import { test, expect } from '@playwright/test';

test.describe('Email Analyzer UI Flow', () => {
  const TEST_EMAIL = `test${Date.now()}@example.com`;
  const TEST_PASSWORD = 'TestPass123!';
  const PHISHING_TEXT = 'URGENT: Your PayPal account has been suspended! Verify immediately at http://paypal-verify.fake-site.com/login';

  test.beforeEach(async ({ page }) => {
    await page.goto('http://localhost:5173');
    await page.waitForLoadState('networkidle');
  });

  test('full flow: register -> login -> analyze phishing email', async ({ page }) => {
    const username = `testuser${Date.now()}`;

    // Register
    await page.click('text=Get started');
    await page.waitForURL('**/register');

    await page.fill('input[placeholder="Choose a username"]', username);
    await page.fill('input[placeholder="you@example.com"]', TEST_EMAIL);
    await page.fill('input[placeholder="Create a password"]', TEST_PASSWORD);
    await page.click('button:has-text("Create account")');
    await page.waitForURL('**/');
    await expect(page.locator('h1:has-text("Dashboard")')).toBeVisible();

    // Navigate to Email Analyzer
    await page.click('text=Email Analyzer');
    await page.waitForURL('**/email-analyzer');
    await expect(page.locator('h1:has-text("Email Analyzer")')).toBeVisible();

    // Paste phishing text
    await page.fill('textarea[placeholder="Paste email content here..."]', PHISHING_TEXT);

    // Click Analyze
    await page.click('button:has-text("Analyze Email")');

    // Wait for result
    await page.waitForSelector('text=phishing', { timeout: 15000 });

    // Verify results - use more specific locators
    await expect(page.locator('text=phishing')).toBeVisible();
    await expect(page.locator('text=100.0%')).toBeVisible();

    // URL in the detected URLs list (not the input textarea)
    await expect(page.locator('ul >> text=http://paypal-verify.fake-site.com/login')).toBeVisible();

    // Logo badge (amber background)
    await expect(page.locator('.bg-amber-100 >> text=paypal')).toBeVisible();

    // Urgency indicators (red background)
    await expect(page.locator('.bg-red-100 >> text=urgent')).toBeVisible();
    await expect(page.locator('.bg-red-100 >> text=immediately')).toBeVisible();

    // Screenshot for verification
    await page.screenshot({ path: 'artifacts/email-analyzer-result.png', fullPage: true });
  });

  test('analyze safe email (test API directly)', async ({ page }) => {
    const response = await page.request.post('http://localhost:8000/api/email/analyze', {
      data: { text: 'Hi team, here is the weekly report. Best regards, John' },
      headers: { 'Content-Type': 'application/json' }
    });

    expect(response.ok()).toBeTruthy();
    const data = await response.json();
    expect(data.verdict).toBe('safe');
    expect(data.risk_score).toBe(0);
  });
});