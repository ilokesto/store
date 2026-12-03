import { derived } from "../derived/index.js";
import type { EqualityFn, ReadableStore, Selector } from "../../core/index.js";
import type { DisposableReadableStore } from "../lifecycle/index.js";
import { TrackedComputation } from "./TrackedComputation.js";

/** Output comparison for an opt-in, shallow property-tracked derivation. */
export interface TrackedDerivedOptions<Selection> {
  /** Equal outputs retain the previous reference; defaults to Object.is. */
  readonly equalityFn?: EqualityFn<Selection>;
}

/**
 * @description Derives a readable while tracking synchronous root-property observations.
 * Nested values stay raw and are compared by identity, not deeply proxied.
 * Non-plain roots use whole-snapshot identity memoization. Snapshots (including
 * nested objects and prototypes) must be immutable, and compute must be pure.
 * Do not compare the tracked root by identity or retain it beyond compute.
 * @param {ReadableStore<State>} source - Source of immutable snapshots and subscription ownership.
 * @param {() => Snapshot<State>} source.getState - Reads the latest committed snapshot.
 * @param {() => Snapshot<State>} source.getInitialState - Reads the original snapshot.
 * @param {(listener: Listener) => Unsubscribe} source.subscribe - Registers an invalidation callback and returns its disposer.
 * @param {ReadableStore<State>["subscribeSelector"]} source.subscribeSelector - Subscribes to selected snapshots with optional equality.
 * @param {Selector<State, Selection>} compute - Pure synchronous computation; nested values remain raw.
 * @param {TrackedDerivedOptions<Selection>} [options] - Output comparison policy.
 * @param {EqualityFn<Selection>} [options.equalityFn] - Output equality; defaults to Object.is.
 * @returns {DisposableReadableStore<Selection>} An independently disposable view with the following operations.
 * - getState `() => Snapshot<Selection>` - Reads the current selection.
 * - getInitialState `() => Snapshot<Selection>` - Reads the initial selection.
 * - subscribe `(listener: Listener) => Unsubscribe` - Subscribes without an immediate callback.
 * - subscribeSelector `ReadableStore<Selection>["subscribeSelector"]` - Subscribes to a selected value with equality filtering.
 * - dispose `() => void` - Permanently releases owned subscriptions; does not dispose sources.
 * @example
 * import { Store } from "@ilokesto/store";
 * import { trackedDerived } from "@ilokesto/store/utils";
 *
 * const store = new Store({ user: { name: "Ada" }, count: 0 });
 * const label = trackedDerived(store, state => ({ name: state.user.name }));
 * const first = label.getState();
 * store.update(state => ({ ...state, count: 1 }));
 * const second = label.getState();
 * first === second; // true
 * store.update(state => ({ ...state, user: { name: "Grace" } }));
 * label.getState(); // { name: "Grace" }
 * label.dispose();
 */
export function trackedDerived<State, Selection>(
  source: ReadableStore<State>,
  compute: Selector<State, Selection>,
  options: TrackedDerivedOptions<Selection> = {}
): DisposableReadableStore<Selection> {
  const computation = new TrackedComputation(compute);
  const result = derived(source, state => computation.evaluate(state), options);
  return {
    ...result,
    dispose() {
      try {
        result.dispose();
      } finally {
        computation.clear();
      }
    },
  };
}
