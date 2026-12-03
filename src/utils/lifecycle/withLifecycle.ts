import type { ReadableStore, SubscribableStore } from "../../core/index.js";
import { LifecycleController } from "./LifecycleController.js";
import type { LifecycleStart } from "./LifecycleController.js";

export type { LifecycleScope, LifecycleStart } from "./LifecycleController.js";

/** Ownership capability for terminal, idempotent resource release. */
export interface DisposableStore {
  /** Permanently releases resources owned by this instance. */
  dispose(): void;
}

/**
 * @description Adds first-subscription startup and last-unsubscription cleanup to a readable.
 * Duplicate listeners remain independently owned. Startup failure cancels the
 * activation's subscriptions and runs already registered cleanup.
 * @param {ReadableStore<T> & SubscribableStore<T>} source - Source of immutable snapshots and subscription ownership.
 * @param {() => Snapshot<T>} source.getState - Reads the latest committed snapshot.
 * @param {() => Snapshot<T>} source.getInitialState - Reads the original snapshot.
 * @param {(listener: Listener) => Unsubscribe} source.subscribe - Registers an invalidation callback and returns its disposer.
 * @param {SubscribableStore<T>["subscribeSelector"]} source.subscribeSelector - Subscribes to selected snapshots with optional equality.
 * @param {LifecycleStart} start - Starts on first subscription; registers cleanup using its scope or return value.
 * @returns {ReadableStore<T> & SubscribableStore<T> & DisposableStore} An independently disposable view with the following operations.
 * - getState `() => Snapshot<T>` - Reads the current selection.
 * - getInitialState `() => Snapshot<T>` - Reads the initial selection.
 * - subscribe `(listener: Listener) => Unsubscribe` - Subscribes without an immediate callback.
 * - subscribeSelector `SubscribableStore<T>["subscribeSelector"]` - Subscribes to a selected value with equality filtering.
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
  source: ReadableStore<T> & SubscribableStore<T>,
  start: LifecycleStart
): ReadableStore<T> & SubscribableStore<T> & DisposableStore {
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
