import type { ReadableStore, Selector, Snapshot, SubscribableStore, WritableStore } from "../../core/index.js";
import type { DisposableStore } from "../lifecycle/index.js";
import { withLifecycle } from "../lifecycle/index.js";
import { DerivedConnection } from "./DerivedConnection.js";
import type { DerivedOptions, DerivedSource, IdentityDerivedOptions } from "./DerivedState.js";
import { DerivedState } from "./DerivedState.js";
import { DerivedWriter } from "./DerivedWriter.js";

export type { DerivedOptions } from "./DerivedState.js";

/** Snapshot values inferred from a readonly tuple of structural readables. */
export type SourceValues<Sources extends readonly DerivedSource[]> = {
  readonly [Index in keyof Sources]: Sources[Index] extends ReadableStore<infer State>
    ? Snapshot<State>
    : never;
};

/**
 * @description Lazily derives a view from one source or a readonly tuple of sources.
 * Source subscriptions exist only while the result has subscribers. Computation
 * must be pure; values are shallow readonly snapshots, not runtime clones.
 * Identity tracking is the default. Shallow tracking observes root properties
 * using a temporary proxy for plain objects and arrays; nested values remain
 * raw and other roots use identity. Do not compare the tracked root by
 * identity or retain it beyond compute. Only single read-only views support
 * shallow tracking; their cache retains the last successful observation.
 * Supplying a write-back function creates a writable view of a single writable
 * source. Disposing any derived view never disposes its sources.
 * @param {ReadableStore<State> & Pick<SubscribableStore<State>, "subscribe">} source - Source of immutable snapshots and invalidation subscriptions.
 * @param {() => Snapshot<State>} source.getState - Reads the latest committed snapshot.
 * @param {() => Snapshot<State>} source.getInitialState - Reads the original snapshot.
 * @param {(listener: Listener) => Unsubscribe} source.subscribe - Registers an invalidation callback and returns its disposer.
 * @param {(updater: (previousState: State) => State) => void} source.update - Required by the writable overload to commit source updates.
 * @param {Sources} sources - Readonly source tuple used by the tuple overload.
 * @param {((state: Snapshot<State>) => Selection) | ((states: SourceValues<Sources>) => Selection)} compute - Pure computation over one snapshot or the source tuple.
 * @param {(state: State, value: Selection) => State} write - Immutable write-back function in the writable overload.
 * @param {DerivedOptions<Selection>} [options] - Equality and input cache policy.
 * @param {"identity" | "shallow"} [options.tracking] - Input comparison strategy; defaults to identity.
 * @param {EqualityFn<Selection>} [options.equalityFn] - Output comparison; defaults to Object.is.
 * @param {number} [options.cacheSize] - Identity-only positive input-tuple cache bound; defaults to one.
 * @returns {(ReadableStore<Selection> & SubscribableStore<Selection> & DisposableStore) | (ReadableStore<Selection> & SubscribableStore<Selection> & WritableStore<Selection> & DisposableStore)} An independently disposable view with the following operations.
 * - getState `() => Snapshot<Selection>` - Reads the current selection.
 * - getInitialState `() => Snapshot<Selection>` - Reads the initial selection.
 * - subscribe `(listener: Listener) => Unsubscribe` - Subscribes without an immediate callback.
 * - subscribeSelector `SubscribableStore<Selection>["subscribeSelector"]` - Subscribes to a selected value with equality filtering.
 * - dispose `() => void` - Permanently releases owned subscriptions; does not dispose sources.
 * - set `(value: Selection) => void` - Writes a literal value through the source in the writable overload.
 * - update `(updater: (previous: Selection) => Selection) => void` - Computes a selection and writes it back in the writable overload.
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
 *
 * const store = new Store({ count: 0, label: "items" });
 * const count = derived(
 *   store,
 *   state => state.count,
 *   (state, count) => ({ ...state, count }),
 *   { cacheSize: 2 },
 * );
 * count.set(1);
 * count.update(previous => previous + 1);
 * store.getState(); // { count: 2, label: "items" }
 * count.dispose();
 *
 * const label = derived(store, state => ({ label: state.label }), { tracking: "shallow" });
 * const first = label.getState();
 * store.update(state => ({ ...state, count: 3 }));
 * label.getState() === first; // true
 * label.dispose();
 */
export function derived<State, Selection>(
  source: NoInfer<ReadableStore<State>> & Pick<SubscribableStore<State>, "subscribe"> & Pick<WritableStore<State>, "update">,
  compute: Selector<State, Selection>,
  write: (state: State, value: Selection) => State,
  options?: IdentityDerivedOptions<Selection>
): ReadableStore<Selection> & SubscribableStore<Selection> & WritableStore<Selection> & DisposableStore;
export function derived<State, Selection>(
  source: ReadableStore<State> & Pick<SubscribableStore<State>, "subscribe">,
  compute: (state: Snapshot<State>) => Selection,
  options?: DerivedOptions<Selection>
): ReadableStore<Selection> & SubscribableStore<Selection> & DisposableStore;
export function derived<
  const Sources extends readonly DerivedSource[],
  Selection
>(
  sources: Sources,
  compute: (states: SourceValues<Sources>) => Selection,
  options?: IdentityDerivedOptions<Selection>
): ReadableStore<Selection> & SubscribableStore<Selection> & DisposableStore;
export function derived<State, Selection>(
  sources: (ReadableStore<State> & Pick<SubscribableStore<State>, "subscribe"> & Partial<Pick<WritableStore<State>, "update">>) | readonly DerivedSource[],
  compute: (states: never) => Selection,
  writeOrOptions?: ((state: State, value: Selection) => State) | DerivedOptions<Selection>,
  options: DerivedOptions<Selection> = {}
): (ReadableStore<Selection> & SubscribableStore<Selection> & DisposableStore) |
  (ReadableStore<Selection> & SubscribableStore<Selection> & WritableStore<Selection> & DisposableStore) {
  const multiple = Array.isArray(sources);
  const writable = typeof writeOrOptions === "function";
  const derivedOptions = writable ? options : writeOrOptions ?? {};
  if (derivedOptions.tracking === "shallow" &&
    (multiple || writable || derivedOptions.cacheSize !== undefined)) {
    throw new TypeError("Shallow tracking requires a single read-only view without cacheSize");
  }
  if (derivedOptions.tracking !== undefined &&
    derivedOptions.tracking !== "identity" && derivedOptions.tracking !== "shallow") {
    throw new TypeError("Unknown derived tracking strategy");
  }
  let writer: DerivedWriter<State, Selection> | undefined;
  if (typeof writeOrOptions === "function") {
    const sourceUpdate = multiple
      ? undefined
      : (sources as Partial<Pick<WritableStore<State>, "update">>).update;
    if (typeof sourceUpdate !== "function") {
      throw new TypeError("Writable derived requires a writable single source");
    }
    writer = new DerivedWriter(
      { receiver: sources, update: sourceUpdate },
      state => compute(state as never),
      writeOrOptions
    );
  }
  const inputs: readonly DerivedSource[] = multiple
    ? [...sources]
    : [sources as DerivedSource];
  const evaluate = (states: readonly unknown[]) =>
    compute((multiple ? states : states[0]) as never);
  const state = new DerivedState(inputs, evaluate, derivedOptions);
  const connection = new DerivedConnection(inputs, state);
  const readable: ReadableStore<Selection> & SubscribableStore<Selection> = {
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
  const view: ReadableStore<Selection> & SubscribableStore<Selection> & DisposableStore = {
    ...owned,
    dispose() {
      writer?.dispose();
      try {
        owned.dispose();
      } finally {
        state.clear();
        connection.clearOutput();
      }
    },
  };
  if (writer === undefined) {
    return view;
  }
  return {
    ...view,
    set: value => writer.update(() => value),
    update: updater => writer.update(updater),
  };
}
