# Contract: Dictation in AI input

## When the browser can dictate

- The sheet shows a microphone button, named "Dictate", and a "Română / English" switch.
- The microphone button has focus when the sheet opens; the text box does not.
- While listening: the button is named "Stop" and "Listening…" is announced. The language switch
  is disabled.
- Words appear in the box while the person speaks, after any text already there.
- Listening ends on: a pause, "Stop", "Continue", typing in the box, closing the sheet, or the page
  being hidden.
- Ending never presses "Continue".

## When it cannot

No microphone button and no switch. The sheet works as before, with the box focused.

## Messages

| Situation | Message |
| --- | --- |
| Microphone refused | Allow the microphone for this site in your browser settings, or type instead. |
| No microphone | No microphone was found. |
| Nothing heard | I heard nothing. Tap the microphone and try again. |
| No connection | Dictation needs a connection. You can still type. |
| Language not supported | This browser cannot dictate in that language. |
| Text limit reached | The text is full, so the rest was left out. |
| Anything else | Dictation stopped. Tap the microphone to try again. |

The text already in the box is kept in every case.
