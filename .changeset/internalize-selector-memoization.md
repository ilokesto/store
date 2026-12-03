---
"@ilokesto/store": major
---

Remove `memoizeSelector`, `MemoizedSelector`, and `MemoizeSelectorOptions`
from the public API. The bounded LRU implementation remains internal to
`derived`, preserving its cache and disposal behavior.

For store-derived computations, pass selectors directly to `derived`:

```ts
import { Store } from "@ilokesto/store";
import { derived } from "@ilokesto/store/utils";

const store = new Store(2);
const doubled = derived(store, value => value * 2, { cacheSize: 4 });
doubled.getState(); // 4
store.set(3);
doubled.getState(); // 6
doubled.dispose();
```

`cacheSize` bounds identity input caching; `equalityFn` compares outputs,
not inputs. Standalone selector memoization, including custom input equality,
is no longer a public feature.
