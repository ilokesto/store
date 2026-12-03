import { derived } from "../derived/index.js";
import type { DerivedOptions } from "../derived/index.js";
import type { ReadableStore, Selector, SetStateAction, StoreApi } from "../../core/index.js";
import type { DisposableReadableStore } from "../lifecycle/index.js";
import { FocusWriter } from "./FocusWriter.js";

/** A disposable view whose writes update its parent through middleware. */
export interface WritableFocus<T> extends DisposableReadableStore<T> {
  /** Sends a replacement or updater through the parent's middleware pipeline. */
  setState(action: SetStateAction<T>): void;
  /** Writes a literal value, including function values, back to the parent. */
  set(value: T): void;
  /** Computes a new selection and immutably writes it back to the parent. */
  update(updater: (previous: T) => T): void;
}

/**
 * @description Selects a lazy view, optionally with an immutable write-back function.
 * Missing values and their creation policy belong to the supplied functions.
 * Disposing a view never disposes its parent.
 * @param {ReadableStore<State>} parent - Source of immutable snapshots and subscription ownership.
 * @param {() => Snapshot<State>} parent.getState - Reads the latest committed snapshot.
 * @param {() => Snapshot<State>} parent.getInitialState - Reads the original snapshot.
 * @param {(listener: Listener) => Unsubscribe} parent.subscribe - Registers an invalidation callback and returns its disposer.
 * @param {ReadableStore<State>["subscribeSelector"]} parent.subscribeSelector - Subscribes to selected snapshots with optional equality.
 * @param {(updater: (previousState: State) => State) => void} parent.update - Required by the writable overload to commit parent updates.
 * @param {Selector<State, Selection>} read - Pure projection of parent state.
 * @param {(state: State, value: Selection) => State} write - Immutable write-back function in the writable overload.
 * @param {DerivedOptions<Selection>} [options] - Equality and input cache policy.
 * @param {EqualityFn<Selection>} [options.equalityFn] - Output comparison; defaults to Object.is.
 * @param {number} [options.cacheSize] - Positive input-tuple cache bound; defaults to one.
 * @returns {DisposableReadableStore<Selection> | WritableFocus<Selection>} An independently disposable view with the following operations.
 * - getState `() => Snapshot<Selection>` - Reads the current selection.
 * - getInitialState `() => Snapshot<Selection>` - Reads the initial selection.
 * - subscribe `(listener: Listener) => Unsubscribe` - Subscribes without an immediate callback.
 * - subscribeSelector `ReadableStore<Selection>["subscribeSelector"]` - Subscribes to a selected value with equality filtering.
 * - dispose `() => void` - Permanently releases owned subscriptions; does not dispose sources.
 * - setState `(action: SetStateAction<Selection>) => void` - Sends a replacement or updater through the parent.
 * - set `(value: Selection) => void` - Writes a literal selection through the parent.
 * - update `(updater: (previous: Selection) => Selection) => void` - Computes a selection and writes it back immutably.
 * @example
 * import { Store } from "@ilokesto/store";
 * import { focus } from "@ilokesto/store/utils";
 *
 * const store = new Store({ count: 0, label: "items" });
 * const count = focus(
 *   store,
 *   state => state.count,
 *   (state, count) => ({ ...state, count }),
 * );
 * count.set(1);
 * store.getState(); // { count: 1, label: "items" }
 * count.dispose();
 */
export function focus<State, Selection>(
  parent: NoInfer<ReadableStore<State>> & Pick<StoreApi<State>, "update">,
  read: Selector<State, Selection>,
  write: (state: State, value: Selection) => State,
  options?: DerivedOptions<Selection>
): WritableFocus<Selection>;
export function focus<State, Selection>(
  parent: ReadableStore<State>,
  read: Selector<State, Selection>,
  options?: DerivedOptions<Selection>
): DisposableReadableStore<Selection>;
export function focus<State, Selection>(
  parent: ReadableStore<State> & Partial<Pick<StoreApi<State>, "update">>,
  read: Selector<State, Selection>,
  writeOrOptions?: ((state: State, value: Selection) => State) | DerivedOptions<Selection>,
  options?: DerivedOptions<Selection>
): DisposableReadableStore<Selection> | WritableFocus<Selection> {
  if (typeof writeOrOptions !== "function") {
    return derived(parent, read, writeOrOptions);
  }
  const parentUpdate = parent.update;
  if (typeof parentUpdate !== "function") {
    throw new TypeError("Writable focus requires a writable parent");
  }
  const view = derived(parent, read, options);
  const writer = new FocusWriter({ receiver: parent, update: parentUpdate }, read, writeOrOptions);
  return {
    ...view,
    update: updater => writer.update(updater),
    set: value => writer.update(() => value),
    setState: action => writer.setState(action),
    dispose() {
      writer.dispose();
      view.dispose();
    },
  };
}
