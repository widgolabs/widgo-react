---
"@widgo/react": patch
---

Fix `VoiceButton` when the browser answers late: a microphone granted after you cancel is released, a quick restart keeps going, and a sent message no longer comes back into the field.
