---
"@ilokesto/store": major
---

Separate the core API and store composition utilities into two entry points of the same package.

`Store`, `batch`, and core types remain available from `@ilokesto/store`.
Move `derived`, `focus`, `trackedDerived`, `memoizeSelector`, `withLifecycle`,
`createStoreFamily`, and their types to `@ilokesto/store/utils`.

```ts
import { Store, batch } from "@ilokesto/store";
import { derived, focus } from "@ilokesto/store/utils";
```

Function signatures and runtime behavior remain unchanged. Core and utilities share
the same notification scheduler.
