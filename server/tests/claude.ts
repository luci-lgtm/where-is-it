import { sha256 } from '../src/auth/session.ts';
import { config } from './helpers.ts';
import { inventory } from './inventory.ts';

export const SERVER = config.site.publicUrl;
export const RETURN = 'https://claude.ai/api/mcp/auth_callback';
export const CLAUDE = 'https://claude.ai/oauth/mcp-client-metadata';
export const CLAUDE_CODE = 'https://claude.ai/oauth/claude-code-client-metadata';
export const VERIFIER = 'claude-verifier-'.padEnd(43, 'x');

type Fields = Record<string, string | undefined>;
const encode = (fields: Fields) =>
  new URLSearchParams(Object.entries(fields).filter((f): f is [string, string] => f[1] !== undefined)).toString();

/** A house, and Claude's side of connecting to it. */
export async function claude(options: Parameters<typeof inventory>[0] = {}) {
  const home = await inventory(options);
  const { app } = home;
  const host = new URL(SERVER).host;

  const post = (url: string, fields: Fields | string, headers: Record<string, string> = {}) =>
    app.inject({
      method: 'POST',
      url,
      headers: { host, 'content-type': 'application/x-www-form-urlencoded', ...headers },
      payload: typeof fields === 'string' ? fields : encode(fields),
    });

  const request: Fields = {
    response_type: 'code',
    client_id: CLAUDE,
    redirect_uri: RETURN,
    code_challenge: sha256(VERIFIER),
    code_challenge_method: 'S256',
    state: 'claude-state',
    resource: `${SERVER}/mcp`,
  };
  const authorize = (fields: Fields = {}, headers: Record<string, string> = {}) =>
    app.inject({ url: `/oauth/authorize?${encode({ ...request, ...fields })}`, headers: { host, ...headers } });

  /** Starts, and goes through Google. `page` is what the browser shows then. */
  async function signIn(fields: Fields = {}, headers: Record<string, string> = {}) {
    const start = await authorize(fields, headers);
    const cookie = String(start.headers['set-cookie']).split(';')[0]!;
    const state = new URL(start.headers.location as string).searchParams.get('state')!;
    const back = (withCookie = cookie, query = `state=${state}&code=google-code`) =>
      app.inject({ url: `/api/auth/google/callback?${query}`, headers: { host, cookie: withCookie, ...headers } });
    return { start, cookie, state, back };
  }

  const keyIn = (page: string) => /name="key" value="([^"]+)"/.exec(page)![1]!;

  async function consent(fields: Fields = {}, headers: Record<string, string> = {}) {
    const { cookie, back } = await signIn(fields, headers);
    const page = await back();
    const key = keyIn(page.body);
    const answer = (decision: string, withCookie = cookie) =>
      post('/oauth/consent', { key, decision }, { cookie: withCookie, ...headers });
    return { page, key, cookie, answer };
  }

  /** Where the browser returns to Claude after Allow. */
  async function allow(fields: Fields = {}, headers: Record<string, string> = {}) {
    const answer = await (await consent(fields, headers)).answer('allow');
    return new URL(answer.headers.location as string);
  }

  const exchange = (code: string, fields: Fields = {}) =>
    post('/oauth/token', {
      grant_type: 'authorization_code', code, code_verifier: VERIFIER, client_id: CLAUDE, redirect_uri: RETURN, ...fields,
    });
  const refresh = (token: string, fields: Fields = {}) =>
    post('/oauth/token', { grant_type: 'refresh_token', refresh_token: token, client_id: CLAUDE, ...fields });

  async function connect(): Promise<{ access_token: string; refresh_token: string }> {
    return (await exchange((await allow()).searchParams.get('code')!)).json();
  }

  let calls = 0;
  const rpc = (token: string | undefined, method: string, params: object = {}) =>
    app.inject({
      method: 'POST',
      url: '/mcp',
      headers: {
        host,
        accept: 'application/json, text/event-stream',
        ...(token && { authorization: `Bearer ${token}` }),
      },
      payload: { jsonrpc: '2.0', id: ++calls, method, params },
    });

  /** The message in an answer, sent either as JSON or as a stream. */
  const message = (response: { body: string; headers: object }) =>
    JSON.parse(/^data: (.+)$/m.exec(response.body)?.[1] ?? response.body);

  /** Calls a tool; returns what Claude reads, and whether it is an error. */
  async function tool(token: string, name: string, input: object = {}) {
    const { result } = message(await rpc(token, 'tools/call', { name, arguments: input }));
    const text = result.content[0].text as string;
    return { error: result.isError === true, text, data: (/^\{/.test(text) ? JSON.parse(text) : undefined) as any };
  }

  return { ...home, post, authorize, signIn, consent, allow, exchange, refresh, connect, rpc, message, tool };
}
