import { test, expect, type APIRequestContext } from '@playwright/test';

// The cart lives on the user account (not on the browser session), and a real payment empties it.
// To avoid emptying the cart of the shared test account while other specs use it in parallel,
// this spec creates its own throwaway account and deletes it at the end.
const account = {
  email: `idempotency-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.com`,
  password: 'Idempotency#123',
};

const PAYMENT_FORM = {
  name_on_card: 'Alex Tester',
  card_number: '4111111111111111',
  cvc: '123',
  expiry_month: '12',
  expiry_year: '2030',
};

// Django rejects POSTs without the CSRF token from the form and a same-origin Referer
async function getCsrfToken(api: APIRequestContext, path: string): Promise<string> {
  const html = await (await api.get(path)).text();
  const token = html.match(/name="csrfmiddlewaretoken" value="([^"]+)"/)?.[1];
  if (!token) throw new Error(`No CSRF token found on ${path}`);
  return token;
}

test.describe('Payment API - idempotency', () => {
  let api: APIRequestContext;

  test.beforeAll(async ({ playwright, baseURL }) => {
    // Empty storageState on purpose: inside the test runner, request.newContext() inherits the
    // project's storageState, which would log this context in as the shared test account
    api = await playwright.request.newContext({ baseURL, storageState: { cookies: [], origins: [] } });

    // The site answers HTTP 200 for everything; the real result is the responseCode in the JSON body
    const created = await api.post('/api/createAccount', {
      form: {
        name: 'Idempotency Tester',
        ...account,
        title: 'Mr',
        birth_date: '1',
        birth_month: '1',
        birth_year: '1990',
        firstname: 'Idempotency',
        lastname: 'Tester',
        address1: '123 Main Street',
        country: 'Canada',
        state: 'Ontario',
        city: 'Toronto',
        zipcode: 'M5V 2T6',
        mobile_number: '4165550123',
      },
    });
    expect(JSON.parse(await created.text()).responseCode, 'createAccount responseCode').toBe(201);

    const login = await api.post('/login', {
      form: { csrfmiddlewaretoken: await getCsrfToken(api, '/login'), ...account },
      headers: { Referer: `${baseURL}login` },
    });
    // Check the user name, not just "Logged in as": the payments must never hit the shared account
    expect(await login.text()).toContain('Logged in as <b>Idempotency Tester</b>');
  });

  test.afterAll(async () => {
    if (!api) return;
    await api.delete('/api/deleteAccount', { form: account });
    await api.dispose();
  });

  test('should create only one order when the same payment request is sent twice', async ({ baseURL }) => {
    // Known bug: the backend has no idempotency / duplicate-submit protection. Both requests get
    // "Order Placed!": usually the second one for an amount of 0 (the cart was already emptied),
    // and in a real race both for the full amount. If the site fixes it, Playwright reports this
    // test as "unexpectedly passed" and this line can be removed.
    test.fail(true, 'Known bug: the payment endpoint confirms every duplicate request');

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
