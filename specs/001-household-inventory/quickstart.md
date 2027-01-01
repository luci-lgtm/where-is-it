# Quickstart: Run and Validate

This describes the finished first version. Nothing here exists until implementation.

## Prerequisites

- Docker with Compose and GPU access (already on the laptop)
- A Google OAuth web client, with its ID and secret in `.env` and these authorized redirect URIs:
  - `http://localhost:3000/api/auth/google/callback`
  - `https://where-is-it.<tailnet>.ts.net/api/auth/google/callback`
- A Tailscale account with MagicDNS, HTTPS and Funnel enabled, and an auth key. Tailscale does not
  need to run on the laptop itself or on the phones.

## Setup

```bash
# add the missing values from .env.example to .env
docker compose run --rm models                # download Qwen3 8B, once
docker compose up -d                          # server, model and tunnel
docker compose --profile dev up app           # interface on http://localhost:5173
```

After the first start, turn off key expiry for the device in the Tailscale admin page.

Import a floor plan kept in `house-plans/`:

```bash
docker compose run --rm --no-deps -v ./house-plans:/house-plans:ro server node server/src/import-plan.ts /house-plans/floor-1.json
```

## Automated tests

```bash
docker compose --profile test run --rm --build test             # types, rules and API
docker compose --profile test run --rm --build e2e              # phone-size main flow
```

Expected: all pass. Rules covered are in [data-model.md](./data-model.md): quantities never below
zero, minimums and the shopping list, expiry alerts, undo.

## Check by hand

| # | Do | Expect | Covers |
| --- | --- | --- | --- |
| 1 | Sign in with an address not on the list | Refused, no data shown | FR-001, FR-002 |
| 2 | Add Floor 1 › Kitchen › Cupboard › Drawer 2 and a stapler, then search "stpler" | Stapler with its full path | Story 1 |
| 3 | Add "Spagheti" when "Spaghetti" exists | "Did you mean Spaghetti?" | Duplicate check |
| 4 | Set milk's minimum to 2 l and tap minus | Milk on the shopping list, once; notification arrives | Stories 2, 3 |
| 5 | Keep a second device open during 4 | It updates within 5 seconds | SC-005 |
| 6 | Tick milk off, then Undo | Stock goes up, then back | FR-009, FR-017 |
| 7 | In AI input, write or dictate "Am pus doi litri de lapte în frigider, expiră pe 10" and cancel; repeat and confirm | Nothing saved the first time; saved the second, marked as assistant in the history | Story 6 |
| 8 | `docker compose stop ollama`, then use the app | Only the assistant is unavailable | FR-028 |
| 9 | `docker compose stop server` | The app says the laptop is not responding | Edge case |
| 10 | Open the stapler from search | Its place lights up on the map | Story 5 |
| 11 | `docker compose exec ollama ollama pull qwen3:4b` | Fails: no internet access | FR-029 |
