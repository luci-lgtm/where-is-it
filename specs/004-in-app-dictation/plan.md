# Implementation Plan: In-App Dictation

**Branch**: `004-in-app-dictation` | **Date**: 2027-01-02 | **Spec**: [spec.md](./spec.md)

## Summary

A microphone button in AI input turns speech into text with the browser's own speech recognition.
The text lands in the existing box and follows the existing Continue and review steps. Only the
interface changes.

## Technical Context

**Language/Version**: TypeScript, React 19

**Primary Dependencies**: The browser's Web Speech API. No new package

**Storage**: The chosen dictation language, in the browser's local storage

**Testing**: Playwright, with a fake recogniser; one manual check on a phone

**Target Platform**: Chrome on Android and on a laptop; other browsers if they support it

**Project Type**: Web app (the `app/` workspace only)

**Performance Goals**: Words on screen within 3 seconds after the person stops speaking

**Constraints**: The app and server never receive audio; text is at most 1000 characters

**Scale/Scope**: One sheet (AI input), one household

## Constitution Check

| Principle | Result |
| --- | --- |
| I. Simplicity First | Pass: no new dependency, server change or model |
| II. Phone First | Pass: a large button within thumb reach |
| III. No Lock-In to an AI Model | Pass: recognition is separate from the language model; typing always works |
| IV. Data Stays Home | Pass: the database does not move. Audio may go to the browser's maker, accepted on 2027-01-02 |
| V. AI Suggests, People Confirm | Pass: Continue, then the review, then Save |
| VI, VII, VIII | Not affected: no change to history, search, stock or alerts |
| IX. Stay Within the MVP | Pass: nothing on the excluded list |

Checked again after the design: no change.

## Project Structure

### Documentation (this feature)

```text
specs/004-in-app-dictation/
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
└── contracts/dictation-ui.md
```

### Source Code (repository root)

```text
app/src/data/dictation.ts       # new: wrapper around the browser's recogniser
app/src/components/Assistant.tsx  # microphone button, language switch, messages, focus
app/src/styles.css              # the new controls
app/tests/dictation.spec.ts     # new
app/tests/fake-recogniser.ts    # new: shared by the browser tests
app/playwright.config.ts        # the drawing tests run first
README.md                       # say that the app can listen
```

**Structure Decision**: The existing `app/` workspace. `server/` and `shared/` do not change.
