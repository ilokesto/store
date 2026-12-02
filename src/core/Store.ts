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
 * const unsubscribe = store.subscribeSelector(
 *   state => state.count,
 *   (next, previous) => record(next, previous),
 * );
 * store.update(state => ({ count: state.count + 1 }));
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
   */
  constructor(initialState: T) {
    this.state = new StateContainer(initialState);
  }

  /**
   * @description Returns the latest committed value without cloning or freezing it.
   * @returns {Snapshot<T>} Latest committed snapshot, not a frozen copy.
   * @example
   * const count = createStore(1).getState();
   */
  getState(): Snapshot<T> {
    return this.state.getState();
  }

  /**
   * @description Returns the original constructor value, even after later replacements.
   * @returns {Snapshot<T>} Original snapshot retained at construction.
   * @example
   * const store = createStore(1);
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
   * const before = store.getCommitSequence();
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
   * const stop = store.subscribeCommit(({ state, sequence }) => save(state, sequence));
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
   * store.replaceState(snapshot, replayToken);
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
   * const store = createStore(0);
   * store.setState(previous => previous + 1);
   */
  setState(nextState: SetStateAction<T>): void {
    this.middlewares.dispatch(nextState);
  }

  /**
   * @description Replaces the value through middleware without invoking callable state.
   * Non-callable replacements reach middleware unchanged, as with `setState(value)`.
   * @param {T} value - Literal replacement, including callable values.
   * @example
   * const store = createStore(() => "initial");
   * store.set(() => "replacement");
   */
  set(value: T): void {
    this.setState(typeof value === "function" ? () => value : value);
  }

  /**
   * @description Computes a replacement through the same middleware pipeline as `setState`.
   * @param {(previousState: T) => T} updater - Computes the next state from the current state.
   * @example
   * const store = createStore(0);
   * store.update(previous => previous + 1);
   */
  update(updater: (previousState: T) => T): void {
    this.setState(updater);
  }

  /**
   * @description Appends middleware and invalidates the cached pipeline for future actions.
   * @param {Middleware<T>} middleware - Interceptor appended after existing middleware.
   * @example
   * store.pushMiddleware((action, next) => next(action));
   */
  pushMiddleware(middleware: Middleware<T>): void {
    this.middlewares.push(middleware);
  }

  /**
   * @description Prepends middleware and invalidates the cached pipeline for future actions.
   * @param {Middleware<T>} middleware - Interceptor prepended before existing middleware.
   * @example
   * store.unshiftMiddleware((action, next) => next(action));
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
   * const unsubscribe = store.subscribe(() => render(store.getState()));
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
   * const store = createStore({ count: 0 });
   * const unsubscribe = store.subscribeSelector(
   *   state => state.count,
   *   (next, previous) => record(next, previous),
   * );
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

/**
 * @description Creates a fresh {@link Store}; the argument is always the initial value.
 * Functions are stored rather than called as lazy initializers.
 * @param {T} initialState - Original value retained by `getInitialState()`.
 * @returns {Store<T>} An independent store with no subscriptions or middleware.
 * @example
 * const store = createStore({ count: 0 });
 * store.update(state => ({ count: state.count + 1 }));
 */
export function createStore<T>(initialState: T): Store<T> {
  return new Store(initialState);
}
