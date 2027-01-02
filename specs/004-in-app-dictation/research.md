# Research: In-App Dictation

## Recognition: the browser's Web Speech API

- **Decision**: `SpeechRecognition`, or `webkitSpeechRecognition`, in its default mode.
- **Rationale**: No model, recorder or server work, and words show while the person speaks.
- **Cost**: Audio goes to the browser maker's service, and it needs a connection. Accepted on
  2027-01-02.
- **Alternatives considered**: A model on the laptop (keeps audio at home; built once and removed).
  Chrome's on-device mode: the sources found say it is not available on Android
  ([Blink thread](http://www.mail-archive.com/blink-dev@chromium.org/msg16502.html),
  [write-up](https://github.com/benjr70/Smart-Smoker-V2/pull/696)).

## Listening: one phrase per tap

- **Decision**: Not continuous, with interim results.
- **Rationale**: The browser ends listening when the person pauses, which the spec asks for. A
  second tap adds more.
- **Alternatives considered**: Continuous listening, which needs our own silence timer.

## Language

- **Decision**: `ro-RO` or `en-US`, chosen by a switch. First choice from the browser's language.
- **Rationale**: The recogniser needs the language before it starts.

## Testing

- **Decision**: Playwright replaces the recogniser with a fake that the test drives.
- **Rationale**: Automated browsers cannot use a real microphone and speech service dependably.
- **Cost**: Only the manual check shows how well Romanian is heard.
