# @ilokesto/store

A small, framework-independent TypeScript store for immutable state and selector subscriptions.

[![npm](https://img.shields.io/npm/v/@ilokesto/store?style=flat&color=555)](https://www.npmjs.com/package/@ilokesto/store)
![MIT](https://img.shields.io/badge/license-MIT-555?style=flat)

[한국어](./README.ko.md)

- Create typed stores with `new Store<T>(initialState)`.
- Subscribe to the whole state or a selection, with explicit cleanup and equality.
- Compose middleware around writes without a framework runtime dependency.

## Installation

Contributors: follow the English API contract in [JSDOC.md](./JSDOC.md) and run `pnpm lint:jsdoc` (also included in `pnpm test:tooling`). Published declarations retain these comments for editor help.

```sh
pnpm add @ilokesto/store
```

Or use `npm install @ilokesto/store`. The package ships ESM and TypeScript declarations.

One package provides two public entry points:

- `@ilokesto/store`: `Store` and core types.
- `@ilokesto/store/utils`: store composition utilities and their types.

### Migrating from v2 to v3

Replace `createStore(initialState)` with `new Store(initialState)`, and move
utility imports from the package root to `/utils`. Replace `setState(value)`
with `set(value)` and `setState(updater)` with `update(updater)` on stores and
writable derived views. A function passed to `set()` is stored as a literal,
whereas a function passed to `update()` computes the next state.
Replace `replaceState(value, source?)` with
`set(value, { bypassMiddleware: true, source })` (omit `source` when unused).
Bypassing middleware remains an explicit capability of `Store`, not the
structural `WritableStore` contract.
Replace `focus(source, read)` with `derived(source, read)` and
`focus(source, read, write, options?)` with `derived(source, read, write, options?)`.
Store capability types are now independent. Replace the old `StoreApi` with
`ReadableStore<T> & WritableStore<T> & SubscribableStore<T>` when all three
capabilities are needed; middleware registration remains on `Store`.
Replace the old combined `WritableFocus`, `WritableDerivedStore`, and
`DisposableWritableStore` types with that intersection plus `DisposableStore`.
Replace `DisposableReadableStore` with the read/subscribe/dispose intersection.
Replace `trackedDerived(source, read, options?)` with
`derived(source, read, { ...options, tracking: "shallow" })`;
`TrackedDerivedOptions` is replaced by `DerivedOptions`.
Replace `pushMiddleware(fn)` and `unshiftMiddleware(fn)` with
`addMiddleware(fn, { position: "append" })` and
`addMiddleware(fn, { position: "prepend" })`, respectively. The returned
function removes that registration from future writes.
`memoizeSelector`, `MemoizedSelector`, and `MemoizeSelectorOptions` are no longer
public. For store-derived computations, pass the selector directly to
`derived(source, read, { cacheSize })` and dispose the view to release its cache.
`cacheSize` controls identity input caching; `equalityFn` compares outputs, not inputs.
Standalone selector memoization with custom input equality is no longer provided.
Replace `subscribeSelector(selector, listener, equalityFn?)` with
`subscribe(selector, listener, { equalityFn })` (omit the options when using
the default `Object.is`). `subscribe(listener)` and `subscribeCommit(listener)`
retain their existing behavior. Subclasses overriding `subscribe` must
implement both ordinary subscription overloads.
The `Store` constructor and state management behavior are unchanged.
No additional package is needed.

```ts
import { Store } from '@ilokesto/store';
import { derived } from '@ilokesto/store/utils';

const counter = new Store({ count: 0 });
const count = derived(
  counter,
  state => state.count,
  (state, value) => ({ ...state, count: value }),
);
const doubled = derived(count, value => value * 2);

Store.batch(() => {
  count.set(1);
  count.update(value => value + 1);
});

counter.getState(); // { count: 2 }
doubled.getState(); // 4

doubled.dispose();
count.dispose();
```

## Quick start

Create a counter, observe its count, then release the subscription:

```ts
import { Store } from '@ilokesto/store';

type CounterState = {
  count: number;
};

const counter = new Store<CounterState>({ count: 0 });

const unsubscribe = counter.subscribe(
  state => state.count,
  (next, previous) => {
    console.log(`${previous} -> ${next}`);
  },
);

counter.set({ count: 1 });
counter.update(previous => ({ count: previous.count + 1 }));

console.log(counter.getInitialState()); // { count: 0 }
console.log(counter.getState()); // { count: 2 }

unsubscribe();
```

Treat snapshots as immutable: return a fresh object or array when updating.
`Object.is` skips unchanged state; selector equality also defaults to `Object.is`.
Registration evaluates the selector but does not call its listener immediately.
Use `subscribe(listener)` for argument-free invalidation or
`subscribe(selector, listener, options?)` for selected values.
`options.equalityFn` compares the previous selection and the next selection.

Framework hooks, persistence helpers, and DevTools integrations belong to higher layers.

Use `set(value)` for literal values, including functions, and `update(updater)` for
computation. Non-function replacements and updater callbacks reach middleware
unchanged; function literals are wrapped so they are stored without invocation.
`Snapshot<T>` preserves function call signatures across reads, selectors, and
derived views; object and array snapshots remain shallowly readonly.

Notifications drain synchronously in FIFO order using captured commits. Listener
failures are collected into an `AggregateError` after delivery; committed state is
not rolled back. Reentrant writes commit immediately; their notifications wait
for the current delivery to finish. Unsubscribing takes effect immediately.

Register middleware with an explicit position and remove it when no longer needed:

```ts
import { Store } from '@ilokesto/store';

const store = new Store(0);
const remove = store.addMiddleware(
  (action, next) => next(typeof action === 'number' ? action * 2 : action),
  { position: 'append' },
);
store.set(3);
store.getState(); // 6
remove();
store.set(3);
store.getState(); // 3
```

Use `prepend` to run before existing middleware and `append` to run after it.
Each registration has an independent, idempotent remover. Removing middleware
does not change a continuation already captured by an earlier write.
After removal, retaining the remover itself does not retain the registration
or its owning pipeline. Subscription disposers likewise release registration
references after unsubscription or disposal of their owning view.

## Composing stores

| API | Entry point | Purpose |
| --- | --- | --- |
| `Store.batch()` | `@ilokesto/store` | Coalesce ordinary notifications during synchronous writes; commit observers still receive each commit. |
| `derived` | `@ilokesto/store/utils` | Compute a lazy readable from one or more stores, optionally with immutable write-back to a single writable source. |
| `withLifecycle` | `@ilokesto/store/utils` | Acquire resources on the first subscription and release them after the last. |
| `StoreFamily` | `@ilokesto/store/utils` | Construct a keyed store family with explicit removal and disposal. |

Create a family with `new StoreFamily(factory, options?)`. The factory receives
the requested key and runs only when that key has no cached instance.

```ts
import { Store } from '@ilokesto/store';
import { StoreFamily } from '@ilokesto/store/utils';

const counters = new StoreFamily((id: string) => new Store({ id, count: 0 }));
const first = counters.get('apple');
counters.get('apple') === first; // true
counters.remove('apple');
counters.get('apple') === first; // false
counters.dispose();
```

Migration: replace `createStoreFamily(factory, options)` with
`new StoreFamily(factory, options)`. The factory export has been removed;
this is a breaking API change. `StoreFamily` is now both the constructor and
the instance type, replacing the previous structural interface.
Key identity, callbacks and cleanup behavior are unchanged. Removal releases
the family's reference and calls an entry's `dispose()` when present; ordinary
`Store` instances retained elsewhere remain usable.

Dispose owned views and store families when they are no longer needed.
Import independent `ReadableStore<T>`, `WritableStore<T>`, and
`SubscribableStore<T>` capabilities from the core entry point and
`DisposableStore` from `/utils`. Combine only the capabilities a caller needs.
`derived` requires snapshot reads and ordinary `subscribe` (plus `update` for
write-back), not the source-side selector overload. `withLifecycle` requires
reads and both subscription overloads. Both return independently disposable views.

```ts
import { Store } from '@ilokesto/store';
import type { ReadableStore, WritableStore, SubscribableStore } from '@ilokesto/store';
import { derived } from '@ilokesto/store/utils';
import type { DisposableStore } from '@ilokesto/store/utils';

const store = new Store({ count: 0 });
const count: ReadableStore<number> & WritableStore<number> &
  SubscribableStore<number> & DisposableStore = derived(
    store, state => state.count, (state, count) => ({ ...state, count }),
  );
const writer: WritableStore<number> = count;
writer.set(2);
count.getState(); // 2
count.dispose();
```

`derived` defaults to `tracking: "identity"` with optional `cacheSize`.
Use `tracking: "shallow"` on a single read-only view to observe root-property
reads on plain objects or arrays; nested values are compared by reference.
Shallow tracking uses a temporary proxy: do not compare the input root by
identity or let the proxy escape the computation. Non-plain roots retain
identity behavior. Shallow tracking cannot be combined with `cacheSize`,
source tuples, or a write-back function.

```ts
import { Store } from '@ilokesto/store';
import { derived } from '@ilokesto/store/utils';

const store = new Store({ count: 1, label: 'items' });
const count = derived(store, state => ({ count: state.count }), { tracking: 'shallow' });
const first = count.getState();
store.update(state => ({ ...state, label: 'products' }));
count.getState() === first; // true
count.dispose();
```

`Store.subscribeCommit` observes individual commits. `Store.set(value)`
normally uses middleware; `Store.set(value, { bypassMiddleware: true, source })`
commits a literal immediately without middleware and attaches the optional
source to that commit only. A source requires explicit bypass.

<details>
<summary>Development</summary>

Use Node 24.22.1 and pnpm 12.25.1. Run these commands from this repository root:

```sh
pnpm install --frozen-lockfile
pnpm typecheck
pnpm test
```

`pnpm test` builds once and runs `test:unit`, `test:types`, and `test:tooling`. Tests live under `tests/unit`, `tests/types`, and `tests/tooling`. Build output goes to `dist/`.

`src/shared` owns the internal scheduler, disposer and common structural types.
`src/core` owns state, subscriptions, middleware, and `Store.batch()`.
`src/utils` composes those contracts. Shared never imports core or utilities,
and core never imports utilities. The root
entry point exposes core only, and `src/utils/index.ts` exposes utilities.
Shared types exposed to consumers are re-exported via core; shared itself and
other implementation paths are not public package subpaths.

Keep migration history intact. Pull requests run Verify; main updates create or
refresh the Changesets release PR. Merging
that release PR publishes its exact verified main artifact to npm after Verify
succeeds. Enable Actions PR creation and provide `NPM_TOKEN` to the Production
environment before rollout. Do not publish locally.

</details>
