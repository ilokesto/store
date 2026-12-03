export type {
    EqualityFn,
    Listener,
    ReadableStore,
    Selector,
    SelectorListener,
    Snapshot,
    SubscribableStore,
    SubscribeOptions,
    Unsubscribe,
    WritableStore
} from "../shared/index.js";
export { Store } from "./Store.js";
export type {
    Dispatch,
    Middleware,
    MiddlewareOptions,
    SetOptions,
    SetStateAction,
    StoreCommit
} from "./types.js";

import { Store } from "./Store.js";

/**
 * @description Coalesces ordinary notifications until the outermost synchronous callback ends.
 * Writes and commit observers remain immediate; errors never roll state back.
 * Promise-returning callbacks are rejected by the type contract. Async work after
 * a callback returns is outside the batch.
 * @param {() => Result} callback - Synchronous work whose writes share deferred delivery.
 * @returns {Result} Callback result after deferred notifications finish.
 * @example
 * import { Store } from "@ilokesto/store";
 *
 * const store = new Store(0);
 * const observed: number[] = [];
 * const stop = store.subscribe(() => observed.push(store.getState()));
 * Store.batch(() => {
 *   store.set(1);
 *   store.set(2);
 * });
 * // observed: [2]
 * stop();
 */
export const batch = Store.batch;