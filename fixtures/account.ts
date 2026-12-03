import { expect, type APIRequest, type APIRequestContext, type APIResponse } from '@playwright/test';

export type ThrowawayAccount = {
  name: string;
  // API context already logged in as this account
  api: APIRequestContext;
  // Deletes the account and closes the API context
  remove: () => Promise<void>;
};

// Django rejects POSTs without the CSRF token from the form and a same-origin Referer
export async function getCsrfToken(api: APIRequestContext, path: string): Promise<string> {
  const html = await (await api.get(path)).text();
  const token = html.match(/name="csrfmiddlewaretoken" value="([^"]+)"/)?.[1];
  if (!token) throw new Error(`No CSRF token found on ${path}`);
  return token;
}

// The site answers HTTP 200 for everything; the real result is the responseCode in the JSON body.
// Under load it answers with an HTML error page instead, so the call is repeated until it gets JSON.
async function callAccountApi(
  send: () => Promise<APIResponse>,
  accepted: number[],
  label: string,
): Promise<void> {
  await expect(async () => {
    const body = await (await send()).text();
    expect(body, `${label}: JSON response`).toMatch(/^\s*\{/);
    expect(accepted, `${label}: responseCode`).toContain(JSON.parse(body).responseCode);
  }).toPass({ timeout: 20_000, intervals: [2_000, 5_000] });
}

// Creates a new account through the site's API and logs it in
export async function createThrowawayAccount(
  request: APIRequest,
  baseURL: string,
  name: string,
): Promise<ThrowawayAccount> {
  const credentials = {
    email: `throwaway-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.com`,
    password: 'Throwaway#123',
  };
  // Empty storageState on purpose: inside the test runner, request.newContext() inherits the
  // project's storageState, and this context must not start with someone else's session
  const api = await request.newContext({ baseURL, storageState: { cookies: [], origins: [] } });

  const form = {
    name,
    ...credentials,
    title: 'Mr',
    birth_date: '1',
    birth_month: '1',
    birth_year: '1990',
    firstname: 'Throwaway',
    lastname: 'Tester',
    address1: '123 Main Street',
    country: 'Canada',
    state: 'Ontario',
    city: 'Toronto',
    zipcode: 'M5V 2T6',
    mobile_number: '4165550123',
  };
  // 400 = e-mail already exists: a previous attempt created it but its answer was lost.
  // The login below confirms that the account really is usable.
  await callAccountApi(
    () => api.post('/api/createAccount', { form }),
    [201, 400],
    `createAccount ${credentials.email}`,
  );

  const remove = async () => {
    try {
      // 404 = account not found: a previous attempt already deleted it
      await callAccountApi(
        () => api.delete('/api/deleteAccount', { form: credentials }),
        [200, 404],
        `deleteAccount ${credentials.email}`,
      );
    } finally {
      await api.dispose();
    }
  };

  try {
    const login = await api.post('/login', {
      form: { csrfmiddlewaretoken: await getCsrfToken(api, '/login'), ...credentials },
      headers: { Referer: `${baseURL}login` },
    });
    // Check the user name, not just "Logged in as": it must be this account and no other
    expect(await login.text()).toContain(`Logged in as <b>${name}</b>`);
  } catch (error) {
    // The account already exists at this point: do not leave it behind
    await remove();
    throw error;
  }

  return { name, api, remove };
}

// Brings the account's cart to a known state (empty) and checks it really is
export async function emptyCart({ api, name }: ThrowawayAccount): Promise<void> {
  const readCart = async () => {
    const response = await api.get('/view_cart');
    expect(response.ok(), `GET /view_cart status ${response.status()}`).toBeTruthy();
    const html = await response.text();
    // A logged-out session also shows an empty cart, so confirm the user first
    expect(html, 'cart page of the logged-in account').toContain(`Logged in as <b>${name}</b>`);
    return html;
  };
  const productIds = (html: string) => [...html.matchAll(/data-product-id="(\d+)"/g)].map((m) => m[1]);

  for (const id of productIds(await readCart())) {
    await api.get(`/delete_cart/${id}`);
  }

  const html = await readCart();
  expect(productIds(html), 'products left in the cart').toEqual([]);
  // "Cart is empty!" is always in the HTML; it is only displayed when the cart has no items
  expect(html, 'empty cart message displayed').toContain('id="empty_cart" style="display: block;"');
}
