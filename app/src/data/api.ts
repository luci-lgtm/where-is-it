import type { Person } from '../../../shared/actions.ts';

const API = String(import.meta.env.VITE_API_URL ?? '').replace(/\/+$/, '');
const TOKEN = 'where-is-it.token';
const VERIFIER = 'where-is-it.verifier';

export class ApiError extends Error {
  readonly code: string;
  readonly details?: unknown;

  constructor(code: string, message: string, details?: unknown) {
    super(message);
    this.code = code;
    this.details = details;
  }
}

const listeners = new Set<() => void>();
/** Called when the server no longer accepts our session. */
export function onSignedOut(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

export const hasSession = () => localStorage.getItem(TOKEN) !== null;

export async function api<T>(path: string, body?: unknown, method = body === undefined ? 'GET' : 'POST', waitMs = 15_000): Promise<T> {
  const token = localStorage.getItem(TOKEN);
  let response: Response;
  try {
    response = await fetch(API + path, {
      method,
      headers: {
        ...(token ? { authorization: `Bearer ${token}` } : {}),
        ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(waitMs),
    });
  } catch {
    throw new ApiError('unreachable', 'The laptop is not responding');
  }
  const data = await response.json().catch(() => null);
  if (response.ok && data) return data as T;
  if (response.status === 401) {
    localStorage.removeItem(TOKEN);
    listeners.forEach((listener) => listener());
  }
  throw new ApiError(data?.error?.code ?? 'unreachable', data?.error?.message ?? 'The laptop is not responding', data?.error?.details);
}

/** The server's live stream. Read with fetch, which can send the session. */
export async function openStream(signal: AbortSignal) {
  const response = await fetch(`${API}/api/events`, {
    headers: { authorization: `Bearer ${localStorage.getItem(TOKEN)}` },
    signal,
  });
  // A refused session signs us out, through the usual path.
  if (response.status === 401) await api('/api/me');
  if (!response.ok || !response.body) throw new ApiError('unreachable', 'The laptop is not responding');
  return response.body;
}

const base64Url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

/** Leaves the app for Google; we come back with a one-time code in the address. */
export async function startSignIn() {
  const verifier = base64Url(crypto.getRandomValues(new Uint8Array(32)));
  sessionStorage.setItem(VERIFIER, verifier);
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  location.assign(`${API}/api/auth/google?challenge=${base64Url(new Uint8Array(hash))}`);
}

const ERRORS: Record<string, string> = {
  not_allowed: 'This Google address is not on the access list.',
  failed: 'Sign-in did not work. Please try again.',
};

let finishing: Promise<string | null> | undefined;

/** Reads the result of a sign-in from the address. Returns an error message, if any. */
export function finishSignIn(): Promise<string | null> {
  // Runs once per page load: the code works only once.
  finishing ??= (async () => {
    const match = /^#(login|login_error)=([\w-]+)$/.exec(location.hash);
    if (!match) return null;
    history.replaceState(null, '', location.pathname + location.search);
    const [, kind, value] = match as unknown as [string, string, string];
    if (kind === 'login_error') return ERRORS[value] ?? ERRORS.failed!;
    const verifier = sessionStorage.getItem(VERIFIER);
    sessionStorage.removeItem(VERIFIER);
    if (!verifier) return ERRORS.failed!;
    try {
      const { token } = await api<{ token: string }>('/api/auth/session', { code: value, verifier });
      localStorage.setItem(TOKEN, token);
      return null;
    } catch (error) {
      return error instanceof Error ? error.message : ERRORS.failed!;
    }
  })();
  return finishing;
}

export const currentPerson = () => api<{ person: Person }>('/api/me').then((r) => r.person);

export async function signOut() {
  await api('/api/logout', {}).catch(() => {});
  localStorage.removeItem(TOKEN);
  listeners.forEach((listener) => listener());
}
