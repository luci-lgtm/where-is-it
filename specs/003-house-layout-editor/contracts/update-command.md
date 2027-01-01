# Map Update Command

Replaces the one-file import command in [001's quickstart](../../001-household-inventory/quickstart.md).

## Preview

```bash
docker compose run --rm map
```

Reads `floor-0.json` and `floor-1.json`. Changes nothing.

```text
Add
  Floor 1 › Kitchen › Tall cupboard (furniture)
Rename
  Floor 1 › Kitchen › Shelf → Spice shelf
Take off the map (stays in the app)
  Floor 0 › Hall › Old wardrobe, 4 items

To apply exactly this: docker compose run --rm map apply 7c1e90ab
```

Headings: Add, Rename, Move, Redraw, Take off the map, Update the drawing. Empty ones are left out.

## Apply

```bash
docker compose run --rm map apply 7c1e90ab
```

Applies both floors in one transaction, then writes the new ids and `synced` to the files.

## Results

| Exit code | Output | Meaning |
| --- | --- | --- |
| 0 | The list and a code | Preview with something to do |
| 0 | `Nothing to change` | The app and the drawings agree |
| 0 | `Updated the house map` | Applied |
| 1 | Floor, place and reason | A problem in a drawing |
| 1 | The conflicts, and "Choose in the layout page, then save" | Conflicts remain |
| 1 | `The drawing or the app changed since the preview. Preview it again.` | Old or wrong code |
| 1 | `The map was updated, but the drawings could not be saved. Run the preview again.` | Applied; the next update repairs the files |

## Agent skill `update-map`

1. Run the preview and show its output in full.
2. On an error, explain it and stop. Conflicts are chosen by the owner in the layout page.
3. Ask whether to apply it. Apply only after a clear yes to that list.
4. If the code is refused, go back to step 1 and ask again.
5. Report the result. Never edit the drawing files or the database.
