---
"@ilokesto/store": major
---

Consolidate `focus` into `derived` and replace `WritableFocus` with the
intersection of `ReadableStore`, `WritableStore`, `SubscribableStore`, and
`DisposableStore`. Read-only `derived(source, compute, options?)` and
multi-source `derived(sources, compute, options?)` remain available.
For a writable single source, pass a write-back function as the third argument
and optional comparison/cache settings as the fourth argument:

```ts
import { Store } from "@ilokesto/store";
import { derived } from "@ilokesto/store/utils";

const store = new Store({ count: 0 });
const count = derived(
  store,
  state => state.count,
  (state, count) => ({ ...state, count }),
  { cacheSize: 2 },
);
count.set(1);
count.update(previous => previous + 1);
store.getState(); // { count: 2 }
count.dispose();
```

Replace both read-only and writable `focus(...)` calls with `derived(...)`.
Existing immutable write-back, middleware, subscriptions, and disposal behavior
is preserved. Read-only sources and source tuples cannot be written through.
