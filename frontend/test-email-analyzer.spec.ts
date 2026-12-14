import { test, expect } from '@playwright/test';

const TEST_USERNAME = `testuser_${Date.now()}`;
const TEST_EMAIL = `testuser_${Date.now()}@example.com`;
const TEST_PASSWORD = 'TestPassword123!';
const PHISHING_TEXT = "URGENT: Your PayPal account has been suspended! Verify immediately at http://paypal-verify.fake-site.com/login";

test.describe('PhishGuard AI Email Analyzer Flow', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 720 });
  });

  test('Complete email analyzer flow', async ({ page }) => {
    const screenshotsDir = 'test-screenshots';

    // Step 1: Navigate to home page
    await page.goto('http://localhost:5173');
    await page.waitForLoadState('networkidle');
    await page.screenshot({ path: `${screenshotsDir}/01-home-page.png`, fullPage: true });

    // Step 2: Click "Get started" to register
    const getStartedLink = page.locator('a:has-text("Get started")').first();
    await expect(getStartedLink).toBeVisible();
    await getStartedLink.click();
    await page.waitForLoadState('networkidle');

    await page.screenshot({ path: `${screenshotsDir}/02-register-page.png`, fullPage: true });

    // Step 3: Fill registration form (username, email, password, role)
    await page.fill('input[type="text"]', TEST_USERNAME); // username
    await page.fill('input[type="email"]', TEST_EMAIL);
    await page.fill('input[type="password"]', TEST_PASSWORD);
    // Role defaults to analyst, no need to change

    await page.screenshot({ path: `${screenshotsDir}/03-register-form-filled.png`, fullPage: true });

    // Submit registration
    await page.click('button:has-text("Create account")');
    await page.waitForLoadState('networkidle');

    await page.screenshot({ path: `${screenshotsDir}/04-after-register.png`, fullPage: true });

    // Step 4: Navigate to email analyzer via navbar
    const emailAnalyzerLink = page.locator('a:has-text("Email Analyzer")').first();
    await expect(emailAnalyzerLink).toBeVisible();
    await emailAnalyzerLink.click();
    await page.waitForLoadState('networkidle');

    await page.screenshot({ path: `${screenshotsDir}/05-email-analyzer-page.png`, fullPage: true });

    // Step 5: Paste phishing text
    const textArea = page.locator('textarea[placeholder="Paste email content here..."]').first();
    await expect(textArea).toBeVisible();
    await textArea.fill(PHISHING_TEXT);

    await page.screenshot({ path: `${screenshotsDir}/06-phishing-text-pasted.png`, fullPage: true });

    // Step 6: Click "Analyze Email"
    const analyzeButton = page.locator('button:has-text("Analyze Email")').first();
    await expect(analyzeButton).toBeVisible();
    await analyzeButton.click();

    // Wait for analysis to complete
    await page.waitForLoadState('networkidle');
    await page.waitForTimeout(5000); // Give time for API response

    await page.screenshot({ path: `${screenshotsDir}/07-analysis-results.png`, fullPage: true });

    // Step 7: Verify results
    // Check for phishing verdict badge
    const verdict = page.locator('.badge-phishing').first();
    await expect(verdict).toBeVisible({ timeout: 10000 });

    // Check for risk score (100% or high)
    const riskScore = page.locator('text=100%').first();
    await expect(riskScore).toBeVisible({ timeout: 5000 });

    // Check for detected URLs
    const detectedUrls = page.locator('text=paypal-verify.fake-site.com').first();
    await expect(detectedUrls).toBeVisible({ timeout: 5000 });

    // Check for logos (PayPal)
    const logos = page.locator('text=PayPal').first();
    await expect(logos).toBeVisible({ timeout: 5000 });

    // Check for urgency indicators
    const urgency = page.locator('text=URGENT').first();
    await expect(urgency).toBeVisible({ timeout: 5000 });

    await page.screenshot({ path: `${screenshotsDir}/08-final-verification.png`, fullPage: true });
  });
});