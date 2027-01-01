import type { Page } from 'playwright-core';

/** Holds the first thing kept at this address, so that a second one could overtake it; says how many were answered. */
export async function slow(page: Page, address: string, ms = 700) {
  let asked = 0;
  let answered = 0;
  await page.route(address, async (route) => {
    if (route.request().method() !== 'PUT') return route.fallback();
    if (!asked++) await new Promise((done) => setTimeout(done, ms));
    const response = await route.fetch();
    answered++;
    await route.fulfill({ response });
  });
  return () => answered;
}
