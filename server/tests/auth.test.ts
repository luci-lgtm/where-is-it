import { describe, expect, it } from 'vitest';
import { sha256 } from '../src/auth/session.ts';
import { config, owner, setup } from './helpers.ts';

const codeFrom = (location: string) => /#login=(.+)$/.exec(location)![1]!;
const bearer = (token: string) => ({ authorization: `Bearer ${token}` });

describe('sign-in', () => {
  it('lets the owner in and returns a session', async () => {
    const { app, signInRedirect, exchange, google } = await setup();
    const { location } = await signInRedirect();
    expect(location.startsWith(`${config.site.appUrl}#login=`)).toBe(true);
    expect(google.redirectUri).toBe(`${config.site.publicUrl}/api/auth/google/callback`);

    const session = await exchange(codeFrom(location));
    expect(session.statusCode).toBe(200);
    expect(session.json().person.email).toBe('owner@gmail.com');
    const me = await app.inject({ url: '/api/me', headers: bearer(session.json().token) });
    expect(me.statusCode).toBe(200);
  });

  it('returns to the local interface when started on localhost', async () => {
    const { signInRedirect, google } = await setup();
    const { location } = await signInRedirect('localhost:3000');
    expect(location.startsWith(`${config.devSite!.appUrl}#login=`)).toBe(true);
    expect(google.redirectUri).toBe('http://localhost:3000/api/auth/google/callback');
  });

  it('refuses an address that is not on the list', async () => {
    const { signInRedirect, google, db } = await setup();
    google.identity = { sub: 'other', email: 'other@gmail.com', emailVerified: true };
    const { location } = await signInRedirect();
    expect(location).toBe(`${config.site.appUrl}#login_error=not_allowed`);
    expect(db.prepare('SELECT count(*) AS n FROM session').get()).toEqual({ n: 0 });
  });

  it('refuses an address Google does not vouch for', async () => {
    const { signInRedirect, google } = await setup();
    google.identity = { ...owner, emailVerified: false };
    expect((await signInRedirect()).location).toContain('login_error=not_allowed');
  });

  it('keeps to the first Google account that used an address', async () => {
    const { signInRedirect, google } = await setup();
    await signInRedirect();
    google.identity = { ...owner, sub: 'someone-else' };
    expect((await signInRedirect()).location).toContain('login_error=not_allowed');
  });

  it('accepts each state and code once, and only in time', async () => {
    const { app, clock, signInRedirect, exchange } = await setup();
    const first = await signInRedirect();
    const replay = await app.inject({ url: `/api/auth/google/callback?state=${first.state}&code=abc` });
    expect(replay.headers.location).toContain('login_error=failed');

    const code = codeFrom(first.location);
    expect((await exchange(code)).statusCode).toBe(200);
    expect((await exchange(code)).statusCode).toBe(401);

    const late = codeFrom((await signInRedirect()).location);
    clock.now = new Date(clock.now.getTime() + 61_000);
    expect((await exchange(late)).statusCode).toBe(401);

    const start = await app.inject({ url: `/api/auth/google?challenge=${sha256('x')}` });
    const state = new URL(start.headers.location as string).searchParams.get('state');
    clock.now = new Date(clock.now.getTime() + 11 * 60_000);
    const expired = await app.inject({ url: `/api/auth/google/callback?state=${state}&code=abc` });
    expect(expired.headers.location).toContain('login_error=failed');
  });

  it('needs the verifier that started the sign-in', async () => {
    const { signInRedirect, exchange } = await setup();
    const code = codeFrom((await signInRedirect()).location);
    expect((await exchange(code, 'w'.repeat(43))).statusCode).toBe(401);
  });

  it('ends access at once when a person is removed', async () => {
    const { app, db, authorised } = await setup();
    const headers = authorised();
    db.prepare('DELETE FROM person').run();
    expect((await app.inject({ url: '/api/me', headers })).statusCode).toBe(401);
  });

  it('ends the session on sign out', async () => {
    const { app, authorised } = await setup();
    const headers = authorised();
    await app.inject({ method: 'POST', url: '/api/logout', headers });
    expect((await app.inject({ url: '/api/me', headers })).statusCode).toBe(401);
  });

  it('gives nothing away without a session', async () => {
    const { app } = await setup();
    for (const url of ['/api/me', '/api/snapshot', '/api/unknown']) {
      expect((await app.inject({ url })).statusCode).toBe(401);
    }
    expect((await app.inject({ url: '/api/health' })).json()).toEqual({ ok: true });
  });

  it('records adding the owner in the history', async () => {
    const { db } = await setup();
    expect(db.prepare('SELECT action FROM change').all()).toEqual([{ action: 'person.add' }]);
  });
});
