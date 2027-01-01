import { devices, expect, test, type Page } from '@playwright/test';

const sheet = (page: Page) => page.getByRole('dialog');
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
async function signIn(page: Page) {
  await page.goto('http://localhost:5173/');
  await button(page, 'Sign in with Google').click();
  await expect(page.getByRole('link', { name: /Settings/ })).toBeVisible();
}

/** Screenshots are kept only when a folder for them is given. */
const shot = async (page: Page, name: string) => {
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${name}.png` });
};

async function addPlace(page: Page, opener: string, name: string, kind?: string) {
  await button(page, opener).click();
  await sheet(page).getByLabel('Name').fill(name);
  if (kind) await sheet(page).getByLabel('Kind').selectOption(kind);
  await sheet(page).getByRole('button', { name: 'Save' }).click();
  await expect(sheet(page)).toBeHidden();
}

test('add places and an item, find it despite a typo, move it and undo', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));

  await signIn(page);

  await addPlace(page, 'Add a floor or cabin', 'Floor 1');
  await page.getByRole('link', { name: /Floor 1.*inside/ }).click();
  await addPlace(page, 'Add place inside', 'Kitchen');
  await page.getByRole('link', { name: /Kitchen/ }).click();
  await addPlace(page, 'Add place inside', 'Cupboard');
  await addPlace(page, 'Add place inside', 'Pantry');
  await page.getByRole('link', { name: /Cupboard/ }).click();

  await button(page, 'Add item here').click();
  await sheet(page).getByLabel('Name').fill('Stapler');
  await shot(page, 'add');
  await sheet(page).getByRole('button', { name: 'Save' }).click();
  await expect(sheet(page)).toBeHidden();

  // A near-duplicate is questioned before it is created.
  await button(page, 'Add').click();
  await sheet(page).getByLabel('Name').fill('Staplr');
  await sheet(page).getByLabel('Place').selectOption({ label: 'Floor 1 › Kitchen › Pantry' });
  await sheet(page).getByRole('button', { name: 'Save' }).click();
  await expect(sheet(page).getByText('Did you mean Stapler?')).toBeVisible();
  await shot(page, 'did-you-mean');
  await sheet(page).getByRole('button', { name: 'Add to Stapler' }).click();
  await expect(sheet(page)).toBeHidden();
  await button(page, 'Undo').click();
  await expect(button(page, 'Undo')).toBeHidden();

  // Found from another page, with the full path.
  await page.goto('/#/items');
  await page.getByLabel('Search items').fill('stpler');
  const result = page.getByRole('link', { name: /Stapler.*Floor 1, Kitchen, Cupboard/ });
  await expect(result).toBeVisible();
  await shot(page, 'search');
  await result.click();
  await expect(page.getByRole('heading', { name: 'Cupboard' })).toBeVisible();
  await shot(page, 'place');

  // Edit quantity and expiry date in one go.
  await page.getByRole('button', { name: /^Stapler/ }).click();
  await sheet(page).getByLabel(/Quantity/).fill('3');
  await sheet(page).getByText('More').click();
  await sheet(page).getByLabel('Expiry date').fill('2027-03-01');
  await sheet(page).getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('button', { name: /3 pcs · expires 2027-03-01/ })).toBeVisible();

  await button(page, 'Move contents').click();
  await sheet(page).getByLabel('To').selectOption({ label: 'Floor 1 › Kitchen › Pantry' });
  await sheet(page).getByRole('button', { name: 'Move', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Empty' })).toBeVisible();
  await shot(page, 'moved');
  await button(page, 'Undo').click();
  await expect(page.getByRole('button', { name: /^Stapler/ })).toBeVisible();

  await page.goto('/#/settings');
  await expect(page.getByRole('heading', { name: 'Who has access' })).toBeVisible();
  await shot(page, 'settings');

  // The laptop goes away: nothing is shown as saved.
  await page.route('**/api/**', (route) => route.abort());
  await page.getByLabel('Google address').fill('someone@gmail.com');
  await button(page, 'Give access').click();
  await expect(page.getByText('Nothing new is being saved')).toBeVisible();
  await expect(page.getByLabel('Google address')).toHaveValue('someone@gmail.com');
  await shot(page, 'offline');
  expect(errors).toEqual([]);
});

test('running low fills the shopping list, and everyone sees it', async ({ page, browser }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await signIn(page);
  await page.goto('/#/settings');
  await addPlace(page, 'Add a floor or cabin', 'Cellar');

  await page.goto('/#/items');
  await button(page, 'Add').click();
  await sheet(page).getByLabel('Name').fill('Milk');
  await sheet(page).getByLabel('Place').selectOption({ label: 'Cellar' });
  await sheet(page).getByLabel(/^Quantity/).fill('2');
  await sheet(page).getByText('More').click();
  await sheet(page).getByLabel('Unit').selectOption('l');
  await sheet(page).getByLabel(/Minimum to keep/).fill('2');
  await sheet(page).getByRole('button', { name: 'Save' }).click();
  await expect(sheet(page)).toBeHidden();

  // A second device, already looking at the shopping list.
  const other = await (await browser.newContext(devices['Pixel 7'])).newPage();
  await signIn(other);
  await other.goto('http://localhost:5173/#/shopping');
  await expect(other.getByText('Nothing to buy.')).toBeVisible();

  await button(page, 'Use 1 l of Milk').click();
  await expect(page.getByRole('button', { name: /^Milk.*1 l/ })).toBeVisible();
  await shot(page, 'items');
  await expect(other.getByRole('button', { name: /Milk.*1 l · running low/ })).toBeVisible({ timeout: 5000 });
  await shot(other, 'shopping');

  await button(other, 'Tick off Milk').click();
  await shot(other, 'tick');
  await button(other, 'Put it in stock').click();
  await expect(other.getByRole('heading', { name: 'Ticked off' })).toBeVisible();
  await shot(other, 'ticked');
  await expect(page.getByRole('button', { name: /^Milk.*2 l/ })).toBeVisible({ timeout: 5000 });
  expect(errors).toEqual([]);
  await other.context().close();
});

test('food about to expire is on the home screen, and notifications can be turned on', async ({ page, request }) => {
  await signIn(page);
  await page.goto('/#/settings');
  await expect(button(page, 'Turn on on this device')).toBeEnabled();
  await shot(page, 'notifications');
  await addPlace(page, 'Add a floor or cabin', 'Larder');

  await page.goto('/#/items');
  await button(page, 'Add').click();
  await sheet(page).getByLabel('Name').fill('Yogurt');
  await sheet(page).getByLabel('Place').selectOption({ label: 'Larder' });
  await sheet(page).getByText('More').click();
  await sheet(page).getByText('Food').click();
  await sheet(page).getByLabel('Expiry date').fill(new Date().toLocaleDateString('en-CA'));
  await sheet(page).getByRole('button', { name: 'Save' }).click();
  await expect(sheet(page)).toBeHidden();

  await page.goto('/#/');
  await expect(page.getByRole('heading', { name: 'Expires soon' })).toBeVisible();
  await expect(page.getByRole('link', { name: /^Yogurt/ })).toBeVisible();
  await shot(page, 'home');

  for (const file of ['manifest.webmanifest', 'sw.js', 'icons/icon-192.png']) {
    expect((await request.get(`http://localhost:5173/${file}`)).ok()).toBeTruthy();
  }
});

test('the history says who changed what, can be filtered, and can undo', async ({ page }) => {
  await signIn(page);
  await page.goto('/#/history');
  await page.getByRole('combobox', { name: 'Item' }).selectOption({ label: 'Milk' });
  await expect(page.getByRole('listitem').filter({ hasText: 'Stapler' })).toHaveCount(0);
  await expect(page.getByRole('listitem').first()).toContainText('owner@gmail.com');
  await shot(page, 'history');

  const bought = page.getByRole('button', { name: /^Undo: Bought/ });
  page.once('dialog', (dialog) => dialog.accept());
  await bought.click();
  await expect(bought).toHaveCount(0);
  await expect(page.getByText(/^Undid: Bought/)).toBeVisible();
  await shot(page, 'history-undone');
});

test('the map lights up where an item is', async ({ page }) => {
  await signIn(page);
  await page.evaluate(() =>
    fetch('http://localhost:3000/api/test/import', {
      method: 'POST',
      headers: { authorization: `Bearer ${localStorage.getItem('where-is-it.token')}` },
    }),
  );
  await page.goto('/#/settings');
  await addPlace(page, 'Add a floor or cabin', 'Garden cabin', 'cabin');
  await page.goto('/#/');
  await button(page, 'Floor 1').click();
  const map = page.getByRole('group', { name: 'Map of Floor 1' });
  await expect(map.getByRole('link', { name: 'Bathroom' })).toBeVisible();
  await expect(page.getByRole('group', { name: 'Map of Garden cabin' })).toBeVisible();
  await shot(page, 'map-home');
  await map.getByRole('link', { name: 'Bathroom' }).click();
  await expect(page.getByRole('heading', { name: 'Bathroom' })).toBeVisible();

  const lit = page.locator('.map a.lit');
  await page.getByLabel('Search items').fill('stapler');
  await page.getByRole('link', { name: /Stapler.*Floor 1, Kitchen, Cupboard/ }).click();
  await expect(lit).toHaveAttribute('aria-label', 'Cupboard');
  await page.waitForTimeout(1000); // the zoom
  await shot(page, 'map-cupboard');

  // Tapping it again shows the whole floor, and once more goes back in.
  const view = page.locator('.map-view');
  await expect(view).toHaveAttribute('style', /scale\(2/);
  await lit.click();
  await expect(view).toHaveAttribute('style', /scale\(1\)/);
  await expect(page.getByRole('heading', { name: 'Cupboard' })).toBeVisible();
  await page.waitForTimeout(800);
  await shot(page, 'map-zoomed-out');
  await lit.click();
  await expect(view).toHaveAttribute('style', /scale\(2/);

  // A drawer is not drawn, so what it is in lights up.
  await page.getByRole('link', { name: 'Drawer 1' }).click();
  await expect(page.getByRole('heading', { name: 'Drawer 1' })).toBeVisible();
  await expect(lit).toHaveAttribute('aria-label', 'Cupboard');
});

test('AI input shows what it understood and saves only after confirmation', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await signIn(page);
  await page.goto('/#/settings');
  await expect(page.getByText('Ready. The model runs on the laptop.')).toBeVisible();
  await expect(page.getByLabel('AI model')).toHaveValue('qwen3:8b');
  await addPlace(page, 'Add a floor or cabin', 'Shed');

  await page.goto('/#/items');
  const write = async () => {
    await button(page, 'AI input').click();
    await sheet(page).getByLabel('What happened?').fill('I put two jars of honey in the shed, and we need tea');
    await sheet(page).getByRole('button', { name: 'Continue' }).click();
    await expect(sheet(page).getByText('Is this right?')).toBeVisible();
  };
  await write();
  await shot(page, 'ai-input');
  await sheet(page).getByRole('button', { name: 'Cancel' }).click();
  await expect(sheet(page)).toBeHidden();
  await expect(page.getByRole('button', { name: /^Honey/ })).toBeHidden();

  await write();
  const honey = sheet(page).getByRole('group', { name: 'Put in stock' });
  await expect(honey.getByLabel('New item')).toHaveValue('Honey');
  await expect(honey.getByLabel('Expiry date')).toHaveValue(/-10$/);
  await honey.getByLabel('Quantity').fill('3');
  await sheet(page).getByRole('button', { name: 'Save' }).click();
  await expect(sheet(page)).toBeHidden();
  await expect(page.getByRole('button', { name: /^Honey.*3 packs/ })).toBeVisible();
  await page.goto('/#/shopping');
  await expect(button(page, 'Tick off Tea')).toBeVisible();

  // An exact count, and deleting.
  await button(page, 'AI input').click();
  await sheet(page).getByLabel('What happened?').fill('Honey: one pack left. Delete tea');
  await sheet(page).getByRole('button', { name: 'Continue' }).click();
  await expect(sheet(page).getByRole('group', { name: 'Set the quantity' }).getByLabel('Quantity')).toHaveValue('1');
  await expect(sheet(page).getByRole('group', { name: 'Delete the item' })).toContainText('Tea');
  await shot(page, 'ai-delete');
  await sheet(page).getByRole('button', { name: 'Save and delete' }).click();
  await expect(sheet(page)).toBeHidden();
  await expect(button(page, 'Tick off Tea')).toBeHidden();
  await page.goto('/#/items');
  await expect(page.getByRole('button', { name: /^Honey.*1 pack/ })).toBeVisible();
  await page.goto('/#/shopping');

  // Suggested tags are saved only when tapped.
  await button(page, 'Add').click();
  await sheet(page).getByLabel('Name').fill('Olive oil');
  await sheet(page).getByText('More').click();
  await button(page, 'Suggest tags').click();
  await button(page, '+ cooking').click();
  await expect(sheet(page).getByLabel(/^Tags/)).toHaveValue('cooking');
  await shot(page, 'suggested-tags');
  expect(errors).toEqual([]);
});
