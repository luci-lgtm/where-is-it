# Feature Specification: In-App Dictation

**Feature Branch**: `004-in-app-dictation`

**Created**: 2027-01-02

**Status**: Draft

**Input**: User description: "can we use something like Web Speech API in chrome? so I don't have to open keyboard and press a button there to dictate? can I have a button in my UI that will enable the mic and listen to what I say and write it down? or send directly to server"

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Speak without opening the keyboard (Priority: P1)

A household member opens AI input, taps a microphone button and says what happened. The words
appear in the text box. The phone keyboard never has to open.

**Why this priority**: This is the whole request: fewer taps while hands are busy.

**Independent Test**: On a phone, open AI input, tap the microphone, say one sentence and check
that it appears in the box and leads to the usual "Is this right?" review.

**Acceptance Scenarios**:

1. **Given** AI input is open, **When** it appears, **Then** the keyboard stays closed and the
   microphone button is within thumb reach.
2. **Given** AI input is open, **When** the person taps the microphone and speaks, **Then** the app
   shows that it is listening and the words appear in the box.
3. **Given** the app is listening, **When** the person stops speaking or taps the button again,
   **Then** listening ends and the text stays.
4. **Given** dictated text, **When** listening ends, **Then** the
   text stays in the box and goes no further until the person taps Continue.
5. **Given** any dictated instruction, **When** the person has not confirmed the review, **Then**
   nothing is saved.

---

### User Story 2 - Speak Romanian or English (Priority: P2)

A person chooses the language they speak, and the app remembers it on that phone.

**Why this priority**: The household uses both languages, and words heard in the wrong language
come out unusable.

**Independent Test**: Choose each language, dictate a sentence in it, close the app, reopen it and
check the choice is kept.

**Acceptance Scenarios**:

1. **Given** Romanian is chosen, **When** the person speaks Romanian, **Then** the text is
   written in Romanian.
2. **Given** a language was chosen earlier, **When** AI input is opened again, **Then** the same
   language is selected.

---

### Edge Cases

- The person refuses the microphone: the app says how to allow it, and typing still works.
- The browser cannot dictate: no microphone button is shown, and typing works as before.
- Nothing is heard: listening ends by itself, the app says it heard nothing and keeps any text.
- There is no connection, or dictation fails part-way: the app says so and keeps what was written.
- The box already has text: new speech is added after it, not over it.
- The sheet is closed or the app leaves the screen while listening: the microphone turns off.
- Dictation passes the length limit of the box: the text is cut at the limit and the app says so.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: AI input MUST have a button that starts and stops listening with one tap.
- **FR-002**: Opening AI input MUST NOT open the keyboard on a phone that can dictate. Tapping the
  text box MUST still open it.
- **FR-003**: The app MUST show clearly when the microphone is on.
- **FR-004**: The microphone MUST be on only after the person taps the button, and MUST turn off
  when they stop it, stop speaking, close AI input or leave the app.
- **FR-005**: Recognised words MUST appear in the text box, where they can be corrected by hand.
- **FR-006**: Users MUST be able to choose Romanian or English for dictation; the choice MUST be
  remembered on that device.
- **FR-007**: Dictated instructions MUST follow the same review and confirmation as typed ones.
- **FR-008**: Typing and the keyboard's own voice typing MUST keep working, including where
  dictation is unavailable or refused.
- **FR-009**: Speech MUST be turned into text by the browser's own recognition. Audio may be sent
  to the browser's maker; the app and the owner's computer never receive it.
- **FR-010**: The app MUST NOT store audio recordings.

This replaces FR-024 of [001-household-inventory](../001-household-inventory/spec.md) ("the app has
no recorder"), and extends the voice typing exception in its FR-029 to the browser's recognition.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: From the home screen, a person starts speaking in 2 taps, without the keyboard.
- **SC-002**: Words are on screen within 3 seconds after the person stops speaking.
- **SC-003**: In 10 everyday sentences in each language, at least 8 need no correction before
  they are understood.
- **SC-004**: No dictated instruction is saved without confirmation.

## Assumptions

- Sending audio to the browser's maker was accepted on 2027-01-02.
- Dictation is for AI input only. Search and the item forms are not part of this feature.
- The target is Chrome on an Android phone, and Chrome on a laptop. Other browsers get dictation
  only if they support it.
- There is no wake word and no always-on listening.
- The app does not read answers aloud.
