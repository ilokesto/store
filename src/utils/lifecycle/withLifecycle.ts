import type { ReadableStore, WritableStore } from "../../core/index.js";
import { LifecycleController } from "./LifecycleController.js";
import type { LifecycleStart } from "./LifecycleController.js";

export type { LifecycleScope, LifecycleStart } from "./LifecycleController.js";

/** A readable whose owner can terminate all subscriptions and future use. */
export interface DisposableReadableStore<T> extends ReadableStore<T> {
  /** Terminal and idempotent; future reads and subscriptions throw. */
  dispose(): void;
}

/** A writable view whose owner can terminate its reads, writes, and subscriptions. */
export interface DisposableWritableStore<T> extends WritableStore<T>, DisposableReadableStore<T> {}

/**
 * @description Adds first-subscription startup and last-unsubscription cleanup to a readable.
 * Duplicate listeners remain independently owned. Startup failure cancels the
 * activation's subscriptions and runs already registered cleanup.
 * @param {ReadableStore<T>} source - Source of immutable snapshots and subscription ownership.
 * @param {() => Snapshot<T>} source.getState - Reads the latest committed snapshot.
 * @param {() => Snapshot<T>} source.getInitialState - Reads the original snapshot.
 * @param {(listener: Listener) => Unsubscribe} source.subscribe - Registers an invalidation callback and returns its disposer.
 * @param {ReadableStore<T>["subscribeSelector"]} source.subscribeSelector - Subscribes to selected snapshots with optional equality.
 * @param {LifecycleStart} start - Starts on first subscription; registers cleanup using its scope or return value.
 * @returns {DisposableReadableStore<T>} An independently disposable view with the following operations.
 * - getState `() => Snapshot<T>` - Reads the current selection.
 * - getInitialState `() => Snapshot<T>` - Reads the initial selection.
 * - subscribe `(listener: Listener) => Unsubscribe` - Subscribes without an immediate callback.
 * - subscribeSelector `ReadableStore<T>["subscribeSelector"]` - Subscribes to a selected value with equality filtering.
 * - dispose `() => void` - Permanently releases owned subscriptions; does not dispose sources.
 * @example
 * import { Store } from "@ilokesto/store";
 * import { withLifecycle } from "@ilokesto/store/utils";
 *
 * const store = new Store(0);
 * const events = new EventTarget();
 * const live = withLifecycle(store, ({ onCleanup }) => {
 *   const increment = () => store.update(count => count + 1);
 *   events.addEventListener("increment", increment);
 *   onCleanup(() => events.removeEventListener("increment", increment));
 * });
 * const observed: number[] = [];
 * const stop = live.subscribe(() => observed.push(live.getState()));
 * events.dispatchEvent(new Event("increment"));
 * // observed: [1]
 * stop();
 * events.dispatchEvent(new Event("increment"));
 * store.getState(); // 1 (listener was removed)
 * live.dispose();
 */
export function withLifecycle<T>(
  source: ReadableStore<T>,
  start: LifecycleStart
): DisposableReadableStore<T> {
  const controller = new LifecycleController(start);
  return {
    getState() {
      controller.assertActive();
      return source.getState();
    },
    getInitialState() {
      controller.assertActive();
      return source.getInitialState();
    },
    subscribe: listener => controller.subscribe(() => source.subscribe(listener)),
    subscribeSelector: (selector, listener, equalityFn) =>
      controller.subscribe(() => source.subscribeSelector(selector, listener, equalityFn)),
    dispose() { controller.dispose(); },
  };
}
