# @ilokesto/store

## 4.0.0

### Major Changes

- 168462a: Replace `createStoreFamily(factory, options)` with `new StoreFamily(factory, options)` from `@ilokesto/store/utils`.
  Expose the renamed implementation class as both the constructor and instance type, remove the former structural `StoreFamily` interface and factory export, and keep options optional.
  Key identity, lazy creation, caching, callbacks and cleanup behavior are unchanged.

## 3.1.0

### Minor Changes

- 88601cc: Expose `Store.batch()` as the preferred synchronous batching API while preserving existing callers.

## 3.0.0

### Major Changes

- 53e2a01: Remove the redundant `createStore` factory. Construct stores directly with
  `new Store(initialState)` instead.

  ```ts
  import { Store } from "@ilokesto/store";

  const counter = new Store({ count: 0 });
  ```

  The constructor, generic inference, callable snapshots, and state management
  behavior are unchanged. The `createStoreFamily` utility remains available from
  `@ilokesto/store/utils`.

- eda33bc: Separate the core API and store composition utilities into two entry points of the same package.

  `Store`, `batch`, and core types remain available from `@ilokesto/store`.
  Move `derived`, `withLifecycle`,
  `createStoreFamily`, and their types to `@ilokesto/store/utils`.

  ```ts
  import { Store, batch } from "@ilokesto/store";
  import { derived } from "@ilokesto/store/utils";
  ```

  Function signatures and runtime behavior remain unchanged. Core and utilities share
  the same notification scheduler.

- 3e0d358: Remove `setState` from `Store`, `WritableStore`, and writable derived views.
  Use `set(value)` for literal replacement and `update(updater)` for computation.

  ```ts
  import { Store } from "@ilokesto/store";

  const store = new Store(0);
  store.set(1);
  store.update((previous) => previous + 1);
  store.getState(); // 2
  ```

  For function-valued state, use `set(fn)` to store the function itself or
  `update(previous => next)` to compute a new function. The middleware
  `SetStateAction` contract and commit, notification, and derived write-back behavior remain
  unchanged.

- e25e4c9: Split the structural store interfaces by capability:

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

- 052d8bc: Remove `memoizeSelector`, `MemoizedSelector`, and `MemoizeSelectorOptions`
  from the public API. The bounded LRU implementation remains internal to
  `derived`, preserving its cache and disposal behavior.

  For store-derived computations, pass selectors directly to `derived`:

  ```ts
  import { Store } from "@ilokesto/store";
  import { derived } from "@ilokesto/store/utils";

  const store = new Store(2);
  const doubled = derived(store, (value) => value * 2, { cacheSize: 4 });
  doubled.getState(); // 4
  store.set(3);
  doubled.getState(); // 6
  doubled.dispose();
  ```

  `cacheSize` bounds identity input caching; `equalityFn` compares outputs,
  not inputs. Standalone selector memoization, including custom input equality,
  is no longer a public feature.

- ad02b4a: Replace the structural `StoreApi<T>` contract with independent store capabilities.
  `WritableStore` contains only `set` and `update`;
  `addMiddleware` remains on the concrete `Store` class.

  Compose readable, writable, subscribable, and disposable contracts without
  requiring middleware registration.

  ```ts
  import { Store } from "@ilokesto/store";
  import type {
    ReadableStore,
    WritableStore,
    SubscribableStore,
  } from "@ilokesto/store";
  import { derived } from "@ilokesto/store/utils";
  import type { DisposableStore } from "@ilokesto/store/utils";

  const store = new Store({ count: 0 });
  const count: ReadableStore<number> &
    WritableStore<number> &
    SubscribableStore<number> &
    DisposableStore = derived(
    store,
    (state) => state.count,
    (state, count) => ({ ...state, count })
  );
  const writable: WritableStore<number> = count;
  writable.set(2);
  store.getState(); // { count: 2 }
  count.dispose();
  ```

  Runtime behavior and public runtime entry-point boundaries remain unchanged.

- 4b27e6a: Consolidate `trackedDerived` into `derived` with an explicit tracking option.
  Replace `trackedDerived(source, read, options?)` with
  `derived(source, read, { ...options, tracking: "shallow" })` and use
  `DerivedOptions` instead of `TrackedDerivedOptions`.

  ```ts
  import { Store } from "@ilokesto/store";
  import { derived } from "@ilokesto/store/utils";

  const store = new Store({ count: 1, other: 0 });
  const count = derived(store, (state) => ({ count: state.count }), {
    tracking: "shallow",
  });
  const first = count.getState();
  store.set({ count: 1, other: 1 });
  count.getState() === first; // true
  count.dispose();
  ```

  The default `"identity"` retains raw snapshots and bounded input memoization.
  Shallow mode retains existing root-property observation and proxy restrictions
  for single readable views; it does not accept `cacheSize`, multiple sources,
  or a write-back function. Output equality and disposal are unchanged.

- 840043b: Consolidate `focus` into `derived` and replace `WritableFocus` with the
  intersection of `ReadableStore`, `WritableStore`, `SubscribableStore`, and
  `DisposableStore`. Read-only `derived(source, compute, options?)` and
  multi-source `derived(sources, compute, options?)` remain available.
  For a writable single source, pass a write-back function as the third argument
  and optional comparison/cache settings as the fourth argument:

  ```ts
  import { Store } from "@ilokesto/store";
  import { derived } from "@ilokesto/store/utils";

  const store = new Store({ count: 0 });
  const count = derived(
    store,
    (state) => state.count,
    (state, count) => ({ ...state, count }),
    { cacheSize: 2 }
  );
  count.set(1);
  count.update((previous) => previous + 1);
  store.getState(); // { count: 2 }
  count.dispose();
  ```

  Replace both read-only and writable `focus(...)` calls with `derived(...)`.
  Existing immutable write-back, middleware, subscriptions, and disposal behavior
  is preserved. Read-only sources and source tuples cannot be written through.

- 3e6ded8: Replace `pushMiddleware` and `unshiftMiddleware` with
  `addMiddleware(middleware, { position: "append" | "prepend" })`.
  The `MiddlewareOptions` position is required and each registration returns
  an independent, idempotent remover.

  ```ts
  import { Store } from "@ilokesto/store";

  const store = new Store(0);
  const remove = store.addMiddleware(
    (action, next) => next(typeof action === "number" ? action * 2 : action),
    { position: "append" }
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

- 7a0f01b: Consolidate `replaceState` into `Store.set(value, options?)`.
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
    { position: "append" }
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

- a085f43: Consolidate `subscribeSelector` into `subscribe` with selector-first overloads.
  Replace `subscribeSelector(selector, listener, equalityFn?)` with
  `subscribe(selector, listener, { equalityFn })` (omit the options when unused).
  The new `SubscribeOptions<Selection>` configures output equality.
  Ordinary invalidation subscriptions and separate commit observers retain their
  existing behavior.

  ```ts
  import { Store } from "@ilokesto/store";

  const store = new Store({ count: 0 });
  const observed: number[] = [];
  const stop = store.subscribe(
    (state) => state.count,
    (next) => observed.push(next),
    { equalityFn: Object.is }
  );
  store.set({ count: 1 });
  // observed: [1]
  stop();
  ```

  The overloads are available on `Store`, `SubscribableStore`, `derived` views,
  and `withLifecycle` views. Derived sources still require only ordinary
  invalidation subscription, not the selector overload. Subclasses overriding
  `subscribe` must implement both overloads.

### Patch Changes

- 8affd7a: Improve README and editor-visible JSDoc examples with concrete state setup,
  expected results, and resource cleanup. Clarify how callable state can be
  replaced with the `Store` constructor API.

  No runtime behavior or API signatures change.

- 9531dbd: Release cleanup references after middleware removal and unsubscription,
  including ordinary, selector, and commit observers and owned derived/lifecycle
  subscriptions. Keeping an inactive cleanup function no longer retains its
  registration or owner. Owner disposal and failed lifecycle startup invalidate
  the corresponding handles as well.

  Duplicate registration independence, idempotent cleanup, cancellation of
  captured notifications, and previously captured middleware continuations
  remain unchanged.

- f16c63f: Simplify `Store` by inheriting state management from `StateContainer` instead
  of forwarding state reads, preserving existing public TypeScript methods and
  middleware and subscription behavior.

## 2.1.2

### Patch Changes

- f6b2e66: Reject a store family lookup when its onCreate callback disposes the family
  instead of returning an instance whose ownership has already been released.
- 5f000b3: Preserve callable snapshot types across store reads, commit observers, selectors,
  derived views, focus, and memoized selectors while retaining shallow readonly
  object and array snapshots.
- 4514de2: Pass non-callable set replacements unchanged through middleware, matching
  setState replacement actions so transformation and discard policies apply.
  Continue protecting callable literal values from updater invocation.

## 2.1.1

### Patch Changes

- 1387983: Preserve English API documentation in declarations, including store subscriptions,
  derived views, lifecycle ownership, focus write-back, and selector cache controls.

## 2.1.0

### Minor Changes

- 9effd3a: Add immutable writable `focus` views that preserve parent middleware, and
  `createStoreFamily` with explicit key identity, entry ownership, lifecycle
  callbacks, and terminal disposal.
- 468e220: Add framework-neutral lazy derived stores for single and tuple sources, synchronous
  nested batching, bounded selector memoization, and subscription-owned resource
  lifecycles with terminal disposal. Preserve ordinary FIFO behavior outside batches
  and every commit observer record for history and persistence integrations.
- 09efc4f: Add opt-in `trackedDerived` with shallow property dependency tracking for immutable
  plain objects and arrays, conservative identity handling for nested and unsupported
  objects, and the existing disposable readable lifecycle. Preserve existing selector
  and equality defaults.

### Patch Changes

- 1b7b58d: Require Node.js 24.22.1 or newer and use the security-patched 24.22.1 release for development and CI.

## 2.0.1

### Patch Changes

- e3b4d79: Rebuild persist around configured storage factories, explicit asynchronous
  rehydration, commit-aware saving, conflict resolution, flush and cleanup. Add JSON,
  cookie and native IndexedDB adapters that preserve structured values and await
  transaction completion.

  This intentionally replaces the previous local/session/cookie options and
  hydration controls. Follow the English or Korean persist migration guide.
  The patch release for this breaking v2 correction is explicitly authorized in
  issue #102. Store gains generic commit observation and immediate replacement;
  state's workspace dependency resolves to the matching Store release at publication.

## 2.0.0

### Major Changes

- dc598b5: Rebuild the shared state foundation with synchronous FIFO commit-snapshot
  notifications, immediate subscription disposal, independent callback registrations,
  and aggregated delivery errors. These are intentional observable changes from
  recursive, fail-fast notification delivery.

  Expose structural ReadableStore and StoreApi contracts, createStore, and explicit
  set/update operations. State now exports framework-neutral construction and
  composition from its root, createReducer handles, and bind/bindReducer entrypoints
  for React, Vue, Solid, Svelte, and Angular. Existing convenience creators share the
  same foundation, and Svelte set now stores callable values without invoking them.
  Reducer results also preserve callable value identity, and handles retain the
  capability types of an explicitly supplied Store.

  Migrate Form, Overlay, and Toast to the new Store construction surface; Modal
  inherits Overlay's updated notification foundation. Preserve framework support,
  middleware ordering, reducer metadata, SSR snapshots, and package capabilities.
  Packed Form verification inherits the root pnpm version so its local Store
  tarball override is honored in isolated consumer projects.

  See the bilingual State advanced migration guide and Store notification semantics.
  Version application and publishing are intentionally left to a later Changesets run.

### Minor Changes

- f3be972: ### Selector-aware subscriptions

  Added `store.subscribeSelector(selector, listener, equalityFn?)` for subscribing to a derived slice of state instead of the whole store. The listener receives `(nextSelection, previousSelection)` and runs only when the selected value changes.

  - `subscribeSelector` is a distinct method, not an overload of `subscribe`, so `subscribe(listener)` keeps its exact `(listener: () => void) => () => void` shape and `override subscribe(...)` continues to work in subclasses.
  - The listener is not invoked immediately on registration; it runs only when the store updates and the selected value changes.
  - Equality defaults to `Object.is`; pass a custom `equalityFn(previous, next)` to skip notifications for semantically equal selections (e.g. a user object with the same `id`).
  - Selector subscriptions are plain listeners under the hood, so they follow the same rules as `subscribe`: they run synchronously after the state is stored, do not run when `setState()` resolves to the same reference, and are removed by calling the returned unsubscribe function.
  - A selector throw at registration escapes the `subscribeSelector()` call and the listener is never added. An uncaught throw during notification propagates out of `setState()` and later listeners in that cycle are skipped.

### Patch Changes

- bb26d48: Point package repository links to the ilokesto organization monorepo and update the fetcher homepage before retiring the legacy repositories.
- c850635: Introduce Changesets for automated versioning and changelog management
