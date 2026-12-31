import { expect, test } from '@playwright/test';

/** Screenshots of the first screen for visual review, plus a log of anything that keeps moving. */
for (const [name, viewport, scheme] of [
  ['desktop-light', { width: 1280, height: 800 }, 'light'],
  ['desktop-dark', { width: 1280, height: 800 }, 'dark'],
  ['phone-light', { width: 390, height: 844 }, 'light'],
] as const) {
  test(`screens: ${name}`, async ({ page }, info) => {
    await page.setViewportSize(viewport);
    await page.emulateMedia({ colorScheme: scheme });
    await page.goto('/');
    await page.waitForTimeout(3000);
    await page.screenshot({ path: info.outputPath(`${name}.png`) });
    const sample = () =>
      page.evaluate(() =>
        [...document.querySelectorAll('button, [role="dialog"]')].map((el) => {
          const r = el.getBoundingClientRect();
          const label = el.getAttribute('aria-label') ?? el.textContent?.slice(0, 30) ?? '';
          return `${label} @ ${r.x.toFixed(1)},${r.y.toFixed(1)} ${r.width.toFixed(1)}x${r.height.toFixed(1)}`;
        }),
      );
    const first = await sample();
    await page.waitForTimeout(137);
    const second = await sample();
    const moving = second.filter((line) => !first.includes(line));
    console.log(`MOVING ${name}: ${moving.length} ${moving.slice(0, 5).join(' | ')}`);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(800);
    await page.screenshot({ path: info.outputPath(`${name}-after-escape.png`) });
    // The content column must be visible whether the drawer is open or closed.
    const main = await page.locator('main#main').boundingBox();
    expect(main?.width ?? 0).toBeGreaterThan(viewport.width / 2);
  });
}
