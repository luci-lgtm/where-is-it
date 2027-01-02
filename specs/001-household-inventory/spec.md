# Feature Specification: Where is it, Household Inventory (First Version)

**Feature Branch**: `001-household-inventory`

**Created**: 2027-01-01

**Status**: Draft

**Input**: User description: "Have a look at this specification (it's romanian but ingest it in english) @docs/plan.md"

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Find where something is (Priority: P1)

A household member signs in, records places and items, then searches for an item on their phone
and reads exactly where it is, for example "Floor 1, Kitchen, Cupboard, Drawer 2".

**Why this priority**: This is the reason the app exists. It is useful with nothing else built.

**Independent Test**: Sign in, create nested places, add an item, search for it with a typo and
open its place.

**Acceptance Scenarios**:

1. **Given** a person whose address is on the access list, **When** they sign in with their
   Google account, **Then** they see the household inventory.
2. **Given** a person whose address is not on the access list, **When** they try to sign in,
   **Then** access is refused and no household data is shown.
3. **Given** a stapler stored in a drawer, **When** a person searches "stap" or misspells the
   name, **Then** the stapler appears with its full place path.
4. **Given** a search result, **When** the person taps it, **Then** the item's place opens.
5. **Given** items with tags, **When** the person filters by a tag, **Then** only items with that
   tag are listed.
6. **Given** several selected items, **When** the person moves them to another place, **Then**
   all are in the new place and an "Undo" option is offered.

---

### User Story 2 - Track stock and shopping (Priority: P2)

A household member changes quantities in one or two taps. Products that fall below their minimum
appear on the shopping list, and ticking off a purchase puts the stock back.

**Why this priority**: It turns a static catalogue into something used every day.

**Independent Test**: Set a minimum on a product, lower its quantity, check the shopping list,
tick the product off and check the stock.

**Acceptance Scenarios**:

1. **Given** milk with a minimum of 2 litres and a stock of 2 litres, **When** a person lowers
   the stock, **Then** milk appears on the shopping list.
2. **Given** milk on the shopping list, **When** a person ticks it off with the bought quantity,
   **Then** the stock increases by that quantity and an "Undo" option is offered.
3. **Given** any product, **When** a person adds it to the shopping list by hand, **Then** it
   appears on the list even if it has no minimum.
4. **Given** two signed-in people, **When** one changes a quantity, **Then** the other sees the
   new value without reloading.

---

### User Story 3 - Be warned about expiry and low stock (Priority: P3)

A household member receives a notification when food is about to expire or has expired, and when
a product drops below its minimum.

**Why this priority**: It prevents waste and missed purchases, and depends on stock tracking.

**Independent Test**: Turn on notifications on a phone, add food that expires soon and lower a
product below its minimum.

**Acceptance Scenarios**:

1. **Given** notifications turned on, **When** a product is 3 days from expiry, **Then** the
   person is notified, and again on the day it expires.
2. **Given** notifications turned on, **When** a product drops below its minimum, **Then** the
   person is notified that it was added to the shopping list.
3. **Given** food close to expiry, **When** a person opens the home screen, **Then** it is listed
   under what expires soon.

---

### User Story 4 - See who changed what (Priority: P4)

A household member opens the history and sees who made each change, what changed and when.

**Why this priority**: Everyone can change everything, so the history is how mistakes are traced.
Changes are recorded from the first story; this story makes them visible.

**Independent Test**: Make changes with two accounts, then filter the history by person and item.

**Acceptance Scenarios**:

1. **Given** changes made by several people, **When** a person opens the history, **Then** each
   entry shows who, what and when.
2. **Given** the history, **When** a person filters by person or item, **Then** only matching
   entries are shown.

---

### User Story 5 - See the place on a house map (Priority: P5)

A household member sees floor plans with storage places marked, and the searched item's place
lights up.

**Why this priority**: It gives the app its character and speeds up finding, but the written path
already answers the question.

**Independent Test**: Search for items on each floor and in the outdoor cabin and check that the
right place is highlighted.

**Acceptance Scenarios**:

1. **Given** an item in a room on floor 1, **When** a person opens it from search, **Then** the
   map shows floor 1 with that place highlighted.
2. **Given** the home screen, **When** a person switches level or taps a room, **Then** that
   level or room is shown. The cabin appears separately from the two floors.

---

### User Story 6 - Add by voice or text, with AI help (Priority: P6)

A household member writes or says "I put two litres of milk in the fridge, it expires on the
10th", checks what the app understood and confirms. When adding an item by hand, they can accept
suggested tags with one tap.

**Why this priority**: A convenience on top of manual entry. Everything else works without it.

**Independent Test**: Give an instruction, confirm it and check the stock. Then turn the AI model
off and check that the rest of the app still works.

**Acceptance Scenarios**:

1. **Given** an instruction, **When** the app interprets it, **Then** it shows the intended
   change and saves nothing until the person confirms.
2. **Given** an interpretation the person rejects, **When** they cancel, **Then** nothing changes.
3. **Given** a new item, **When** tags are suggested, **Then** only the confirmed tags are saved.
4. **Given** no AI model available, **When** the person uses search, manual entry, stock,
   shopping or notifications, **Then** all of them work normally.

### Edge Cases

- The home computer is off, asleep or offline: the app says it is not responding and does not
  pretend a change was saved.
- A search matches several items with the same name: each result shows its own place path.
- A person deletes or moves a place that still holds items or other places: deletion is blocked
  until it is empty; moving takes its contents with it.
- A quantity would go below zero: it stays at zero.
- Two people change the same quantity at nearly the same time: both changes are applied and both
  appear in the history.
- An instruction names an unknown or ambiguous place or item: the app asks the person to choose
  or correct it before confirming.
- A product already on the shopping list drops further: it is not listed twice.
- The same product exists with two different expiry dates: each is tracked and alerted
  separately.
- A person's address is removed from the access list while signed in: they lose access.
- A place has no items: the app tells the person what to do next.

## Requirements *(mandatory)*

### Functional Requirements

**Access**

- **FR-001**: System MUST let people sign in with their own Google account, and only if their
  address is on the access list.
- **FR-002**: System MUST NOT return any household data to someone who is not signed in and
  allowed.
- **FR-003**: Every allowed person MUST be able to see and do everything, including managing
  places and the access list.

**Places and items**

- **FR-004**: Users MUST be able to create, rename, move and delete places nested inside each
  other (level, room, furniture, drawer or shelf), including a separate outdoor cabin.
- **FR-005**: Users MUST be able to add, edit and delete items with a name, place, quantity with
  unit, and tags.
- **FR-006**: Food items MUST optionally accept an expiry date and a minimum stock.
- **FR-007**: Users MUST be able to change a quantity without opening a form.
- **FR-008**: Users MUST be able to move several items at once from one place to another.
- **FR-009**: System MUST offer "Undo" after a delete, a move or a shopping tick.

**Search**

- **FR-010**: Search MUST be reachable from every screen and show each result's full place path.
- **FR-011**: Search MUST tolerate typos, missing diacritics and incomplete words, and MUST NOT
  rely on an AI model.
- **FR-012**: Users MUST be able to filter items by tag.

**Map**

- **FR-013**: System MUST show a plan for each level with rooms and storage places, and the
  cabin separately.
- **FR-014**: System MUST highlight an item's place on the map when it is opened from search.

**Stock and shopping**

- **FR-015**: System MUST add a product to the shopping list automatically when its total stock
  across all places drops below its minimum, without duplicating it.
- **FR-016**: Users MUST be able to add products to the shopping list and change the quantity to
  buy.
- **FR-017**: Ticking off a purchase MUST increase the product's stock by the bought quantity.

**Notifications**

- **FR-018**: System MUST notify about products 3 days before expiry and on the day of expiry.
- **FR-019**: System MUST notify when a product is added to the shopping list for being below
  its minimum.
- **FR-020**: Each person MUST be able to turn notifications on or off on their own phone.

**Shared use and history**

- **FR-021**: Changes MUST appear for other signed-in people without reloading.
- **FR-022**: System MUST record who made every change, what changed and when, including changes
  made by voice or text instruction.
- **FR-023**: Users MUST be able to view the history and filter it by person or item.

**Voice, text and AI**

- **FR-024**: Users MUST be able to give written instructions from a phone or laptop. Speaking is done
  with the phone keyboard's own voice typing; the app has no recorder. *Replaced by
  [004-in-app-dictation](../004-in-app-dictation/spec.md): AI input can listen, through the browser's
  speech recognition.*
- **FR-025**: System MUST show what it understood and MUST save nothing until the person
  confirms.
- **FR-026**: System MAY suggest tags for a new item and MUST save only confirmed ones.
- **FR-027**: The AI model MUST be selectable in settings and replaceable at any time.
- **FR-028**: Search, manual entry and tagging, stock, shopping and notifications MUST work
  without any AI model.
- **FR-029**: The AI model MUST run on the owner's computer. The app MUST NOT send
  instructions or item names to an online AI service. Voice typing belongs to the phone's keyboard,
  which may send audio to its maker (accepted on 2027-01-01). *Limited by
  [002-claude-mcp-server](../002-claude-mcp-server/spec.md): this is about the app's own AI input. A person who
  connects Claude chooses to let it read the inventory online.* *Extended by
  [004-in-app-dictation](../004-in-app-dictation/spec.md): the browser's maker may also receive the
  audio of dictation in the app.*
- **FR-030**: Only the app's own text input may use the assistant. The first version
  MUST NOT give external assistants access to the inventory. *Replaced by
  [002-claude-mcp-server](../002-claude-mcp-server/spec.md): each person can connect Claude.*

**Interface and data**

- **FR-031**: Every screen MUST be designed for phone use first and adapt to larger screens, with
  the main actions within thumb reach.
- **FR-032**: Changing a quantity, ticking off and starting to add MUST each take at most two
  taps.
- **FR-033**: The interface MUST be in English and offer a light and a dark theme.
- **FR-034**: Household data MUST be stored on the owner's computer.
- **FR-035**: Before creating a product, by hand or by instruction, System MUST check for existing
  products with a similar name and let the person use the existing one or create a new one.
- **FR-036**: Floor plans MUST be visible only to signed-in people and MUST NOT be published with
  the interface.

### Key Entities

- **Person**: an allowed household member, identified by email address, with their own
  notification choice.
- **Place**: a level, room, piece of furniture, drawer or shelf; may contain places and items;
  may have a position on a level's plan.
- **Item**: something stored in one place, with name, quantity, unit, tags and optional expiry
  date.
- **Product stock rule**: the minimum total stock for a product that may be held in several
  places.
- **Tag**: a label used to group and filter items.
- **Shopping list entry**: a product to buy, with quantity, ticked state and whether it was added
  by hand or automatically.
- **Change record**: who changed what, when and how (by hand or by instruction).

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: A person finds a recorded item's location within 10 seconds of opening the app.
- **SC-002**: Search returns the intended item in the first 3 results for at least 95% of queries
  with one typo or an incomplete word of 4 or more letters.
- **SC-003**: Search results appear within 1 second with 2,000 recorded items.
- **SC-004**: A new item with name, place and quantity is added in under 30 seconds.
- **SC-005**: A change made by one person is visible to others within 5 seconds.
- **SC-006**: 100% of products that drop below their minimum appear on the shopping list.
- **SC-007**: 100% of changes appear in the history with person and time.
- **SC-008**: No stock change from an instruction is ever saved without confirmation.

## Assumptions

- One household with a handful of people, and one shared inventory.
- The house has two floors and a small outdoor cabin. The floors are drawn from the owner's two
  scanned PDFs; until then, rooms are simple rectangles. The cabin has no scan.
- A minimum stock applies to the total of a product across all places.
- Expiry alerts are sent 3 days ahead and on the day of expiry.
- Notifications are chosen per person, per phone.
- The first access list address is the owner's; the others are added in settings.
- The app is reachable from outside only while the owner's computer is on, connected and awake.
- The app needs a connection to the owner's computer; offline use is not supported.
- On some phones, notifications require adding the app to the home screen.
- Technology and hosting choices from the source plan are left to the planning phase.
- The owner's computer can run a suitable local model; which one is chosen during planning.
- Out of scope: external assistant access (since added by
  [002-claude-mcp-server](../002-claude-mcp-server/spec.md)), backups, photo input, a native mobile app, lending, recipes and QR codes.
