# Floor Plan File

`house-plans/floor-0.json` and `house-plans/floor-1.json`. Ignored by git. Measured in centimetres from the
top left corner. The schema is in `shared/floor-plan.ts`; unknown fields are refused. Fields marked new are
optional, so today's files remain valid.

```jsonc
{
  "kind": "level",
  "name": "Floor 1",
  "order": 1,
  "size": [1000, 800],
  "walls": [[[0, 0], [1000, 0]]],
  "doors": [[[250, 500], [340, 500]]],
  "places": [
    {
      "id": 12,                       // new
      "name": "Kitchen",
      "kind": "room",
      "shape": [[0, 0], [600, 0], [600, 500], [0, 500]],
      "places": [
        {
          "id": 31,
          "name": "Cupboard",
          "kind": "furniture",
          "type": "cabinet",          // new: cabinet, shelves, wardrobe, drawers, fridge, box
          "shape": [[20, 20], [100, 20], [100, 80], [20, 80]],
          "places": [{ "id": 32, "name": "Drawer 1", "kind": "compartment" }]
        }
      ]
    }
  ],
  "synced": [                         // new: written by the update and the editor, not by hand
    { "id": 31, "parent_id": 12, "name": "Cupboard", "shape": [[20, 20], [100, 20], [100, 80], [20, 80]] }
  ]
}
```

Files are written to a temporary file in the same folder and then renamed, so an interrupted save leaves the
last one intact.
