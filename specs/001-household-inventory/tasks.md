# Tasks: Where is it, Household Inventory (First Version)

**Input**: Design documents from `/specs/001-household-inventory/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/, quickstart.md

**Tests**: Included for stock, minimum and expiry rules (constitution, principle VIII), the API and
one main flow (plan.md). Write them first and see them fail.

**Organization**: Tasks are grouped by user story, so each story can be built and tested by itself.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependency on unfinished tasks)
- **[Story]**: The user story the task belongs to
- **Owner**: Needs the owner to do or approve something

Every command runs in Docker. Nothing is installed on the laptop.

---

## Phase 1: Setup

**Purpose**: An empty project that starts, builds and tests in containers

- [X] T001 Create the npm workspaces `app/` and `server/` with `package.json`, `app/package.json`, `server/package.json` and strict TypeScript settings in `tsconfig.json`, for Node 26 running TypeScript directly (erasable syntax, `.ts` import endings), with only the dependencies listed in plan.md
- [X] T002 Create `compose.yaml` with `server` (port 3000 on 127.0.0.1, `db` volume) and the `app` and `test` profiles, all from `node:26-slim` (a Playwright image for browser tests), running as the laptop user so created files are not owned by root
- [X] T003 [P] Create `.env.example` with names and comments only: `GOOGLE_AUTH_CLIENT_ID`, `GOOGLE_AUTH_CLIENT_SECRET`, `OWNER_EMAIL`, `APP_URL`, `PUBLIC_URL`, `TZ=Europe/Bucharest`, `TS_AUTHKEY`, `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`
- [X] T004 [P] Create the Vite React app shell in `app/vite.config.ts`, `app/index.html` and `app/src/main.tsx`, taking the API address from `VITE_API_URL` and working under a repository sub-path
- [X] T005 [P] Configure Vitest in `server/vitest.config.ts` and Playwright at phone size in `app/playwright.config.ts`

**Checkpoint**: `docker compose up` starts an empty server, and the test commands run

---

## Phase 2: Foundational

**Purpose**: Login, database, and the single action path every story uses

**⚠️ CRITICAL**: No user story can start before this phase is complete

- [X] T006 Write `server/migrations/001_core.sql` for person, session, place, product, stock_entry, tag, product_tag and change, with the unique and check rules from data-model.md
- [X] T007 Implement opening the database, running numbered migrations and the transaction helper in `server/src/db.ts`
- [X] T008 [P] Read and check settings from the environment in `server/src/config.ts`, stopping with a clear message that names the missing setting and never prints values
- [X] T009 [P] Implement name normalisation (case, diacritics) in `shared/search.ts`, used by every "unique ignoring case and diacritics" rule
- [X] T010 [P] Define the action request format and shared field types in `shared/actions.ts`, per contracts/actions.md and contracts/http-api.md
- [X] T011 Create the Fastify server with the error format from contracts/http-api.md, access only from `APP_URL`, and `GET /api/health` in `server/src/main.ts` and `server/src/errors.ts`
- [X] T012 Write sign-in tests in `server/tests/auth.test.ts` with Google replaced by a fake: allowed, not allowed, reused or expired state and code, wrong verifier, unverified address, removed person loses access at once
- [X] T013 Implement the Google flow in `server/src/auth/google.ts` and `server/src/routes/auth.ts`, per the Sign-in section of contracts/http-api.md, adding the first person from `OWNER_EMAIL`, with data-model.md `person.email` and `person.google_sub`
- [X] T014 Implement sessions and the login check for all other endpoints in `server/src/auth/session.ts`, with data-model.md `session.token_hash` and `session.expires_at`
- [X] T015 Write tests for the action path in `server/tests/actions.test.ts`: all-or-nothing batches, `"$0"` references, one history entry per action, undo, undo refused
- [X] T016 Implement `POST /api/actions`, history recording and undo in `server/src/actions/run.ts`, `server/src/actions/undo.ts` and `server/src/routes/actions.ts`, with data-model.md `change.source`, `change.rows` and `change.undoes_id`
- [X] T017 [P] Create the visual base in `app/src/styles.css`: cobalt and orange colours, light and dark themes, large item names, rounded corners
- [X] T018 Implement the API client and sign-in in `app/src/data/api.ts` and `app/src/pages/SignIn.tsx`: verifier, one-time code exchange, sign out on 401, clear message for an address not on the list
- [X] T019 Build the app frame with hash routes, a bottom bar and a large add button in `app/src/App.tsx` and `app/src/components/BottomBar.tsx`, in two columns on wide screens

**Checkpoint**: The owner can sign in locally, others are refused, and an empty app appears

---

## Phase 3: User Story 1 - Find where something is (Priority: P1) 🎯 MVP

**Goal**: Record places and items, then find them from a phone

**Independent Test**: Create nested places, add a stapler, search "stpler", and open its place

### Tests for User Story 1

- [X] T020 [P] [US1] Test place rules in `server/tests/places.test.ts`: no cycles, no duplicate sibling names, delete only when empty, moving takes contents along
- [X] T021 [P] [US1] Test product and stock rules in `server/tests/stock.test.ts`: never below zero, same place and date merge, entry removed at zero, two changes at once both count
- [X] T022 [P] [US1] Test search in `server/tests/search.test.ts` with 2,000 generated items: typos, diacritics, partial words, top 3 in 95% of cases (SC-002), under 1 second (SC-003), and "spagheti" flagged as similar

### Implementation for User Story 1

- [X] T023 [P] [US1] Implement the place actions in `server/src/actions/places.ts`, with data-model.md `place.parent_id`, `place.kind` and `place.name`
- [X] T024 [P] [US1] Implement quantity rules as pure functions in `server/src/rules/stock.ts`, with data-model.md `stock_entry.quantity` and `stock_entry.expires_on`
- [X] T025 [US1] Add MiniSearch settings and the similar-name check to `shared/search.ts` (depends on T009)
- [X] T026 [US1] Implement the product and tag actions in `server/src/actions/products.ts`, including `similar_products`, with data-model.md `product.name`, `product.unit`, `product.minimum` and `tag.name` (depends on T025)
- [X] T027 [US1] Implement the stock actions in `server/src/actions/stock.ts` (depends on T024, T026)
- [X] T028 [P] [US1] Implement adding and removing people in `server/src/actions/people.ts`, keeping the last person, with data-model.md `person.email`
- [X] T029 [US1] Implement `GET /api/snapshot` in `server/src/routes/snapshot.ts`
- [X] T030 [US1] Load the snapshot, build the search index and reload after each change in `app/src/data/store.ts`
- [X] T031 [P] [US1] Create the bottom sheet and undo bar in `app/src/components/Sheet.tsx` and `app/src/components/UndoBar.tsx`
- [X] T032 [US1] Build the search bar, on every page, showing full place paths, in `app/src/components/SearchBar.tsx`
- [X] T033 [US1] Build the add and edit form in `app/src/components/ItemForm.tsx`: name, place and quantity first, the rest under "More", and "Did you mean Spaghetti?" with both choices
- [X] T034 [US1] Build the place page with path, contents, add here, move, rename, and guidance when empty in `app/src/pages/Place.tsx`
- [X] T035 [US1] Build the items page with tag filters, multiple selection and move in `app/src/pages/Items.tsx`
- [X] T036 [US1] Build the home page with search and the list of levels in `app/src/pages/Home.tsx`
- [X] T037 [US1] Build settings with the access list, place management and sign out in `app/src/pages/Settings.tsx`
- [X] T038 [US1] Show that the laptop is not responding, and never show a failed change as saved, in `app/src/components/ConnectionBanner.tsx`
- [X] T039 [US1] Write the main flow at phone size in `app/tests/main-flow.spec.ts`, using a test-only login that exists only in the `test` profile: add places, add stapler, find it, move it, undo

### Put it on the phone

- [X] T040 [US1] Add `tailscale` to `compose.yaml`, sharing the network of `server`, hostname `where-is-it`, with saved state, `TS_AUTH_ONCE=true` and the Funnel config in `tailscale/serve.json` mounted as a folder; check it with `tailscale serve status --json`
- [X] T041 [P] [US1] Create `.github/workflows/pages.yml` to build and publish `app/`, with `VITE_API_URL` as a repository variable, and a content security policy in `app/index.html`
- [X] T042 [US1] **Owner**: add both redirect URIs from quickstart.md to the Google app; add `OWNER_EMAIL` and `TS_AUTHKEY` to `.env`; turn on HTTPS and Funnel in Tailscale; then turn off key expiry for the device
- [X] T043 [US1] **Owner** approves creating the public repository and the first push; before it, confirm with `git status --ignored` that `.env` and `house-plans/` from `.gitignore` are left out
- [X] T044 [US1] Sign in and find an item from a phone on mobile data, with Tailscale off on the phone; if there is an iPhone, also from the home screen app; record results in `specs/001-household-inventory/quickstart.md`

**Checkpoint**: The app is useful in daily life. Stop here and use it before going on

---

## Phase 4: User Story 2 - Track stock and shopping (Priority: P2)

**Goal**: Quick quantity changes and a shopping list that fills itself

**Independent Test**: Set milk's minimum to 2 l, tap minus, see it on the list, tick it off

### Tests for User Story 2

- [X] T045 [P] [US2] Test minimum rules in `server/tests/minimum.test.ts`: total across places, added once, removed when restocked, manual entries kept, editing makes it manual, raising the minimum
- [X] T046 [P] [US2] Test ticking and live updates in `server/tests/shopping.test.ts`: stock increases, undo, correct revision numbers, stream closed for a removed person

### Implementation for User Story 2

- [X] T047 [US2] Write `server/migrations/003_shopping.sql` for shopping_entry, with data-model.md `shopping_entry.product_id`, `shopping_entry.quantity` and `shopping_entry.origin`
- [X] T048 [US2] Implement the minimum rules as pure functions in `server/src/rules/minimum.ts`, with data-model.md `product.minimum` and `shopping_entry.origin`
- [X] T049 [US2] Implement the shopping actions in `server/src/actions/shopping.ts`, and apply the minimum rules after every stock change in `server/src/actions/run.ts`, in the same transaction
- [X] T050 [US2] Implement `GET /api/events` in `server/src/routes/events.ts`, per contracts/http-api.md
- [X] T051 [US2] Read the stream, apply changes, reload after a gap and detect silence in `app/src/data/live.ts`
- [X] T052 [P] [US2] Build the quantity control with plus and minus, one tap each, in `app/src/components/Quantity.tsx`, and use it in `app/src/pages/Items.tsx` and `app/src/pages/Place.tsx`
- [X] T053 [US2] Build the shopping page in `app/src/pages/Shopping.tsx`: add by hand, change quantity, tick off with the last place suggested, undo; also add the minimum field to `app/src/components/ItemForm.tsx`, left out until it does something
- [X] T054 [US2] Extend `app/tests/main-flow.spec.ts` with minimum, shopping and tick off, seen by a second browser within 5 seconds

**Checkpoint**: Stories 1 and 2 work by themselves

---

## Phase 5: User Story 3 - Be warned about expiry and low stock (Priority: P3)

**Goal**: Notifications on the phone

**Independent Test**: Turn on notifications, add food expiring in 2 days, lower a product below its minimum

### Tests for User Story 3

- [X] T055 [P] [US3] Test expiry rules in `server/tests/expiry.test.ts`: 4, 3, 1, 0 and -1 days, nothing before 09:00, no repeats, catching up after sleep, clock changes in Europe/Bucharest

### Implementation for User Story 3

- [X] T056 [US3] Write `server/migrations/004_notifications.sql` for push_subscription and sent_notification, with data-model.md `push_subscription.endpoint` and `sent_notification.kind`
- [X] T057 [P] [US3] Implement the expiry rules as pure functions in `server/src/rules/expiry.ts`, with data-model.md `stock_entry.expires_on` and `sent_notification.kind`
- [X] T058 [US3] Implement sending and removing dead subscriptions in `server/src/notifications/push.ts`, and the `/api/push` endpoints in `server/src/routes/push.ts`; only accept addresses of known push services, so the server cannot be made to call other addresses
- [X] T059 [US3] Run the expiry check (every 15 minutes) in `server/src/notifications/expiry-check.ts` and send a message when the minimum rules add a product to the list
- [X] T060 [P] [US3] Create `app/public/manifest.webmanifest`, original icons in `app/public/icons/`, and a service worker in `app/public/sw.js` that shows notifications and opens the right page
- [X] T061 [US3] Add the notifications switch for this device to `app/src/pages/Settings.tsx`, asking only after a tap and explaining the iPhone home screen step
- [X] T062 [US3] Add "Expires soon" to `app/src/pages/Home.tsx`
- [X] T063 [US3] Add a command that creates notification keys in `server/src/create-push-keys.ts`, and describe it in `.env.example`

**Checkpoint**: A real phone receives both kinds of notification

---

## Phase 6: User Story 4 - See who changed what (Priority: P4)

**Goal**: A readable history. Changes have been recorded since phase 2

**Independent Test**: Make changes with two accounts, then filter by person and by item

- [X] T064 [US4] Test `GET /api/changes` in `server/tests/history.test.ts`: order, filters, paging, name kept after a person is removed
- [X] T065 [US4] Implement `GET /api/changes` in `server/src/routes/changes.ts`
- [X] T066 [US4] Build the history page with filters, undo and a mark for assistant changes in `app/src/pages/History.tsx`

**Checkpoint**: Every change made so far can be read and traced

---

## Phase 7: User Story 5 - See the place on a house map (Priority: P5)

**Goal**: Floor plans with the found place lit up

**Independent Test**: Open items on each floor and in the cabin from search, and see the right place lit up

- [X] T067 [US5] Write `server/migrations/005_floor_plans.sql` adding the map fields, with data-model.md `place.shape` and `place.plan`
- [X] T068 [US5] Test importing in `server/tests/import-plan.test.ts`: invalid shapes refused, importing again keeps places and their contents, recorded in the history
- [X] T069 [US5] Define the floor plan file format in `shared/floor-plan.ts` and implement the import in `server/src/import-plan.ts`
- [X] T070 [US5] Draw the map in `app/src/components/HouseMap.tsx`: simple rectangles for rooms without shapes, tap a room, smooth zoom to the lit place, nearest parent with a shape
- [X] T071 [US5] Add the map and level selector, with the cabin separate, to `app/src/pages/Home.tsx` and `app/src/pages/Place.tsx`
- [X] T072 [US5] **Owner** decides whether Claude Code may read the scans, which sends them to Anthropic; then trace `house-plans/Parter.pdf` into `house-plans/floor-0.json`, or the owner provides room measurements instead
- [X] T073 [US5] Trace `house-plans/Etaj.pdf` into `house-plans/floor-1.json` the same way
- [ ] T074 [US5] **Owner** corrects both drawings and lists the storage places; update `house-plans/floor-0.json` and `house-plans/floor-1.json`, then import them (rooms corrected and imported; the furniture comes later)

**Checkpoint**: The real house appears after sign-in, and nothing from `house-plans/` is in git

---

## Phase 8: User Story 6 - Add by voice or text, with AI help (Priority: P6)

**Goal**: Say or write what happened, check it, confirm

**Independent Test**: Say a Romanian sentence, confirm, check the stock; then stop the models and use the rest

### Measure first

- [ ] T075 [US6] Add `ollama` (GPU) and `whisper` on a network without internet access, and the run-once `models` service, to `compose.yaml`
- [ ] T076 [US6] Measure with 20 real sentences in Romanian and English: speech time, accuracy and GPU memory; record the results in `specs/001-household-inventory/research.md`; use a smaller whisper model if a short sentence takes over about 5 seconds

### Tests for User Story 6

- [ ] T077 [P] [US6] Test the assistant with fake models in `server/tests/assistant.test.ts`: nothing written before confirmation (SC-008), invalid replies refused, unknown and ambiguous names give choices, only allowed actions proposed, 503 when models are off while the rest works

### Implementation for User Story 6

- [ ] T078 [US6] Write `server/migrations/006_settings.sql` and implement `setting.update` in `server/src/actions/settings.ts`, accepting only locally installed models, with the data-model.md `setting` table
- [ ] T079 [P] [US6] Implement the model client in `server/src/assistant/model.ts`: JSON schema from `shared/actions.ts`, thinking off, temperature 0, time limit, reply checked again
- [ ] T080 [P] [US6] Implement the speech client in `server/src/assistant/speech.ts`, with the size and length limits from contracts/http-api.md and nothing stored
- [ ] T081 [US6] Turn replies into proposals in `server/src/assistant/interpret.ts`: dates from today, names matched through `shared/search.ts`, similar-name check
- [ ] T082 [US6] Implement the assistant endpoints in `server/src/routes/assistant.ts`
- [ ] T083 [US6] Build the assistant sheet in `app/src/components/Assistant.tsx`: write or record, see and correct each proposal, confirm or cancel
- [ ] T084 [US6] Add tag suggestions, saved only when tapped, to `app/src/components/ItemForm.tsx`
- [ ] T085 [US6] Add the AI model choice and its status to `app/src/pages/Settings.tsx`

**Checkpoint**: All stories work, and all but this one work without AI

---

## Phase 9: Polish

- [ ] T086 [P] Write `README.md`: what it is, how to start it, where the data lives, no household details
- [ ] T087 [P] Check readable contrast, screen reader labels, tap sizes and both themes in `app/src/styles.css` and `app/src/components/`
- [ ] T088 Check every endpoint for access without login, and that logs hold no tokens, recordings or item names, in `server/tests/security.test.ts`
- [ ] T089 Run every check in `specs/001-household-inventory/quickstart.md` and record the results there

---

## Dependencies & Execution Order

### Phases

- Setup → Foundational → everything else
- **US1** needs only Foundational
- **US2** needs US1's products and stock
- **US3** needs US1; its low stock message needs US2
- **US4** needs only Foundational; useful after US1
- **US5** needs US1's places
- **US6** needs US1 and US2's actions
- Polish comes last

US4 and US5 can move earlier if wanted. T072 to T074 can start at any time after T069.

### Within a story

Tests, then migrations and rules, then actions and endpoints, then pages.

### Parallel opportunities

- **Setup**: T003, T004, T005 after T001
- **Foundational**: T008, T009, T010, T017
- **US1**: T020, T021, T022 together; then T023, T024, T028, T031 together
- **US2**: T045, T046 together; T052 alongside the server tasks
- **US3**: T057 and T060 alongside T056
- **US6**: T079 and T080 together
- **After US1**: US4 and US5 alongside US2

## Parallel Example: User Story 1

```text
Together: T020 places tests, T021 stock tests, T022 search tests
Then together: T023 place actions, T024 quantity rules, T028 people, T031 sheet and undo bar
```

## Implementation Strategy

1. **MVP**: Phases 1 to 3 (T001 to T044). Use it at home for a few days.
2. Add stories 2 to 6 one at a time. Check each at its checkpoint before going on.
3. Commit only when the owner asks.
