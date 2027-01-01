import { execFileSync } from 'node:child_process';
import { AxeBuilder } from '@axe-core/playwright';
import { devices, expect, test, type Page } from '@playwright/test';

test.use({ ...devices['Desktop Chrome'], baseURL: 'http://localhost:5174' });

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const field = (page: Page, name: string) => page.getByRole('complementary').getByLabel(name, { exact: true });
const furniture = (page: Page, name: string) =>
  page.getByRole('group', { name: /^Plan of/ }).getByRole('button', { name, exact: true });

/** Contrast and names for screen readers, in both themes. Soft, so that every problem is listed. */
async function readable(page: Page, name: string) {
  const problems: string[] = [];
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
    const { violations } = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze();
    for (const { id, nodes } of violations) {
      for (const node of nodes) problems.push(`${colorScheme} ${id}: ${node.target} ${node.failureSummary}`);
    }
  }
  await page.emulateMedia({ colorScheme: 'light' });
  expect.soft(problems, name).toEqual([]);
}

/** Screenshots are kept only when a folder for them is given. */
const shot = async (page: Page, name: string) => {
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${name}.png` });
};

async function type(page: Page, label: string, value: string) {
  await field(page, label).fill(value);
  await field(page, label).press('Enter');
}

/** Drags from the middle of something by the given pixels. */
async function drag(page: Page, from: { x: number; y: number; width: number; height: number }, dx: number, dy: number) {
  const [x, y] = [from.x + from.width / 2, from.y + from.height / 2];
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx, y + dy, { steps: 5 });
  await page.mouse.up();
}

test('draw furniture, change it, save and find it again', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/');
  await expect(button(page, 'Floor 1')).toHaveAttribute('aria-pressed', 'true');
  await expect(button(page, 'Save')).toBeDisabled();
  await readable(page, 'empty floor');

  // Rooms stay where they are, even when dragged.
  const kitchen = page.getByRole('group', { name: /^Plan of/ }).locator('.map-room').first();
  const outline = await kitchen.locator('polygon').getAttribute('points');
  const corner = (await kitchen.boundingBox())!;
  await drag(page, { x: corner.x + 30, y: corner.y + corner.height - 30, width: 0, height: 0 }, 40, -30);
  await expect(kitchen.locator('polygon')).toHaveAttribute('points', outline!);
  await expect(button(page, 'Save')).toBeDisabled();
  await button(page, 'Whole floor').click();

  // Two pieces, in the kitchen.
  await button(page, '+ Cabinet').click();
  await expect(field(page, 'Width (cm)')).toHaveValue('80');
  await field(page, 'Name').fill('Tall cupboard');
  await type(page, 'From left (cm)', '200');
  await type(page, 'From top (cm)', '200');
  await expect(field(page, 'Room').locator('option:checked')).toHaveText('Kitchen');
  await button(page, '+ Shelf unit').click();
  await field(page, 'Name').fill('Spices');
  await type(page, 'From left (cm)', '100');
  await type(page, 'From top (cm)', '350');

  // Move by dragging, then by a key.
  const before = Number(await field(page, 'From left (cm)').inputValue());
  await drag(page, (await furniture(page, 'Spices').boundingBox())!, 60, 0);
  await expect.poll(async () => Number(await field(page, 'From left (cm)').inputValue())).toBeGreaterThan(before + 20);
  const dragged = Number(await field(page, 'From left (cm)').inputValue());
  await furniture(page, 'Spices').focus();
  await page.keyboard.press('ArrowRight');
  await expect(field(page, 'From left (cm)')).toHaveValue(String(Math.round((dragged + 1) * 10) / 10));

  // Resize by a corner handle.
  await drag(page, (await page.locator('.handles rect').nth(2).boundingBox())!, 40, 30);
  await expect.poll(async () => Number(await field(page, 'Width (cm)').inputValue())).toBeGreaterThan(90);
  const width = await field(page, 'Width (cm)').inputValue();

  // Turn by its handle: a quarter, to the right of the middle, and back.
  const piece = (await furniture(page, 'Spices').boundingBox())!;
  const knob = (await page.locator('.handles .turn').boundingBox())!;
  const [x, y] = [piece.x + piece.width / 2, piece.y + piece.height / 2];
  await drag(page, knob, x + 100 - (knob.x + knob.width / 2), y - (knob.y + knob.height / 2));
  await expect(field(page, 'Angle (°)')).toHaveValue('90');
  await button(page, 'Undo').click();
  await expect(field(page, 'Angle (°)')).toHaveValue('0');

  // Zoom with the wheel, move around by the background, and back to the whole floor.
  const plan = page.getByRole('group', { name: /^Plan of/ });
  const whole = (await plan.getAttribute('viewBox'))!;
  await plan.hover();
  await page.mouse.wheel(0, -500);
  await expect(plan).not.toHaveAttribute('viewBox', whole);
  const zoomed = (await plan.getAttribute('viewBox'))!;
  const area = (await plan.boundingBox())!;
  await drag(page, { x: area.x + 5, y: area.y + 5, width: 0, height: 0 }, 50, 40);
  await expect(plan).not.toHaveAttribute('viewBox', zoomed);
  await button(page, 'Whole floor').click();
  await expect(plan).toHaveAttribute('viewBox', whole);
  await furniture(page, 'Spices').focus();

  await button(page, 'Add drawer').click();
  await expect(field(page, 'Name of drawer or shelf 1')).toHaveValue('Drawer 1');

  // One step back and forth each.
  await button(page, 'Undo').click();
  await expect(field(page, 'Name of drawer or shelf 1')).toBeHidden();
  await page.keyboard.press('Control+z');
  await expect(field(page, 'Width (cm)')).toHaveValue('80');
  await page.keyboard.press('Control+Shift+z');
  await button(page, 'Redo').click();
  await expect(field(page, 'Width (cm)')).toHaveValue(width);
  await expect(field(page, 'Name of drawer or shelf 1')).toHaveValue('Drawer 1');

  await readable(page, 'furniture selected');
  await shot(page, 'layout-selected');
  await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
  await shot(page, 'layout-selected-dark');
  await page.emulateMedia({ colorScheme: 'light' });

  // A name used twice stops the save.
  await field(page, 'Name').fill('tall cupboard');
  await expect(page.getByRole('alert')).toContainText('same name');
  await shot(page, 'layout-problem');
  await readable(page, 'a problem');
  await expect(button(page, 'Save')).toBeDisabled();
  await field(page, 'Name').fill('Spices');

  // Leaving with unsaved changes is questioned.
  const question = page.waitForEvent('dialog');
  const leaving = page.close({ runBeforeUnload: true });
  const dialog = await question;
  expect(dialog.type()).toBe('beforeunload');
  await dialog.dismiss();
  await leaving;

  await button(page, 'Save').click();
  await expect(page.getByRole('status')).toHaveText('Saved');
  await page.reload();
  await furniture(page, 'Spices').focus();
  await expect(field(page, 'Width (cm)')).toHaveValue(width);
  await expect(field(page, 'Name of drawer or shelf 1')).toHaveValue('Drawer 1');
  await furniture(page, 'Tall cupboard').focus();
  await expect(field(page, 'From left (cm)')).toHaveValue('200');

  // By keyboard alone: add, reach the new piece with Tab, move it and delete it.
  await button(page, '+ Box').focus();
  await page.keyboard.press('Enter');
  const box = furniture(page, 'Box');
  await expect(box).toHaveAttribute('aria-pressed', 'true');
  await button(page, 'Whole floor').focus();
  for (let i = 0; i < 10 && !(await box.evaluate((element) => element === document.activeElement)); i++) {
    await page.keyboard.press('Tab');
  }
  await expect(box).toBeFocused();
  const left = Number(await field(page, 'From left (cm)').inputValue());
  await page.keyboard.press('Shift+ArrowLeft');
  await expect(field(page, 'From left (cm)')).toHaveValue(String(Math.round((left - 10) * 10) / 10));
  await page.keyboard.press('Delete');
  await expect(box).toBeHidden();
  await furniture(page, 'Tall cupboard').focus();

  // Duplicate and remove.
  await button(page, 'Duplicate').click();
  await expect(field(page, 'Name')).toHaveValue('Tall cupboard 2');
  await button(page, 'Remove').click();
  await expect(furniture(page, 'Tall cupboard 2')).toBeHidden();

  // The other floor is separate, and the drawings are not served as files.
  await button(page, 'Floor 2').click();
  await expect(furniture(page, 'Spices')).toBeHidden();
  for (const url of ['/@fs/tmp/e2e-plans/floor-0.json', '/@fs/house-plans/floor-0.json', '/@fs/data/where-is-it.db']) {
    expect((await page.request.get(url)).status(), url).not.toBe(200);
  }
  expect(errors).toEqual([]);
});

/** The real update command, on the invented floors and database. */
const map = (...args: string[]) =>
  execFileSync('node', ['../server/src/import-plan.ts', ...args], {
    env: { ...process.env, DB_PATH: '/tmp/e2e.db', HOUSE_PLANS: '/tmp/e2e-plans', OWNER_EMAIL: 'owner@gmail.com' },
    encoding: 'utf8',
  });

test('update the map from the drawing and find the cabinet on a phone', async ({ page, browser }) => {
  test.setTimeout(90_000);
  // The app is already open on the phone, and stays open.
  const context = await browser.newContext(devices['Pixel 7']);
  const phone = await context.newPage();
  await phone.goto('http://localhost:5173/');
  await button(phone, 'Sign in with Google').click();
  await expect(phone.getByRole('link', { name: /Settings/ })).toBeVisible();

  await page.goto('/');
  await button(page, '+ Cabinet').click();
  await field(page, 'Name').fill('Linen cabinet');
  await type(page, 'From left (cm)', '300');
  await type(page, 'From top (cm)', '250');
  const drawn = (await furniture(page, 'Linen cabinet').locator('polygon').first().getAttribute('points'))!;
  await button(page, 'Save').click();
  await expect(page.getByRole('status')).toHaveText('Saved');

  const preview = map();
  expect(preview).toContain('Floor 1 › Kitchen › Linen cabinet (furniture)');
  expect(map('apply', /apply ([0-9a-f]{8})/.exec(preview)![1]!)).toContain('Updated the house map');
  expect(map()).toContain('Nothing to change');

  // Within a minute, without reloading.
  await button(phone, 'Floor 1').click({ timeout: 60_000 });
  const cabinet = phone.getByRole('group', { name: 'Map of Floor 1' }).getByRole('link', { name: 'Linen cabinet' });
  // The same corners in the same floor, so the same position and proportions.
  await expect(cabinet.locator('polygon')).toHaveAttribute('points', drawn);
  await shot(phone, 'layout-on-phone');

  // The other browser tests start from an empty house.
  const left = await phone.evaluate(async () => {
    const headers = { authorization: `Bearer ${localStorage.getItem('where-is-it.token')}` };
    const api = 'http://localhost:3000/api';
    const { changes } = await (await fetch(`${api}/changes`, { headers })).json();
    const update = changes.find((change: { action: string }) => change.action === 'plan.import');
    await fetch(`${api}/changes/${update.id}/undo`, { method: 'POST', headers });
    return (await (await fetch(`${api}/snapshot`, { headers })).json()).places;
  });
  expect(left).toEqual([]);
  await context.close();
});

test('draw a place added in the app without a duplicate, and settle a name conflict', async ({ page, browser }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const update = () => {
    const preview = map();
    const code = /apply ([0-9a-f]{8})/.exec(preview);
    if (code) expect(map('apply', code[1]!)).toContain('Updated the house map');
    return preview;
  };
  update();

  // The app, as someone at home would use it.
  const context = await browser.newContext(devices['Pixel 7']);
  const phone = await context.newPage();
  await phone.goto('http://localhost:5173/');
  await button(phone, 'Sign in with Google').click();
  await expect(phone.getByRole('link', { name: /Settings/ })).toBeVisible();
  const api = <T>(path: string, body?: unknown) =>
    phone.evaluate(
      async ([path, body]) => {
        const response = await fetch(`http://localhost:3000/api/${path}`, {
          method: body ? 'POST' : 'GET',
          headers: {
            authorization: `Bearer ${localStorage.getItem('where-is-it.token')}`,
            ...(body ? { 'content-type': 'application/json' } : {}),
          },
          body: body ? JSON.stringify(body) : undefined,
        });
        return response.json();
      },
      [path, body] as const,
    ) as Promise<T>;
  const places = async () => (await api<{ places: { id: number; name: string }[] }>('snapshot')).places;
  const act = (action: object) => api('actions', { source: 'manual', actions: [action] });
  const kitchen = (await places()).find((place) => place.name === 'Kitchen')!.id;
  await act({ type: 'place.create', kind: 'furniture', name: 'Dresser', parent_id: kitchen });
  const dresser = (await places()).find((place) => place.name === 'Dresser')!.id;

  await page.goto('/');
  await expect(button(page, 'Draw Dresser')).toBeVisible();
  await readable(page, 'not drawn yet');
  await button(page, 'Draw Dresser').click();
  await expect(field(page, 'Name')).toHaveValue('Dresser');
  await expect(field(page, 'Room').locator('option:checked')).toHaveText('Kitchen');
  await type(page, 'From left (cm)', '400');
  await type(page, 'From top (cm)', '250');
  await button(page, 'Save').click();
  await expect(page.getByRole('status')).toHaveText('Saved');
  expect(update()).not.toContain('Dresser (furniture)');
  expect((await places()).filter((place) => place.name === 'Dresser').map((place) => place.id)).toEqual([dresser]);

  // Renamed on both sides, differently.
  await page.reload();
  await furniture(page, 'Dresser').focus();
  await field(page, 'Name').fill('Sideboard');
  await button(page, 'Save').click();
  await expect(page.getByRole('status')).toHaveText('Saved');
  await act({ type: 'place.update', id: dresser, name: 'Buffet' });
  expect(() => map()).toThrow('Choose in the layout page');

  await page.reload();
  const conflicts = page.getByRole('region', { name: 'Conflicts' });
  await expect(conflicts).toContainText('Sideboard in the drawing and Buffet in the app');
  await readable(page, 'a conflict');
  await shot(page, 'layout-conflict');
  await conflicts.getByRole('button', { name: 'Keep the drawing’s' }).click();
  await expect(conflicts).toBeHidden();
  await button(page, 'Save').click();
  await expect(page.getByRole('status')).toHaveText('Saved');
  expect(update()).toContain('Buffet → Sideboard');
  expect((await places()).find((place) => place.id === dresser)!.name).toBe('Sideboard');

  // The other browser tests start from an empty house.
  const { changes } = await api<{ changes: { id: number; action: string; undone: boolean }[] }>('changes');
  for (const change of changes.filter((c) => c.action !== 'undo' && !c.undone)) await api(`changes/${change.id}/undo`, {});
  expect(await places()).toEqual([]);
  expect(errors).toEqual([]);
  await context.close();
});
