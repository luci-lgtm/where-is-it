---
name: update-map
description: Update the app's map from the furniture drawn in the layout page. Use when the owner asks to update, refresh or regenerate the house map.
---

# Update the map

The command calculates the differences. Your part is to show them, ask, and apply.

1. Run `docker compose run --rm map` and show the owner its list in full.
2. If it prints `Nothing to change`, say so and stop. On an error, explain it and stop. Conflicts are
   chosen by the owner in the layout page.
3. Ask whether to apply exactly that list. Apply only after a clear yes to it:
   `docker compose run --rm map apply CODE`, with the code from the preview.
4. If the code is refused, go back to step 1 and ask again.
5. Report the result.

Never open or edit the drawing files in `house-plans/`, and never touch the database any other way.

The preview holds room and furniture names, which reach the AI provider when an agent runs it. An owner
who wants to keep them on the laptop can run the two commands themselves; see
`specs/003-house-layout-editor/quickstart.md`.
