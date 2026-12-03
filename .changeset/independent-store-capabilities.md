---
"@ilokesto/store": major
---

Split the structural store interfaces by capability:

- `ReadableStore<T>`: `getState`, `getInitialState`
- `WritableStore<T>`: `set`, `update`
- `SubscribableStore<T>`: `subscribe`, `subscribeSelector`
- `DisposableStore`: `dispose` (from `/utils`)

The four contracts are independent. Replace composite disposable interfaces
with intersections of only the required capabilities.
`derived` requires a readable source with `subscribe`, and requires `update`
for optional write-back; it does not require source-side `subscribeSelector`.
`withLifecycle` requires reading and both subscription methods.
`createStoreFamily` accepts readable entries and implements `DisposableStore`.
All runtime behavior remains unchanged.
