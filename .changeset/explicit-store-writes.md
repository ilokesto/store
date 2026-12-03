---
"@ilokesto/store": major
---

Remove `setState` from `Store`, `WritableStore`, and writable derived views.
Use `set(value)` for literal replacement and `update(updater)` for computation.

```ts
import { Store } from "@ilokesto/store";

const store = new Store(0);
store.set(1);
store.update(previous => previous + 1);
store.getState(); // 2
```

For function-valued state, use `set(fn)` to store the function itself or
`update(previous => next)` to compute a new function. The middleware
`SetStateAction` contract and commit, notification, and derived write-back behavior remain
unchanged.
