---
"@ilokesto/store": major
---

Consolidate `subscribeSelector` into `subscribe` with selector-first overloads.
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
  state => state.count,
  next => observed.push(next),
  { equalityFn: Object.is },
);
store.set({ count: 1 });
// observed: [1]
stop();
```

The overloads are available on `Store`, `SubscribableStore`, `derived` views,
and `withLifecycle` views. Derived sources still require only ordinary
invalidation subscription, not the selector overload. Subclasses overriding
`subscribe` must implement both overloads.
