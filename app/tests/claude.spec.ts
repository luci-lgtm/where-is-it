import { createHash } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { button, check } from './checks.ts';

const SERVER = 'http://localhost:3000';
const CLIENT = 'https://claude.ai/oauth/mcp-client-metadata';
const RETURN = 'https://claude.ai/api/mcp/auth_callback';
const VERIFIER = 'browser-verifier-'.padEnd(43, 'x');

// The real claude.ai is never reached: the browser cannot find it, and the test reads where it was sent.
test.use({ launchOptions: { args: ['--host-resolver-rules=MAP claude.ai ~NOTFOUND'] } });

test('connect Claude, see it in Settings and disconnect it', async ({ page, request }) => {
  const connect = new URLSearchParams({
    response_type: 'code',
    client_id: CLIENT,
    redirect_uri: RETURN,
    code_challenge: createHash('sha256').update(VERIFIER).digest('base64url'),
    code_challenge_method: 'S256',
    state: 'from-claude',
    resource: `${SERVER}/mcp`,
  });
  await page.goto(`${SERVER}/oauth/authorize?${connect}`);
  await expect(page.getByRole('heading', { name: 'Connect Claude?' })).toBeVisible();
  await expect(page.getByText('leaves the house')).toBeVisible();
  await check(page, 'claude-consent');

  const sent = page.waitForRequest((r) => r.url().startsWith('https://claude.ai/'));
  await button(page, 'Allow').click();
  const back = new URL((await sent).url());
  expect(back.origin + back.pathname).toBe(RETURN);
  expect(back.searchParams.get('state')).toBe('from-claude');

  // Claude's side: the code for tokens, then a call.
  const answer = await request.post(`${SERVER}/oauth/token`, {
    form: {
      grant_type: 'authorization_code', code: back.searchParams.get('code')!, code_verifier: VERIFIER,
      client_id: CLIENT, redirect_uri: RETURN,
    },
  });
  const { access_token } = await answer.json();
  const call = () =>
    request.post(`${SERVER}/mcp`, {
      headers: { authorization: `Bearer ${access_token}`, accept: 'application/json, text/event-stream' },
      data: { jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} },
    });
  expect((await call()).status()).toBe(200);

  await page.goto('http://localhost:5173/');
  await button(page, 'Sign in with Google').click();
  await page.getByRole('link', { name: /Settings/ }).click();
  await expect(page.getByLabel('Address for Claude')).toHaveValue(`${SERVER}/mcp`);
  const card = page.locator('.card', { has: page.getByRole('heading', { name: 'Claude', exact: true }) });
  await expect(card.getByText('Claude (claude.ai)')).toBeVisible();
  await expect(card.getByText('leaves the house')).toBeVisible();
  await card.scrollIntoViewIfNeeded();
  await check(page, 'claude-settings');

  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await button(page, 'Copy').click();
  await expect(button(page, 'Copied')).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(`${SERVER}/mcp`);

  page.on('dialog', (dialog) => dialog.accept());
  await button(page, 'Disconnect').click();
  await expect(card.getByText('Nothing yet.')).toBeVisible();
  expect((await call()).status()).toBe(401);
  await page.reload();
  await expect(page.getByLabel('Address for Claude')).toBeVisible(); // still signed in
});
