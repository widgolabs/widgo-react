---
"@widgo/react": minor
---

Add a delete impact widget at `@widgo/react/impact`, with its own `impact.css`: before somebody deletes something, it shows what goes with it, loaded or ready, and lets them deal with that first, such as moving the files somewhere else. Three layouts (`summary`, `checks`, `tree`) in a dialog or in the page, names loaded page by page, groups that block with a link to where to fix it, and three ways to confirm (`button`, `type`, `hold`). When the server says that the impact has changed, it points out what is new and asks again. `useImpact` has the same behaviour without the interface.
