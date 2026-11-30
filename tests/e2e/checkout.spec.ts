// Imports the custom fixture that already opens the browser logged in
import type { Page } from '@playwright/test';
import { test, expect } from '../../fixtures/basePage';
import { CartPage } from '../../page-objects/CartPage';

// Blocks ads, builds the cart and fills in the payment form (stops before clicking Pay)
async function goToFilledPaymentForm(page: Page): Promise<void> {
  // Block the site's ads (Google Ads / vignette), which cover the screen and stall page loading
  await page.route(
    /googlesyndication|doubleclick|googleadservices|adservice|pagead|google_vignette/,
    (route) => route.abort(),
  );

  // 'domcontentloaded' avoids waiting for the ads to finish loading
  await page.goto('/product_details/1', { waitUntil: 'domcontentloaded' });
  await expect(page.getByRole('heading', { name: 'Blue Top' })).toBeVisible();

  await page.getByRole('button', { name: /add to cart/i }).click();
  await page.getByRole('link', { name: 'View Cart' }).click();
  await expect(page).toHaveURL(/\/view_cart/);

  await new CartPage(page).proceedToCheckout();
  await expect(page).toHaveURL(/\/checkout/);

  await page.locator('textarea[name="message"]').fill('Resiliency test order');
  await page.getByRole('link', { name: 'Place Order' }).click();
  await expect(page).toHaveURL(/\/payment$/);

  // Fake test card data
  await page.locator('[data-qa="name-on-card"]').fill('Alex Tester');
  await page.locator('[data-qa="card-number"]').fill('4111111111111111');
  await page.locator('[data-qa="cvc"]').fill('123');
  await page.locator('[data-qa="expiry-month"]').fill('12');
  await page.locator('[data-qa="expiry-year"]').fill('2030');
}

test.describe('E-Commerce Checkout - Resiliency & Error Handling', () => {
  test('should not confirm the order when the payment request fails (HTTP 500)', async ({ authenticatedPage: page }) => {
    // Intercept ONLY the POST; the GET (the form page itself) goes through normally
    await page.route('**/payment', async (route) => {
      if (route.request().method() !== 'POST') return route.fallback();

      await route.fulfill({
        status: 500,
        contentType: 'application/json',
        body: JSON.stringify({ error: 'Internal Server Error' }),
      });
    });

    await goToFilledPaymentForm(page);

    // Start listening BEFORE the click, so the assertions only run after the 500 arrives
    const failedResponse = page.waitForResponse(
      (res) => res.request().method() === 'POST' && res.url().endsWith('/payment'),
    );
    await page.locator('[data-qa="pay-button"]').click();
    expect((await failedResponse).status()).toBe(500);

    await expect(page).not.toHaveURL(/\/payment_done/);
    await expect(page.getByText('Order Placed!')).toHaveCount(0);
  });

  test('should send only one payment when Pay is clicked twice during a slow response', async ({ authenticatedPage: page }) => {
    // Known bug: the payment form has no double-submit protection, so a second click
    // sends a second POST /payment. If the site fixes it, Playwright reports this test
    // as "unexpectedly passed" and this line can be removed.
    test.fail(true, 'Known bug: double click on Pay sends two payment requests');

    let paymentRequests = 0;

    await page.route('**/payment', async (route) => {
      if (route.request().method() !== 'POST') return route.fallback();

      paymentRequests++;
      // Simulate a slow payment gateway
      await new Promise((resolve) => setTimeout(resolve, 3_000));

      // Fake answer: the real server never receives the payment.
      // The browser may have cancelled the first request, so ignore that error.
      await route
        .fulfill({ status: 200, contentType: 'text/html', body: '<h1>Mocked payment response</h1>' })
        .catch(() => {});
    });

    await goToFilledPaymentForm(page);

    // Impatient user: clicks Pay, then clicks again 300 ms later while the payment is still pending.
    // The clicks are fired from inside the page on purpose: once the form is submitted, every
    // Playwright action (click, boundingBox, evaluate) waits for the pending navigation,
    // so a second click from the test would only land after the slow response.
    await page.evaluate(() => {
      const payButton = document.querySelector<HTMLButtonElement>('[data-qa="pay-button"]')!;
      payButton.click();
      setTimeout(() => payButton.click(), 300);
    });

    await expect(page.getByRole('heading', { name: 'Mocked payment response' })).toBeVisible({ timeout: 10_000 });
    expect(paymentRequests, 'number of POST /payment requests sent').toBe(1);
  });
});