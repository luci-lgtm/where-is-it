# Tasks: Control the Inventory from Claude

**Input**: Design documents from `/specs/002-claude-mcp-server/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/, quickstart.md

**Tests**: Included, as plan.md asks: sign-in, tools, previews, migration, logs (Vitest), consent page and
settings (Playwright). Write them first and see them fail.

**Organization**: Tasks are grouped by user story, so each story can be built and tested by itself.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependency on unfinished tasks)
- **[Story]**: The user story the task belongs to
- **Owner**: Needs the owner to do or approve something

Every command runs in Docker. Nothing is installed on the laptop.

`003-house-layout-editor` is being built in the same folder. Both change `README.md`,
`app/src/styles.css`, `server/tests/e2e-server.ts` and `specs/001-household-inventory/data-model.md`: read
those files again right before editing, and change only the lines this feature needs.

---

## Phase 1: Setup

- [X] T001 Add `@modelcontextprotocol/server` 2.6 to `server/package.json` and update `package-lock.json` from a container, without changing other versions; check that the `test` image builds and the existing tests pass

---

## Phase 2: Foundational

**Purpose**: The database change and the shared pieces every story uses

**⚠️ CRITICAL**: No user story can start before this phase is complete

- [X] T002 Write migration tests in `server/tests/db.test.ts`: a version 6 database with changes and an undo keeps every id, `undoes_id`, row content and the id counter; `claude` is accepted as an origin and an unknown one refused; deleting a person deletes their connections and tokens
- [X] T003 Write `server/migrations/007_claude.sql` per data-model.md: `claude_connection.person_id`, `claude_connection.client`, `claude_token.token_hash`, `claude_token.connection_id`, `claude_token.kind`, `claude_token.expires_at`, `claude_token.used_at`, and the rebuilt history table with `change.source`
- [X] T004 Let `Source` and `HistoryEntry` in `shared/actions.ts` include `claude` (data-model.md `change.source`) while `actionRequest` still accepts only `manual` and `assistant`; adapt `server/src/actions/run.ts` and `server/src/actions/undo.ts`, and test in `server/tests/actions.test.ts` that `/api/actions` refuses `claude`
- [X] T005 [P] Move the short-lived store out of `server/src/routes/auth.ts` into `server/src/auth/one-time.ts`, unchanged, with the existing sign-in tests still passing

**Checkpoint**: All existing tests pass on the new database version

---

## Phase 3: User Story 1 - Ask Claude about the house (Priority: P1) 🎯 MVP

**Goal**: Connect Claude with a Google account on the access list, and get answers from real data

**Independent Test**: Connect, ask where an item is, compare with the app; try an account that is not on the list

### Connecting, with one tool

- [X] T006 [P] [US1] Write connection tests in `server/tests/claude-connect.test.ts` per contracts/connection.md: both metadata documents; `401` with its header at `/mcp`; the whole flow with the pretend Google; Cancel; not on the access list; unknown client or return address never redirected to; Claude Code with any port; wrong `resource`; missing or wrong PKCE; another browser's cookie; consent key and code used twice or too late; each kind of error and `iss`
- [X] T007 [US1] Write token tests in `server/tests/claude-connect.test.ts` for every refresh token state in data-model.md, access expiry, removal from the access list, an app session at `/mcp`, and a Claude token at every `/api` address
- [X] T008 [P] [US1] Implement the accepted clients and return addresses in `server/src/claude/clients.ts`, per the Authorize table in contracts/connection.md
- [X] T009 [US1] Implement connections and tokens in `server/src/claude/connections.ts`: create, check, refresh, end and clean up, with data-model.md `claude_connection.person_id`, `claude_connection.client`, `claude_token.token_hash`, `claude_token.kind`, `claude_token.expires_at` and `claude_token.used_at`, hashing as in `server/src/auth/session.ts`
- [X] T010 [US1] Implement metadata, authorize, consent and token addresses in `server/src/routes/oauth.ts`, with form-encoded bodies accepted only there, the lifetimes under "In memory only" in data-model.md, and every authorize check done before going to Google
- [X] T011 [US1] Write the consent, refusal and error pages in `server/src/claude/pages.ts`, per the Consent page section of contracts/connection.md: phone first, light and dark with the app's colours, every value escaped, no scripts, a strict content policy that still lets the form return to Claude
- [X] T012 [US1] Let the callback in `server/src/routes/auth.ts` continue either the app's sign-in or Claude's, by what was started, leaving the app's own flow unchanged
- [X] T013 [US1] In `server/src/app.ts`, require an app session for `/api`, a Claude token for `/mcp` and nothing for the public addresses in contracts/connection.md, with unknown addresses still closed
- [X] T014 [US1] Serve `/mcp` in `server/src/routes/claude.ts` through the package's `fetch` handler, as tried in research.md, with the signed-in person passed to the tools; other methods answer `405`
- [X] T015 [US1] Implement the shared read code in `server/src/claude/read.ts` (full place paths, quantities as normal numbers, `today` at home from `server/src/rules/expiry.ts`) and the `find_items` tool in `server/src/claude/tools.ts`, using `createSearch` from `shared/search.ts`
- [X] T016 [US1] Add the new addresses to `server/tests/security.test.ts`, including that logs hold no codes, tokens, queries, tool input or item names from a full connection and a tool call
- [X] T017 [US1] **Owner** signs in from Claude Code to a throwaway server, per "Try it without touching real data" in `specs/002-claude-mcp-server/quickstart.md`; record the result there
- [ ] T018 [US1] **Owner** copies the database per `README.md`, approves starting the new version on the real address, and connects claude.ai on the web; note the client address it presents in `research.md`, and adapt `server/src/claude/clients.ts` if it differs (registration endpoint only if needed)

**Checkpoint**: Real Claude finds a real item, from the web and the phone. Nothing else is built before this works

### The other read tools

- [ ] T019 [P] [US1] Write read tests in `server/tests/claude-tools.test.ts` per contracts/tools.md: typos and diacritics, same results as the app's search, filters by place with its contents and by tag, paging, two entries with different dates, expiry days, shopping list, no email, person name, drawing or setting in any answer, and answers within Claude Code's limit with 2,000 items
- [ ] T020 [US1] Add `list_places`, `list_expiring` and `get_shopping_list` in `server/src/claude/read.ts` and `server/src/claude/tools.ts`, with titles and read-only marks
- [ ] T021 [US1] Write points 1, 2, 3 and 6 of the instructions to Claude in `server/src/claude/tools.ts`, per the last section of contracts/tools.md

**Checkpoint**: Story 1 works: questions about places, amounts, dates and shopping

---

## Phase 4: User Story 2 - Tell Claude what changed (Priority: P2)

**Goal**: Claude prepares an exact change, the person confirms, and the app shows it

**Independent Test**: Give an instruction, check that nothing is saved before the yes, confirm, check stock and history

- [ ] T022 [P] [US2] Write preview tests in `server/tests/claude-changes.test.ts`: preparing leaves every table as it was, including id counters, and sends no notification or live update; saving gives exactly the preview; refused after a change to the same stock, place name or shopping entry; not refused after an unrelated change, even one that takes the next id; automatic shopping list changes included
- [ ] T023 [P] [US2] Write tool tests in `server/tests/claude-tools.test.ts` per contracts/tools.md: all nine types, `"$0"`, wrong unit, too many decimals, zero, unknown ids, similar and identical names, more used than there is, a list where one change fails, every error code, saving twice, someone else's prepared change, one older than 15 minutes, other action types refused
- [ ] T024 [US2] Add to `server/src/actions/run.ts` a preview that runs the actions and rolls back, and a save that commits only if the affected rows' previous state and the preview text are the same, ignoring ids the change itself creates
- [ ] T025 [US2] Implement in `server/src/claude/changes.ts` the input checks, the conversion to actions and thousandths, the preview lines and notes, and the prepared changes with the lifetime and states in data-model.md
- [ ] T026 [US2] Move the steps after saving (live update, low stock notification) from `server/src/routes/actions.ts` into one function used by both the app and Claude
- [ ] T027 [US2] Add `prepare_changes` (read-only) and `save_changes` (destructive, safe to repeat) to `server/src/claude/tools.ts`, recording data-model.md `change.source` as `claude`, and answer errors with the codes in contracts/tools.md
- [ ] T028 [US2] Complete the instructions to Claude in `server/src/claude/tools.ts` with points 4 and 5: show the whole preview, wait for a clear yes, claim nothing before it is saved
- [ ] T029 [US2] Extend the log check in `server/tests/security.test.ts` with preparing, saving and a failing change

**Checkpoint**: Real Claude adds and uses a made-up item, asking first each time

---

## Phase 5: User Story 3 - See and undo what came from Claude (Priority: P3)

**Goal**: The history tells Claude's changes from the others

**Independent Test**: One change by hand, one by AI input, one by Claude; tell them apart and undo the last

- [ ] T030 [P] [US3] Test in `server/tests/history.test.ts` that a change from Claude shows its origin, person and time, can be undone under the usual rules, and that the undo counts as made by hand
- [ ] T031 [US3] Show a "Claude" mark next to the existing "Assistant" one in `app/src/pages/History.tsx`
- [ ] T032 [US3] Add a test-only way to save a change as Claude in `server/tests/e2e-server.ts`, and check the mark in both themes in `app/tests/readable.spec.ts`

**Checkpoint**: Stories 1 to 3 work together

---

## Phase 6: User Story 4 - Disconnect Claude (Priority: P4)

**Goal**: See the connections in Settings and end them

**Independent Test**: Connect, disconnect in Settings, ask Claude again; the app stays signed in

- [ ] T033 [P] [US4] Write tests in `server/tests/claude-connect.test.ts` for `GET /api/claude` and `DELETE /api/claude/:id`: own connections only, both tokens refused at once after disconnecting, the app session untouched, another person's connection not found
- [ ] T034 [US4] Implement both addresses in `server/src/routes/claude.ts`, returning only the fields in contracts/connection.md, and add them to the list in `server/tests/security.test.ts`
- [ ] T035 [US4] Build `app/src/components/ClaudeSettings.tsx` and add it to `app/src/pages/Settings.tsx`: the address with a copy button, short steps, the warning that data leaves the house (FR-017), each connection with its app and date, and Disconnect
- [ ] T036 [US4] Write a phone-size browser test in `app/tests/claude.spec.ts`: start a connection with `https://claude.ai` intercepted, press Allow, see it in Settings, disconnect; check contrast, labels and tap sizes of the consent page and the settings card in both themes, sharing the checks of `app/tests/readable.spec.ts`

**Checkpoint**: All four stories work

---

## Phase 7: Polish

- [ ] T037 [P] Describe connecting, what leaves the house and disconnecting in `README.md`
- [ ] T038 [P] Add a note at FR-030, FR-029 and the out-of-scope line of `specs/001-household-inventory/spec.md` that this feature replaces or limits them, and at `change.source` in `specs/001-household-inventory/data-model.md`
- [ ] T039 Run both automated suites from quickstart.md and a check of the public addresses for anything readable without signing in; record the results in `specs/002-claude-mcp-server/quickstart.md`
- [ ] T040 Write the 20 questions, 20 instructions and 10 ambiguous instructions, with expected results and made-up items, in `specs/002-claude-mcp-server/evaluation.md`
- [ ] T041 **Owner** goes through the 13 checks in `specs/002-claude-mcp-server/quickstart.md` with the real Claude, using `evaluation.md`; record the results, and where Claude falls short adjust the instructions in `server/src/claude/tools.ts` and repeat the affected checks

---

## Dependencies & Execution Order

### Phases

- Setup → Foundational → US1 → US2 → Polish
- **US1** needs only Foundational. T017 and T018 come before the other read tools: they settle how Claude
  connects
- **US2** needs US1's connection and reading
- **US3** needs Foundational for the mark; a real change from Claude needs US2
- **US4** needs only US1's connection, and can move before US2

### Within a story

Tests, then data and rules, then addresses and tools, then pages.

### Same file, so not at the same time

- `server/src/claude/tools.ts`: T015, T020, T021, T027, T028
- `server/tests/claude-connect.test.ts`: T006, T007, T033. Write T006, then T007
- `server/tests/claude-tools.test.ts`: T019, T023
- `server/tests/security.test.ts`: T016, T029, T034
- `server/src/actions/run.ts`: T004, T024

### Parallel opportunities

- **Foundational**: T005 alongside T002 to T004
- **US1**: T008 alongside T006
- **US2**: T022 and T023 together; T026 alongside T025
- **After US1**: US4 alongside US2
- **Polish**: T037 and T038 together

## Parallel Example: User Story 2

```text
Together: T022 preview tests, T023 tool tests
Then together: T025 input and previews, T026 steps after saving
```

T025 and T027 need T024.

## Implementation Strategy

1. **MVP**: Phases 1 to 3 (T001 to T021). Claude can answer questions and cannot change anything. Use it for
   a few days.
2. Add Story 2, then 3 and 4. Check each at its checkpoint before going on.
3. Disconnecting before T035 is done: the owner removes the connector in Claude, and removing a person from
   the access list still ends access at once.
4. Commit only when the owner asks.
