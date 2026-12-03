---
"@ilokesto/store": major
---

Rename the structural `StoreApi<T>` contract to `WritableStore<T>` and
`WritableDerivedStore<T>` to `DisposableWritableStore<T>`.
`WritableStore` contains only readable capabilities, `set` and `update`;
`addMiddleware` remains on the concrete `Store` class.

The disposable writable contract extends both `WritableStore` and
`DisposableReadableStore`, without requiring middleware registration.

```ts
import { Store } from "@ilokesto/store";
import type { WritableStore } from "@ilokesto/store";
import { derived } from "@ilokesto/store/utils";
import type { DisposableWritableStore } from "@ilokesto/store/utils";

const store = new Store({ count: 0 });
const count: DisposableWritableStore<number> = derived(
  store,
  state => state.count,
  (state, count) => ({ ...state, count }),
);
const writable: WritableStore<number> = count;
writable.set(2);
store.getState(); // { count: 2 }
count.dispose();
```

Runtime behavior, existing `derived` source requirements, and public
entry-point boundaries remain unchanged.
