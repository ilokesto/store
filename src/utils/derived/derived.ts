import { withLifecycle } from "../lifecycle/index.js";
import type { DisposableReadableStore } from "../lifecycle/index.js";
import type { ReadableStore, Snapshot } from "../../core/index.js";
import { DerivedConnection } from "./DerivedConnection.js";
import { DerivedState } from "./DerivedState.js";
import type { DerivedOptions, DerivedSource } from "./DerivedState.js";

export type { DerivedOptions } from "./DerivedState.js";

/** Snapshot values inferred from a readonly tuple of structural readables. */
export type SourceValues<Sources extends readonly DerivedSource[]> = {
  readonly [Index in keyof Sources]: Sources[Index] extends ReadableStore<infer State>
    ? Snapshot<State>
    : never;
};

/**
 * @description Lazily computes a readable from one source or a readonly tuple of sources.
 * Source subscriptions exist only while the result has subscribers. Computation
 * must be pure; values are shallow readonly snapshots, not runtime clones.
 * @param {ReadableStore<State>} source - Source of immutable snapshots and subscription ownership.
 * @param {() => Snapshot<State>} source.getState - Reads the latest committed snapshot.
 * @param {() => Snapshot<State>} source.getInitialState - Reads the original snapshot.
 * @param {(listener: Listener) => Unsubscribe} source.subscribe - Registers an invalidation callback and returns its disposer.
 * @param {ReadableStore<State>["subscribeSelector"]} source.subscribeSelector - Subscribes to selected snapshots with optional equality.
 * @param {Sources} sources - Readonly source tuple used by the tuple overload.
 * @param {((state: Snapshot<State>) => Selection) | ((states: SourceValues<Sources>) => Selection)} compute - Pure computation over one snapshot or the source tuple.
 * @param {DerivedOptions<Selection>} [options] - Equality and input cache policy.
 * @param {EqualityFn<Selection>} [options.equalityFn] - Output comparison; defaults to Object.is.
 * @param {number} [options.cacheSize] - Positive input-tuple cache bound; defaults to one.
 * @returns {DisposableReadableStore<Selection>} An independently disposable view with the following operations.
 * - getState `() => Snapshot<Selection>` - Reads the current selection.
 * - getInitialState `() => Snapshot<Selection>` - Reads the initial selection.
 * - subscribe `(listener: Listener) => Unsubscribe` - Subscribes without an immediate callback.
 * - subscribeSelector `ReadableStore<Selection>["subscribeSelector"]` - Subscribes to a selected value with equality filtering.
 * - dispose `() => void` - Permanently releases owned subscriptions; does not dispose sources.
 * @example
 * import { Store } from "@ilokesto/store";
 * import { derived } from "@ilokesto/store/utils";
 *
 * const price = new Store(1000);
 * const quantity = new Store(2);
 * const total = derived([price, quantity], ([p, q]) => p * q);
 * total.getState(); // 2000
 * quantity.set(3);
 * total.getState(); // 3000
 * total.dispose();
 */
export function derived<State, Selection>(
  source: ReadableStore<State>,
  compute: (state: Snapshot<State>) => Selection,
  options?: DerivedOptions<Selection>
): DisposableReadableStore<Selection>;
export function derived<
  const Sources extends readonly DerivedSource[],
  Selection
>(
  sources: Sources,
  compute: (states: SourceValues<Sources>) => Selection,
  options?: DerivedOptions<Selection>
): DisposableReadableStore<Selection>;
export function derived<Selection>(
  sources: DerivedSource | readonly DerivedSource[],
  compute: (states: never) => Selection,
  options: DerivedOptions<Selection> = {}
): DisposableReadableStore<Selection> {
  const multiple = Array.isArray(sources);
  const inputs: readonly DerivedSource[] = multiple
    ? [...sources]
    : [sources as DerivedSource];
  const evaluate = (states: readonly unknown[]) =>
    compute((multiple ? states : states[0]) as never);
  const state = new DerivedState(inputs, evaluate, options);
  const connection = new DerivedConnection(inputs, state);
  const readable: ReadableStore<Selection> = {
    getState: () => state.getState(),
    getInitialState: () => state.getInitialState(),
    subscribe: listener => connection.getOutput().subscribe(listener),
    subscribeSelector(selector, listener, equalityFn = Object.is) {
      let previous = selector(state.getState());
      return connection.getOutput().subscribeSelector(
        (state) => state,
        (state) => {
          const next = selector(state);
          if (equalityFn(previous, next)) {
            return;
          }
          const before = previous;
          previous = next;
          listener(next, before);
        },
        () => false
      );
    },
  };
  const owned = withLifecycle(readable, scope => connection.connect(scope));
  return {
    ...owned,
    dispose() {
      try {
        owned.dispose();
      } finally {
        state.clear();
        connection.clearOutput();
      }
    },
  };
}
