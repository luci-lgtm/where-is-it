# Feature Specification: Draw Storage Places on the House Plan

**Feature Branch**: `003-house-layout-editor`

**Created**: 2027-01-01

**Status**: Draft

**Input**: User description: "I would like to be able to add certain things in the house. for this I would need a possibility - even locally - to have a tool that lets me add things on the 2 floors (like cabinets, shelves etc) and then the agent can regenerate the app map from that footprint."

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Draw furniture on a floor (Priority: P1)

The owner opens the layout tool on their computer, picks one of the two floors and sees its walls,
doors and rooms. They add a cabinet where it stands, set its size, name it and save. The drawing is
still there the next time they open the tool.

**Why this priority**: The rooms are already drawn, but the furniture is missing and can only be added
by writing coordinates by hand. Without this there is nothing to update the map from.

**Independent Test**: Open a floor, add a cabinet and a shelf unit to a room, save, close the tool,
open it again and check that both are where they were left.

**Acceptance Scenarios**:

1. **Given** the two existing floor plans, **When** the owner opens the tool, **Then** they can switch
   between the floors and see each one's walls, doors, rooms and furniture already drawn.
2. **Given** a floor, **When** the owner adds a cabinet inside the kitchen and names it, **Then** it
   appears at the chosen position and size and belongs to the kitchen.
3. **Given** a drawn cabinet, **When** the owner moves, resizes, turns or renames it, **Then** the
   drawing shows the change and its real size in centimetres.
4. **Given** a cabinet, **When** the owner adds "Drawer 1" and "Drawer 2" inside it, **Then** both are
   listed under the cabinet without having to be drawn.
5. **Given** unsaved changes, **When** the owner undoes the last step, **Then** the drawing returns to
   how it was; **and When** they try to close the tool, **Then** they are warned.

---

### User Story 2 - Update the app's map from the drawing (Priority: P2)

The owner asks the agent to update the map. The agent checks the saved drawing, shows what will be
added, changed or taken off the map, and applies it once the owner agrees. The new furniture appears
in the app.

**Why this priority**: This brings the drawing into everyday use. It needs the drawing from Story 1.

**Independent Test**: Draw a cabinet, ask the agent to update the map, agree to the listed changes,
then open the app on a phone and put an item in the cabinet.

**Acceptance Scenarios**:

1. **Given** a saved drawing with a new cabinet, **When** the owner asks the agent to update the map,
   **Then** they see a list of the differences, and nothing in the app changes until they agree.
2. **Given** the owner agreed, **When** the update finishes, **Then** the cabinet is on the app's map,
   can hold items, and lights up when one of its items is opened from search.
3. **Given** a cabinet that holds items, **When** it is moved within its room or resized and the map is
   updated, **Then** all its items are still in it.
4. **Given** a drawing with a mistake, **When** the update is requested, **Then** nothing changes and
   the message names the floor, the place and the problem.
5. **Given** no agent available, **When** the owner follows the written steps, **Then** they can make
   the same update themselves.

---

### User Story 3 - Keep the drawing and the app in step (Priority: P3)

The owner renames, moves to another room or removes furniture that is already in use, and places
added in the app can be put on the plan. Nothing stored is lost.

**Why this priority**: The first drawing works without it, but a house changes, and by then the
furniture holds items.

**Independent Test**: Put items in a cabinet, rename it in the tool, update the map and check the items.
Then remove it from the drawing, update again and check that the items can still be found.

**Acceptance Scenarios**:

1. **Given** a cabinet that holds items, **When** it is renamed or moved to another room in the tool and
   the map is updated, **Then** it is the same cabinet with the same items, not a second one.
2. **Given** a place added in the app that is not on the plan, **When** the owner opens the tool, **Then**
   it is listed as not drawn yet and can be drawn without creating a duplicate.
3. **Given** a cabinet removed from the drawing, **When** the map is updated, **Then** it leaves the map,
   but it and its items stay in the app, and the owner is told it is still there.
4. **Given** a place renamed, moved or deleted in the app after the drawing was last brought up to date,
   **When** the map is updated, **Then** the owner sees the conflict and chooses, and neither version is
   silently overwritten.

### Edge Cases

- Furniture is drawn partly outside its room or the floor: the tool points it out, and the floor's outer
  edge cannot be crossed.
- Furniture stands across two rooms or overlaps another piece, such as a wall cabinet above a counter:
  overlap is allowed, and the owner chooses which room it belongs to.
- Two places in the same parent have the same name: the tool refuses the second name and says why.
- Furniture is too small to tap on a phone map: it can still be reached through its room's list.
- The app's server is off: drawing, saving and updating the map still work, and the app shows the new map
  once the server is back.
- The update is run twice without changes: the second run says there is nothing to change.
- Saving fails or the tool closes unexpectedly: the last saved drawing stays intact.

## Requirements *(mandatory)*

### Functional Requirements

**Drawing**

- **FR-001**: The owner MUST be able to open the tool on their own computer and edit either of the two
  floors, starting from the plans already in use.
- **FR-002**: The owner MUST be able to add furniture by choosing a common type (at least cabinet,
  shelf unit, wardrobe, drawer unit, fridge and a plain box), each with a sensible starting size.
- **FR-003**: The owner MUST be able to move, resize, turn, rename, duplicate and remove furniture, and
  type exact measurements in centimetres.
- **FR-004**: Each piece of furniture MUST belong to one room. The tool MUST suggest the room it is drawn
  in and let the owner change it.
- **FR-005**: The owner MUST be able to list drawers and shelves inside furniture by name, without
  drawing them.
- **FR-006**: The tool MUST help line furniture up with walls and other furniture.
- **FR-007**: The tool MUST offer undo and redo while drawing, and MUST warn before unsaved changes are
  lost.
- **FR-008**: Walls, doors and rooms MUST be shown but MUST NOT be changed by accident. Editing them is
  not part of this feature.
- **FR-009**: The tool MUST point out names used twice in the same parent and shapes outside the floor,
  and MUST NOT save a drawing that the map update would refuse.

**Updating the map**

- **FR-010**: The saved drawing MUST be enough for the agent to update the app's map without the owner
  describing anything again.
- **FR-011**: Before an update, the owner MUST see what will be added, changed and taken off the map, and
  nothing MUST be saved in the app until they agree.
- **FR-012**: An update MUST be applied completely or not at all, and MUST appear in the history and be
  undoable under the same rules as other changes.
- **FR-013**: The same update MUST be possible without an AI agent, by following written steps, and the
  same drawing MUST always give the same map.

**Keeping contents safe**

- **FR-014**: An update MUST NOT delete or move any item out of its place, or delete any place that is in
  the app.
- **FR-015**: A place that is moved, resized, renamed or given another room in the tool MUST remain the
  same place in the app, with its contents.
- **FR-016**: The tool MUST list places that are in the app but not drawn, and let the owner draw them.
- **FR-017**: When a place was changed in both the app and the drawing, System MUST show the conflict and
  let the owner choose.

**Privacy**

- **FR-018**: The tool and the drawings MUST stay on the owner's computer, reachable only from it, and
  MUST NOT be published with the interface or stored in the public repository.
- **FR-019**: The written steps MUST say that an AI agent reading the drawing sends room and furniture
  names and positions to its provider, and that the steps of FR-013 avoid this.

### Key Entities

- **Floor drawing**: one floor's size, walls, doors, rooms and furniture, kept on the owner's computer;
  the source for the app's map.
- **Furniture**: a storage place in one room, with a name, type, position, size and direction; may
  contain drawers and shelves.
- **Drawer or shelf**: a named place inside furniture, listed but not drawn.
- **Map update**: the differences between a drawing and the app, shown before they are applied and
  recorded in the history.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: The owner adds, places and names a piece of furniture in under 30 seconds.
- **SC-002**: The owner draws the furniture of a whole room, 6 pieces, in under 5 minutes without
  editing any file by hand.
- **SC-003**: After the owner agrees to an update, the new furniture is visible in the app within
  1 minute.
- **SC-004**: Across tests that move, resize, rename and remove furniture in use, 100% of items are still
  in the same place as before the update.
- **SC-005**: 100% of drawn furniture appears on the app's map in the same position and proportions as in
  the tool.
- **SC-006**: No update changes the app before the owner agrees.

## Assumptions

- "Locally" means that the tool runs on the owner's computer and is not part of the app on the phone.
  Only the owner uses it.
- The tool is made for a computer screen with a mouse. The constitution asks for every screen to be
  designed for a phone first (principle II), so the plan must record and justify this departure.
- "The agent" is the coding assistant that the owner already uses in this project. It applies the
  drawing; it does not invent or move furniture.
- The existing floor plans and plan import from
  [001-household-inventory](../001-household-inventory/spec.md) are the starting point. That import matches
  places by name only, so a renamed place would become a second one; FR-015 requires more.
- This feature completes that specification's open task T074, listing the storage places on both floors.
- The map stays a flat view from above. Shelves at different heights are told apart by name.
- Household members can still add, rename and move places in the app as they do now.
- Out of scope: the outdoor cabin, editing walls, doors and rooms, 3D views, reading furniture from
  photos or scans, and editing the drawing from a phone.
