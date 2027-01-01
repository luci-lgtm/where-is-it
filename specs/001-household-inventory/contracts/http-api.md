# Contract: HTTP API

Base address: the `ts.net` address from Tailscale Funnel. JSON unless noted. Every endpoint except
`/api/health` and the sign-in endpoints needs `Authorization: Bearer <session token>`. Only the GitHub Pages
address, and the local dev server in development, may call it from a browser.

| Method and path | Purpose |
| --- | --- |
| `GET /api/health` | Returns `{ "ok": true }` and no household data |
| `GET /api/auth/google?challenge=` | Starts sign-in: redirects to Google |
| `GET /api/auth/google/callback` | Google returns here; redirects to the app with `#login=<code>` or `#login_error=not_allowed` |
| `POST /api/auth/session` | `{ code, verifier }` → `{ token, person }` |
| `GET /api/me` | `{ person }` for the current session |
| `POST /api/logout` | Ends the session |
| `GET /api/snapshot` | `{ revision, people, places, products, stock, tags, shopping }` |
| `GET /api/events` | Live stream of changes |
| `POST /api/actions` | Runs actions |
| `POST /api/changes/:id/undo` | Undoes a change |
| `GET /api/changes` | History, newest first; filters `person`, `product`, `place` (with the places inside it); `limit` (30, at most 500), paged with `before`. Returns `{ changes, more, people }` |
| `POST /api/assistant/interpret` | Text → proposed actions; writes nothing |
| `POST /api/assistant/wake` | Loads the model while the person is typing |
| `POST /api/assistant/tags` | `{ name }` → `{ tags }`; writes nothing |
| `GET /api/assistant/models` | `{ ready, model, models }`: whether AI input works, the chosen model and the installed ones |
| `GET /api/push/key` | Public key for notifications |
| `PUT /api/push`, `DELETE /api/push` | Turns notifications on or off for this device |

## Sign-in

- `challenge` is the SHA-256 hash, base64url encoded, of a random `verifier` the app keeps in
  session storage.
- The state sent to Google and the one-time code are random, used once, and expire after 10 minutes
  and 1 minute.
- The callback address is `PUBLIC_URL` plus `/api/auth/google/callback`. The browser is only ever
  sent back to `APP_URL`, never to an address from the request.
- Requests use the `openid email profile` scopes.

## Actions

Request: `{ "source": "manual" | "assistant", "actions": [ ... ] }`. Each action is an object with a `type`
and the fields listed in [actions.md](./actions.md), for example `{ "type": "place.delete", "id": 3 }`.

Response: `{ "changes": [ { "id", "summary" } ] }`. The app offers undo with these ids.

## Live stream

`text/event-stream`. Each event is `data: {"revision": n}`, the id of the latest change: one on
connecting, one after every change or undo, and one every 20 seconds, which also covers imports made
outside the server. If the app's revision differs, it reloads the snapshot. After 45 seconds of silence, the app shows that the
laptop is not responding. Streams of people who lose access are closed.

## Assistant

- `interpret` request: `{ "text" }`. The server adds today's date, so "the 10th" becomes a date.
- Response: `{ "proposals": [ ... ] }`, each a `Proposal` from `shared/assistant.ts`: what kind of change
  it is, the product, place, stock entry, quantity and date found, and `product_choices` and
  `place_choices` when a name could mean several. The app shows them for correction, and
  `proposalActions` turns the confirmed ones into actions.
- Actions sent with the source `assistant` are refused unless [actions.md](./actions.md) allows them.
- An instruction with no usable action returns an empty list, and the app asks to rephrase.

## Errors

`{ "error": { "code", "message", "details"? } }`

| Status | Codes |
| --- | --- |
| 400 | `invalid_input` |
| 401 | `not_signed_in` |
| 403 | `not_allowed` (address not on the access list) |
| 404 | `not_found` |
| 409 | `similar_products`, `name_taken`, `place_not_empty`, `cannot_undo`, `last_person` |
| 503 | `assistant_unavailable`; everything else keeps working |
