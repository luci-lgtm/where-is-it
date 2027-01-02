# Research: Technology Decisions

Checked on 2027-01-01. Laptop: i9-13905H, 62 GB RAM, RTX 4070 Laptop with 8 GB, Docker Compose 5.8
with GPU access configured.

## Runtime: Node.js 26 LTS, TypeScript

- **Decision**: Node 26 for server and tooling, in the `node:26-slim` image.
- **Rationale**: 26 is in long-term support, and running TypeScript directly is stable there.
  `better-sqlite3` 13.2 ships a ready-made Linux x64 build and Vitest 5 lists Node 26 as supported.
- **Alternatives considered**: Node 24 LTS (shorter remaining support).

## Database: SQLite with better-sqlite3

- **Decision**: One SQLite file, plain SQL migrations, no ORM.
- **Rationale**: One writer process and a few thousand rows. Transactions keep a change and its
  history entry together.
- **Alternatives considered**: PostgreSQL (another service to run); Node's built-in `node:sqlite`
  (still marked 1.2, release candidate).

## Search and duplicates: MiniSearch on both sides

- **Decision**: The browser loads a snapshot after login and searches locally. The server uses the
  same settings to find similar names before creating a product.
- **Rationale**: Instant results and no request per keystroke. The server check also covers the
  assistant and two people adding at once. A person always decides, because similar names can be
  different products.
- **Alternatives considered**: SQLite full-text search (no typo tolerance by itself); a search
  server (too heavy).

## Live updates: server-sent events

- **Decision**: A one-way stream read with `fetch`. Each event has a revision number; after a gap
  the browser reloads the snapshot.
- **Rationale**: Updates only flow from server to browser. `fetch` can send the login header, which
  the browser's `EventSource` cannot.
- **Alternatives considered**: WebSocket (two-way, not needed); polling (wasteful).

## Login: Google sign-in handled by the server

- **Decision**: The authorization code flow, run by the server with `GOOGLE_AUTH_CLIENT_ID` and
  `GOOGLE_AUTH_CLIENT_SECRET`. The server then issues its own random session token, sent in a
  header. Only its hash is stored.
- **Flow**: The app keeps a random verifier and opens `/api/auth/google` with its hash. Google
  returns to `/api/auth/google/callback`. The server checks the account and sends the browser back
  to the app with a one-time code, which the app exchanges for a session token together with the
  verifier. A stolen code is useless without the verifier.
- **Rationale**: Only the local and Tailscale callback addresses are registered with Google, and
  the app needs no Google script. Redirects avoid pop-ups, which are unreliable in home screen
  apps. The interface and server are on different sites, and
  [Safari blocks third-party cookies](https://webkit.org/tracking-prevention/), so the session is
  not a cookie. Sessions in the database can be revoked at once.
- **Details**: [Google advises](https://developers.google.com/identity/gsi/web/guides/verify-google-id-token)
  identifying people by `sub`, not email. The email is matched to the access list on first login
  and `sub` is saved. That first match requires an address Google is authoritative for: Gmail, or
  a verified Workspace address.
- **Trade-off**: A token in browser storage is readable by injected scripts, so the app loads no
  third-party scripts and sets a content security policy.
- **To check on a real iPhone**: that the redirect returns to the home screen app.
- **Alternatives considered**: Google's sign-in button (needs the GitHub Pages address registered
  and a third-party script); cookies (blocked).

## Tunnel: Tailscale Funnel in a container

- **Decision**: The official `tailscale/tailscale` image, configured through `TS_SERVE_CONFIG`.
- **Rationale**: [Funnel](https://tailscale.com/docs/features/tailscale-funnel) gives a fixed
  `ts.net` HTTPS address on all plans. The container forwards to `http://server:3000` on the Compose network, so
  either one can restart without the other, and the server also works without the tunnel. Port 3000 is open to the laptop itself only.
- **Not needed**: Tailscale on the laptop itself or on the phones. The container is its own device,
  and the Funnel address is public.
- **Details**: The state directory must persist and the config must be
  [mounted as a directory](https://tailscale.com/docs/features/containers/docker/docker-params).
  Use `TS_AUTH_ONCE=true`. The tailnet needs MagicDNS, HTTPS and the `funnel` attribute. Node keys
  expire after 180 days by default, so turn expiry off for this device. Tailscale's pages show no
  Funnel config example for containers; check ours with `tailscale serve status --json`.
- **Alternatives considered**: Cloudflare Tunnel (a fixed address needs a domain).

## Language model: Qwen3 8B through Ollama

- **Decision**: `qwen3:8b` on the GPU, thinking turned off, temperature 0, 4,096-token context.
- **Rationale**: Popular and multilingual. The download is 5.2 GB. With the context it takes
  6 GB, of which about 11% runs on the processor while the desktop uses the same graphics card.
- **Details**: [Structured output](https://docs.ollama.com/capabilities/structured-outputs) accepts
  a JSON schema, generated from the same Zod definitions. The reply is checked again on the server.
  The model returns names as spoken; the server matches them to real products and places, so the
  inventory never has to fit in the prompt.
- **Model setting**: Lists only models installed locally. Ollama's cloud models are refused, and
  the container has no internet access.
- **Alternatives considered**: Online models (ruled out by FR-029); larger models (do not fit the
  GPU); an MCP server (only useful for outside assistants, ruled out by FR-030).

### Measured on 2027-01-01

20 sentences used while writing the instructions and 12 that were not, in Romanian and English,
against an invented house. "Right" means every field as expected; the rest still had to be corrected
or completed by the person.

| Model | Used for tuning | Not used | Median | Longest | First answer after a pause |
| --- | --- | --- | --- | --- | --- |
| `qwen3:8b` | 15 of 20 | 9 of 12 | about 1.1 s | 1.7 s | 5 s |
| `qwen3:4b` | 14 of 20 | 8 of 12 | about 0.9 s | 1.5 s | 4 s |

- 8B stays the default. Its misses are mild: 0.5 kg for 500 g, a name left with its article, an
  English place name ("pantry") that matches no Romanian place. 4B read "ulei" as "ușă" and got
  dates wrong.
- What helped: worked examples, with their fields in the same order as the schema (the model
  cannot go back to a field it has passed), leaving out fields that were not said, and dates
  worked out by the server.
- After adding exact counts and deleting (8B, same sentences): still 15 of 20 and 9 of 12, and 17 of 18
  new ones, at about 1.1 to 1.9 s. "Take it off the list" was first read as deleting the item, so it has
  its own answer, `off_list`, which changes nothing.
- The model loads when the sheet opens, which hides most of the first wait.
- One early run, right after both models were first loaded, was about 50 times slower. It did not
  happen again and the cause is not known.

## Speech: the phone's keyboard

*Changed by [004-in-app-dictation](../004-in-app-dictation/research.md): AI input also has its own
microphone button, which uses the browser's speech recognition.*

- **Decision**: No speech to text of our own. People use the microphone on the phone's keyboard.
- **Rationale**: Much simpler: no second model (1.6 GB), recorder or recordings to protect.
- **Cost**: The keyboard may send audio to its maker. Typed text goes only to the laptop.
- **Alternatives considered**: whisper.cpp on the laptop (built and then removed); it keeps audio at
  home and can be added back.

## Notifications: Web Push

- **Decision**: The `web-push` library, an expiry check every 15 minutes and a record of what was sent.
- **Rationale**: Works on Android and iPhone without a store. Frequent checks catch up after sleep,
  and the record prevents repeats.
- **Details**: On iPhone the app must be
  [on the home screen and ask after a tap](https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/).
  Messages pass through Apple or Google's push service, encrypted so that only the phone can read
  them. Expiry messages are sent from 09:00, Europe/Bucharest time.

## Floor plans: traced once from the PDFs

- **Decision**: Each floor becomes a JSON file of walls, doors, rooms and storage shapes, drawn
  from the scan, corrected by the owner, and imported into the database. The app draws it as SVG.
- **Rationale**: Scans are pictures; a tappable, zoomable map needs shapes. Automatic tracing of
  scans tends to need as much correction as drawing.
- **Privacy**: PDFs and JSON stay in `house-plans/`, which git ignores. If Claude Code traces them, the
  scans are sent to Anthropic during that work.
- **Alternatives considered**: Showing the scan as a background (not clickable, looks poor); an
  in-app plan editor (large, used once); 3D (much more work, no easier to find things).
