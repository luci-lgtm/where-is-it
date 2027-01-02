# Tasks: In-App Dictation

**Input**: Design documents from `/specs/004-in-app-dictation/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/, quickstart.md

**Tests**: Included, because plan.md and quickstart.md ask for them. Write them first and see them fail.

**Organization**: Tasks are grouped by user story, so each story can be built and tested by itself.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependency on unfinished tasks)
- **[Story]**: The user story the task belongs to
- **Owner**: Needs the owner to do or approve something

Tests run in Docker, with the commands in quickstart.md. "The contract" is
`contracts/dictation-ui.md`; it holds the exact names and messages.

---

## Phase 1: Setup

No tasks: no new dependency, service or setting.

---

## Phase 2: Foundational

**Purpose**: The one piece that talks to the browser's recogniser

- [X] T001 Create `app/src/data/dictation.ts`: minimal types for the recogniser if TypeScript's DOM library lacks them; `canDictate()`, true when `SpeechRecognition` or `webkitSpeechRecognition` exists; and a function that starts one phrase (not continuous, interim results on) in a given language, reports the whole text heard so far, reports the end once with the contract's message or none, and returns a way to stop that keeps the words heard. Export the default for `Dictation.language` as defined in `data-model.md`

**Checkpoint**: The type check passes; nothing visible has changed

---

## Phase 3: User Story 1 - Speak without opening the keyboard (Priority: P1) 🎯 MVP

**Goal**: Tap the microphone in AI input, speak, see the words in the box, tap Continue

**Independent Test**: With the default language, dictate one sentence and reach "Is this right?"
without the keyboard opening

### Tests for User Story 1

- [X] T002 [US1] Create `app/tests/dictation.spec.ts` with a fake recogniser installed before the page loads and driven by the test. Cover: the microphone button has focus and the box does not; interim then final words appear; new words follow existing text; nothing is sent to `/api/assistant/interpret` before Continue; Continue leads to the review
- [X] T003 [US1] Add to `app/tests/dictation.spec.ts`: every message in the contract, each keeping the text; the 1000 character limit; each way listening ends in the contract, checking that the recogniser was stopped; and, with no recogniser, no microphone button and the box focused

### Implementation for User Story 1

- [X] T004 [US1] Add the microphone button to `app/src/components/Assistant.tsx`, per the contract: "Dictate" and "Stop", "Listening…" announced, words added after the existing text, and a change to the text clearing old proposals as typing does. Focus the button instead of the box when `canDictate()`
- [X] T005 [US1] In `app/src/components/Assistant.tsx`, stop listening on Continue, typing, closing the sheet and the page being hidden; ignore words that arrive after that; cut at the box's limit; and show the contract's messages
- [X] T006 [US1] Change the hint under the box in `app/src/components/Assistant.tsx`: where dictation is available, say that the browser's maker may receive the audio; elsewhere keep the keyboard microphone hint
- [X] T007 [P] [US1] Style the button and its listening state in `app/src/styles.css`: at least 48 px, both themes, not shown by colour alone, and no movement under reduced motion

**Checkpoint**: Dictation works in the browser's default language and can be used as it is

---

## Phase 4: User Story 2 - Speak Romanian or English (Priority: P2)

**Goal**: Choose the spoken language once; the phone remembers it

**Independent Test**: Choose each language, dictate, reload, and check that the choice is kept

### Tests for User Story 2

- [X] T008 [US2] Add to `app/tests/dictation.spec.ts`: the recogniser receives the chosen language; the choice survives a reload; a missing or invalid saved value gives the default; the switch is disabled while listening and absent without a recogniser

### Implementation for User Story 2

- [X] T009 [US2] Read and save `Dictation.language`, as defined in `data-model.md`, in `app/src/data/dictation.ts`; a browser that refuses storage still dictates
- [X] T010 [US2] Add the "Română / English" switch next to the microphone in `app/src/components/Assistant.tsx`, with its styles in `app/src/styles.css`

**Checkpoint**: Both stories work

---

## Phase 5: Polish & Cross-Cutting Concerns

- [X] T011 Extend `app/tests/readable.spec.ts` to check AI input with the microphone at rest, listening and showing a message
- [X] T012 [P] Update `README.md`: the app can listen, and the browser's maker may receive the audio
- [X] T013 [P] Mark FR-024 and FR-029 in `specs/001-household-inventory/spec.md`, and the Speech section of `specs/001-household-inventory/research.md`, as changed by this feature, with links
- [X] T014 Run both test commands in `specs/004-in-app-dictation/quickstart.md` and fix what fails, including existing tests that relied on the box having focus
- [ ] T015 **Owner**: after publishing, do the phone steps in `specs/004-in-app-dictation/quickstart.md` and record the results there, including how many of the 10 sentences in each language were right

---

## Dependencies & Execution Order

- T001 blocks everything else.
- US1: T002 → T003 (same file), then T004 → T005 → T006 (same file). T007 can run beside them.
- US2 comes after US1, because its switch sits beside the microphone: T008 → T009 → T010.
- T011 needs US2. T012 and T013 can be done at any time after US1. T014 is last before publishing;
  T015 needs the published app.

## Parallel Examples

- US1: T007 (`styles.css`) beside T004 (`Assistant.tsx`).
- US2: none; each task needs the one before it.
- Polish: T012 and T013 together.

## Implementation Strategy

1. **MVP**: T001 to T007. A short phone check here would show early whether Chrome hears Romanian
   well enough, if the phone is set to Romanian.
2. Add US2, which is needed for a household that speaks both languages.
3. Polish, run all tests, publish, then the owner's phone check.
