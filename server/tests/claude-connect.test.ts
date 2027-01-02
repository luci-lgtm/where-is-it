import {
  CLIENT_CAPABILITIES_META_KEY, CLIENT_INFO_META_KEY, PROTOCOL_VERSION_META_KEY,
} from '@modelcontextprotocol/server';
import { describe, expect, it } from 'vitest';
import { createSession } from '../src/auth/session.ts';
import { claude, CLAUDE_CODE, RETURN, SERVER } from './claude.ts';
import { owner } from './helpers.ts';

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const stranger = { sub: 'other', email: 'other@gmail.com', emailVerified: true };

type Home = Awaited<ReturnType<typeof claude>>;
const wait = ({ clock }: Home, ms: number) => void (clock.now = new Date(clock.now.getTime() + ms));
const works = async (home: Home, token: string) => (await home.rpc(token, 'tools/list')).statusCode === 200;
const count = (home: Home, table: string) => home.all(table).length;

describe('finding out how to connect', () => {
  it('describes the tools address and the sign-in server', async () => {
    const { app } = await claude();
    const get = async (url: string, host: string) => (await app.inject({ url, headers: { host } })).json();
    for (const [host, server] of [['server.example.ts.net', SERVER], ['localhost:3000', 'http://localhost:3000']] as const) {
      expect(await get('/.well-known/oauth-protected-resource/mcp', host)).toEqual({
        resource: `${server}/mcp`,
        authorization_servers: [server],
        bearer_methods_supported: ['header'],
      });
      expect(await get('/.well-known/oauth-authorization-server', host)).toEqual({
        issuer: server,
        authorization_endpoint: `${server}/oauth/authorize`,
        token_endpoint: `${server}/oauth/token`,
        response_types_supported: ['code'],
        grant_types_supported: ['authorization_code', 'refresh_token'],
        code_challenge_methods_supported: ['S256'],
        token_endpoint_auth_methods_supported: ['none'],
        client_id_metadata_document_supported: true,
        authorization_response_iss_parameter_supported: true,
      });
    }
  });

  it('points there from the tools address', async () => {
    const { rpc } = await claude();
    for (const token of [undefined, 'wrong']) {
      const response = await rpc(token, 'initialize');
      expect(response.statusCode).toBe(401);
      expect(response.headers['www-authenticate']).toBe(
        `Bearer resource_metadata="${SERVER}/.well-known/oauth-protected-resource/mcp"`,
      );
    }
  });
});

describe('connecting', () => {
  it('goes through Google and the consent page to working tokens', async () => {
    const home = await claude();
    const { page, answer } = await home.consent();
    expect(home.google.redirectUri).toBe(`${SERVER}/api/auth/google/callback`);
    expect(page.statusCode).toBe(200);
    expect(page.headers['content-type']).toContain('text/html');
    for (const text of ['claude.ai', owner.email, 'Anthropic', 'leaves the house', 'Settings', 'Allow', 'Cancel']) {
      expect(page.body).toContain(text);
    }

    const back = new URL((await answer('allow')).headers.location as string);
    expect(back.origin + back.pathname).toBe(RETURN);
    expect(back.searchParams.get('state')).toBe('claude-state');
    expect(back.searchParams.get('iss')).toBe(SERVER);
    expect(count(home, 'claude_connection')).toBe(0); // only once Claude exchanges the code

    const response = await home.exchange(back.searchParams.get('code')!);
    expect(response.statusCode).toBe(200);
    expect(response.headers['cache-control']).toBe('no-store');
    const tokens = response.json();
    expect(tokens).toEqual({
      access_token: expect.any(String), token_type: 'Bearer', expires_in: 3600, refresh_token: expect.any(String),
    });
    expect(home.all('claude_connection')).toMatchObject([{ person_id: 1, client: 'claude' }]);
    expect(JSON.stringify(home.all('claude_token'))).not.toContain(tokens.access_token);
    expect(JSON.stringify(home.all('claude_token'))).not.toContain(tokens.refresh_token);
    expect(await works(home, tokens.access_token)).toBe(true);
  });

  it('protects the consent page', async () => {
    const { page } = await (await claude()).consent();
    const policy = page.headers['content-security-policy'] as string;
    expect(policy).toContain("default-src 'none'");
    expect(policy).toContain("frame-ancestors 'none'");
    expect(policy).toContain("form-action 'self' https://claude.ai;");
    expect(policy).not.toMatch(/script|unsafe/);
    expect(page.headers['x-frame-options']).toBe('DENY');
    expect(page.headers['referrer-policy']).toBe('no-referrer');
    expect(page.headers['cache-control']).toBe('no-store');
    expect(page.body).not.toContain('<script');
  });

  it('ties the request to the browser with a closed cookie', async () => {
    const home = await claude();
    expect(String((await home.authorize()).headers['set-cookie'])).toMatch(/; Path=\/; Max-Age=1200; HttpOnly; SameSite=Lax; Secure$/);
    const local = await home.authorize({ resource: 'http://localhost:3000/mcp' }, { host: 'localhost:3000' });
    expect(String(local.headers['set-cookie'])).toMatch(/SameSite=Lax$/); // no HTTPS there
  });

  it('connects nothing after Cancel', async () => {
    const home = await claude();
    const back = new URL((await (await home.consent()).answer('cancel')).headers.location as string);
    expect(back.origin + back.pathname).toBe(RETURN);
    expect(Object.fromEntries(back.searchParams)).toEqual({ error: 'access_denied', state: 'claude-state', iss: SERVER });
  });

  it('returns to Claude when Google was cancelled or failed', async () => {
    const home = await claude();
    const cancelled = await home.signIn();
    const back = await cancelled.back(undefined, `state=${cancelled.state}&error=access_denied`);
    expect(new URL(back.headers.location as string).searchParams.get('error')).toBe('access_denied');

    home.google.exchange = async () => { throw new Error('broken'); };
    const failed = await (await home.signIn()).back();
    expect(new URL(failed.headers.location as string).searchParams.get('error')).toBe('server_error');
  });

  it('refuses someone who is not on the access list, showing nothing', async () => {
    const home = await claude();
    await home.run({ type: 'product.create', name: 'Milk' });
    home.google.identity = stranger;
    const page = await (await home.signIn()).back();
    expect(page.statusCode).toBe(403);
    expect(page.body).toContain('not on the access list');
    expect(page.body).not.toMatch(/Milk|owner@gmail\.com|name="key"/);
  });

  it('refuses someone removed while the consent page was open, or before the code is used', async () => {
    const home = await claude();
    const { answer } = await home.consent();
    const code = (await home.allow()).searchParams.get('code')!;
    home.db.prepare('DELETE FROM person').run();
    expect((await answer('allow')).statusCode).toBe(403);
    expect((await home.exchange(code)).json()).toEqual({ error: 'invalid_grant' });
  });

  it('never redirects to an unknown client or address', async () => {
    const { authorize } = await claude();
    for (const fields of [
      { client_id: undefined },
      { client_id: 'https://evil.example/client' },
      { client_id: 'https://claude.ai.evil.example/' },
      { client_id: 'http://claude.ai/oauth/x' },
      { redirect_uri: undefined },
      { redirect_uri: 'https://evil.example/' },
      { redirect_uri: `${RETURN}/more` },
      { redirect_uri: `${RETURN}?next=https://evil.example` },
      { redirect_uri: 'http://localhost:4000/callback' }, // only Claude Code
      { client_id: CLAUDE_CODE }, // and it cannot use the web address
      { client_id: CLAUDE_CODE, redirect_uri: 'http://localhost:4000/other' },
      { client_id: CLAUDE_CODE, redirect_uri: 'https://localhost:4000/callback' },
      { client_id: CLAUDE_CODE, redirect_uri: 'http://localhost.evil.example/callback' },
      { client_id: CLAUDE_CODE, redirect_uri: 'http://localhost:1@evil.example/callback' },
      { client_id: CLAUDE_CODE, redirect_uri: 'http://localhost:99999/callback' },
      { client_id: '"><script>alert(1)</script>' },
    ]) {
      const response = await authorize(fields);
      expect(response.statusCode, JSON.stringify(fields)).toBe(400);
      expect(response.headers.location).toBeUndefined();
      expect(response.headers['content-type']).toContain('text/html');
      expect(response.body).not.toContain('<script');
    }
  });

  it.each(['http://localhost:51234/callback', 'http://127.0.0.1:8/callback', 'http://localhost/callback'])(
    'connects Claude Code at %s',
    async (redirect_uri) => {
      const home = await claude();
      const { page, answer } = await home.consent({ client_id: CLAUDE_CODE, redirect_uri });
      expect(page.body).toContain('Claude Code');
      expect(page.headers['content-security-policy']).toContain(`form-action 'self' ${new URL(redirect_uri).origin};`);
      const back = new URL((await answer('allow')).headers.location as string);
      expect(back.href.startsWith(`${redirect_uri}?`)).toBe(true);
      const tokens = await home.exchange(back.searchParams.get('code')!, { client_id: CLAUDE_CODE, redirect_uri });
      expect(tokens.statusCode).toBe(200);
      expect(home.all('claude_connection')).toMatchObject([{ client: 'claude_code' }]);
    },
  );

  it('works on the laptop with its own address', async () => {
    const home = await claude();
    const back = await home.allow({ resource: 'http://localhost:3000/mcp' }, { host: 'localhost:3000' });
    expect(back.searchParams.get('iss')).toBe('http://localhost:3000');
    expect(home.google.redirectUri).toBe('http://localhost:3000/api/auth/google/callback');
  });

  it.each([
    ['unsupported_response_type', { response_type: 'token' }],
    ['unsupported_response_type', { response_type: undefined }],
    ['invalid_request', { code_challenge: undefined }],
    ['invalid_request', { code_challenge: 'short' }],
    ['invalid_request', { code_challenge_method: undefined }],
    ['invalid_request', { code_challenge_method: 'plain' }],
    ['invalid_target', { resource: 'https://other.example/mcp' }],
    ['invalid_target', { resource: SERVER }],
  ])('tells Claude about %s before going to Google: %o', async (error, fields) => {
    const { authorize } = await claude();
    const back = new URL((await authorize(fields)).headers.location as string);
    expect(back.origin + back.pathname).toBe(RETURN);
    expect(Object.fromEntries(back.searchParams)).toEqual({ error, state: 'claude-state', iss: SERVER });
  });

  it('accepts a request without a resource or state', async () => {
    const { allow } = await claude();
    expect((await allow({ resource: undefined, state: undefined })).searchParams.has('state')).toBe(false);
  });

  it('stays in the browser that started it', async () => {
    const home = await claude();
    const other = (await home.signIn()).cookie;
    for (const cookie of [other, '']) {
      const back = await (await home.signIn()).back(cookie);
      expect(back.statusCode).toBe(400);
      expect(back.body).not.toContain('name="key"');
      const answer = await (await home.consent()).answer('allow', cookie);
      expect(answer.statusCode).toBe(400);
      expect(answer.headers.location).toBeUndefined();
    }
  });

  it('accepts each step once, and only in time', async () => {
    const home = await claude();
    const started = await home.signIn();
    expect((await started.back()).statusCode).toBe(200);
    expect((await started.back()).headers.location).toContain('login_error=failed');

    const late = await home.signIn();
    wait(home, 11 * MINUTE);
    expect((await late.back()).headers.location).toContain('login_error=failed');

    const page = await home.consent();
    expect((await page.answer('allow')).statusCode).toBe(303);
    expect((await page.answer('allow')).statusCode).toBe(400);
    const latePage = await home.consent();
    wait(home, 11 * MINUTE);
    expect((await latePage.answer('allow')).statusCode).toBe(400);

    const code = (await home.allow()).searchParams.get('code')!;
    expect((await home.exchange(code)).statusCode).toBe(200);
    expect((await home.exchange(code)).json()).toEqual({ error: 'invalid_grant' });
    const lateCode = (await home.allow()).searchParams.get('code')!;
    wait(home, 61_000);
    expect((await home.exchange(lateCode)).json()).toEqual({ error: 'invalid_grant' });
  });

  it('refuses an unclear answer on the consent page', async () => {
    const home = await claude();
    expect((await (await home.consent()).answer('maybe')).statusCode).toBe(400);
    expect((await home.post('/oauth/consent', {})).statusCode).toBe(400);
  });

  it('keeps the app sign-in and Claude apart', async () => {
    const home = await claude();
    const { location } = await home.signInRedirect();
    const appCode = location.split('#login=')[1]!;
    expect((await home.exchange(appCode)).json()).toEqual({ error: 'invalid_grant' });
    const code = (await home.allow()).searchParams.get('code')!;
    const session = await home.app.inject({ method: 'POST', url: '/api/auth/session', payload: { code, verifier: 'v'.repeat(43) } });
    expect(session.statusCode).toBe(401);
  });
});

describe('the token address', () => {
  it.each([
    ['invalid_grant', { code_verifier: 'w'.repeat(43) }],
    ['invalid_grant', { client_id: 'https://claude.ai/oauth/another' }],
    ['invalid_grant', { client_id: CLAUDE_CODE }],
    ['invalid_grant', { redirect_uri: 'https://claude.ai/other' }],
    ['invalid_client', { client_id: 'https://evil.example/' }],
    ['invalid_request', { client_id: undefined }],
    ['invalid_request', { code_verifier: undefined }],
    ['invalid_request', { redirect_uri: undefined }],
    ['invalid_request', { grant_type: undefined }],
    ['unsupported_grant_type', { grant_type: 'password' }],
    ['invalid_target', { resource: 'https://other.example/mcp' }],
  ])('answers %s to %o', async (error, fields) => {
    const home = await claude();
    const response = await home.exchange((await home.allow()).searchParams.get('code')!, fields);
    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({ error });
    expect(count(home, 'claude_connection')).toBe(0);
  });

  it('accepts only a form, with each field once', async () => {
    const home = await claude();
    const twice = await home.post('/oauth/token', 'grant_type=refresh_token&grant_type=refresh_token');
    expect(twice.json()).toEqual({ error: 'invalid_request' });
    const json = await home.app.inject({ method: 'POST', url: '/oauth/token', payload: { grant_type: 'refresh_token' } });
    expect(json.statusCode).toBe(400);
    expect(json.json()).toEqual({ error: 'invalid_request' });
  });

  it('is the only kind of address that accepts a form', async () => {
    const home = await claude();
    expect((await home.post('/api/actions', { source: 'manual' }, home.headers)).statusCode).toBe(415);
  });
});

describe('tokens', () => {
  it('lets Claude in for an hour', async () => {
    const home = await claude();
    const { access_token } = await home.connect();
    wait(home, 59 * MINUTE);
    expect(await works(home, access_token)).toBe(true);
    wait(home, 2 * MINUTE);
    expect(await works(home, access_token)).toBe(false);
  });

  it('gives a new pair for an unused refresh token', async () => {
    const home = await claude();
    const first = await home.connect();
    wait(home, 2 * 60 * MINUTE);
    const response = await home.refresh(first.refresh_token);
    expect(response.json()).toMatchObject({ token_type: 'Bearer', expires_in: 3600 });
    const second = response.json();
    expect(second.refresh_token).not.toBe(first.refresh_token);
    expect(await works(home, second.access_token)).toBe(true);
    expect(count(home, 'claude_connection')).toBe(1);
  });

  it('accepts a used one again for a minute, in case the answer was lost', async () => {
    const home = await claude();
    const first = await home.connect();
    await home.refresh(first.refresh_token);
    wait(home, 59_000);
    const again = (await home.refresh(first.refresh_token)).json();
    expect(await works(home, again.access_token)).toBe(true);
    // The minute counts from the first use, not the last.
    wait(home, 2_000);
    expect((await home.refresh(first.refresh_token)).json()).toEqual({ error: 'invalid_grant' });
  });

  it('ends the connection when a used one comes back later', async () => {
    const home = await claude();
    const other = await home.connect();
    const first = await home.connect();
    const second = (await home.refresh(first.refresh_token)).json();
    wait(home, 61_000);
    expect((await home.refresh(first.refresh_token)).json()).toEqual({ error: 'invalid_grant' });
    expect(await works(home, second.access_token)).toBe(false);
    expect((await home.refresh(second.refresh_token)).statusCode).toBe(400);
    expect(await works(home, other.access_token)).toBe(true);
  });

  it('refuses expired and unknown refresh tokens, and another client', async () => {
    const home = await claude();
    const { access_token, refresh_token } = await home.connect();
    for (const response of [
      await home.refresh('unknown'),
      await home.refresh(access_token),
      await home.refresh(refresh_token, { client_id: CLAUDE_CODE }),
    ]) {
      expect(response.statusCode).toBe(400);
      expect(response.json()).toEqual({ error: 'invalid_grant' });
    }
    expect((await home.refresh(refresh_token, { client_id: 'https://evil.example/' })).json()).toEqual({ error: 'invalid_client' });
    expect((await home.refresh(refresh_token, { resource: 'https://other.example' })).json()).toEqual({ error: 'invalid_target' });
    wait(home, 90 * DAY);
    expect((await home.refresh(refresh_token)).json()).toEqual({ error: 'invalid_grant' });
  });

  it('lasts as long as it is used, and forgets connections that are not', async () => {
    const home = await claude();
    let { refresh_token } = await home.connect();
    await home.connect();
    wait(home, 60 * DAY);
    refresh_token = (await home.refresh(refresh_token)).json().refresh_token;
    wait(home, 60 * DAY);
    expect((await home.refresh(refresh_token)).statusCode).toBe(200);
    await home.connect();
    expect(home.all('claude_connection').map((c) => c.id)).toEqual([1, 3]);
  });

  it('ends at once when the person is removed', async () => {
    const home = await claude();
    const { access_token, refresh_token } = await home.connect();
    home.db.prepare('DELETE FROM person').run();
    expect(await works(home, access_token)).toBe(false);
    expect((await home.refresh(refresh_token)).statusCode).toBe(400);
  });

  it('opens only the tools, and the app session only the app', async () => {
    const home = await claude();
    const { access_token, refresh_token } = await home.connect();
    expect(await works(home, home.headers.authorization.slice(7))).toBe(false);
    expect(await works(home, refresh_token)).toBe(false);
    const api: [string, string][] = [
      ['GET', '/api/me'], ['GET', '/api/snapshot'], ['GET', '/api/events'], ['GET', '/api/changes'],
      ['POST', '/api/actions'], ['POST', '/api/changes/1/undo'], ['POST', '/api/logout'], ['GET', '/api/push/key'],
      ['PUT', '/api/push'], ['DELETE', '/api/push'], ['GET', '/api/assistant/models'], ['POST', '/api/assistant/wake'],
      ['POST', '/api/assistant/interpret'], ['POST', '/api/assistant/tags'], ['GET', '/api/nothing'],
    ];
    for (const [method, url] of api) {
      const response = await home.app.inject({
        method: method as 'GET', url, headers: { authorization: `Bearer ${access_token}` }, ...(method !== 'GET' && { payload: {} }),
      });
      expect(response.statusCode, url).toBe(401);
    }
    expect((await home.app.inject({ url: '/api/me', headers: home.headers })).statusCode).toBe(200);
  });
});

describe('the connections in settings', () => {
  const list = async (home: Home, headers = home.headers) => (await home.app.inject({ url: '/api/claude', headers })).json();
  const end = (home: Home, id: number | string, headers = home.headers) =>
    home.app.inject({ method: 'DELETE', url: `/api/claude/${id}`, headers });

  it('shows the address and nothing connected at first', async () => {
    const home = await claude();
    expect(await list(home)).toEqual({ address: `${SERVER}/mcp`, connections: [] });
    const local = await home.app.inject({ url: '/api/claude', headers: { ...home.headers, host: 'localhost:3000' } });
    expect(local.json().address).toBe('http://localhost:3000/mcp');
  });

  it('lists only what settings need, until it runs out', async () => {
    const home = await claude();
    await home.connect();
    const code = { client_id: CLAUDE_CODE, redirect_uri: 'http://localhost:5555/callback' };
    await home.exchange((await home.allow(code)).searchParams.get('code')!, code);
    expect((await list(home)).connections).toEqual([
      { id: 1, client: 'claude', created_at: '2027-01-01T10:00:00.000Z' },
      { id: 2, client: 'claude_code', created_at: '2027-01-01T10:00:00.000Z' },
    ]);
    wait(home, 89 * DAY);
    const headers = home.authorised();
    expect((await list(home, headers)).connections).toHaveLength(2);
    wait(home, DAY);
    expect((await list(home, headers)).connections).toEqual([]);
  });

  it('ends one at once, with both tokens, and nothing else', async () => {
    const home = await claude();
    const [first, second] = [await home.connect(), await home.connect()];
    const response = await end(home, 1);
    expect(response.statusCode).toBe(200);
    expect(await works(home, first.access_token)).toBe(false);
    expect((await home.refresh(first.refresh_token)).json()).toEqual({ error: 'invalid_grant' });
    expect(await works(home, second.access_token)).toBe(true);
    expect((await list(home)).connections).toMatchObject([{ id: 2 }]);
    expect((await end(home, 1)).statusCode).toBe(404);
    expect((await end(home, 'x')).statusCode).toBe(400);
  });

  it("neither shows nor ends someone else's", async () => {
    const home = await claude();
    const tokens = await home.connect();
    await home.run({ type: 'person.add', email: 'second@gmail.com' });
    const theirs = { authorization: `Bearer ${createSession(home.db, home.all('person')[1].id, home.clock.now)}` };
    expect((await list(home, theirs)).connections).toEqual([]);
    expect((await end(home, 1, theirs)).json().error.code).toBe('not_found');
    expect(await works(home, tokens.access_token)).toBe(true);
  });
});

describe('the tools address', () => {
  it('answers 405 to other methods, once signed in', async () => {
    const home = await claude();
    const headers = { authorization: `Bearer ${(await home.connect()).access_token}` };
    for (const method of ['GET', 'PUT', 'PATCH', 'DELETE'] as const) {
      expect((await home.app.inject({ method, url: '/mcp' })).statusCode).toBe(401);
      const response = await home.app.inject({ method, url: '/mcp', headers });
      expect(response.statusCode).toBe(405);
      expect(response.headers.allow).toBe('POST');
    }
  });

  it('speaks the 2025 version of the protocol', async () => {
    const home = await claude();
    const { access_token } = await home.connect();
    const hello = await home.rpc(access_token, 'initialize', {
      protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 'test', version: '1' },
    });
    expect(hello.statusCode).toBe(200);
    expect(home.message(hello).result).toMatchObject({ protocolVersion: '2025-11-25', capabilities: { tools: {} } });
    const { tools } = home.message(await home.rpc(access_token, 'tools/list')).result;
    expect(tools).toContainEqual(expect.objectContaining({ name: 'find_items' }));
  });
});

describe('the 2026 version of the protocol', () => {
  it('calls a tool without a handshake', async () => {
    const home = await claude();
    const { access_token } = await home.connect();
    const response = await home.app.inject({
      method: 'POST',
      url: '/mcp',
      headers: {
        authorization: `Bearer ${access_token}`, accept: 'application/json, text/event-stream',
        'mcp-protocol-version': '2026-07-28', 'mcp-method': 'tools/call', 'mcp-name': 'find_items',
      },
      payload: {
        jsonrpc: '2.0', id: 1, method: 'tools/call',
        params: {
          name: 'find_items', arguments: {},
          _meta: {
            [PROTOCOL_VERSION_META_KEY]: '2026-07-28',
            [CLIENT_INFO_META_KEY]: { name: 'test', version: '1' },
            [CLIENT_CAPABILITIES_META_KEY]: {},
          },
        },
      },
    });
    expect(response.statusCode, response.body).toBe(200);
    expect(JSON.parse(home.message(response).result.content[0].text)).toMatchObject({ total: 0, items: [] });
  });
});

describe('find_items', () => {
  it('finds an item despite a typo, with its full path, amount and date', async () => {
    const home = await claude();
    const places = await home.house();
    await home.run({ type: 'product.create', name: 'Stapler' }, { type: 'product.create', name: 'Milk', unit: 'l', is_food: true });
    const milk = home.id('product', 'Milk');
    await home.run(
      { type: 'stock.add', product_id: milk, place_id: places.cupboard, quantity: 1500, expires_on: '2027-01-10' },
      { type: 'stock.add', product_id: milk, place_id: places.cabin, quantity: 1000 },
    );
    const { access_token } = await home.connect();
    const { data, error } = await home.tool(access_token, 'find_items', { query: 'milc' });
    expect(error).toBe(false);
    expect(data).toEqual({
      today: '2027-01-01',
      total: 1,
      items: [{
        product_id: milk, name: 'Milk', unit: 'l', is_food: true, tags: [], total_quantity: 2.5, minimum: null,
        stock: [
          { entry_id: 1, place_id: places.cupboard, place: 'Floor 1 › Kitchen › Cupboard', quantity: 1.5, expires_on: '2027-01-10' },
          { entry_id: 2, place_id: places.cabin, place: 'Cabin', quantity: 1, expires_on: null },
        ],
      }],
    });
  });

  it('uses the day at home', async () => {
    const home = await claude();
    home.clock.now = new Date('2027-01-01T22:30:00Z');
    expect((await home.tool((await home.connect()).access_token, 'find_items')).data.today).toBe('2027-01-02');
  });

  it('says what is wrong with a request', async () => {
    const home = await claude();
    const { access_token } = await home.connect();
    const unknown = await home.tool(access_token, 'find_items', { place_id: 99 });
    expect(unknown.error).toBe(true);
    expect(unknown.data.error).toMatchObject({ code: 'not_found' });
    expect((await home.tool(access_token, 'find_items', { place_id: 'kitchen' })).error).toBe(true);
  });
});
