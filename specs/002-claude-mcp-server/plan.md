# Implementation Plan: Control the Inventory from Claude

**Branch**: `002-claude-mcp-server` | **Date**: 2027-01-01 | **Spec**: [spec.md](./spec.md)

## Summary

The existing server gets one more address, `/mcp`, which Claude uses to read the inventory and to
prepare and save changes. Saving runs the same actions as the app's buttons, so rules, history, undo
and live updates exist once. People connect with their Google account through a small OAuth server
that accepts only Claude. A preview is a real run that is rolled back, and saving is refused if the
result would differ from that preview.

## Technical Context

**Language/Version**: TypeScript 7 on Node.js 26, run directly without a build step

**Primary Dependencies**: Those already installed, plus `@modelcontextprotocol/server` 2.6, the official
MCP package. Its Fastify and Node adapters are not needed (tried, see [research.md](./research.md)).

**Storage**: The existing SQLite database: two new tables and one new origin in the history

**Testing**: Vitest (sign-in, tools, previews, migration, logs), Playwright (consent page, settings),
and a written set of questions and instructions tried with the real Claude

**Target Platform**: Claude on the web, desktop and phone, and Claude Code; the server as today

**Project Type**: Web application

**Performance Goals**: Claude allows 10 s for sign-in requests and 240 s for a tool; every answer here is
a local database read or write. A saved change is visible in the app within 5 s (SC-005).

**Constraints**: Public address on port 443, already provided by Funnel; no names or secrets in logs;
results under Claude Code's limit of 25,000 tokens

**Scale/Scope**: A handful of people, about 2,000 items, 6 tools

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principle | Before research | After design |
| --- | --- | --- |
| I. Simplicity First | Pass: the owner asked for it | Pass: one dependency, no new container; previews reuse the actions instead of repeating their rules |
| II. Phone First | Pass | Pass: the consent page and settings card are designed for a phone |
| III. No Lock-In to an AI Model | Pass | Pass: open protocol; the app does not need Claude. Allowing another client means extending one list |
| IV. Data Stays Home | Pass: the database does not move | Pass: tunnel and login as before. What Claude reads leaves the house, by each person's choice and after a warning (FR-017) |
| V. AI Suggests, People Confirm | **Departure**, see Complexity Tracking | **Departure**, unchanged |
| VI. Shared and Traceable | Pass | Pass: each change is recorded under the person, marked as coming through Claude. Connecting is a personal preference and not in the history, like notifications |
| VII. Tolerant Search | Pass | Pass: the same search code, without AI |
| VIII. Tested Where It Matters | Pass | Pass: stock rules are unchanged; tests cover them through Claude's tools too |
| IX. Stay Within the MVP | Pass | Pass: none of the excluded features appear |

## Project Structure

### Documentation (this feature)

```text
specs/002-claude-mcp-server/
├── spec.md
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   ├── tools.md
│   └── connection.md
├── checklists/requirements.md
└── tasks.md             # created by /speckit-tasks
```

### Source Code (repository root)

```text
server/
├── migrations/007_claude.sql    # new
├── src/
│   ├── app.ts                   # which kind of sign-in each address needs
│   ├── actions/run.ts           # + preview, and saving only if it matches
│   ├── auth/one-time.ts         # the short-lived store, moved out of routes/auth.ts
│   ├── claude/                  # new
│   │   ├── clients.ts           # which Claude apps and return addresses are accepted
│   │   ├── connections.ts       # connections and tokens
│   │   ├── read.ts              # what Claude may see
│   │   ├── pages.ts             # consent, refusal and error pages
│   │   ├── changes.ts           # tool input → actions, previews, prepared changes
│   │   └── tools.ts             # tool definitions and instructions to Claude
│   └── routes/
│       ├── auth.ts              # the Google callback also serves Claude's sign-in
│       ├── actions.ts           # after-saving steps shared with Claude
│       ├── oauth.ts             # new: metadata, authorize, consent, token
│       └── claude.ts            # new: /mcp, and the connection list for settings
└── tests/
    ├── claude-connect.test.ts   # new
    ├── claude-tools.test.ts     # new
    ├── claude-changes.test.ts   # new: previews and saving
    ├── db.test.ts               # + migration with existing history
    └── security.test.ts         # + new addresses and logs

shared/actions.ts                # + `claude` as an origin in the history

app/
├── src/components/ClaudeSettings.tsx   # new
├── src/pages/History.tsx               # + "Claude" mark
└── tests/
    ├── claude.spec.ts                  # new: consent page and settings card
    └── readable.spec.ts                # + "Claude" mark
```

**Structure Decision**: Everything specific to Claude is in `server/src/claude/` and two route files, so
it can be removed without touching the rest.

## Build Order

Each step ends with something that can be tried.

1. Connecting, with one read tool, tested from Claude Code on the laptop against a throwaway database.
   Then the same from claude.ai, through the public address. This settles what the documentation leaves
   open before the rest is built.
2. The other read tools (Story 1).
3. Preview and save (Story 2).
4. "Claude" mark in the history (Story 3).
5. Settings card with Disconnect (Story 4).
6. Written steps, the question and instruction sets, and a note at FR-030 of the first spec.

## Risks

| Risk | Response |
| --- | --- |
| The documentation does not say which identity claude.ai, desktop and phone present | Step 1 tests it first; only the list in `clients.ts` depends on it |
| Claude misreads an instruction that is still valid | Exact ids, units that must match, before and after in the preview, and undo |
| Someone sets Claude to save without asking | Accepted by the owner; history and undo |
| Rebuilding the history table damages it | Tested with existing history; copy the database before the first start |
| A public sign-in address attracts strangers | Google sign-in and the access list decide; short-lived requests are limited in number |
| `003-house-layout-editor` is being planned at the same time | It has no migration, so 007 is this feature's number. The few shared files are listed in tasks.md |

## Complexity Tracking

| Violation | Why Needed | Simpler Alternative Rejected Because |
| --- | --- | --- |
| V. AI Suggests, People Confirm: the server cannot prove that a person agreed to a change from Claude | The owner chose to confirm in the Claude conversation (2027-01-01). Preparing and saving are separate, Claude is told to ask, and saving is marked as changing data so that Claude can ask for permission | Confirming in the app can be proven, but every change would mean switching apps; the owner rejected it |
