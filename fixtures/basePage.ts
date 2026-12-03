import { test as base, Page } from '@playwright/test';
import { createThrowawayAccount, emptyCart, type ThrowawayAccount } from './account';

// 1. Define the types for your custom fixtures
type TestFixtures = {
  authenticatedPage: Page;
};

type WorkerFixtures = {
  workerAccount: ThrowawayAccount;
};

// 2. Extend Playwright's base `test` object
export const test = base.extend<TestFixtures, WorkerFixtures>({
  // One account per worker: parallel workers never share a cart. Tests of the same worker run
  // one after the other and reuse it. The account is deleted when the worker shuts down.
  workerAccount: [
    async ({ playwright }, use, workerInfo) => {
      const account = await createThrowawayAccount(
        playwright.request,
        workerInfo.project.use.baseURL!,
        'Worker Tester',
      );
      await use(account);
      await account.remove();
    },
    { scope: 'worker', timeout: 90_000 },
  ],

  authenticatedPage: [
    async ({ browser, workerAccount }, use) => {
      // Every test starts from an empty cart, even if the previous one failed halfway
      await emptyCart(workerAccount);

      // Create an isolated browser context with the session of the worker's account
      const context = await browser.newContext({
        storageState: await workerAccount.api.storageState(),
      });

      const page = await context.newPage();

      // Hand the already-authenticated page over to the test
      await use(page);

      // Teardown: close the context once the test finishes
      await context.close();
    },
    // Own timeout, so a slow cleanup does not eat the test's time
    { timeout: 60_000 },
  ],
});

// Re-export Playwright's native `expect` so tests only need a single import
export { expect } from '@playwright/test';
