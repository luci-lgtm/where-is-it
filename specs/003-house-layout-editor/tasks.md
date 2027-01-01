# Tasks: Draw Storage Places on the House Plan

**Input**: Design documents from `/specs/003-house-layout-editor/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/, quickstart.md

**Tests**: Included, because plan.md and quickstart.md ask for them: comparing, importing, geometry, the
local service and one browser flow. Write them first and see them fail.

**Organization**: Tasks are grouped by user story, so each story can be built and tested by itself.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependency on unfinished tasks)
- **[Story]**: The user story the task belongs to
- **Owner**: Needs the owner to do or approve something

Every command runs in Docker. Tests and examples use invented floors. Nothing from `house-plans/` goes into
git, a test or a task report.

---

## Phase 1: Setup

**Purpose**: An empty local page that opens on the laptop only

- [X] T001 Create the page shell in `app/layout/index.html` and `app/src/layout/main.tsx`, and its Vite settings in `app/layout.config.ts`: port 5174, strict port, the same React plugin as `app/vite.config.ts`, its own `cacheDir`, and a `layout` script in `app/package.json`
- [X] T002 Add the `layout` service to `compose.yaml`, per Containers in plan.md: `dev` image, profile `layout`, user 1000, `127.0.0.1:5174`, `./house-plans` mounted at `/house-plans`, the `db` volume at `/data`, and `HOUSE_PLANS` and `DB_PATH` set; add `app/layout` and `app/layout.config.ts` to the shared source mounts

**Checkpoint**: `docker compose up layout` shows an empty page, and `npm run build` does not contain it

---

## Phase 2: Foundational

**Purpose**: The file format that every story reads and writes

**⚠️ CRITICAL**: No user story can start before this phase is complete

- [X] T003 Add cases to `server/tests/import-plan.test.ts` for the new file fields: a file without them stays valid, unknown fields and types are refused, and the same id twice in a file is refused
- [X] T004 Extend the schema in `shared/floor-plan.ts` per contracts/floor-plan-file.md, with data-model.md `Drawn place.id`, `Drawn place.kind`, `Drawn place.name`, `Drawn place.type`, `Drawn place.shape`, `Synced place.id`, `Synced place.parent_id`, `Synced place.name` and `Synced place.shape`; report every problem with its floor and place, and export the place types for the schema and the editor
- [X] T005 Implement reading and safely replacing both floor files in `server/src/plan-files.ts`: temporary file then rename, keeping the previous file on failure, and a version calculated from their contents

**Checkpoint**: All existing tests pass, and today's floor files still load

---

## Phase 3: User Story 1 - Draw furniture on a floor (Priority: P1) 🎯 MVP

**Goal**: The owner draws, edits and saves furniture on either floor

**Independent Test**: Add a cabinet and a shelf unit to a room, save, close the page, open it again and find
both where they were left

### Tests for User Story 1

- [X] T006 [P] [US1] Write geometry tests in `server/tests/geometry.test.ts`: move, resize at an angle, turn, corners to width, depth and angle and back, snapping to walls and furniture, room under a shape including L-shaped rooms, smallest side, shapes that are not rectangles
- [X] T007 [P] [US1] Write service tests in `server/tests/layout-service.test.ts` per contracts/layout-service.md: read, save, `changed_elsewhere`, a wrong `Host`, a foreign `Origin`, not JSON, invalid drawings, changed walls, doors, sizes or room shapes, an interrupted save, and reading with no database

### Implementation for User Story 1

- [X] T008 [P] [US1] Implement the geometry in `shared/geometry.ts`, rounding to data-model.md `Drawn place.shape`
- [X] T009 [US1] Implement `GET` and `PUT /api/layout` as a plain Node request handler in `server/src/layout-service.ts`, using `server/src/plan-files.ts`; `undrawn` and `conflicts` stay empty until T030
- [X] T010 [US1] Serve the handler from the page's own address through a small plugin in `app/layout.config.ts`, and make sure Vite cannot serve `/house-plans` or `/data`
- [X] T011 [US1] Hold the drawing in `app/src/layout/drawing.ts`: load, save, unsaved state, and undo and redo where one drag is one step
- [X] T012 [US1] Draw a floor in `app/src/layout/FloorCanvas.tsx` with the label code of `app/src/components/HouseMap.tsx`, moving shared parts to `app/src/components/MapLabel.tsx`; walls, doors and rooms cannot be selected for editing; zoom and pan
- [X] T013 [US1] Build the page frame in `app/src/layout/LayoutEditor.tsx`: floor switch, furniture types with data-model.md `Drawn place.type` and its starting sizes, save, undo, redo, and a warning before closing with unsaved changes
- [X] T014 [US1] Add selecting, dragging, resizing, turning and snapping to `app/src/layout/FloorCanvas.tsx`, with arrow keys for small steps, Delete, and Ctrl+Z and Ctrl+Shift+Z
- [X] T015 [US1] Build the furniture panel in `app/src/layout/FurniturePanel.tsx`: name, room (suggested from the position), width, depth, angle and position in centimetres, duplicate with a free name, remove, and the list of drawers and shelves
- [X] T016 [US1] Show problems next to the furniture in `app/src/layout/FurniturePanel.tsx`, and refuse to save while there are any; furniture crossing its room's edge is only a warning
- [X] T017 [US1] Style the page in `app/src/styles.css` with the app's colours, in both themes, for a desktop screen
- [X] T018 [US1] Write the browser test in `app/tests/layout.spec.ts` at desktop size: add two pieces, move, resize, name, add a drawer, undo, save, reload; start the page on temporary invented floors from `app/playwright.config.ts` and `server/tests/e2e-layout.ts`

**Checkpoint**: The owner can draw and save furniture. The app's map has not changed yet

---

## Phase 4: User Story 2 - Update the app's map from the drawing (Priority: P2)

**Goal**: Preview the differences, then apply exactly those

**Independent Test**: Save a drawing with a new cabinet, preview, apply, and put an item in the cabinet in
the app

### Tests for User Story 2

- [X] T019 [P] [US2] Write comparison tests in `server/tests/compare-plans.test.ts` for adding, redrawing, renaming, taking off the map, nothing to do, files without ids matched by name, and the problems listed in data-model.md
- [X] T020 [P] [US2] Extend `server/tests/import-plan.test.ts` per contracts/update-command.md: the preview writes nothing, the right code applies, an old or wrong code is refused, a stock change does not affect the code, both floors make one history entry, ids and `synced` are written back, a failed file write repairs itself on the next run, undo, and items stay in place

### Implementation for User Story 2

- [X] T021 [US2] Implement matching and comparing as a pure function in `shared/compare-plans.ts`, per Comparing in data-model.md, returning changes, problems and the changes to the drawing
- [X] T022 [US2] Rework `server/src/import-plan.ts` into preview and apply for both floors, using `shared/compare-plans.ts` and the existing `Recorder` in one transaction, with the output and exit codes of contracts/update-command.md; compare again inside the transaction
- [X] T023 [US2] Adapt `server/tests/e2e-server.ts` and the older cases in `server/tests/import-plan.test.ts` to the new import, keeping what they check
- [X] T024 [US2] Add the run-once `map` service to `compose.yaml`, per Containers in plan.md: `server` image, user 1000, no port and no restart
- [X] T025 [P] [US2] Write the agent skill in `.claude/skills/update-map/SKILL.md`, per the last section of contracts/update-command.md
- [X] T026 [US2] Extend `app/tests/layout.spec.ts`: draw, save, preview, apply, then find the cabinet on the app's map at phone size with the same position and proportions

**Checkpoint**: New furniture reaches the app's map. Until Phase 5 is done, try this only on a copy of the
real database

---

## Phase 5: User Story 3 - Keep the drawing and the app in step (Priority: P3)

**Goal**: Renames, moves and removals on either side never lose or duplicate anything

**Independent Test**: Put items in a cabinet, rename it in the page and update; then remove it from the
drawing, update again, and find the items both times

### Tests for User Story 3

- [X] T027 [P] [US3] Extend `server/tests/compare-plans.test.ts` to cover every remaining row of the tables under Comparing in data-model.md, and both choices in a conflict
- [X] T028 [P] [US3] Extend `server/tests/import-plan.test.ts` with items inside every place: another room, the other floor with its drawers, two places swapping names, removal, a place deleted in the app, conflicts refused, undo of each, and a preview after an undo

### Implementation for User Story 3

- [X] T029 [US3] Add three-way comparison, conflicts, undrawn places and moves between floors to `shared/compare-plans.ts`
- [X] T030 [US3] Return the merged floors, `undrawn` and `conflicts` from `server/src/layout-service.ts`, opening the database read-only and without migrations
- [X] T031 [US3] Apply moves between rooms and floors and name swaps in `server/src/import-plan.ts`, and refuse to apply while there are conflicts
- [X] T032 [US3] Add the "Not drawn yet" list to `app/src/layout/UndrawnList.tsx`; placing one keeps its id and name
- [X] T033 [US3] Add the conflict choices to `app/src/layout/Conflicts.tsx`: both values shown, "Keep the app's" or "Keep the drawing's", applied as described under Choosing in data-model.md
- [X] T034 [US3] Extend `app/tests/layout.spec.ts`: draw a place added in the app without a duplicate, and resolve a name conflict

**Checkpoint**: All stories work and the update is safe for the real house

---

## Phase 6: Polish

- [X] T035 [P] Describe drawing and updating in `README.md` with the privacy note, and replace the old import command in `specs/001-household-inventory/quickstart.md` and the matching line in `specs/001-household-inventory/data-model.md`
- [X] T036 [P] Check contrast, labels and keyboard use of the page in `app/tests/layout.spec.ts`, in both themes
- [X] T037 Check that `app/dist` holds neither the page nor any drawing, and that git ignores everything in `house-plans/`, and record it in `specs/003-house-layout-editor/quickstart.md`
- [X] T038 Run the checks in `specs/003-house-layout-editor/quickstart.md` that need no phone or real data on a copy of the database, and record the results there
- [ ] T039 **Owner** draws the real furniture with `docker compose up layout`, copies the database as in `specs/003-house-layout-editor/quickstart.md`, and approves the first real update
- [ ] T040 Apply the approved update, go through the remaining checks with the owner, record the results in `specs/003-house-layout-editor/quickstart.md`, and mark T074 done in `specs/001-household-inventory/tasks.md`

---

## Dependencies & Execution Order

### Phases

- Setup → Foundational → everything else
- **US1** needs only Foundational
- **US2** needs only Foundational for the command; its browser test (T026) needs US1
- **US3** needs US1's page and US2's comparison
- Polish comes last. T039 needs all stories

### Within a story

Tests, then shared functions, then the server side, then the page, then the browser test.

### Parallel opportunities

- **US1**: T006 and T007 together; then T008 alongside T009
- **US2**: T019 and T020 together; T025 alongside T021 to T024
- **US3**: T027 and T028 together
- **Polish**: T035 and T036 together
- **Across stories**: T019 to T025 alongside US1, except that T002 and T024 both edit `compose.yaml`

## Parallel Example: User Story 1

```text
Together: T006 geometry tests, T007 service tests
Then together: T008 geometry, T009 local service
```

## Implementation Strategy

1. **MVP**: Phases 1 to 3 (T001 to T018). The owner can start drawing the real furniture; the drawings
   stay valid for the later phases.
2. Add US2, tried on a copy of the database.
3. Add US3, then the first real update.
4. Commit only when the owner asks.
