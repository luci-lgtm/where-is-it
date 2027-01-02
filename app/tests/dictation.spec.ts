// Dictation, with a pretend recogniser that the test drives. Nothing is saved.
import { expect, test, type Page } from '@playwright/test';
import { button } from './checks.ts';
import { fakeRecogniser } from './fake-recogniser.ts';

function noRecogniser() {
  Object.assign(window, { SpeechRecognition: undefined, webkitSpeechRecognition: undefined });
}

/** What the latest recogniser hears: the whole phrase so far. */
const say = (page: Page, ...parts: string[]) =>
  page.evaluate((parts) => window.heard.at(-1)!.onresult?.({ results: parts.map((transcript) => [{ transcript }]) }), parts);
const fail = (page: Page, error: string) => page.evaluate((error) => window.heard.at(-1)!.onerror?.({ error }), error);
const finish = (page: Page) => page.evaluate(() => window.heard.at(-1)!.onend?.());
const ended = (page: Page) => page.evaluate(() => window.heard.at(-1)!.ended);

const box = (page: Page) => page.getByLabel('What happened?');
const sheet = (page: Page) => page.getByRole('dialog');

async function open(page: Page) {
  await page.goto('/');
  await button(page, 'Sign in with Google').click();
  await expect(page.getByRole('link', { name: /Settings/ })).toBeVisible();
  await button(page, 'AI input').click();
  await expect(box(page)).toBeVisible();
}

async function dictate(page: Page) {
  await button(page, 'Dictate').click();
  await expect(button(page, 'Stop')).toBeVisible();
}

test.describe('with a recogniser', () => {
  test.beforeEach(({ page }) => page.addInitScript(fakeRecogniser));

  test('words appear in the box and go no further until Continue', async ({ page }) => {
    let sent = 0;
    page.on('request', (request) => (sent += request.url().endsWith('/api/assistant/interpret') ? 1 : 0));
    await open(page);
    await expect(button(page, 'Dictate')).toBeFocused();
    await expect(box(page)).not.toBeFocused();
    await expect(sheet(page)).toContainText('maker may receive the audio');

    await dictate(page);
    await expect(sheet(page).getByText('Listening…')).toBeVisible();
    expect(await page.evaluate(() => [window.heard[0]!.continuous, window.heard[0]!.interimResults])).toEqual([false, true]);
    await say(page, 'I put two');
    await expect(box(page)).toHaveValue('I put two');
    await say(page, 'I put two jars', ' of honey in the shed');
    await expect(box(page)).toHaveValue('I put two jars of honey in the shed');
    await finish(page);
    await expect(button(page, 'Dictate')).toBeVisible();
    await expect(sheet(page).getByText('Listening…')).toBeHidden();

    await dictate(page);
    await say(page, 'and we need tea');
    await finish(page);
    await expect(box(page)).toHaveValue('I put two jars of honey in the shed and we need tea');
    expect(sent).toBe(0);

    await button(page, 'Continue').click();
    await expect(page.getByText('Is this right?')).toBeVisible();
    expect(sent).toBe(1);

    // New words are a new text, so the old answer goes.
    await dictate(page);
    await say(page, 'and milk');
    await expect(page.getByText('Is this right?')).toBeHidden();
  });

  test('every problem is explained and the text is kept', async ({ page }) => {
    await open(page);
    await box(page).fill('Milk');
    const problems = {
      'not-allowed': 'Allow the microphone for this site in your browser settings, or type instead.',
      'service-not-allowed': 'Allow the microphone for this site in your browser settings, or type instead.',
      'audio-capture': 'No microphone was found.',
      'no-speech': 'I heard nothing. Tap the microphone and try again.',
      network: 'Dictation needs a connection. You can still type.',
      'language-not-supported': 'This browser cannot dictate in that language.',
      'something-new': 'Dictation stopped. Tap the microphone to try again.',
    };
    for (const [error, message] of Object.entries(problems)) {
      await dictate(page);
      await expect(sheet(page).getByRole('alert')).toBeHidden();
      await fail(page, error);
      await expect(sheet(page).getByRole('alert')).toHaveText(message);
      await expect(button(page, 'Dictate')).toBeVisible();
      await expect(box(page)).toHaveValue('Milk');
    }
    // Ending without a word and without an error.
    await dictate(page);
    await finish(page);
    await expect(sheet(page).getByRole('alert')).toHaveText(problems['no-speech']);
    await expect(box(page)).toHaveValue('Milk');
  });

  test('the text is cut at the limit of the box', async ({ page }) => {
    await open(page);
    await box(page).fill('a'.repeat(995));
    await dictate(page);
    await say(page, 'bread and butter');
    await expect(box(page)).toHaveValue(`${'a'.repeat(995)} brea`);
    await expect(sheet(page).getByRole('alert')).toHaveText('The text is full, so the rest was left out.');
    await expect(button(page, 'Dictate')).toBeVisible();
    expect(await ended(page)).toBe('abort');
  });

  test('the microphone turns off however listening ends', async ({ page }) => {
    await open(page);

    // A pause ends it by itself.
    await dictate(page);
    await say(page, 'Bread');
    await finish(page);
    await expect(button(page, 'Dictate')).toBeVisible();
    await expect(sheet(page).getByRole('alert')).toBeHidden();

    // "Stop" keeps the words that are still on their way.
    await box(page).fill('');
    await dictate(page);
    await button(page, 'Stop').click();
    expect(await ended(page)).toBe('stop');
    await say(page, 'Bread');
    await finish(page);
    await expect(box(page)).toHaveValue('Bread');
    await expect(sheet(page).getByRole('alert')).toBeHidden();

    // Typing
    await dictate(page);
    await box(page).fill('Eggs');
    expect(await ended(page)).toBe('abort');
    await say(page, 'late words');
    await expect(box(page)).toHaveValue('Eggs');
    await expect(button(page, 'Dictate')).toBeVisible();

    // The page being hidden
    await dictate(page);
    await page.evaluate(() => {
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(await ended(page)).toBe('abort');
    await expect(button(page, 'Dictate')).toBeVisible();
    await expect(box(page)).toHaveValue('Eggs');

    // Continue
    await dictate(page);
    await button(page, 'Continue').click();
    expect(await ended(page)).toBe('abort');
    await say(page, 'late words');
    await expect(page.getByText('Is this right?')).toBeVisible();
    await expect(box(page)).toHaveValue('Eggs');

    // Closing the sheet
    await dictate(page);
    await sheet(page).getByRole('button', { name: 'Close' }).click();
    await expect(sheet(page)).toBeHidden();
    expect(await ended(page)).toBe('abort');
  });

  test('the chosen language is used and remembered', async ({ page }) => {
    await open(page);
    const romanian = button(page, 'Română');
    const english = button(page, 'English');
    const language = () => page.evaluate(() => window.heard.at(-1)!.lang);
    await expect(english).toHaveAttribute('aria-pressed', 'true');
    await dictate(page);
    expect(await language()).toBe('en-US');
    await expect(romanian).toBeDisabled();
    await expect(english).toBeDisabled();
    await finish(page);

    await romanian.click();
    await expect(romanian).toHaveAttribute('aria-pressed', 'true');
    await dictate(page);
    expect(await language()).toBe('ro-RO');

    await page.reload();
    await button(page, 'AI input').click();
    await expect(romanian).toHaveAttribute('aria-pressed', 'true');

    await page.evaluate(() => localStorage.setItem('where-is-it.dictation', 'fr-FR'));
    await page.reload();
    await button(page, 'AI input').click();
    await expect(english).toHaveAttribute('aria-pressed', 'true');
  });

  test('a browser that refuses storage still dictates', async ({ page }) => {
    await page.addInitScript(() => {
      const { getItem, setItem } = Storage.prototype;
      const refuse = () => {
        throw new DOMException('refused', 'SecurityError');
      };
      Storage.prototype.getItem = function (key) {
        return key === 'where-is-it.dictation' ? refuse() : getItem.call(this, key);
      };
      Storage.prototype.setItem = function (key, value) {
        return key === 'where-is-it.dictation' ? refuse() : setItem.call(this, key, value);
      };
    });
    await open(page);
    await button(page, 'Română').click();
    await dictate(page);
    expect(await page.evaluate(() => window.heard.at(-1)!.lang)).toBe('ro-RO');
  });

  test('starts in Romanian in a Romanian browser', async ({ page }) => {
    await page.addInitScript(() => Object.defineProperty(navigator, 'language', { get: () => 'ro-RO' }));
    await open(page);
    await expect(button(page, 'Română')).toHaveAttribute('aria-pressed', 'true');
  });
});

test('without a recogniser there is no microphone and the box has focus', async ({ page }) => {
  await page.addInitScript(noRecogniser);
  await open(page);
  await expect(box(page)).toBeFocused();
  await expect(button(page, 'Dictate')).toHaveCount(0);
  await expect(button(page, 'Română')).toHaveCount(0);
  await expect(sheet(page)).toContainText('use the microphone on your keyboard');
});
