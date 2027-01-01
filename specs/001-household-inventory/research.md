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
- **Rationale**: Popular and multilingual. The download is 5.2 GB. With the context it should use
  about 6 to 6.5 GB of the 8 GB (calculated, not measured).
- **Details**: [Structured output](https://docs.ollama.com/capabilities/structured-outputs) accepts
  a JSON schema, generated from the same Zod definitions. The reply is checked again on the server.
  The model returns names as spoken; the server matches them to real products and places, so the
  inventory never has to fit in the prompt.
- **Model setting**: Lists only models installed locally. Ollama's cloud models are refused, and
  the container has no internet access.
- **Alternatives considered**: Online models (ruled out by FR-029); larger models (do not fit the
  GPU); an MCP server (only useful for outside assistants, ruled out by FR-030).

## Speech to text: whisper.cpp

- **Decision**: The official `ghcr.io/ggml-org/whisper.cpp:main` image, which includes ffmpeg, with
  `large-v3-turbo` on the CPU and automatic language detection.
- **Rationale**: Handles Romanian and English and leaves the GPU to Qwen. The server's `--convert`
  option accepts phone recordings.
- **Alternatives considered**: Browser speech recognition (may send audio to online services);
  running on the GPU (memory is tight next to Qwen).
- **Open measurement**: Speed on this CPU, in build step 6. Measuring means downloading the image
  and model, which was left out of this step.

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
