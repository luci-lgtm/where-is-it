// Which Claude apps may connect, and where the browser may return. The return address decides who
// receives the code. Both are fixed here, so the client's own document is never downloaded.

export type Client = 'claude' | 'claude_code';

const CLAUDE_CODE = 'https://claude.ai/oauth/claude-code-client-metadata';
const WEB_RETURN = 'https://claude.ai/api/mcp/auth_callback';
const LAPTOP_RETURN = /^http:\/\/(localhost|127\.0\.0\.1)(:\d{1,5})?\/callback$/;

export function clientFor(clientId: string): Client | undefined {
  if (clientId === CLAUDE_CODE) return 'claude_code';
  return clientId.startsWith('https://claude.ai/') ? 'claude' : undefined;
}

export const acceptsReturn = (client: Client, address: string) =>
  client === 'claude' ? address === WEB_RETURN : LAPTOP_RETURN.test(address) && URL.canParse(address);
