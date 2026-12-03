---
"@ilokesto/store": major
---

Consolidate `replaceState` into `Store.set(value, options?)`.
Replace `replaceState(value, source?)` with
`set(value, { bypassMiddleware: true, source })`.
`SetOptions` allows a source identity only with explicit bypass.
Omitting options, using an empty object, or setting `bypassMiddleware: false`
retains ordinary middleware dispatch.

```ts
import { Store } from "@ilokesto/store";

const store = new Store(0);
const remove = store.addMiddleware(
  (action, next) => next(typeof action === "number" ? action * 2 : action),
  { position: "append" },
);
store.set(3);
store.getState(); // 6
store.set(3, { bypassMiddleware: true, source: "restore" });
store.getState(); // 3
remove();
```

Callable literals, equality, commit sequence, source isolation, and notification
semantics are preserved. The structural `WritableStore.set` remains a one-argument
contract; direct replacement is an explicit feature of the concrete Store.
