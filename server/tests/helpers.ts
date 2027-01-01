import type { Registry } from '../src/actions/run.ts';
import { buildApp, type Dependencies } from '../src/app.ts';
import type { Google, GoogleIdentity } from '../src/auth/google.ts';
import type { Ask, Model } from '../src/assistant/model.ts';
import { AppError } from '../src/errors.ts';
import { createSession, sha256 } from '../src/auth/session.ts';
import type { Config } from '../src/config.ts';
import type { Send } from '../src/notifications/push.ts';
import { openDatabase } from '../src/db.ts';

export const config: Config = {
  googleClientId: 'test-client',
  googleClientSecret: 'test-secret',
  ownerEmail: 'owner@gmail.com',
  site: { appUrl: 'https://example.github.io/where-is-it/', publicUrl: 'https://server.example.ts.net' },
  devSite: { appUrl: 'http://localhost:5173', publicUrl: 'http://localhost:3000' },
  modelUrl: 'http://model.invalid',
  dbPath: ':memory:',
  port: 3000,
};

export const owner: GoogleIdentity = { sub: 'sub-owner', email: 'owner@gmail.com', emailVerified: true };

/** A pretend language model; it is off unless it is given answers. */
export function fakeModel(answer?: (question: Ask<any>) => unknown): Model {
  const off = () => new AppError('assistant_unavailable', 'The assistant is not available right now');
  return {
    async installed() {
      if (!answer) throw off();
      return ['qwen3:4b', 'qwen3:8b'];
    },
    async wake() {
      if (!answer) throw off();
    },
    async ask(question) {
      if (!answer) throw off();
      return question.answer.parse(answer(question)) as any;
    },
  };
}

export async function setup({ registry, send, model = fakeModel(), log }: { registry?: Registry; send?: Send; model?: Model; log?: Dependencies['log'] } = {}) {
  const db = openDatabase(':memory:');
  const clock = { now: new Date('2027-01-01T10:00:00Z') };
  const state = { identity: owner, redirectUri: '' };
  const google: Google & typeof state = {
    ...state,
    authUrl(redirectUri, value) {
      return `https://accounts.example/auth?state=${value}&redirect_uri=${encodeURIComponent(redirectUri)}`;
    },
    async exchange(_code, redirectUri) {
      google.redirectUri = redirectUri;
      return google.identity;
    },
  };
  const app = await buildApp({ db, config, google, registry, send, model, log, now: () => clock.now });

  const verifier = 'v'.repeat(43);

  /** Goes through the Google redirect and back; returns where the browser lands. */
  async function signInRedirect(host = 'server.example.ts.net') {
    const start = await app.inject({
      url: `/api/auth/google?challenge=${sha256(verifier)}`,
      headers: { host },
    });
    const state = new URL(start.headers.location as string).searchParams.get('state')!;
    const back = await app.inject({ url: `/api/auth/google/callback?state=${state}&code=abc`, headers: { host } });
    return { state, location: back.headers.location as string };
  }

  const exchange = (code: string, withVerifier = verifier) =>
    app.inject({ method: 'POST', url: '/api/auth/session', payload: { code, verifier: withVerifier } });

  /** A signed-in owner, without going through Google. */
  function authorised() {
    const { id } = db.prepare('SELECT id FROM person ORDER BY id LIMIT 1').get() as { id: number };
    return { authorization: `Bearer ${createSession(db, id, clock.now)}` };
  }

  return { app, db, clock, google, signInRedirect, exchange, authorised };
}
