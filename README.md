# Playwright E-commerce Test Automation

[![Playwright Tests](https://github.com/Aitalucas/playwright-ecommerce/actions/workflows/playwright.yml/badge.svg)](https://github.com/Aitalucas/playwright-ecommerce/actions/workflows/playwright.yml)

End-to-end tests written with **Playwright** and **TypeScript** against [Automation Exercise](https://automationexercise.com/), a public website for automation practice. This is a personal portfolio project.

## What is covered

| File | What it does |
| --- | --- |
| `tests/e2e/catalog.spec.ts` | As a logged-in user, adds a product to the cart and checks that it appears; adds another one and removes it |
| `tests/e2e/checkout.spec.ts` | Mocks an HTTP 500 on payment and checks the order is not confirmed; double-clicks Pay during a slow response (known bug: two requests are sent) |
| `tests/api/payment-idempotency.spec.ts` | Sends the same payment request twice straight to the backend and checks that only one order is confirmed (known bug: both are) |

## Techniques used

- **One account per worker:** a worker fixture creates an account through the API, logs it in and deletes it at the end, so parallel workers never share a cart and no test repeats the UI login.
- **Known starting state:** before each test, `authenticatedPage` empties the cart, checks that it is empty and opens an isolated browser context with the worker's session.
- **Page Object Model:** `CartPage` is used by the cart and checkout tests. `LoginPage` and `SignupPage` are kept for the planned login tests; no test uses them yet.
- **Network interception:** `page.route` mocks the payment error and blocks ad requests in the checkout test.
- **API tests:** the destructive payment test creates and deletes its own throwaway account, and the payment endpoint is hit directly with `APIRequestContext`, without the UI.
- **Failure diagnostics:** traces and screenshots are kept for failed tests, and failures are retried (twice in CI, once locally).
- **Known bugs as tests:** `test.fail` documents the double-submit and idempotency bugs, so the run flags it if the site fixes them. Both bugs belong to the site under test (Automation Exercise), not to this test suite.
- **CI with sharding:** GitHub Actions splits the run into 3 parallel shards and merges the blob reports into one HTML report.

Tests run on Chromium (Desktop Chrome).

## Project structure

```text
.github/workflows/playwright.yml   CI pipeline
fixtures/
  account.ts                       Account and cart helpers (API)
  basePage.ts                      workerAccount and authenticatedPage fixtures
page-objects/
  CartPage.ts                      Cart actions
  LoginPage.ts                     Login page
  SignupPage.ts                    Signup flow
tests/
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

No credentials or configuration are needed: the tests create the accounts they use and delete them afterwards.

Run the tests:

```bash
npx playwright test          # headless
npx playwright test --ui     # UI mode
npx playwright show-report   # open the last HTML report
```

## Continuous integration

The workflow runs on pushes and pull requests to `main` or `master`.

1. Each of the 3 shards installs the dependencies, runs its part of the tests and uploads a blob report.
2. A final job merges the reports and uploads `final-playwright-report`, kept for 7 days.

No repository secrets are required.

## Next steps

- Tests for invalid login and product search
- More API tests (products, search, account details)

## Author

**Lucas Bittencourt**, QA Automation Engineer

- [LinkedIn](https://linkedin.com/in/lucas-teixeira-aita-bittencourt/)
- [aita.lucas@hotmail.com](mailto:aita.lucas@hotmail.com)