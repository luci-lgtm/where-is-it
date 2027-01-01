# Data Model

The database does not change. See [001's data model](../001-household-inventory/data-model.md) for `place`.
The exact file format is in [contracts/floor-plan-file.md](./contracts/floor-plan-file.md).

## Floor drawing

One file per floor: `kind`, `name`, `order`, `size`, `walls`, `doors`, `places` as today, plus `synced`.

## Drawn place

| Field | Rules |
| --- | --- |
| id | The app's place id. Missing until the first update, or for something new. Used once across both files |
| kind | `room`, `furniture`, `compartment` |
| name | 1 to 100 characters; unique among siblings, ignoring case and diacritics |
| type | Furniture only, optional; used by the editor and not stored in the app |
| shape | Polygon in centimetres, rounded to 0.1. Missing for drawers and shelves |
| places | What is inside |

The editor always gives furniture a room as its parent. Furniture inside furniture, possible in the app, is
kept as it is.

| Type | Starting size (cm) |
| --- | --- |
| cabinet | 80 × 60 |
| shelves | 80 × 30 |
| wardrobe | 120 × 60 |
| drawers | 60 × 50 |
| fridge | 60 × 65 |
| box | 50 × 50 |

The smallest side is 5 cm. Width, depth and angle are worked out from the four corners, not stored.
Furniture that is not a rectangle can be moved and renamed, but not resized or turned.

## Synced place

`id`, `parent_id`, `name`, `shape`: how the place was in the app at the last update.

## Comparing

First match each drawn place to the app: by `id`, otherwise by name inside its matched parent. Then
compare name, parent and shape separately:

| Drawing since last update | App since last update | Result |
| --- | --- | --- |
| Same | Same | Nothing |
| Changed | Same | Change the app |
| Same | Changed | Change the drawing |
| Changed | Changed to the same value | Nothing |
| Changed | Changed differently | **Conflict** |

A place without a `synced` entry, as in today's files, has no "before". The drawing then wins, as it does today.

| Case | Result |
| --- | --- |
| Drawn, not in the app, no id | Add to the app |
| Drawn with an id that is gone from the app, drawing unchanged | Remove from the drawing |
| Drawn with an id that is gone from the app, drawing changed | **Conflict** |
| In `synced`, no longer drawn | Clear its shape; the place and its items stay |
| In the app, never drawn | Listed as "not drawn yet" |
| Place moved to the other floor | Same place; its shape is the one in the new file |

A room cannot be drawn again in the page, so a room deleted in the app is a **conflict** even if the drawing
is unchanged. If its whole floor is gone from the app, the room is added again. A floor renamed in the app
gives the drawing its new name.

**Choosing** in a conflict:

- "Keep the app's": the drawing takes the app's value.
- "Keep the drawing's": the drawing stays, and `synced` takes the app's value, so it now counts as a change
  made by the drawing. For a place deleted in the app, its id is dropped, so it is added again, without the
  old items.

No separate record of the choice is needed.

## Problems that stop a save and an update

- Two siblings with the same name, including one in the app that is not drawn
- A shape outside the floor, without area, or with invalid numbers
- The same id drawn twice
- A floor whose name belongs to a place of another kind

Furniture that crosses its room's edge is a warning only.

## Map update

Not stored. It holds lists of what will be added, renamed, moved, redrawn and taken off the map, the
changes to the drawing, conflicts, problems and the code. Once applied it is one `change` row with action
`plan.import`, made by the owner, and can be undone as today. After an undo, the next
comparison treats the app as the side that changed.
