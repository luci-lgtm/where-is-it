# Local Layout Service

On `http://localhost:5174`, same address as the page. Not part of the app's server.

Every request needs a `Host` of `localhost:5174` or `127.0.0.1:5174`. A request with any other `Origin` gets
`403`. Errors have the same form as the app's: `{ "error": { "code", "message", "details" } }`.

## GET /api/layout

Both drawings, after matching them with the app's current places. Reading never writes to a file.

```jsonc
{
  "version": "9f2c…",        // of the files as read
  "floors": [ /* floor plan files; changes made only in the app are already taken over */ ],
  "undrawn": [{ "id": 40, "parent_id": 12, "level_id": 3, "kind": "furniture", "name": "Shelf" }],
  "conflicts": [
    { "id": 31, "field": "name", "before": "Cupboard", "drawing": "Tall cupboard", "app": "Pantry" }
  ],
  "app": "ready"             // or "missing": no database yet, drawing still works
}
```

`field` is `name`, `parent`, `shape` or `deleted`. A conflict also has `floor`, `place` and `text` for the
owner, `target` for `parent` (where the app has it, if drawn) and `gone` for `deleted` (ids inside that are
gone too). An `undrawn` entry also has `floor`, the index of its drawing.

## PUT /api/layout

Saves both floors. `content-type: application/json` is required.

```jsonc
{ "version": "9f2c…", "floors": [ /* both */ ] }
```

| Status | Code | When |
| --- | --- | --- |
| 200 | | Saved; returns the same as GET |
| 400 | `invalid_input` | A problem from the data model; `details` lists floor, place and reason. Nothing saved |
| 409 | `changed_elsewhere` | The files changed since `version`, for example in another tab. Nothing saved |
| 415 | `invalid_input` | Not JSON |

Walls, doors, rooms' shapes and floor sizes must equal those in the files; otherwise `400`. A room may only
differ, and a floor's name only change, where the app differs from the file.
Conflicts do not prevent saving; they prevent an update.
