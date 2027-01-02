# Quickstart: In-App Dictation

## Automated

```bash
docker compose --profile test run --rm --build test    # types
docker compose --profile test run --rm --build e2e     # browser
```

Expected: all pass, including `dictation.spec.ts`.

## On a phone

Needs the published app (the microphone works only over HTTPS or on localhost) and the laptop on.
See [the contract](./contracts/dictation-ui.md) for what each step should show.

1. Open AI input: the keyboard stays closed.
2. Tap the microphone, allow it, say a sentence and pause: the words are in the box.
3. Wait: nothing happens until you tap Continue. Then the usual review appears.
4. Switch language, close the app and reopen it: the choice is kept.
5. Refuse the microphone in the site settings: the message appears and typing works.
6. Say 10 everyday sentences in each language: at least 8 of each need no correction.
7. Leave the app while it listens: the microphone indicator goes off.
