# Feature Specification: Control the Inventory from Claude

**Feature Branch**: `002-claude-mcp-server`

**Created**: 2027-01-01

**Status**: Draft

**Input**: User description: "I want to implement an MCP server so that Claude, even the first version of it, can give instructions for the app."

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Ask Claude about the house (Priority: P1)

A household member connects Claude to the app with their own account, then asks "Where is the
stapler?", "How much milk is left?" or "What expires this week?" and gets an answer from the
household's real data.

**Why this priority**: Everything else needs the connection. Answering questions is useful on its
own and cannot damage any data.

**Independent Test**: Connect Claude with an allowed account, ask where a recorded item is, and
compare the answer with the app. Then try with an account that is not on the access list.

**Acceptance Scenarios**:

1. **Given** a person on the access list, **When** they connect Claude and sign in, **Then** Claude
   can read the household inventory on their behalf, from their phone as well as a computer.
2. **Given** a person who is not on the access list, **When** they try to connect Claude, **Then**
   access is refused and no household data is returned.
3. **Given** a stapler stored in a drawer, **When** the person asks Claude where it is, even with a
   typo, **Then** Claude gets its full place path, the same one the app shows.
4. **Given** milk kept in two places with different expiry dates, **When** the person asks how much
   is left, **Then** Claude gets the quantity, place and expiry date of each.
5. **Given** products on the shopping list, **When** the person asks what to buy, **Then** Claude
   gets the same list as the app.

---

### User Story 2 - Tell Claude what changed (Priority: P2)

A household member tells Claude "I put two litres of milk in the fridge, it expires on the 10th",
checks the exact change and confirms it. The app shows it straight away.

**Why this priority**: This is the instruction-giving the feature is for. It builds on the
connection and lookups of Story 1.

**Independent Test**: Give Claude an instruction, check that nothing is saved before confirming,
confirm, and check the stock and history in the app.

**Acceptance Scenarios**:

1. **Given** an instruction, **When** Claude prepares the change, **Then** the person sees the item,
   quantity, place and date, and nothing is saved until they confirm.
2. **Given** a prepared change, **When** the person rejects it, **Then** nothing changes.
3. **Given** a confirmed change, **When** it is saved, **Then** everyone with the app open sees it
   without reloading, and the shopping list follows the minimum stock rules as usual.
4. **Given** an instruction with several changes, **When** one of them cannot be saved, **Then**
   none are saved and Claude is told why.
5. **Given** milk in the fridge and in the pantry, **When** the person says "I used a litre of milk",
   **Then** Claude looks up what is there first and asks which one, instead of choosing.
6. **Given** an instruction that depends on what is in the house, such as "add to the list whatever
   we are almost out of", **When** Claude handles it, **Then** it reads the current stock and prepares
   changes based on it.
7. **Given** an instruction that names a new product similar to an existing one, **When** Claude
   prepares it, **Then** the person chooses the existing product or a new one.

---

### User Story 3 - See and undo what came from Claude (Priority: P3)

A household member opens the history, sees which changes came through Claude and for whom, and
undoes a wrong one.

**Why this priority**: It makes mistakes easy to find and reverse. The history and undo already
exist; this adds where the change came from.

**Independent Test**: Save one change by hand, one with the app's own AI input and one through
Claude, then tell them apart in the history and undo the last one.

**Acceptance Scenarios**:

1. **Given** a change made through Claude, **When** anyone opens the history, **Then** it shows the
   person, the time, what changed and that it came through Claude.
2. **Given** that change, **When** someone undoes it in the app, **Then** it is reversed under the
   same rules as any other change.

---

### User Story 4 - Disconnect Claude (Priority: P4)

A household member sees that Claude is connected to their account and disconnects it from the app.

**Why this priority**: A lasting connection to household data must be possible to end. Until this
exists, removing the person from the access list also ends it.

**Independent Test**: Connect Claude, disconnect it in settings, and ask Claude a question again.

**Acceptance Scenarios**:

1. **Given** a connected Claude, **When** the person disconnects it in settings, **Then** its next
   request is refused, while the person stays signed in to the app.
2. **Given** a connected Claude, **When** the person is removed from the access list, **Then** its
   next request is refused.

### Edge Cases

- The owner's computer is off or offline: Claude reports that the app cannot be reached and does not
  claim that anything was saved.
- An item or place name is unknown or matches several: Claude gets the possible matches, each with
  its full path, and nothing is guessed or saved.
- The affected stock, item or place changes between preparing and confirming: nothing is saved, and
  Claude gets the current state so that it can prepare the change again.
- The same confirmed change is sent twice, for example after a lost connection: it is saved once.
- More is used than is left: the quantity stays at zero, as in the app.
- An item name or other household text contains something that reads like an instruction: it is
  returned as data, marked as such, and Claude is told not to act on it.
- The app's own language model is off: Claude still works, and the other way round.

## Requirements *(mandatory)*

### Functional Requirements

**Connection and access**

- **FR-001**: Each person MUST be able to connect Claude by signing in with the same account they
  use for the app, without copying passwords or secret codes.
- **FR-002**: System MUST refuse every request from Claude that does not belong to a connected
  person who is on the access list at that moment.
- **FR-003**: The connection MUST work from Claude on a phone, on the web and on a computer, inside and
  outside the house, for every person on the access list.
- **FR-004**: Each person MUST be able to see in settings whether Claude is connected to their
  account, and disconnect it without being signed out of the app.

**Questions**

- **FR-005**: Claude MUST be able to find items by name with the same tolerance for typos, missing
  diacritics and incomplete words as the app's search, and get each match's full place path.
- **FR-006**: Claude MUST be able to read quantities, units, expiry dates, tags, minimum stock, the
  list of places, what has expired or expires soon, and the shopping list.
- **FR-007**: Claude MUST NOT be able to read the access list, people's email addresses, floor plan
  drawings or sign-in secrets.

**Instructions**

- **FR-008**: Claude MUST be able to prepare these changes: add stock, use some, correct a count,
  move, set an expiry date, create a product, delete a product, add to the shopping list, and tick
  off a purchase.
- **FR-009**: Claude MUST NOT be able to change places, the access list or settings.
- **FR-010**: Changes MUST be confirmed in the Claude conversation. Preparing a change MUST save
  nothing and MUST return exactly what will change. Saving MUST be a separate step that accepts only
  a prepared change, is marked as changing data so that Claude can ask for permission, and tells
  Claude to get the person's confirmation first.
- **FR-011**: Changes confirmed together MUST be saved all or none, and only once.
- **FR-012**: Changes from Claude MUST follow the same rules as changes made in the app, including
  quantities, minimum stock, similar product names, notifications and live updates.
- **FR-013**: When a request cannot be carried out, System MUST give a reason clear enough for
  Claude to explain it or ask the person for what is missing.

- **FR-019**: Claude MUST be told to read the relevant items, places and stock before preparing a
  change, and to ask the person when what it finds leaves any doubt.
- **FR-020**: A prepared change MUST point to the exact existing item, stock and place that Claude
  read, not only to their names. System MUST refuse one that points to something that does not exist,
  and MUST NOT guess. A new product MUST be stated as new.
- **FR-021**: A prepared change MUST show the current state next to the result, for example "Milk,
  Fridge: 2 l → 1 l".
- **FR-022**: System MUST refuse to save a prepared change if what it affects has changed since it was
  prepared.

**History and independence**

- **FR-014**: System MUST record each change from Claude with the person, the time and what changed,
  marked as coming through Claude and distinct from the app's own AI input.
- **FR-015**: Changes from Claude MUST be undoable from the app like any other change.
- **FR-016**: Every existing function of the app MUST keep working without Claude, and the app's own
  AI input MUST stay local.
- **FR-017**: The app MUST tell the person, before they connect, that what Claude reads and what they
  write to it leaves the house and is processed by Claude's provider.
- **FR-018**: System logs MUST NOT contain item names, instructions or sign-in secrets from Claude's
  requests.

### Key Entities

- **Claude connection**: a person's permission for Claude to act for them; when it was made and
  whether it is active.
- **Prepared change**: one or more changes waiting for confirmation, shown in full before saving.
- **Change record**: the existing history entry, which can now also come through Claude.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: An allowed person connects Claude in under 3 minutes by following the written steps.
- **SC-002**: For a set of 20 questions about recorded items, Claude's answers match the app in at
  least 19.
- **SC-003**: For a set of 20 everyday instructions in English and Romanian, at least 18 are prepared
  correctly on the first try.
- **SC-004**: Across the 20 instructions of SC-003, Claude shows the change and asks before saving
  every time, and a save that was not prepared first is always refused.
- **SC-005**: A confirmed change is visible in the open app within 5 seconds.
- **SC-006**: 100% of changes from Claude appear in the history with the person, time and origin.
- **SC-007**: After disconnecting, or removal from the access list, 100% of Claude's requests are
  refused.
- **SC-008**: For a set of 10 ambiguous instructions, Claude asks the person every time instead of
  choosing.

## Assumptions

- "Even the first version" means that the app's first version should already include this. It replaces
  FR-030 of [001-household-inventory](../001-household-inventory/spec.md), which ruled out external
  assistants, and the matching out-of-scope line.
- FR-029 of that specification still applies to the app's own AI input. Connecting Claude is an
  exception that each person chooses, because Claude runs online.
- The database stays on the owner's computer. Claude gets only the answers to its requests.
- Claude may prepare the same kinds of change as the app's own AI input; places, people and settings
  are changed only in the app.
- Each person uses their own Claude account, on a plan that allows outside connections.
- The app cannot verify that a person agreed: it relies on Claude to ask, and a person can set Claude
  to stop asking for permission. The owner accepted this on 2027-01-01; history and undo are the
  safety net. The plan must check this against principle V of the constitution.
- Claude reaches the app through its existing public address, so only while the owner's computer is
  on and connected.
- Claude understands the language; the app's local model is not used for these requests.
- The connection follows an open standard (MCP, as requested), so the app does not depend on Claude.
  Only Claude is tested.
- Out of scope: Claude acting on its own or on a schedule, Claude inside the app's interface, photos,
  and everything the first version already leaves out.
