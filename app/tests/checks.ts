// What every screen is checked for, and small helpers shared by the browser tests.
import { AxeBuilder } from '@axe-core/playwright';
import { expect, type Page } from '@playwright/test';

const SMALLEST_TAP = 48; // pixels, for a thumb

export const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

/** Saves through the server, as the signed-in person. */
export const post = (page: Page, path: string, body: object = {}) =>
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
export async function check(page: Page, name: string, within = 'body') {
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
