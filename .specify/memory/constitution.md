# Where is it Constitution

## Core Principles

### I. Simplicity First

- The team MUST build the smallest thing that works.
- Every feature and every dependency MUST have a clear, stated need before it is added.

**Rationale**: Less code and fewer dependencies mean less to maintain and less to break.

### II. Phone First

- Every screen MUST be designed for a phone first, then adapted to larger screens.
- The interface MUST be modern and clear, and MUST NOT be plain.

**Rationale**: The app is used mostly from a phone, around the house.

### III. No Lock-In to an AI Model

- The AI model MUST be replaceable at any time.
- Search, stock, the shopping list and notifications MUST work without any AI model.

**Rationale**: Everyday use of the app cannot depend on one vendor, or on a model being
available.

### IV. Data Stays Home

- The database MUST live on the owner's laptop.
- Access from outside MUST go through a tunnel and MUST require login.

**Rationale**: Household data stays under the owner's control.

### V. AI Suggests, People Confirm

- Tags suggested by AI MUST NOT be saved until a person confirms them.
- Stock changes derived from voice or text instructions MUST NOT be saved until a person
  confirms them.

**Rationale**: An AI model can misunderstand, and a wrong record makes the app unreliable.

### VI. Shared and Traceable

- Every signed-in user MUST have full access.
- Every change MUST record who made it, what changed and when.

**Rationale**: The household trusts each other with the data; the history replaces
permissions as the way to understand what happened.

### VII. Tolerant Search

- Search MUST forgive typos.
- Search MUST use a lightweight search engine and MUST NOT use an AI model.

**Rationale**: Finding an item is the core of the app and must be fast and dependable.

### VIII. Tested Where It Matters

- Stock quantities, minimum stock rules and expiry alerts MUST have automated tests.

**Rationale**: Errors in these areas are easy to miss and lead to wrong shopping lists or
spoiled food.

### IX. Stay Within the MVP

The first version MUST NOT include:

- backups
- photo input
- a native mobile app
- lending
- recipes

**Rationale**: A small first version reaches real use sooner.

## Project Constraints

- All code, documents and the app interface MUST be written in English.

## Development Workflow

- Each feature specification and implementation plan MUST be checked against the Core
  Principles before implementation starts.
- A change that touches stock quantities, minimum stock rules or expiry alerts MUST include
  or update its automated tests, and those tests MUST pass before the change is accepted.
- Any departure from a principle MUST be recorded in the implementation plan with its reason
  and the simpler alternative that was rejected.

## Governance

This constitution takes precedence over other project practices and documents.

**Amendments**: An amendment MUST be written in this file, approved by the project owner,
and state what changed and why. It MUST also say what existing work needs to be updated.

**Versioning**: The version follows semantic versioning.

- MAJOR: a principle or governance rule is removed or redefined incompatibly.
- MINOR: a principle or section is added or materially expanded.
- PATCH: wording is clarified without changing meaning.

**Compliance review**: Every plan and every code review MUST verify compliance with the
Core Principles. A departure that is not recorded and justified MUST be fixed before the
change is accepted.

**Version**: 1.0.0 | **Ratified**: 2027-01-01 | **Last Amended**: 2027-01-01
