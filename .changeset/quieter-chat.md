---
"@widgo/react": patch
---

Long chats stream more smoothly with `timestamps` on: earlier messages no longer render again for every piece of a reply. The typewriter's timer stops once it has caught up, and only replies that can animate listen for the reduced-motion setting.
