import { MiddlewarePipeline } from "./MiddlewarePipeline.js";
import { NotificationDispatcher } from "./NotificationDispatcher.js";
import { StateContainer } from "./StateContainer.js";
import { SubscriptionRegistry } from "./SubscriptionRegistry.js";
import type {
  EqualityFn,
  Listener,
  Middleware,
  Selector,
  SelectorListener,
  SetStateAction,
  Snapshot,
  StoreApi,
  StoreCommit,
  Unsubscribe,
} from "./types.js";

/**
 * @description Framework-neutral state container with synchronous commits and FIFO delivery.
 *
 * Each changed value captures the current subscriptions. Reentrant commits
 * enqueue notifications rather than recursively delivering them. Subscriber,
 * selector and equality failures are collected until the queue drains, then
 * thrown as an `AggregateError` in delivery order; committed state is retained.
 *
 * @example
 * const store = new Store({ count: 0 });
 * const changes: number[] = [];
 * const unsubscribe = store.subscribeSelector(
 *   state => state.count,
 *   next => changes.push(next),
 * );
 * store.update(state => ({ count: state.count + 1 }));
 * // changes: [1]
 * unsubscribe();
 */
export class Store<T> implements StoreApi<T> {
  private readonly state: StateContainer<T>;
  private readonly subscriptions = new SubscriptionRegistry<T>(() => this.state.getState());
  private readonly notifications = new NotificationDispatcher<T>();
  private readonly middlewares = new MiddlewarePipeline<T>(action => this.applyState(action));

  /**
   * @description Stores the initial value as-is, including callable values.
   * @param {T} initialState - Original value retained without cloning or invoking functions.
   * @example
   * const store = new Store(() => "initial");
   * const callback = store.getState();
   * callback(); // "initial"
   */
  constructor(initialState: T) {
    this.state = new StateContainer(initialState);
  }

  /**
   * @description Returns the latest committed value without cloning or freezing it.
   * @returns {Snapshot<T>} Latest committed snapshot, not a frozen copy.
   * @example
   * const store = new Store(1);
   * const state = store.getState(); // 1
   */
  getState(): Snapshot<T> {
    return this.state.getState();
  }

  /**
   * @description Returns the original constructor value, even after later replacements.
   * @returns {Snapshot<T>} Original snapshot retained at construction.
   * @example
   * const store = new Store(1);
   * store.set(2);
   * const initial = store.getInitialState(); // 1
   */
  getInitialState(): Snapshot<T> {
    return this.state.getInitialState();
  }

  /**
   * @description Returns the latest commit number; unchanged or rejected updates do not advance it.
   * @returns {number} Store-local count of changed commits.
   * @example
   * const store = new Store(0);
   * store.set(1);
   * store.set(1);
   * store.getCommitSequence(); // 1
   */
  getCommitSequence(): number {
    return this.state.getCommitSequence();
  }

  /**
   * @description Observes captured commits before ordinary subscribers, in FIFO order.
   * Observer errors join notification errors and never roll back a commit.
   * @param {(commit: StoreCommit<T>) => void} listener - Observer receiving each captured commit before ordinary delivery.
   * @returns {Unsubscribe} Idempotent disposer for this commit observer.
   * @example
   * const store = new Store(0);
   * const commits: StoreCommit<number>[] = [];
   * const stop = store.subscribeCommit(commit => commits.push(commit));
   * store.set(1);
   * // commits[0]: { state: 1, previousState: 0, sequence: 1, source: undefined }
   * stop();
   */
  subscribeCommit(listener: (commit: StoreCommit<T>) => void): Unsubscribe {
    return this.subscriptions.subscribeCommit(listener);
  }

  /**
   * @description Immediately commits a literal value through the normal notification engine,
   * bypassing middleware. The optional source identifies only this commit.
   * @param {T} value - Literal replacement that bypasses middleware.
   * @param {unknown} [source] - Identity associated only with this commit.
   * @example
   * const store = new Store(0);
   * store.pushMiddleware((action, next) => next(typeof action === "number" ? action * 2 : action));
   * store.replaceState(3, "restore");
   * store.getState(); // 3
   */
  replaceState(value: T, source?: unknown): void {
    this.applyState(() => value, source);
  }

  /**
   * @description Runs a replacement or updater through middleware in registration order.
   * A resolved value equal under `Object.is` does not commit or notify.
   * Middleware may delay, transform or discard the action.
   * @param {SetStateAction<T>} nextState - Replacement or updater passed through middleware.
   * @example
   * const store = new Store(0);
   * store.setState(previous => previous + 1);
   * store.getState(); // 1
   */
  setState(nextState: SetStateAction<T>): void {
    this.middlewares.dispatch(nextState);
  }

  /**
   * @description Replaces the value through middleware without invoking callable state.
   * Non-callable replacements reach middleware unchanged, as with `setState(value)`.
   * @param {T} value - Literal replacement, including callable values.
   * @example
   * const store = new Store<() => string>(() => "initial");
   * store.set(() => "replacement");
   * const callback = store.getState();
   * callback(); // "replacement"
   */
  set(value: T): void {
    this.setState(typeof value === "function" ? () => value : value);
  }

  /**
   * @description Computes a replacement through the same middleware pipeline as `setState`.
   * @param {(previousState: T) => T} updater - Computes the next state from the current state.
   * @example
   * const store = new Store(0);
   * store.update(previous => previous + 1);
   * store.getState(); // 1
   */
  update(updater: (previousState: T) => T): void {
    this.setState(updater);
  }

  /**
   * @description Appends middleware and invalidates the cached pipeline for future actions.
   * @param {Middleware<T>} middleware - Interceptor appended after existing middleware.
   * @example
   * const store = new Store(0);
   * store.pushMiddleware((action, next) => next(typeof action === "number" ? action * 2 : action));
   * store.set(3);
   * store.getState(); // 6
   */
  pushMiddleware(middleware: Middleware<T>): void {
    this.middlewares.push(middleware);
  }

  /**
   * @description Prepends middleware and invalidates the cached pipeline for future actions.
   * @param {Middleware<T>} middleware - Interceptor prepended before existing middleware.
   * @example
   * const store = new Store(0);
   * store.pushMiddleware((action, next) => next(typeof action === "number" ? action * 2 : action));
   * store.unshiftMiddleware((action, next) => next(typeof action === "number" ? action + 1 : action));
   * store.set(3);
   * store.getState(); // 8
   */
  unshiftMiddleware(middleware: Middleware<T>): void {
    this.middlewares.unshift(middleware);
  }

  /**
   * @description Registers an argument-free callback without immediately invoking it.
   * Duplicate callbacks own independent disposers; removal takes effect
   * immediately, even if the callback has a queued notification.
   * @param {Listener} listener - Invalidation callback; read current state separately.
   * @returns {Unsubscribe} Idempotent disposer that suppresses pending delivery.
   * @example
   * const store = new Store(0);
   * const observed: number[] = [];
   * const unsubscribe = store.subscribe(() => observed.push(store.getState()));
   * store.set(1);
   * // observed: [1]
   * unsubscribe();
   */
  subscribe(listener: Listener): () => void {
    return this.subscriptions.subscribe(listener);
  }

  /**
   * @description Subscribes to selected committed values, using `Object.is` by default.
   * Selectors read captured commit values, whereas `getState()` reads the latest
   * state. A selector/equality failure preserves the previous baseline; a
   * listener failure occurs after the baseline advances.
   * @param {Selector<T, Selection>} selector - Pure selector of captured committed state.
   * @param {SelectorListener<Selection>} listener - Receives next selection and previous delivered baseline.
   * @param {EqualityFn<Selection>} [equalityFn] - Comparison that skips equal selections; defaults to Object.is.
   * @returns {Unsubscribe} Idempotent disposer for this selected subscription.
   * @example
   * const store = new Store({ count: 0 });
   * const changes: Array<[number, number]> = [];
   * const unsubscribe = store.subscribeSelector(
   *   state => state.count,
   *   (next, previous) => changes.push([previous, next]),
   * );
   * store.set({ count: 1 });
   * // changes: [[0, 1]]
   * unsubscribe();
   */
  subscribeSelector<Selection>(
    selector: Selector<T, Selection>,
    listener: SelectorListener<Selection>,
    equalityFn: EqualityFn<Selection> = Object.is
  ): () => void {
    return this.subscriptions.subscribeSelector(selector, listener, equalityFn);
  }

  private applyState(nextState: SetStateAction<T>, source?: unknown): void {
    const commit = this.state.commit(nextState, source);
    if (commit !== undefined) {
      this.notifications.enqueue(commit, this.subscriptions.capture());
    }
  }
}
