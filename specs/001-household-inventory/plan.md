# Implementation Plan: Where is it, Household Inventory (First Version)

**Branch**: `001-household-inventory` | **Date**: 2027-01-01 | **Spec**: [spec.md](./spec.md)

## Summary

A phone-first web app that records where everything in the house is and tracks stock, shopping and
expiry. The interface is a static React app on GitHub Pages. Everything else runs on the owner's
laptop in Docker Compose: a Node.js server with SQLite, a local language model, local speech to
text, and a Tailscale Funnel tunnel. Buttons and the assistant use the same set of actions, so
validation, history and undo exist once.

## Technical Context

**Language/Version**: TypeScript 7 on Node.js 26 LTS. Node runs the server's TypeScript directly,
without a build step.

**Primary Dependencies**:

| Dependency | Where | Need |
| --- | --- | --- |
| Fastify, `@fastify/cors` | server | HTTP, and access from the GitHub Pages address |
| Zod | shared | One definition for checking input, typing it and instructing the AI model |
| `better-sqlite3` | server | Database access |
| MiniSearch | shared | Typo-tolerant search and duplicate check |
| `google-auth-library` | server | Google sign-in flow and token check |
| `web-push` | server | Notifications |
| React, Vite | app | Interface and its build |

**Storage**: One SQLite file in a Docker volume on the laptop

**Testing**: Vitest (rules and API), Playwright (one phone-size main flow)

**Target Platform**: Current iOS Safari and Android Chrome, plus laptop browsers; server in Linux
containers on the owner's laptop

**Project Type**: Web application

**Performance Goals**: Search under 1 s with 2,000 items (SC-003); changes visible to others under
5 s (SC-005)

**Constraints**: Nothing installed on the laptop besides Docker; no data to online AI services;
household data and floor plans never in the public repository; GPU has 8 GB of memory

**Scale/Scope**: One household, a handful of people, about 2,000 items, 6 pages

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principle | Before research | After design |
| --- | --- | --- |
| I. Simplicity First | Pass: no ORM, map library, state library or MCP server | Pass: one actions endpoint serves buttons, assistant and undo |
| II. Phone First | Pass | Pass: bottom navigation and sheets; tested at phone size |
| III. No Lock-In to an AI Model | Pass: the model is a setting | Pass: only `server/src/assistant/` talks to it; the server starts without it |
| IV. Data Stays Home | Pass: SQLite on the laptop, tunnel and login | Pass: models have no internet access; floor plans are served after login |
| V. AI Suggests, People Confirm | Pass | Pass: the interpret endpoint has no write access; only a confirmed action writes |
| VI. Shared and Traceable | Pass | Pass: each action and its history entry share one transaction |
| VII. Tolerant Search | Pass: MiniSearch, no AI | Pass |
| VIII. Tested Where It Matters | Pass | Pass: stock, minimum and expiry rules are pure functions with tests |
| IX. Stay Within the MVP | Pass | Pass: none of the excluded features appear |

No violations.

## Project Structure

### Documentation (this feature)

```text
specs/001-household-inventory/
├── spec.md
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   ├── http-api.md
│   └── actions.md
├── checklists/requirements.md
└── tasks.md             # created by /speckit-tasks
```

### Source Code (repository root)

```text
compose.yaml             # server, ollama, whisper, tailscale; dev and test profiles
.env.example             # settings without secrets; the real .env is ignored by git
house-plans/             # ignored by git: scanned PDFs and traced floor plans

shared/                  # plain folder imported by both sides, not a package
├── actions.ts           # action schemas
└── search.ts            # normalisation and MiniSearch settings

server/
├── migrations/          # numbered .sql files
├── src/
│   ├── actions/         # one function per action, plus history and undo
│   ├── rules/           # stock, minimum and expiry rules
│   ├── assistant/       # Ollama and whisper clients
│   ├── notifications/   # push sending and expiry check
│   ├── auth/
│   ├── routes/
│   └── import-plan.ts   # loads a traced floor plan into the database
└── tests/

app/
├── public/              # manifest, icons, service worker
├── src/
│   ├── pages/           # Home, Items, Shopping, History, Place, Settings
│   ├── components/      # map, bottom sheet, search bar, undo bar
│   └── data/            # API client, live updates, local search index
└── tests/               # Playwright main flow

.github/workflows/pages.yml
```

**Structure Decision**: Two npm workspaces, `app/` and `server/`, with a small `shared/` folder so
that search and input rules cannot drift apart.

## Containers

| Service | Role | Network access |
| --- | --- | --- |
| `server` | API and database; port 3000 on `127.0.0.1` only | Internet (Google sign-in, push), models |
| `tailscale` | Public HTTPS address through Funnel; shares the network of `server` | Internet |
| `ollama` | Language model on the GPU | Internal only |
| `whisper` | Speech to text on the CPU, with ffmpeg | Internal only |
| `models` (run once) | Downloads model files into volumes | Internet, no household data |
| `app`, `test` (profiles) | Interface dev server, tests | Development only |

Volumes: `db`, `ollama-models`, `whisper-models`, `tailscale-state`.

## Build Order

Each step ends with something usable and follows the spec's story order.

1. Compose, login, places, products, search, duplicate check, history recording, undo (Story 1)
2. Quantities, minimums, shopping list, live updates (Story 2)
3. Push notifications and expiry check (Story 3)
4. History page (Story 4)
5. Map with rectangles, then the floor plans traced from the PDFs (Story 5)
6. Assistant: text, then voice, then tag suggestions (Story 6)

## Risks

| Risk | Response |
| --- | --- |
| Speech on the CPU is too slow (not measured yet) | Measure first in step 6; use a smaller whisper model if over about 5 s for a short sentence |
| Qwen3 8B struggles with Romanian (not measured yet) | Try 20 real sentences in step 6; change the model setting if needed |
| Funnel is in beta, with unpublished bandwidth limits | Traffic is small; only the public address would change with another tunnel |
| iPhone notifications need the app on the home screen | Settings explains this when notifications are unavailable |
