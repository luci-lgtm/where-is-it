# Research

Sources, read on 2027-01-01: Claude's connector documentation
([overview](https://claude.com/docs/connectors/building/index.md),
[authentication](https://claude.com/docs/connectors/building/authentication.md),
[example](https://claude.com/docs/connectors/building/lazy-authentication.md),
[problems](https://claude.com/docs/connectors/building/troubleshooting.md)), the
[MCP authorization specification](https://modelcontextprotocol.io/specification/latest/basic/authorization)
and the [MCP TypeScript package](https://github.com/modelcontextprotocol/typescript-sdk).

## Where the MCP server runs

- **Decision**: Inside the existing server, at `/mcp`, over Streamable HTTP and without sessions.
- **Rationale**: Claude's web, desktop and phone apps connect from Anthropic's cloud, so they need a public
  HTTPS address on port 443. Funnel already provides it. The tools need the same database and actions.
- **Alternatives considered**: A separate container (a second writer to the database, and live updates
  would need a channel between them); a local server on the laptop (no phone, one person only).

## MCP package

- **Decision**: `@modelcontextprotocol/server` 2.6 alone. Fastify passes the request to the package's
  `fetch` handler and sends back its answer.
- **Rationale**: Tried in a throwaway container with Fastify 5 and Zod 4. Connecting, listing and calling
  tools, instructions, annotations, refused input and the signed-in person inside a tool all worked. It
  handles both the 2025 and the 2026 versions of the protocol.
- **Alternatives considered**: Also its Fastify and Node adapters (not needed); the older
  `@modelcontextprotocol/sdk` (works, but brings Express and about fifteen more packages); writing the
  protocol by hand (two protocol versions to follow).

## Signing in

- **Decision**: A small OAuth server in the existing one: authorization code with PKCE, and Google sign-in
  behind it. The Google callback address stays the same, so nothing changes in Google's console.
- **Rationale**: Claude requires OAuth for servers with personal accounts. Google's own tokens cannot be
  used: they are not issued for this server and say nothing about the access list.
- **Alternatives considered**: An OAuth package or container (far more than one client needs); a secret in
  the address (leaks in logs and links, and breaks FR-001).

## Which clients are accepted

- **Decision**: Claude identifies itself with a web address (a Client ID Metadata Document). We accept only
  addresses under `https://claude.ai/`, with fixed return addresses: `https://claude.ai/api/mcp/auth_callback`,
  and for Claude Code `/callback` on `localhost` or `127.0.0.1` with any port. We advertise this method and
  offer no registration.
- **Rationale**: The return address decides who receives the code, and it is fixed. So the document does not
  have to be downloaded, and the public sign-in address never makes the laptop open a link it was given.
- **Checked**: Claude Code's document exists and lists these addresses.
- **Settled on 2027-01-02**: The documentation does not state the address the web, desktop and phone apps
  present. Connecting from claude.ai worked with the rules above, so it is one under `https://claude.ai/` with
  the fixed return address. The exact address is not logged. No registration endpoint is needed.
- **Alternatives considered**: Open registration (strangers can fill the database; deprecated in the
  latest specification); downloading the document (not needed with fixed addresses).

## Tokens

- **Decision**: Random tokens, stored only as hashes. Access lasts 1 hour; refreshing lasts 90 days from last
  use, as app sessions do. Each refresh gives a new pair. A used refresh token still works for 60 seconds;
  after that, using it ends the connection.
- **Rationale**: Checking the database on each request makes disconnecting and removal immediate (SC-007).
  Claude's documentation asks for rotation. The 60 seconds cover an answer lost on the way, which would
  otherwise disconnect the person; a later reuse suggests theft.
- **Alternatives considered**: Signed tokens (stay valid after disconnecting); app session tokens (Claude
  could then reach the whole app, including people and settings).

## Previews that can be trusted

- **Decision**: Preparing runs the real actions in a transaction, reads the result and rolls back. Saving
  runs them again in a transaction and commits only if the previous state of every affected row and the
  preview text are the same.
- **Rationale**: The preview cannot disagree with the rules, including automatic shopping list changes. It
  catches every relevant change in between, and ignores unrelated ones. Tried: after a rollback nothing
  remains, and the id counter is restored.
- **Alternatives considered**: Describing changes with separate code (repeats the rules); refusing when
  anything at all in the house has changed (false alarms while others use the app).

## Keeping prepared changes

- **Decision**: In memory, for 15 minutes, for one person, with the result of the save.
- **Rationale**: Repeating a save then returns the first result. After a restart Claude is told to read and
  prepare again, and sees whether the first save went through.
- **Alternatives considered**: A table (needs cleaning up, and protects only against a restart).

## Quantities and units

- **Decision**: Claude sends and receives normal numbers with a unit, such as 1.5 and `l`. The unit must be
  the product's own; otherwise the change is refused and the right unit is named.
- **Rationale**: The app stores thousandths, which invites errors of a thousand times. A stated unit catches
  "500" meant as millilitres.
- **Alternatives considered**: Converting between units (packs and pieces cannot be converted).

## Names in two languages

- **Decision**: Search stays as it is. Claude is told to try the other language, and to browse a place, when
  a name is not found.
- **Rationale**: The inventory can be in Romanian while the question is in English. Claude translates well;
  the search engine must stay without AI (principle VII).

## Getting Claude to ask

- **Decision**: Reading tools and `prepare_changes` are marked read-only; `save_changes` is marked
  destructive. The instructions say to show the preview and wait for a yes.
- **Rationale**: Claude can use these marks to decide when to ask for permission. The documentation says
  "can", not "will", and each person can change it in their settings.
