---
"@widgo/react": minor
---

Add an edit conflict widget at `@widgo/react/conflict`, with its own `conflict.css`: when somebody else saved a record while it was being edited, it combines both versions by itself and asks only about the fields both people changed. Three layouts (`sides`, `swap`, `steps`) in a dialog or in the page, words that differ marked, a third answer in the person's own words, records deleted meanwhile, and a newer version that arrives halfway without losing a choice. `useConflict` has the same behaviour without the interface, and `mergeRecords` is the merge alone, for the browser or a server.
