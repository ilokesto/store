import type { Store } from "./Store.js";

/**
 * Receives an invalidation without arguments; read the latest state separately.
 * @example
 * const store = new Store(0);
 * const observed: number[] = [];
 * const listener: Listener = () => { observed.push(store.getState()); };
 * const stop = store.subscribe(listener);
 * store.set(1);
 * // observed: [1]
 * stop();
 */
export type Listener = () => void;
/**
 * Stops one subscription immediately, including its pending notifications.
 * Repeated calls are safe; the returned handle releases registration references
 * after cleanup.
 * @example
 * const store = new Store(0);
 * const observed: number[] = [];
 * const unsubscribe: Unsubscribe = store.subscribe(() => observed.push(store.getState()));
 * store.set(1);
 * unsubscribe();
 * store.set(2);
 * // observed: [1]
 */
export type Unsubscribe = () => void;
/**
 * Accepts one value or action without returning a result.
 * @example
 * const store = new Store(0);
 * const dispatch: Dispatch<number> = value => store.set(value);
 * dispatch(1);
 * store.getState(); // 1
 */
export type Dispatch<A> = (value: A) => void;
/**
 * An action passed through middleware: a replacement value or an updater
 * evaluated against the current state. Use {@link Store.set} for literal
 * replacements, including functions, and {@link Store.update} for calculations.
 * @example
 * const store = new Store(0);
 * const actions: SetStateAction<number>[] = [];
 * const remove = store.addMiddleware((action, next) => {
 *   actions.push(action);
 *   next(action);
 * }, { position: "append" });
 * store.set(1);
 * store.update(previous => previous + 1);
 * // actions contains the literal 1 and the updater function.
 * store.getState(); // 2
 * remove();
 */
export type SetStateAction<S> = S | ((prevState: S) => S);
/**
 * Preserves callable snapshots and makes other snapshots shallowly readonly.
 * Values are not cloned or frozen at runtime.
 * @example
 * const callback: Snapshot<(value: number) => string> = value => `${value}`;
 * callback(1); // "1"
 */
export type Snapshot<T> = T extends (...args: never[]) => unknown ? T : Readonly<T>;
/**
 * Selects a value from a captured committed state without mutating it.
 * @example
 * const count: Selector<{ count: number }, number> = state => state.count;
 * count({ count: 2 }); // 2
 */
export type Selector<T, Selection> = (state: Snapshot<T>) => Selection;
/**
 * Receives the next selection followed by its previous delivered baseline.
 * The baseline advances before this callback, even if the callback throws.
 * @example
 * const deltas: number[] = [];
 * const listener: SelectorListener<number> = (next, previous) => { deltas.push(next - previous); };
 * listener(3, 1);
 * // deltas: [2]
 */
export type SelectorListener<Selection> = (
  nextSelection: Selection,
  previousSelection: Selection
) => void;
/**
 * Compares the previous selection with the next; `true` skips delivery.
 * A skipped selection does not replace the previous baseline.
 * @example
 * const sameId: EqualityFn<{ id: string }> = (previous, next) => previous.id === next.id;
 * sameId({ id: "one" }, { id: "one" }); // true
 */
export type EqualityFn<Selection> = (
  previousSelection: Selection,
  nextSelection: Selection
) => boolean;

/** Output comparison for a selector subscription. */
export interface SubscribeOptions<Selection> {
  /** Equal selections skip delivery; defaults to Object.is. */
  readonly equalityFn?: EqualityFn<Selection>;
}

export type SubscribeArguments<T, Selection> =
  | [listener: Listener]
  | [selector: Selector<T, Selection>, listener: SelectorListener<Selection>, options?: SubscribeOptions<Selection>];
/**
 * Intercepts a state action; forward it with `next` to continue the pipeline.
 * Calling `next` may synchronously notify subscribers and throw their errors.
 * @example
 * const ignoreNegative: Middleware<number> = (action, next) => {
 *   if (typeof action === "number" && action < 0) return;
 *   next(action);
 * };
 * const store = new Store(0);
 * const remove = store.addMiddleware(ignoreNegative, { position: "append" });
 * store.set(-1);
 * store.getState(); // 0
 * remove();
 */
export type Middleware<T> = (
  nextState: SetStateAction<T>,
  next: Dispatch<SetStateAction<T>>
) => void;

/** Required placement of a new middleware relative to the existing chain. */
export interface MiddlewareOptions {
  /** Insert before or after all existing registrations. */
  readonly position: "prepend" | "append";
}

/** Direct replacement is opt-in; only a direct commit can carry a source identity. */
export type SetOptions =
  | { readonly bypassMiddleware?: false; readonly source?: never }
  | { readonly bypassMiddleware: true; readonly source?: unknown };

/**
 * Structural snapshot-reading capability, independent of writes and subscriptions.
 * Readonly snapshots are shallow types, not cloned or frozen runtime values.
 * @example
 * const store = new Store(0);
 * const readable: ReadableStore<number> = store;
 * store.set(1);
 * readable.getState(); // 1
 * readable.getInitialState(); // 0
 */
export interface ReadableStore<T> {
  /** Returns the latest committed value, including during reentrant delivery. */
  getState(): Snapshot<T>;
  /** Returns the original value supplied at construction, without cloning it. */
  getInitialState(): Snapshot<T>;
}

/**
 * Structural subscription capability, independent of snapshot reads and writes.
 * @example
 * const store = new Store(0);
 * const subscribable: SubscribableStore<number> = store;
 * const observed: number[] = [];
 * const stop = subscribable.subscribe(value => value, next => observed.push(next));
 * store.set(1);
 * // observed: [1]
 * stop();
 */
export interface SubscribableStore<T> {
  /** Registers an independent invalidation callback; does not call it immediately. */
  subscribe(listener: Listener): Unsubscribe;
  /**
   * Registers a selection callback with `Object.is` equality by default.
   * Initial selection is evaluated immediately, but the listener is not called.
   * A selector failure during registration propagates without subscribing.
   */
  subscribe<Selection>(
    selector: Selector<T, Selection>,
    listener: SelectorListener<Selection>,
    options?: SubscribeOptions<Selection>
  ): Unsubscribe;
}

/**
 * Structural write capability, independent of reads, subscriptions, and middleware registration.
 * @example
 * const store = new Store(0);
 * const writable: WritableStore<number> = store;
 * writable.update(previous => previous + 1);
 * store.getState(); // 1
 */
export interface WritableStore<T> {
  /** Replaces a value, including callable values stored as literals. */
  set(value: T): void;
  /** Computes the next value from the previous value. */
  update(updater: (previousState: T) => T): void;
}

/**
 * Captured changed state, its predecessor, and its store-local commit identity.
 * @example
 * const store = new Store(0);
 * const commits: StoreCommit<number>[] = [];
 * const stop = store.subscribeCommit(commit => commits.push(commit));
 * store.set(1);
 * // commits[0].sequence: 1
 * stop();
 */
export type StoreCommit<T> = {
  /** Value committed by this change, even when newer commits already exist. */
  readonly state: Snapshot<T>;
  /** Value immediately before this commit. */
  readonly previousState: Snapshot<T>;
  /** Monotonically increasing number; the first changed value has sequence 1. */
  readonly sequence: number;
  /** Caller-supplied replacement identity; ordinary updates use undefined. */
  readonly source: unknown;
};
