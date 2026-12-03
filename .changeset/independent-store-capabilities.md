---
"@ilokesto/store": major
---

Split the structural store interfaces by capability:

- `ReadableStore<T>`: `getState`, `getInitialState`
- `WritableStore<T>`: `set`, `update`
- `SubscribableStore<T>`: both `subscribe` overloads
- `DisposableStore`: `dispose` (from `/utils`)

The four contracts are independent. Replace composite disposable interfaces
with intersections of only the required capabilities.
`derived` requires a readable source with `subscribe`, and requires `update`
for optional write-back; it does not require the source-side selector overload.
`withLifecycle` requires reading and both subscription overloads.
`createStoreFamily` accepts readable entries and implements `DisposableStore`.
All runtime behavior remains unchanged.
