import { AxeBuilder } from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

const SMALLEST_TAP = 48; // pixels, for a thumb

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

/** Saves through the server, as the signed-in person. */
const post = (page: Page, path: string, body: object = {}) =>
  page.evaluate(
    async ([path, body]) => {
      const response = await fetch(`http://localhost:3000/api/${path}`, {
        method: 'POST',
        headers: { authorization: `Bearer ${localStorage.getItem('where-is-it.token')}`, 'content-type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (!response.ok) throw new Error(await response.text());
      return response.json();
    },
    [path, body] as const,
  );

/** What can be tapped but is too small. Rooms on the map are as large as they are drawn. */
const tooSmall = (page: Page, within: string) =>
  page.locator(within).evaluate((root, smallest) => {
    const all = root.querySelectorAll<HTMLElement>('button, input, select, textarea, summary, a:not(svg a):not(p a)');
    return [...all]
      .filter((element) => element.checkVisibility())
      .map((element) => ({ element, box: (element.closest('label.check, label.row') ?? element).getBoundingClientRect() }))
      .filter(({ box }) => box.height < smallest - 0.5 || box.width < smallest - 0.5)
      .map(({ element, box }) => `${element.outerHTML.slice(0, 80)} ${Math.round(box.width)}×${Math.round(box.height)}`);
  }, SMALLEST_TAP);

/** Contrast, names for screen readers and tap sizes, in both themes. */
async function check(page: Page, name: string, within = 'body') {
  const problems: string[] = [];
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
    const { violations } = await new AxeBuilder({ page })
      .include(within)
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze();
    for (const { id, nodes } of violations) {
      for (const node of nodes) problems.push(`${colorScheme} ${id}: ${node.target} ${node.failureSummary}`);
    }
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${name}-${colorScheme}.png` });
  }
  problems.push(...(await tooSmall(page, within)).map((found) => `too small: ${found}`));
  expect.soft(problems, name).toEqual([]);
}

test('every screen is readable, named and easy to tap, in both themes', async ({ page }) => {
  test.slow();
  await page.goto('/');
  await expect(button(page, 'Sign in with Google')).toBeVisible();
  await check(page, 'readable-sign-in');
  await button(page, 'Sign in with Google').click();
  await expect(page.getByRole('link', { name: /Settings/ })).toBeVisible();

  await post(page, 'test/import');
  const { places } = await page.evaluate(async () =>
    (await fetch('http://localhost:3000/api/snapshot', { headers: { authorization: `Bearer ${localStorage.getItem('where-is-it.token')}` } })).json(),
  );
  const cupboard = places.find((p: { name: string }) => p.name === 'Cupboard').id;
  const today = new Date().toLocaleDateString('en-CA');
  await post(page, 'actions', {
    source: 'assistant',
    actions: [
      { type: 'product.create', name: 'Butter', unit: 'g', is_food: true, tags: ['dairy'] },
      { type: 'stock.add', product_id: '$0', place_id: cupboard, quantity: 250_000, expires_on: today },
      { type: 'product.create', name: 'Candles', tags: ['light'] },
      { type: 'shopping.add', product_id: '$2', quantity: 2000 },
      { type: 'product.create', name: 'Soap' },
      { type: 'shopping.add', product_id: '$4', quantity: 1000 },
      { type: 'shopping.tick', id: '$5', quantity: 1000, place_id: cupboard },
    ],
  });
  await post(page, 'actions', { source: 'manual', actions: [{ type: 'person.add', email: 'second@gmail.com' }] });

  await page.goto('/#/');
  await expect(page.getByRole('heading', { name: 'Expires soon' })).toBeVisible();
  await check(page, 'readable-home');

  await page.goto('/#/items');
  await button(page, 'dairy').click();
  await check(page, 'readable-items');
  await button(page, 'dairy').click();
  await button(page, 'Select').click();
  await page.getByRole('checkbox', { name: /Butter/ }).check();
  await check(page, 'readable-select');
  await button(page, 'Move 1').click();
  await check(page, 'readable-move', 'dialog');
  await button(page, 'Close').click();

  await page.goto('/#/shopping');
  await expect(page.getByRole('heading', { name: 'Ticked off' })).toBeVisible();
  await check(page, 'readable-shopping');
  await button(page, 'Tick off Candles').click();
  await check(page, 'readable-tick', 'dialog');
  await button(page, 'Close').click();

  await page.goto('/#/history');
  await expect(page.getByText('Assistant', { exact: true }).first()).toBeVisible();
  await check(page, 'readable-history');

  await page.goto('/#/settings');
  await expect(page.getByLabel('AI model')).toBeVisible();
  await check(page, 'readable-settings');

  await page.getByLabel('Search items').fill('buter');
  await expect(page.getByRole('link', { name: /^Butter/ })).toBeVisible();
  await check(page, 'readable-search');
  await page.getByRole('link', { name: /^Butter/ }).click();
  await expect(page.locator('.map a.lit')).toHaveCount(1);
  await page.waitForTimeout(300); // the zoom starts
  await check(page, 'readable-place');

  await button(page, 'Edit').click();
  await check(page, 'readable-edit-place', 'dialog');
  await button(page, 'Close').click();
  await page.getByRole('button', { name: /^Butter/ }).click();
  await page.getByRole('dialog').getByText('More').click();
  await check(page, 'readable-edit-item', 'dialog');
  await button(page, 'Close').click();

  await button(page, 'Add 100 g of Butter').or(page.getByRole('button', { name: /^Add .* of Butter$/ })).first().click();
  await expect(button(page, 'Undo')).toBeVisible();
  await check(page, 'readable-undo');

  await button(page, 'AI input').click();
  await page.getByLabel('What happened?').fill('I put two jars of honey in the shed, and we need tea');
  await button(page, 'Continue').click();
  await expect(page.getByText('Is this right?')).toBeVisible();
  await check(page, 'readable-ai', 'dialog');
  await button(page, 'Close').click();

  await page.route('**/api/**', (route) => route.abort());
  await page.getByRole('button', { name: /^Add .* of Butter$/ }).first().click();
  await expect(page.getByText('Nothing new is being saved')).toBeVisible();
  await check(page, 'readable-offline');
});
