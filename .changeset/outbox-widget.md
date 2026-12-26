---
"@widgo/react": minor
---

Add an outbox widget at `@widgo/react/outbox`, with its own `outbox.css`, for people who work with a bad or no connection: it shows which changes are waiting, sends them when the connection is back, and lets a person retry, discard or review the ones that failed. Three layouts (`pill`, `bar`, `inline`) on a store without React, `createOutbox`, that keeps the order per key, backs off, can keep the changes in storage and share them between tabs, and gives every change an id that stays the same on each attempt. It sends at least once, so the server uses that id to do the work once.
