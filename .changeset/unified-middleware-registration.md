---
"@ilokesto/store": major
---

Replace `pushMiddleware` and `unshiftMiddleware` with
`addMiddleware(middleware, { position: "append" | "prepend" })`.
The `MiddlewareOptions` position is required and each registration returns
an independent, idempotent remover.

```ts
import { Store } from "@ilokesto/store";

const store = new Store(0);
const remove = store.addMiddleware(
  (action, next) => next(typeof action === "number" ? action * 2 : action),
  { position: "append" },
);
store.set(2);
store.getState(); // 4
remove();
store.set(2);
store.getState(); // 2
```

Registration and removal affect future writes; already captured continuations
retain their original middleware chain. Duplicate registrations can be
removed independently. Existing middleware ordering and dispatch semantics
are unchanged.
