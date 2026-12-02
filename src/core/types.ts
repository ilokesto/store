import type { Store } from "./Store.js";

/**
 * Receives an invalidation without arguments; read the latest state separately.
 * @example
 * const listener: Listener = () => render(store.getState());
 */
export type Listener = () => void;
/**
 * Stops one subscription immediately, including its pending notifications.
 * Repeated calls are safe.
 * @example
 * const unsubscribe: Unsubscribe = store.subscribe(listener);
 * unsubscribe();
 */
export type Unsubscribe = () => void;
/**
 * Accepts one value or action without returning a result.
 * @example
 * const dispatch: Dispatch<number> = value => store.set(value);
 */
export type Dispatch<A> = (value: A) => void;
/**
 * A replacement value or an updater evaluated against the current state.
 * Use {@link Store.set} when the replacement itself is a function.
 * @example
 * const increment: SetStateAction<number> = previous => previous + 1;
 */
export type SetStateAction<S> = S | ((prevState: S) => S);
/**
 * Preserves callable snapshots and makes other snapshots shallowly readonly.
 * Values are not cloned or frozen at runtime.
 * @example
 * const callback: Snapshot<(value: number) => string> = value => `${value}`;
 */
export type Snapshot<T> = T extends (...args: never[]) => unknown ? T : Readonly<T>;
/**
 * Selects a value from a captured committed state without mutating it.
 * @example
 * const count: Selector<{ count: number }, number> = state => state.count;
 */
export type Selector<T, Selection> = (state: Snapshot<T>) => Selection;
/**
 * Receives the next selection followed by its previous delivered baseline.
 * The baseline advances before this callback, even if the callback throws.
 * @example
 * const listener: SelectorListener<number> = (next, previous) => record(next - previous);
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
 */
export type EqualityFn<Selection> = (
  previousSelection: Selection,
  nextSelection: Selection
) => boolean;
/**
 * Intercepts a state action; forward it with `next` to continue the pipeline.
 * Calling `next` may synchronously notify subscribers and throw their errors.
 * @example
 * const ignoreNegative: Middleware<number> = (action, next) => {
 *   if (typeof action === "number" && action < 0) return;
 *   next(action);
 * };
 */
export type Middleware<T> = (
  nextState: SetStateAction<T>,
  next: Dispatch<SetStateAction<T>>
) => void;

/**
 * Structural read/subscription contract for framework bindings and consumers.
 * Readonly snapshots are shallow types, not cloned or frozen runtime values.
 * @example
 * const readable: ReadableStore<number> = createStore(0);
 * readable.subscribeSelector(value => value, (next, previous) => record(next, previous));
 */
export interface ReadableStore<T> {
  /** Returns the latest committed value, including during reentrant delivery. */
  getState(): Snapshot<T>;
  /** Returns the original value supplied at construction, without cloning it. */
  getInitialState(): Snapshot<T>;
  /** Registers an independent invalidation callback; does not call it immediately. */
  subscribe(listener: Listener): Unsubscribe;
  /**
   * Registers a selection callback with `Object.is` equality by default.
   * Initial selection is evaluated immediately, but the listener is not called.
   * A selector failure during registration propagates without subscribing.
   */
  subscribeSelector<Selection>(
    selector: Selector<T, Selection>,
    listener: SelectorListener<Selection>,
    equalityFn?: EqualityFn<Selection>
  ): Unsubscribe;
}

/**
 * Structural writable store contract, including middleware registration.
 * @example
 * const writable: StoreApi<number> = createStore(0);
 * writable.update(previous => previous + 1);
 */
export interface StoreApi<T> extends ReadableStore<T> {
  /** Sends a replacement or updater through the middleware pipeline. */
  setState(nextState: SetStateAction<T>): void;
  /** Sends a literal replacement, including callable values, through middleware. */
  set(value: T): void;
  /** Sends an updater through middleware; returning the same value skips a commit. */
  update(updater: (previousState: T) => T): void;
  /** Appends middleware after previously registered middleware. */
  pushMiddleware(middleware: Middleware<T>): void;
  /** Prepends middleware before previously registered middleware. */
  unshiftMiddleware(middleware: Middleware<T>): void;
}

/**
 * Captured changed state, its predecessor, and its store-local commit identity.
 * @example
 * store.subscribeCommit(commit => record(commit.sequence, commit.state));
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
