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
    // Register
    await page.click('text=Get started');
    await page.fill('input[name="username"]', `testuser${Date.now()}`);
    await page.fill('input[name="email"]', TEST_EMAIL);
    await page.fill('input[name="password"]', TEST_PASSWORD);
    await page.click('button[type="submit"]');
    await page.waitForURL('**/');
    await expect(page.locator('text=Dashboard')).toBeVisible();

    // Navigate to Email Analyzer
    await page.click('text=Email Analyzer');
    await page.waitForURL('**/email-analyzer');
    await expect(page.locator('h1:has-text("Email Analyzer")')).toBeVisible();

    // Paste phishing text
    await page.fill('textarea[placeholder="Paste email content here..."]', PHISHING_TEXT);

    // Click Analyze
    await page.click('button:has-text("Analyze Email")');
    
    // Wait for result
    await page.waitForSelector('text=phishing', { timeout: 10000 });
    
    // Verify results
    await expect(page.locator('text=phishing')).toBeVisible();
    await expect(page.locator('text=100%')).toBeVisible();
    await expect(page.locator('text=paypal-verify.fake-site.com/login')).toBeVisible();
    await expect(page.locator('text=paypal')).toBeVisible();
    await expect(page.locator('text=urgent')).toBeVisible();
    await expect(page.locator('text=immediately')).toBeVisible();
    
    // Screenshot for verification
    await page.screenshot({ path: 'artifacts/email-analyzer-result.png', fullPage: true });
  });

  test('full flow: analyze safe email', async ({ page }) => {
    // Login first
    await page.click('text=Sign in');
    await page.fill('input[name="username"]', TEST_EMAIL);
    await page.fill('input[name="password"]', TEST_PASSWORD);
    await page.click('button[type="submit"]');
    await page.waitForURL('**/');

    // Navigate to Email Analyzer
    await page.click('text=Email Analyzer');
    await page.waitForURL('**/email-analyzer');

    // Paste safe text
    await page.fill('textarea[placeholder="Paste email content here..."]', 'Hi team, here is the weekly report. Best regards, John');

    // Click Analyze
    await page.click('button:has-text("Analyze Email")');
    
    // Wait for result
    await page.waitForSelector('text=safe', { timeout: 10000 });
    
    // Verify results
    await expect(page.locator('text=safe')).toBeVisible();
    await expect(page.locator('text=0%')).toBeVisible();
  });
});
