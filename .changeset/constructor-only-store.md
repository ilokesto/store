---
"@ilokesto/store": major
---

Remove the redundant `createStore` factory. Construct stores directly with
`new Store(initialState)` instead.

```ts
import { Store } from "@ilokesto/store";

const counter = new Store({ count: 0 });
```

The constructor, generic inference, callable snapshots, and state management
behavior are unchanged. The `createStoreFamily` utility remains available from
`@ilokesto/store/utils`.
