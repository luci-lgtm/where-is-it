// The few pages the server shows itself, while a person connects Claude.
import { createHash } from 'node:crypto';
import type { FastifyReply } from 'fastify';
import type { Client } from './clients.ts';

/** Markup that is already safe. Everything else put into a page is escaped. */
class Markup {
  readonly text: string;
  constructor(text: string) {
    this.text = text;
  }
}

const ENTITIES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

const html = (parts: TemplateStringsArray, ...values: (string | Markup)[]) =>
  new Markup(
    String.raw(
      { raw: parts },
      ...values.map((v) => (v instanceof Markup ? v.text : v.replace(/[&<>"']/g, (c) => ENTITIES[c]!))),
    ),
  );

// The app's colours, from app/src/styles.css
const STYLE = `
:root {
  color-scheme: light dark;
  --cobalt: light-dark(#1f4ba5, #8fb0ff);
  --on-cobalt: light-dark(#ffffff, #0b1733);
  --attention: light-dark(#b04c06, #ffa45c);
  --background: light-dark(#ffffff, #10131a);
  --surface: light-dark(#f2f5fb, #1a1f2b);
  --text: light-dark(#141a26, #eef1f8);
  --muted: light-dark(#5a6376, #a8b0c2);
  font: 17px/1.45 system-ui, -apple-system, 'Segoe UI', sans-serif;
}
* { box-sizing: border-box; }
body { margin: 0; background: var(--background); color: var(--text); }
main {
  min-height: 100dvh;
  max-width: 28rem;
  margin: 0 auto;
  padding: 2rem 1.25rem calc(2rem + env(safe-area-inset-bottom));
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 1rem;
}
h1 { margin: 0; font-size: 1.9rem; line-height: 1.2; letter-spacing: -0.02em; color: var(--cobalt); }
p, ul { margin: 0; }
ul { padding: 1rem 1.25rem 1rem 2.25rem; background: var(--surface); border-radius: 18px; }
li + li { margin-top: 0.5rem; }
.account { color: var(--muted); overflow-wrap: anywhere; }
.notice { border-left: 4px solid var(--attention); padding-left: 0.75rem; }
form { display: grid; gap: 0.75rem; margin-top: 0.5rem; }
button {
  font: inherit;
  min-height: 48px;
  border: 0;
  border-radius: 18px;
  background: var(--surface);
  color: var(--text);
  cursor: pointer;
}
button.primary { background: var(--cobalt); color: var(--on-cobalt); font-weight: 600; }
:focus-visible { outline: 3px solid var(--attention); outline-offset: 2px; }
`;
const STYLE_HASH = createHash('sha256').update(STYLE).digest('base64');

/** `returnTo` is where the page's form may lead, after this server. */
function send(reply: FastifyReply, status: number, title: string, content: Markup, returnTo?: string) {
  const form = returnTo ? `'self' ${new URL(returnTo).origin}` : "'none'";
  return reply
    .status(status)
    .header('content-type', 'text/html; charset=utf-8')
    .header(
      'content-security-policy',
      `default-src 'none'; style-src 'sha256-${STYLE_HASH}'; form-action ${form}; base-uri 'none'; frame-ancestors 'none'`,
    )
    .header('x-frame-options', 'DENY')
    .header('x-content-type-options', 'nosniff')
    .header('referrer-policy', 'no-referrer')
    .send(
      html`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${title} · Where is it</title>
<style>${new Markup(STYLE)}</style>
</head>
<body><main>
<h1>${title}</h1>
${content}
</main></body>
</html>
`.text,
    );
}

export function consentPage(
  reply: FastifyReply,
  { client, email, key, returnTo }: { client: Client; email: string; key: string; returnTo: string },
) {
  const app = client === 'claude' ? 'Claude (claude.ai)' : 'Claude Code on this computer';
  return send(
    reply,
    200,
    'Connect Claude?',
    html`<p><strong>${app}</strong> asks to use your household’s inventory.</p>
<p class="account">Signed in as ${email}</p>
<ul>
<li>It can read items, places, stock, dates and the shopping list.</li>
<li>It can change stock, items and the shopping list. It is told to ask you first.</li>
</ul>
<p class="notice">What Claude reads here, and what you write to it, leaves the house and is processed by Anthropic.</p>
<p>You can disconnect it at any time in the app, under Settings.</p>
<form method="post" action="/oauth/consent">
<input type="hidden" name="key" value="${key}">
<button class="primary" name="decision" value="allow">Allow</button>
<button name="decision" value="cancel">Cancel</button>
</form>`,
    returnTo,
  );
}

export const refusalPage = (reply: FastifyReply) =>
  send(
    reply,
    403,
    'No access',
    html`<p>This Google account is not on the access list, so Claude was not connected.</p>
<p>Ask someone in the household to add you in the app, or try again with another account.</p>`,
  );

export const errorPage = (reply: FastifyReply, status: number, message: string) =>
  send(reply, status, 'Claude was not connected', html`<p>${message}</p>
<p>Go back to Claude and try to connect again.</p>`);
