# Data Model: In-App Dictation

No database change. Audio and dictated text are not stored by this feature; the text is handled
like typed text.

| Value | Where | Allowed | If missing or invalid |
| --- | --- | --- | --- |
| `Dictation.language` | The browser's local storage | `ro-RO`, `en-US` | `ro-RO` if the browser's language is Romanian, else `en-US` |
