import { afterEach, describe, expect, it, vi } from 'vitest';
import { actions } from '../src/actions/index.ts';
import { claude, VERIFIER } from './claude.ts';
import { fakeModel, setup } from './helpers.ts';
import { inventory } from './inventory.ts';

const PUBLIC = [
  'GET /api/health',
  'GET /api/auth/google',
  'GET /api/auth/google/callback',
  'POST /api/auth/session',
  'GET /.well-known/oauth-protected-resource/mcp',
  'GET /.well-known/oauth-authorization-server',
  'GET /oauth/authorize',
  'POST /oauth/consent',
  'POST /oauth/token',
];
const PRIVATE = [
  'GET /api/me',
  'POST /api/logout',
  'GET /api/snapshot',
  'GET /api/events',
  'GET /api/changes',
  'POST /api/actions',
  'POST /api/changes/:id/undo',
  'GET /api/push/key',
  'PUT /api/push',
  'DELETE /api/push',
  'GET /api/assistant/models',
  'POST /api/assistant/wake',
  'POST /api/assistant/interpret',
  'POST /api/assistant/tags',
  'GET /api/claude',
  'DELETE /api/claude/:id',
  'POST /mcp',
  'GET /mcp',
  'PUT /mcp',
  'PATCH /mcp',
  'DELETE /mcp',
];

/** Every address the server answers, read from its own route tree. */
function routesOf(tree: string) {
  const parents: string[] = [];
  return tree.split('\n').flatMap((line) => {
    const found = /^([│ ]*)[├└]── (\S*)(?: \((.+)\))?/.exec(line);
    if (!found) return [];
    const depth = found[1]!.length / 4;
    const path = (parents[depth - 1] ?? '') + found[2];
    parents[depth] = path;
    const methods = found[3]?.split(', ') ?? [];
    return methods.filter((m) => m !== 'HEAD' && m !== 'OPTIONS').map((method) => `${method} ${path}`);
  });
}

describe('access', () => {
  it('has no address this test does not know', async () => {
    const { app } = await setup();
    await app.ready();
    expect(routesOf(app.printRoutes({ commonPrefix: false })).sort()).toEqual([...PUBLIC, ...PRIVATE].sort());
  });

  it.each(PRIVATE)('%s needs a login', async (route) => {
    const home = await inventory();
    await home.run({ type: 'product.create', name: 'Milk' });
    const before = home.all('change').length;
    const [method, path] = route.split(' ') as ['GET', string];
    for (const headers of [{}, { authorization: 'Bearer wrong' }, { authorization: `Basic ${home.headers.authorization.slice(7)}` }]) {
      const response = await home.app.inject({ method, url: path.replace(':id', '1'), headers, ...(method !== 'GET' && { payload: {} }) });
      expect(response.statusCode).toBe(401);
      expect(Object.keys(response.json())).toEqual(['error']);
      expect(response.body).not.toContain('Milk');
    }
    expect(home.all('change')).toHaveLength(before);
  });

  it('closes unknown addresses too', async () => {
    const { app } = await setup();
    expect((await app.inject({ url: '/api/nothing' })).statusCode).toBe(401);
  });

  it('answers other websites without permission to read', async () => {
    const { app } = await setup();
    const response = await app.inject({ url: '/api/health', headers: { origin: 'https://evil.example' } });
    expect(response.headers['access-control-allow-origin']).toBeUndefined();
  });
});

describe('logs', () => {
  afterEach(() => void vi.restoreAllMocks());

  it('hold no tokens, sign-in codes, addresses or item names', async () => {
    let logs = '';
    for (const method of ['log', 'info', 'warn', 'error'] as const) {
      vi.spyOn(console, method).mockImplementation((...args) => void (logs += `${args.map(String).join(' ')}\n`));
    }
    const home = await inventory({
      log: { write: (line) => void (logs += line) },
      model: fakeModel(() => ({ changes: [{ what: 'put', product: 'Diary' }] })),
      registry: {
        ...actions,
        break: { ...actions['product.create'], apply: () => {
          throw Object.assign(new Error('Broken'), { config: { secret: 'client-secret', item: 'Diary' } });
        } },
      },
    });
    const { state, location } = await home.signInRedirect();
    const code = new URL(location).hash.replace('#login=', '');
    const session = (await home.exchange(code)).json();
    const headers = { authorization: `Bearer ${session.token}` };
    const call = (method: 'GET' | 'POST' | 'PUT', url: string, payload?: object) => home.app.inject({ method, url, headers, payload });

    await home.run({ type: 'product.create', name: 'Diary' });
    await call('GET', `/api/changes?product=${home.id('product', 'Diary')}&q=Diary`);
    await call('POST', '/api/assistant/interpret', { text: 'Diary in the drawer' });
    await call('PUT', '/api/push', { endpoint: 'https://fcm.googleapis.com/push-secret', keys: { p256dh: 'x', auth: 'y' } });
    expect((await call('POST', '/api/actions', { source: 'manual', actions: [{ type: 'product.create', name: 'Diary' }] })).statusCode).toBe(409);
    expect((await call('POST', '/api/actions', { source: 'manual', actions: [{ type: 'break', name: 'Diary' }] })).statusCode).toBe(500);
    home.google.exchange = async () => {
      throw Object.assign(new Error('invalid_grant'), { config: { data: 'client-secret' } });
    };
    await home.signInRedirect();
    await call('POST', '/api/logout');

    // It did log, including both failures.
    expect(logs).toContain('/api/assistant/interpret');
    expect(logs).toContain('Broken');
    expect(logs).toContain('invalid_grant');
    for (const secret of [session.token, home.headers.authorization.slice(7), code, state, 'abc', 'v'.repeat(43), 'client-secret', 'push-secret', 'owner@gmail.com', 'Diary']) {
      expect(logs).not.toContain(secret);
    }
  });

  it('hold nothing from Claude connecting, asking and changing', async () => {
    let logs = '';
    for (const method of ['debug', 'log', 'info', 'warn', 'error'] as const) {
      vi.spyOn(console, method).mockImplementation((...args) => void (logs += `${args.map(String).join(' ')}\n`));
    }
    const home = await claude({ log: { write: (line) => void (logs += line) } });
    await home.run({ type: 'product.create', name: 'Diary' });

    const { state, cookie, back } = await home.signIn();
    const key = /name="key" value="([^"]+)"/.exec((await back()).body)![1]!;
    const allowed = await home.post('/oauth/consent', { key, decision: 'allow' }, { cookie });
    const code = new URL(allowed.headers.location as string).searchParams.get('code')!;
    const first = (await home.exchange(code)).json();
    const second = (await home.refresh(first.refresh_token)).json();
    await home.exchange(code);
    await home.refresh('wrong-token');

    const token = second.access_token;
    expect((await home.tool(token, 'find_items', { query: 'Diary' })).data.total).toBe(1);
    expect((await home.tool(token, 'find_items', { query: 7, secret: 'Diary' })).error).toBe(true);
    const create = { type: 'create_product', name: 'Notebook', unit: 'piece', is_food: false, tags: ['Paper'] };
    const { prepared_id } = (await home.tool(token, 'prepare_changes', { changes: [create] })).data;
    expect((await home.tool(token, 'save_changes', { prepared_id })).data.saved).toBe(true);
    expect((await home.tool(token, 'prepare_changes', { changes: [create] })).data.error.code).toBe('name_taken');
    expect((await home.tool(token, 'prepare_changes', { changes: [{ ...create, unit: 'Notebook' }] })).error).toBe(true);
    await home.rpc(token, 'Diary');
    await home.app.inject({ method: 'POST', url: '/mcp', headers: { authorization: `Bearer ${token}` }, payload: ['Diary'] });
    home.db.exec('ALTER TABLE product RENAME TO gone');
    const broken = await home.tool(token, 'find_items', { query: 'Diary' });
    expect(broken.data.error).toEqual({ code: 'internal', message: 'Something went wrong on the laptop' });
    const brokenChange = await home.tool(token, 'prepare_changes', { changes: [create] });
    expect(brokenChange.data.error.code).toBe('internal');
    home.google.exchange = async () => {
      throw Object.assign(new Error('invalid_grant'), { config: { data: 'client-secret' } });
    };
    await (await home.signIn()).back();

    for (const expected of ['/oauth/authorize', '/oauth/consent', '/oauth/token', '/mcp', 'a tool failed', 'invalid_grant']) {
      expect(logs).toContain(expected);
    }
    for (const secret of [
      state, key, code, cookie.split('=')[1]!, first.access_token, first.refresh_token, second.access_token,
      second.refresh_token, 'wrong-token', VERIFIER, 'claude-state', 'google-code', 'client-secret', 'find_items',
      'owner@gmail.com', 'Diary', prepared_id, 'prepare_changes', 'save_changes', 'Notebook', 'Paper',
    ]) {
      expect(logs).not.toContain(secret);
    }
  });
});
