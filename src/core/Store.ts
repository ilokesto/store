import { MiddlewarePipeline } from "./MiddlewarePipeline.js";
import { NotificationDispatcher } from "./NotificationDispatcher.js";
import { StateContainer } from "./StateContainer.js";
import { SubscriptionRegistry } from "./SubscriptionRegistry.js";
import type {
    Middleware,
    MiddlewareOptions,
    SetOptions,
    SetStateAction,
    StoreCommit,
} from "./types.js";
import type {
    Listener,
    ReadableStore,
    Selector,
    SelectorListener,
    Snapshot,
    SubscribableStore,
    SubscribeArguments,
    SubscribeOptions,
    Unsubscribe,
    WritableStore,
} from "../shared/index.js";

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
 * const unsubscribe = store.subscribe(
 *   state => state.count,
 *   next => changes.push(next),
 * );
 * store.update(state => ({ count: state.count + 1 }));
 * // changes: [1]
 * unsubscribe();
 */
export class Store<T> implements ReadableStore<T>, WritableStore<T>, SubscribableStore<T> {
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
   * @returns {Unsubscribe} Idempotent disposer that releases this observer's references.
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
   * @description Replaces the value through middleware without invoking callable state.
   * Non-callable replacements reach middleware unchanged. Middleware may delay,
   * transform or discard the replacement. An equal resolved value does not commit or notify.
   * Explicitly bypassing middleware commits immediately through the same
   * notification engine; source identifies only that direct commit.
   * @param {T} value - Literal replacement, including callable values.
   * @param {SetOptions} [options] - Optional direct replacement settings.
   * @param {boolean} [options.bypassMiddleware] - Defaults to false; true skips middleware.
   * @param {unknown} [options.source] - Identity associated only with a bypassed commit.
   * @example
   * const store = new Store<() => string>(() => "initial");
   * store.set(() => "replacement");
   * const callback = store.getState();
   * callback(); // "replacement"
   *
   * const counter = new Store(0);
   * const remove = counter.addMiddleware((action, next) => next(typeof action === "number" ? action * 2 : action), { position: "append" });
   * counter.set(3); // commits 6
   * counter.set(3, { bypassMiddleware: true, source: "restore" });
   * counter.getState(); // 3
   * remove();
   */
  set(value: T, options?: SetOptions): void {
    if (options?.bypassMiddleware === true) {
      this.applyState(() => value, options.source);
      return;
    }
    if (options?.source !== undefined) {
      throw new TypeError("A commit source requires bypassMiddleware: true");
    }
    this.middlewares.dispatch(typeof value === "function" ? () => value : value);
  }

  /**
   * @description Computes a replacement through middleware against the state at execution time.
   * Middleware may delay, transform or discard the updater. An equal resolved value
   * does not commit or notify.
   * @param {(previousState: T) => T} updater - Computes the next state from the current state.
   * @example
   * const store = new Store(0);
   * store.update(previous => previous + 1);
   * store.getState(); // 1
   */
  update(updater: (previousState: T) => T): void {
    this.middlewares.dispatch(updater);
  }

  /**
   * @description Registers middleware at the specified end of the chain.
   * The returned remover is independent and idempotent, including duplicate
   * callbacks. Changes affect future actions, not already captured continuations.
   * @param {Middleware<T>} middleware - Interceptor to register.
   * @param {MiddlewareOptions} options - Required insertion options.
   * @param {"prepend" | "append"} options.position - Before or after existing middleware.
   * @returns {() => void} Removes only this registration and releases the remover's references.
   * @example
   * const store = new Store(0);
   * const removeDouble = store.addMiddleware((action, next) => next(typeof action === "number" ? action * 2 : action), { position: "append" });
   * const removeIncrement = store.addMiddleware((action, next) => next(typeof action === "number" ? action + 1 : action), { position: "prepend" });
   * store.set(3);
   * store.getState(); // 8
   * removeIncrement();
   * store.set(3);
   * store.getState(); // 6
   * removeDouble();
   */
  addMiddleware(middleware: Middleware<T>, options: MiddlewareOptions): () => void {
    return this.middlewares.add(middleware, options);
  }

  /**
   * @description Registers an invalidation callback or a selector subscription.
   * Duplicate callbacks own independent disposers; removal takes effect
   * immediately, even if the callback has a queued notification.
   * Selectors read captured commit values, whereas getState reads the latest state.
   * Selector/equality failure preserves the previous baseline; listener failure
   * occurs after the baseline advances. Listeners are not called on registration.
   * @param {Listener | SelectorListener<Selection>} listener - Invalidation callback or listener for changed selections.
   * @param {Selector<T, Selection>} selector - Pure computation over captured state in the selector overload.
   * @param {SubscribeOptions<Selection>} [options] - Optional selector comparison settings.
   * @param {EqualityFn<Selection>} [options.equalityFn] - Equal selections skip delivery; defaults to Object.is.
   * @returns {Unsubscribe} Idempotent disposer that suppresses pending delivery and releases registration references.
   * @example
   * const store = new Store(0);
   * const observed: number[] = [];
   * const unsubscribe = store.subscribe(() => observed.push(store.getState()));
   * store.set(1);
   * // observed: [1]
   * unsubscribe();
   *
   * const counter = new Store({ count: 0 });
   * const changes: Array<[number, number]> = [];
   * const stop = counter.subscribe(
   *   state => state.count,
   *   (next, previous) => changes.push([previous, next]),
   *   { equalityFn: Object.is },
   * );
   * counter.set({ count: 1 });
   * // changes: [[0, 1]]
   * stop();
   */
  subscribe(listener: Listener): Unsubscribe;
  subscribe<Selection>(
    selector: Selector<T, Selection>,
    listener: SelectorListener<Selection>,
    options?: SubscribeOptions<Selection>
  ): Unsubscribe;
  subscribe<Selection>(...args: SubscribeArguments<T, Selection>): Unsubscribe {
    if (args.length === 1) {
      return this.subscriptions.subscribe(args[0]);
    }
    const [selector, listener, options] = args;
    return this.subscriptions.subscribeSelector(selector, listener, options?.equalityFn ?? Object.is);
  }

  private applyState(nextState: SetStateAction<T>, source?: unknown): void {
    const commit = this.state.commit(nextState, source);
    if (commit !== undefined) {
      this.notifications.enqueue(commit, this.subscriptions.capture());
    }
  }
}
