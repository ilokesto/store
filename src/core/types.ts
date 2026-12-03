import type { Snapshot } from "../shared/index.js";
import type { Store } from "./Store.js";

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

export type MiddlewareEntry<T> = { readonly middleware: Middleware<T> };

/** Direct replacement is opt-in; only a direct commit can carry a source identity. */
export type SetOptions =
  | { readonly bypassMiddleware?: false; readonly source?: never }
  | { readonly bypassMiddleware: true; readonly source?: unknown };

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

export type Notification<T> = SubscriptionTargets<T> & {
  readonly state: Snapshot<T>;
  readonly commit: StoreCommit<T>;
  readonly batchSequence: number | undefined;
};

export type BatchedNotification<T> = {
  state: Snapshot<T>;
  readonly stateSubscriptions: Set<Registration<Snapshot<T>>>;
  readonly batchSequence?: number;
};

export type Registration<Value> = {
  active: boolean;
  notify: ((value: Value) => void) | undefined;
};

export type SubscriptionTargets<T> = {
  readonly stateSubscriptions: readonly Registration<Snapshot<T>>[];
  readonly commitSubscriptions: readonly Registration<StoreCommit<T>>[];
};
