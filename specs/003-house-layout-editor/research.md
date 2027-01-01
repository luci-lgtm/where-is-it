# Research: Draw Storage Places on the House Plan

Based on the code as of commit `e3ade13`. No open questions remain.

## Where the tool runs

- **Decision**: A second page in the `app` workspace, served by its own Vite settings in a Compose
  service on `127.0.0.1:5174`. A small Node request handler in the same process reads and saves files.
- **Rationale**: It reuses React, the map's drawing functions and the styles. One process and one port
  avoid access rules between two addresses. Vite builds only `app/index.html` by default, so the page
  cannot reach GitHub Pages.
- **Alternatives considered**: A page inside the app (would be published, and would need write access to
  files through the public server); a drawing program such as Inkscape (no link between shapes, rooms and
  places); one standalone HTML file (cannot save in place, duplicates the map code).

## Drawing library

- **Decision**: None. SVG with pointer events, as the map already does.
- **Rationale**: About 100 simple shapes; moving, resizing and turning rectangles is little code.
- **Alternatives considered**: Konva, React Flow, tldraw: each a large dependency with its own data model.

## Recognising the same place

- **Decision**: Store the app's place id in the file. A place without an id is matched by name inside its
  parent, as today.
- **Rationale**: Ids are never reused (migration 002), so an id is either the same place or gone.
  Name matching alone turns a rename into a second, empty place.
- **Alternatives considered**: Guessing renames from position (sometimes wrong, and items are at stake);
  a permanent key column in the database (the id already is one).

## Changes on both sides

- **Decision**: The file keeps `synced`, the places as they were at the last update. Name, parent and shape
  are each compared three ways: only the drawing changed → update the app; only the app changed → update
  the drawing; both changed differently → conflict. Rules are in [data-model.md](./data-model.md).
- **Rationale**: Without the third copy it is impossible to tell who changed what.
- **Alternatives considered**: The drawing always wins (loses renames made on a phone); reading the
  history to find out (complicated, same answer).

## Agreeing to an update

- **Decision**: The preview prints a code calculated from both files and the app's places. Applying needs
  that code, and is refused if either has changed since.
- **Rationale**: What is applied is what was shown. Stock changes do not affect the code, so normal use of
  the app does not get in the way.
- **Alternatives considered**: A yes/no question in the terminal (agents cannot answer it reliably);
  saved preview files (more state to clean up).

## Both floors in one update

- **Decision**: Read both files, then apply them in one transaction and one history entry.
- **Rationale**: Furniture moved to the other floor appears in one file and disappears from the other.
  Separately, the first import would see a duplicate or a removal.
- **Details**: Two places swapping names would break the unique-name rule halfway, so renamed places first
  take a temporary name. Undo replays the recorded steps backwards, so it passes through the same names.

## Database access

- **Decision**: The layout service opens the database file read-only, without running migrations. Only the
  `map` command writes to it.
- **Rationale**: Drawing works while the app's server is off, and needs no sign-in. Reading a WAL database
  still needs write access to its folder, so the volume is not mounted read-only.
- **Consequence**: Updates also work while the server is off. Open apps catch up when it returns.
- **Alternatives considered**: Going through the HTTP API (needs a Google sign-in and a running server).

## Protecting the local page

- **Decision**: Publish the port on `127.0.0.1` only. The service checks the `Host` header, refuses a
  foreign `Origin`, and accepts saves only as JSON. `house-plans/` and the database are mounted
  outside the folders Vite may serve.
- **Rationale**: Any website open in the same browser can send requests to localhost.
- **Alternatives considered**: A password (nothing more to protect from on a single-user laptop).

## Agent

- **Decision**: A project skill, `update-map`, that runs the preview, shows it, asks, and applies. It does not
  open the drawing files.
- **Rationale**: The result is calculated, not drawn by the model, so the same drawing always gives the same
  map (FR-013). The agent sees place names in the preview, but not coordinates.
