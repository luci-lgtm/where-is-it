# Implementation Plan: Draw Storage Places on the House Plan

**Branch**: `003-house-layout-editor` | **Date**: 2027-01-01 | **Spec**: [spec.md](./spec.md)

## Summary

A local page where the owner draws furniture on the two floors. It reads and writes the floor plan
files that already exist in `house-plans/`. The existing import grows into a two-step map update:
preview the differences, then apply exactly what was previewed. Each drawn place carries the app's
place id, so renames and moves keep the items inside. An agent skill runs the same two commands.

## Technical Context

**Language/Version**: TypeScript 7 on Node.js 26, run directly without a build step

**Primary Dependencies**: Those already installed: React, Vite, Zod, `better-sqlite3`. No new ones.

**Storage**: `house-plans/floor-0.json` and `floor-1.json` for the drawings; the existing SQLite
database for the app's places. No new tables or columns, so no migration.

**Testing**: Vitest (comparing, importing, geometry, local service), Playwright (from drawing to map)

**Target Platform**: A current desktop browser on the owner's laptop; Linux containers

**Project Type**: Web application, plus one local page and one command

**Performance Goals**: An applied update is visible in the open app within 1 minute (SC-003). The
server's existing 20-second heartbeat already announces changes made outside it.

**Constraints**: Nothing installed besides Docker; page reachable only from the laptop; drawings never
in git or in the published interface

**Scale/Scope**: 2 floors, 19 rooms, up to about 100 pieces of furniture, one user

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principle | Before research | After design |
| --- | --- | --- |
| I. Simplicity First | Pass: the owner asked for the tool, which is the stated need | Pass: no new dependency, table or file format; furniture only |
| II. Phone First | **Departure**, see Complexity Tracking | **Departure**, unchanged; the app's own screens are not affected |
| III. No Lock-In to an AI Model | Pass | Pass: the agent runs the same two commands a person can |
| IV. Data Stays Home | Pass | Pass: bound to `127.0.0.1`, other websites refused, not in the published build. An agent that runs the preview sends place names to its provider; the written steps say so |
| V. AI Suggests, People Confirm | Pass | Pass: applying needs the code of the preview, and the skill asks first. As with any command, the code cannot prove that a person agreed |
| VI. Shared and Traceable | Pass | Pass: one history entry under the owner, with undo |
| VII. Tolerant Search | Not affected | Not affected |
| VIII. Tested Where It Matters | Pass | Pass: stock rules are untouched; tests check that items stay in place |
| IX. Stay Within the MVP | Pass | Pass: none of the excluded features appear |

## Project Structure

### Documentation (this feature)

```text
specs/003-house-layout-editor/
├── spec.md
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   ├── floor-plan-file.md
│   ├── layout-service.md
│   └── update-command.md
├── checklists/requirements.md
└── tasks.md             # created by /speckit-tasks
```

### Source Code (repository root)

```text
compose.yaml                     # + services `layout` and `map`, both outside the normal start
.claude/skills/update-map/       # new: the agent's steps

shared/
├── floor-plan.ts                # + id, type and synced
├── compare-plans.ts             # new: drawing, last update and app → changes, conflicts, problems
└── geometry.ts                  # new: move, resize, turn, snap, room under a shape

server/
├── src/
│   ├── import-plan.ts           # preview and apply, both floors together
│   ├── plan-files.ts            # new: reads and safely replaces the two files
│   └── layout-service.ts        # new: local read and save
└── tests/
    ├── import-plan.test.ts      # extended
    ├── compare-plans.test.ts    # new
    ├── geometry.test.ts         # new
    └── layout-service.test.ts   # new

app/
├── layout/index.html            # new: the local page, not an input of the published build
├── layout.config.ts             # new: Vite settings for the local page
├── src/layout/                  # new: canvas, furniture panel, conflicts, undo steps
└── tests/layout.spec.ts         # new: desktop-size browser test
```

**Structure Decision**: The page lives in the `app` workspace, because it reuses the map's drawing and
styles. The comparison is in `shared/` so that the page and the command cannot disagree.

## Containers

| Service | Role | Access |
| --- | --- | --- |
| `layout` | The local page and its read and save service | `127.0.0.1:5174`; writes `house-plans/`; opens the database read-only |
| `map` (run once) | Previews or applies an update | Writes `house-plans/` and the database; no port |

Both run as user 1000, so that the files in `house-plans/` stay the owner's.

## Build Order

1. File format, comparison and import, tests first. This is what protects the items (Stories 2 and 3).
2. Local service and its Compose entry.
3. Editor: view, add, move, resize, name, save (Story 1), then snapping, turning, undo and drawers.
4. "Not drawn yet" list and conflict choices (Story 3).
5. `update-map` skill, written steps and the browser test.
6. The owner draws the real furniture, after copying the database.

## Risks

| Risk | Response |
| --- | --- |
| An update damages the real inventory | One transaction, no deletions, undo; copy the database before the first one |
| The database is updated but writing the new ids to the files fails | The next run matches by name inside the parent and fills the ids in |
| The editor grows | Furniture only; walls, doors and rooms stay locked |

## Complexity Tracking

| Violation | Why Needed | Simpler Alternative Rejected Because |
| --- | --- | --- |
| II. Phone First: the layout page is designed for a desktop screen | Placing furniture to the centimetre needs a pointer and a large view; only the owner uses it, rarely | Writing coordinates by hand is simpler but is what the owner wants to avoid; a phone editor is more work for the same result |
