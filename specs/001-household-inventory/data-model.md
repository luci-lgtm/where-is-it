# Data Model

The spec's "Item" is split in two: a **product** is what something is, and a **stock entry** is how
much of it is in one place. Milk in two places is one product with two entries. A stapler is one
product with one entry.

Quantities are whole numbers of thousandths (1.5 litres = 1500) to avoid rounding errors. Times are
UTC; expiry dates are plain dates. Tables whose names must be unique "ignoring case and diacritics"
also store a `name_key` without them. Every recorded table, including product_tag, has an `id`.

## person

| Field | Rules |
| --- | --- |
| id | |
| email | Lowercase, unique |
| google_sub | Set on first login, unique, then used to identify the person |
| name, picture_url | From Google |

The first person comes from `OWNER_EMAIL`. The last person cannot be removed. Removing a person
ends their sessions, live streams and notifications; the history keeps their name.

## session

`token_hash` (unique), `person_id`, `expires_at` (90 days after last use).

## place

| Field | Rules |
| --- | --- |
| id | |
| parent_id | Empty only for levels and the cabin |
| kind | `level`, `cabin`, `room`, `furniture`, `compartment` (drawer or shelf) |
| name | Required; unique among siblings, ignoring case and diacritics |
| sort_order | |
| shape | Optional polygon in the level's coordinates |
| plan | Levels and cabin only: size, walls and doors |

- A place cannot be moved inside itself or its own contents.
- It can be deleted only when it has no places and no stock entries.
- On the map, a place without a shape highlights its nearest parent that has one.
- Updating the map from the floor plans matches places by id, or else by name inside their parent, so
  they keep their contents. Places taken off a drawing stay, without a shape. See
  [003's data model](../003-house-layout-editor/data-model.md).
- A place moved to another level loses its shape, and so does everything inside it.

## product

| Field | Rules |
| --- | --- |
| id | |
| name | Required; unique ignoring case and diacritics |
| unit | `piece`, `pack`, `kg`, `g`, `l`, `ml`; default `piece` |
| is_food | Enables expiry and minimum in the form |
| minimum | Optional, above zero |
| last_place_id | Suggested place when restocking |

The unit cannot change while stock exists.

## stock_entry

`id`, `product_id`, `place_id`, `quantity` (zero or more), `expires_on` (optional).

- One entry per product, place and expiry date. Adding the same combination increases it.
- An entry that reaches zero is removed. The product stays, and so does its minimum.

## tag, product_tag

Tag names are unique, ignoring case and diacritics. A product has any number of tags.

## shopping_entry

| Field | Rules |
| --- | --- |
| product_id | At most one open entry per product |
| quantity | To buy, above zero |
| origin | `automatic` or `manual` |
| ticked_at, ticked_by | Empty while open |

States:

- **Created automatically** when a change moves the product's total from at or above the minimum to
  below it, when a minimum is set above the current total, or when a ticked purchase still leaves
  the product short. Quantity is the minimum minus the total. An existing open entry is not
  duplicated; if it is automatic, its quantity follows what is missing.
- **Removed automatically** when the total is back at the minimum, if origin is `automatic`.
- **Editing** an automatic entry's quantity makes it `manual`.
- **Ticked** with bought quantity, place and optional expiry date; stock increases by that amount.

## change

| Field | Rules |
| --- | --- |
| id | Also the revision number for live updates |
| person_id, person_name | Who |
| at | When |
| source | `manual` or `assistant`; also `claude` since [002-claude-mcp-server](../002-claude-mcp-server/data-model.md) |
| action | Action name from [contracts/actions.md](./contracts/actions.md) |
| summary | Readable text, for example "Milk: 2 l → 1 l in Fridge" |
| rows | Every affected row, before and after |
| undoes_id | Set when this change undoes another |

Written in the same transaction as the change itself and never edited. Changes to people, settings
and floor plans are recorded too. An import is recorded under the owner.

**Undo** restores the "before" rows, as a new change. Rows written by the minimum rule are marked
`derived`: undo does not restore them but applies the rule again. Quantities are restored by the difference, so
someone else's later change is kept. If a row can no longer be restored, undo is refused with a
reason. So is an undo that would leave nobody with access.

## push_subscription

`person_id`, `endpoint` (unique), keys. One per device. Deleted when the push service reports it
gone. This is a device preference, so it is not in the history.

## sent_notification

Unique on stock entry, expiry date and `kind` (`soon` or `expired`). Prevents repeats. Written only
when at least one device received the message; otherwise the next check tries again.

- `soon`: 1 to 3 days left.
- `expired`: on the day of expiry or later.
- If both are due, only `expired` is sent.

## setting

Key and value: the AI model name.
