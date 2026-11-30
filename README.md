# Playwright E-commerce Test Automation

[![Playwright Tests](https://github.com/Aitalucas/playwright-ecommerce/actions/workflows/playwright.yml/badge.svg)](https://github.com/Aitalucas/playwright-ecommerce/actions/workflows/playwright.yml)

End-to-end tests written with **Playwright** and **TypeScript** against [Automation Exercise](https://automationexercise.com/), a public website for automation practice. This is a personal portfolio project.

## What is covered

| File | What it does |
| --- | --- |
| `tests/auth/global.setup.ts` | Logs in (or signs up if the login is rejected) and saves the session to `.auth/user.json` |
| `tests/e2e/catalog.spec.ts` | As a logged-in user, adds a product to the cart and checks that it appears; adds another one and removes it |
| `tests/e2e/checkout.spec.ts` | Mocks an HTTP 500 on payment and checks the order is not confirmed; double-clicks Pay during a slow response (known bug: two requests are sent) |
| `tests/api/payment-idempotency.spec.ts` | Sends the same payment request twice straight to the backend and checks that only one order is confirmed (known bug: both are) |

## Techniques used

- **Reusable authenticated session:** a setup project saves the `storageState`, so the tests do not repeat the UI login.
- **Custom fixture:** `authenticatedPage` opens an isolated browser context with the saved session and closes it after the test.
- **Page Object Model:** `LoginPage` and `SignupPage` are used by the authentication setup; `CartPage` by the cart and checkout tests.
- **Network interception:** `page.route` mocks the payment error and blocks ad requests in the checkout test.
- **API tests:** a throwaway account is created and deleted through the site's API, and the payment endpoint is hit directly with `APIRequestContext`, without the UI.
- **Failure diagnostics:** traces and screenshots are kept for failed tests, and failures are retried (twice in CI, once locally).
- **Known bugs as tests:** `test.fail` documents the double-submit and idempotency bugs, so the run flags it if the site fixes them. Both bugs belong to the site under test (Automation Exercise), not to this test suite.
- **CI with sharding:** GitHub Actions splits the run into 3 parallel shards and merges the blob reports into one HTML report.

Tests run on Chromium (Desktop Chrome).

## Project structure

```text
.github/workflows/playwright.yml   CI pipeline
fixtures/basePage.ts               authenticatedPage fixture
page-objects/
  CartPage.ts                      Cart actions
  LoginPage.ts                     Login page
  SignupPage.ts                    Signup flow
tests/
  auth/global.setup.ts             Authentication setup
  e2e/catalog.spec.ts              Add to and remove from cart
  e2e/checkout.spec.ts             Payment error handling
  api/payment-idempotency.spec.ts  Duplicate payment requests
playwright.config.ts               Projects, base URL and reporters
```

## Running locally

Requirements: [Node.js](https://nodejs.org) 22 or later.

```bash
git clone https://github.com/Aitalucas/playwright-ecommerce.git
cd playwright-ecommerce
npm ci
npx playwright install --with-deps chromium
```

Create the file `.auth/user.env` with a test account. If the account does not exist, the setup creates it.

```env
USER_EMAIL=your-test-email@example.com
USER_PASSWORD=your-test-password
```

The `.auth/` folder is ignored by Git. Use test-only credentials.

Run the tests:

```bash
npx playwright test          # headless
npx playwright test --ui     # UI mode
npx playwright show-report   # open the last HTML report
```

## Continuous integration

The workflow runs on pushes and pull requests to `main` or `master`.

1. Add the repository secrets `USER_EMAIL` and `USER_PASSWORD`.
2. Each of the 3 shards installs the dependencies, runs its part of the tests and uploads a blob report.
3. A final job merges the reports and uploads `final-playwright-report`, kept for 7 days.

## Next steps

- Tests for invalid login and product search
- More API tests (products, search, account details)

## Author

**Lucas Bittencourt**, QA Automation Engineer

- [LinkedIn](https://linkedin.com/in/lucas-teixeira-aita-bittencourt/)
- [aita.lucas@hotmail.com](mailto:aita.lucas@hotmail.com)