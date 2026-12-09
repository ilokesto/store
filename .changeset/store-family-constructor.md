---
"@ilokesto/store": major
---

Replace `createStoreFamily(factory, options)` with `new StoreFamily(factory, options)` from `@ilokesto/store/utils`.
Expose the renamed implementation class as both the constructor and instance type, remove the former structural `StoreFamily` interface and factory export, and keep options optional.
Key identity, lazy creation, caching, callbacks and cleanup behavior are unchanged.
