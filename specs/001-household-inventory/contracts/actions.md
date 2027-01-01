# Contract: Actions

Every change to household data is an action. Buttons send them directly. The assistant proposes
them, and the app sends them after the person confirms. Undo applies to any of them.

Schemas live in `shared/actions.ts`. All fields are checked on the server.

| Action | Fields | Assistant may propose |
| --- | --- | --- |
| `product.create` | name, unit, is_food, minimum?, tags, allow_similar? | Yes |
| `product.update` | id, changed fields | No |
| `product.delete` | id | Yes |
| `stock.add` | product_id, place_id, quantity, expires_on? | Yes |
| `stock.adjust` | entry_id, difference | Yes |
| `stock.set` | entry_id, quantity | Yes |
| `stock.set_expiry` | entry_id, expires_on or empty | Yes |
| `stock.move` | entry_ids, place_id | Yes |
| `stock.remove` | entry_id | No |
| `place.create` | parent_id?, kind, name | No |
| `place.update` | id, name?, parent_id?, sort_order?, shape? | No |
| `place.delete` | id | No |
| `shopping.add` | product_id, quantity | Yes |
| `shopping.update` | id, quantity | No |
| `shopping.tick` | id, quantity, place_id, expires_on? | Yes |
| `shopping.remove` | id | No |
| `person.add` | email | No |
| `person.remove` | id | No |
| `setting.update` | key, value | No |

Rules:

- Quantities change by a difference, so two people tapping at once both count. A result below zero
  becomes zero. The exception is `stock.set`, for somebody who counted what is there.
- The assistant proposes `product.delete` only for an item with exactly the name given; otherwise the
  person chooses it. Like every action, it can be undone.
- `stock.adjust` with no entry chosen is not valid. When a product has several entries, the
  assistant proposes the one that expires first and the person can change it.
- `product.create` fails with `similar_products` and a list when a similar name exists, unless
  `allow_similar` is true. An identical name always fails.
- `stock.set_expiry` and `stock.move` join an entry with one that has the same product, place and
  date, and return the id of the entry that is left.
- Actions sent together succeed or fail together. Later ones can use the product created by an
  earlier one, as `"$0"` for the first action's result.
