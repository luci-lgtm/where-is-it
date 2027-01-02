# Contract: Connecting Claude

`SERVER` is the server's public address (`PUBLIC_URL`). During development, it is
`http://localhost:3000`, chosen by the same rule as the app's sign-in.

## What happens

1. The person adds `SERVER/mcp` in Claude. Claude calls it, gets `401` and reads the metadata.
2. Claude opens `SERVER/oauth/authorize` in the browser. We check the request and go to Google.
3. Google returns to the existing `/api/auth/google/callback`. The access list decides.
4. We show the consent page. Nothing is connected until "Allow" is pressed.
5. The browser returns to Claude with a code, which Claude exchanges for tokens.

## Addresses

| Address | Access | Purpose |
| --- | --- | --- |
| `GET /.well-known/oauth-protected-resource/mcp` | Public | Says that `SERVER` handles sign-in for `SERVER/mcp` |
| `GET /.well-known/oauth-authorization-server` | Public | Sign-in metadata |
| `GET /oauth/authorize` | Public | Starts |
| `POST /oauth/consent` | One-time key from the consent page | Allow or cancel |
| `POST /oauth/token` | Code with PKCE, or refresh token | Gives tokens |
| `POST /mcp` | Claude token | The tools; other methods answer `405` |
| `GET /api/claude` | App session | `{ address, connections: [{ id, client, created_at }] }`, own ones only |
| `DELETE /api/claude/:id` | App session | Disconnects, own ones only |

A Claude token is refused everywhere except `/mcp`. An app session is refused at `/mcp`.

## Metadata

- Protected resource: `resource` is exactly `SERVER/mcp`, `authorization_servers` is `[SERVER]`,
  `bearer_methods_supported` is `["header"]`.
- Sign-in server: `issuer`, `authorization_endpoint`, `token_endpoint`,
  `response_types_supported: ["code"]`, `grant_types_supported: ["authorization_code", "refresh_token"]`,
  `code_challenge_methods_supported: ["S256"]`, `token_endpoint_auth_methods_supported: ["none"]`,
  `client_id_metadata_document_supported: true`, `authorization_response_iss_parameter_supported: true`.
- `401` at `/mcp` carries
  `WWW-Authenticate: Bearer resource_metadata="SERVER/.well-known/oauth-protected-resource/mcp"`.

## Authorize

Required: `response_type=code`, `client_id`, `redirect_uri`, `code_challenge`,
`code_challenge_method=S256`. `state` is returned unchanged. `resource`, when sent, must be `SERVER/mcp`.

| client_id | Accepted redirect_uri |
| --- | --- |
| `https://claude.ai/oauth/claude-code-client-metadata` | `http://localhost/callback` or `http://127.0.0.1/callback`, any port |
| Any other under `https://claude.ai/` | `https://claude.ai/api/mcp/auth_callback` |

- An unknown client or return address gets an error page and is never redirected to.
- Other errors return to Claude with `error` and `state`. Every return includes `iss`.
- A cookie (HttpOnly, SameSite=Lax) ties the request to the browser that started it, up to the consent.

## Consent page

A page from the server, for phones first, in light and dark. It says:

- which app asks (claude.ai, or Claude Code on this computer) and which Google account is used
- that Claude can read items, places, stock, dates and the shopping list, and change stock and the list
- that what Claude reads, and what you write to it, leaves the house and is processed by Anthropic
- that it can be ended in Settings

Buttons: **Allow** and **Cancel**. The page cannot be shown inside another site. Someone who is not on the
access list sees a refusal and no household data.

## Token

Form-encoded, no client secret.

- `authorization_code`: `code`, `code_verifier`, `client_id` and `redirect_uri` must match the start.
- `refresh_token`: `refresh_token` and `client_id`. See the token states in
  [data-model.md](../data-model.md).
- Success: `access_token`, `token_type: "Bearer"`, `expires_in: 3600`, `refresh_token`.
- Failure: `400` with `{ "error": "invalid_grant" }`, or `invalid_request`, `invalid_client`,
  `unsupported_grant_type` or `invalid_target`.

## Logs

Method and path only, as today. Never the query, form fields, tool names with their input, results, codes,
tokens or email addresses.
