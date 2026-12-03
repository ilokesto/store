---
"@ilokesto/store": major
---

Consolidate `trackedDerived` into `derived` with an explicit tracking option.
Replace `trackedDerived(source, read, options?)` with
`derived(source, read, { ...options, tracking: "shallow" })` and use
`DerivedOptions` instead of `TrackedDerivedOptions`.

```ts
import { Store } from "@ilokesto/store";
import { derived } from "@ilokesto/store/utils";

const store = new Store({ count: 1, other: 0 });
const count = derived(store, state => ({ count: state.count }), {
  tracking: "shallow",
});
const first = count.getState();
store.set({ count: 1, other: 1 });
count.getState() === first; // true
count.dispose();
```

The default `"identity"` retains raw snapshots and bounded input memoization.
Shallow mode retains existing root-property observation and proxy restrictions
for single readable views; it does not accept `cacheSize`, multiple sources,
or a write-back function. Output equality and disposal are unchanged.
