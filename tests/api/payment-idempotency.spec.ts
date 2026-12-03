import { test, expect } from '@playwright/test';
import { createThrowawayAccount, getCsrfToken, type ThrowawayAccount } from '../../fixtures/account';

// A real payment empties the cart. This spec is destructive, so it does not use the worker's
// account: it creates its own throwaway account and deletes it at the end.
const PAYMENT_FORM = {
  name_on_card: 'Alex Tester',
  card_number: '4111111111111111',
  cvc: '123',
  expiry_month: '12',
  expiry_year: '2030',
};

test.describe('Payment API - idempotency', () => {
  let account: ThrowawayAccount | undefined;

  test.beforeAll(async ({ playwright, baseURL }) => {
    account = await createThrowawayAccount(playwright.request, baseURL!, 'Idempotency Tester');
  });

  test.afterAll(async () => {
    await account?.remove();
  });

  test('should create only one order when the same payment request is sent twice', async ({ baseURL }) => {
    // Known bug: the backend has no idempotency / duplicate-submit protection. Both requests get
    // "Order Placed!": usually the second one for an amount of 0 (the cart was already emptied),
    // and in a real race both for the full amount. If the site fixes it, Playwright reports this
    // test as "unexpectedly passed" and this line can be removed.
    test.fail(true, 'Known bug: the payment endpoint confirms every duplicate request');

    const api = account!.api;
    const addToCart = await api.get('/add_to_cart/1');
    expect(addToCart.ok()).toBeTruthy();

    // One form submission, sent twice at the same moment: a network retry or a second tab.
    // Same CSRF token and same body, like a browser resubmitting the same form.
    const request = {
      form: { csrfmiddlewaretoken: await getCsrfToken(api, '/payment'), ...PAYMENT_FORM },
      headers: { Referer: `${baseURL}payment` },
    };
    const responses = await Promise.all([api.post('/payment', request), api.post('/payment', request)]);

    // A confirmed order ends on /payment_done/<amount> (the request follows the redirect)
    const results = await Promise.all(
      responses.map(async (res) => {
        const body = await res.text();
        return {
          status: res.status(),
          url: res.url(),
          amount: res.url().match(/\/payment_done\/(\d+)/)?.[1],
          orderPlaced: body.includes('Order Placed!'),
        };
      }),
    );

    // Record what each call returned, so the report shows how the second one behaved
    results.forEach((r, i) =>
      test.info().annotations.push({
        type: `response #${i + 1}`,
        description: `status ${r.status}, url ${r.url}, amount ${r.amount ?? 'none'}, "Order Placed!" ${r.orderPlaced}`,
      }),
    );

    const confirmed = results.filter((r) => r.amount !== undefined || r.orderPlaced);
    // The site sometimes answers 503 under load. A 5xx is an overload, not a deliberate rejection of the
    // duplicate, so it cannot prove (or disprove) idempotency. Without this skip it would make the
    // test pass for the wrong reason (and test.fail above would hide a failure as "expected")
    test.skip(results.some((r) => r.status >= 500), 'Inconclusive: the site returned 5xx for at least one request');
    expect(confirmed, 'requests that ended in a confirmed order').toHaveLength(1);

    // The duplicate must be refused explicitly: not a second confirmation, not a silent success
    const rejected = results.find((r) => !confirmed.includes(r))!;
    expect(rejected.status, 'status of the rejected duplicate (4xx)').toBeGreaterThanOrEqual(400);
    expect(rejected.status, 'status of the rejected duplicate (4xx)').toBeLessThan(500);
  });
});
