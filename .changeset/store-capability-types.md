---
"@ilokesto/store": major
---

Replace the structural `StoreApi<T>` contract with independent store capabilities.
`WritableStore` contains only `set` and `update`;
`addMiddleware` remains on the concrete `Store` class.

Compose readable, writable, subscribable, and disposable contracts without
requiring middleware registration.

```ts
import { Store } from "@ilokesto/store";
import type { ReadableStore, WritableStore, SubscribableStore } from "@ilokesto/store";
import { derived } from "@ilokesto/store/utils";
import type { DisposableStore } from "@ilokesto/store/utils";

const store = new Store({ count: 0 });
const count: ReadableStore<number> & WritableStore<number> &
  SubscribableStore<number> & DisposableStore = derived(
  store,
  state => state.count,
  (state, count) => ({ ...state, count }),
);
const writable: WritableStore<number> = count;
writable.set(2);
store.getState(); // { count: 2 }
count.dispose();
```

Runtime behavior and public runtime entry-point boundaries remain unchanged.
