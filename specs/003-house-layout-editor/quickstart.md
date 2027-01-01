# Quickstart: Draw Storage Places on the House Plan

Needs the setup from [001's quickstart](../001-household-inventory/quickstart.md), and both floor plans in
`house-plans/`. Start the server once first, so that the database exists.

## Draw

```bash
docker compose up layout          # http://localhost:5174, stop with Ctrl+C
```

Draw, then save.

## Update the map

Copy the database before the first update, because there are no automatic backups:

```bash
docker compose stop server
docker compose cp server:/data/where-is-it.db .
docker compose start server
```

Then ask the agent to "update the map", or do it yourself:

```bash
docker compose run --rm map                # shows what will change, and a code
docker compose run --rm map apply CODE
```

**Privacy**: an agent that runs these commands sends the room and furniture names in the preview to its
provider. Run them yourself to keep everything on the laptop.

## Automated tests

```bash
docker compose --profile test run --rm --build test
docker compose --profile test run --rm --build e2e
```

Tests use invented floors, never the real ones. They must cover every row of the tables under
"Comparing" in [data-model.md](./data-model.md), each with items inside the places.

## Check by hand

| # | Do | Expect | Covers |
| --- | --- | --- | --- |
| 1 | Open the page, switch floors | Walls, doors and rooms as in the app; rooms cannot be dragged | FR-001, FR-008 |
| 2 | Add a cabinet to the kitchen, name it, type its size | Under 30 seconds; belongs to the kitchen | SC-001, FR-002 to FR-004 |
| 3 | Move, resize, turn and duplicate it; undo and redo | It lines up with walls; each step goes back and forth | FR-003, FR-006, FR-007 |
| 4 | Add two drawers, close without saving | A warning | FR-005, FR-007 |
| 5 | Give two cabinets in a room the same name | Saving is refused with the reason | FR-009 |
| 6 | Save, preview | The new places are listed; the app has not changed | FR-011, SC-006 |
| 7 | Apply with the app open on a phone | The cabinet appears within 1 minute, as drawn | SC-003, SC-005 |
| 8 | Put an item in the cabinet, rename it and move it to another room, update | Same cabinet, same item | FR-015, SC-004 |
| 9 | Move it to the other floor, update | Same item, now on the other floor | FR-015 |
| 10 | Remove it from the drawing, update | Gone from the map; the item can still be found | FR-014 |
| 11 | Open the page again | The cabinet is listed as not drawn yet; draw it again | FR-016 |
| 12 | Rename a cabinet in the app and differently in the page | A conflict; the update is refused until you choose | FR-017 |
| 13 | Preview, rename a place in the app, then apply | Refused; preview again | FR-011 |
| 14 | Undo the update in the app's history | The places go back to how they were | FR-012 |
| 15 | Open `http://<laptop address>:5174` from a phone | No answer | FR-018 |
| 16 | `git status --ignored`, and search `app/dist` after a build for "layout" | Drawings ignored; page not in the build | FR-018 |

## Results, 2027-01-01

Automated: 215 server tests and 10 browser tests pass.

Everything below used invented floors and temporary databases, never the real house. "By hand" means the
real `layout` and `map` services in a separate Compose project, removed afterwards.

| # | Result | How |
| --- | --- | --- |
| 1 | Pass | Browser test: floors switch, and dragging a room changes nothing |
| 2 to 4 | Pass | Browser test. The 30 seconds of SC-001 still need a person (check 2); snapping is covered by the geometry tests |
| 5 | Pass | Browser test |
| 6 | Pass | Browser test, and by hand |
| 7 | Pass in a phone-size browser | The open app showed the cabinet within a minute, without reloading. A real phone is still to be tried |
| 8 to 10, 13, 14 | Pass | Server tests, with items in every place |
| 11, 12 | Pass | Browser test |
| 15 | Partly | By hand: no answer on the laptop's network address; a foreign `Host` or `Origin` and file paths get `403`. Still to be tried from a phone |
| 16 | Pass | `git check-ignore` lists the drawings. The build holds no page and no drawing; the page's style rules are part of the app's stylesheet |

Accessibility: no contrast or label problems in either theme (empty floor, selected furniture, a problem,
a conflict, "Not drawn yet"), and furniture can be added, reached, moved and removed by keyboard.

Not done: checks on the real data, which follow the first approved update.
