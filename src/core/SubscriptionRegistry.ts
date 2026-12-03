import type { StoreCommit } from "./types.js";
import type {
  EqualityFn, Listener, Selector, SelectorListener, Snapshot, Unsubscribe,
} from "../shared/index.js";
import { createDisposer } from "../shared/index.js";

export type Registration<Value> = {
  readonly active: boolean;
  readonly notify: ((value: Value) => void) | undefined;
};

export type SubscriptionTargets<T> = {
  readonly subscriptions: readonly Registration<Snapshot<T>>[];
  readonly observers: readonly Registration<StoreCommit<T>>[];
};

function register<Value>(
  registrations: Set<Registration<Value>>,
  notify: (value: Value) => void
): Unsubscribe {
  const registration: { active: boolean; notify: ((value: Value) => void) | undefined } = {
    active: true,
    notify,
  };
  registrations.add(registration);
  return createDisposer(() => {
    registration.active = false;
    registrations.delete(registration);
    // Captured notification queues may still contain this inactive registration.
    registration.notify = undefined;
  }).dispose;
}

/**
 * @description Owns independent registrations and captures their identities, not their active flags, at each commit.
 * @example
 * const state = new StateContainer(0);
 * const registry = new SubscriptionRegistry<number>(() => state.getState());
 * const stop = registry.subscribe(() => {});
 * registry.capture().subscriptions.length; // 1
 * stop();
 * registry.capture().subscriptions.length; // 0
 */
export class SubscriptionRegistry<T> {
  private readonly subscriptions = new Set<Registration<Snapshot<T>>>();
  private readonly observers = new Set<Registration<StoreCommit<T>>>();

  /**
   * @description Supplies the current snapshot for establishing selector baselines at registration.
   * @param {() => Snapshot<T>} readState - Reads the underlying state without going through public overrides.
   * @example
   * const state = new StateContainer(0);
   * const registry = new SubscriptionRegistry<number>(() => state.getState());
   * registry.capture().subscriptions.length; // 0
   */
  constructor(private readonly readState: () => Snapshot<T>) {}

  /**
   * @description Registers an invalidation without invoking it or passing the state to it.
   * @param {Listener} listener - Callback to invoke for an active registration.
   * @returns {Unsubscribe} Disables this registration, including queued deliveries.
   * @example
   * const registry = new SubscriptionRegistry<number>(() => 0);
   * const stop = registry.subscribe(() => {});
   * registry.capture().subscriptions.length; // 1
   * stop();
   * registry.capture().subscriptions.length; // 0
   */
  subscribe(listener: Listener): Unsubscribe {
    return register(this.subscriptions, () => listener());
  }

  /**
   * @description Registers an observer for changed commits before ordinary delivery.
   * @param {(commit: StoreCommit<T>) => void} listener - Callback receiving captured commit metadata.
   * @returns {Unsubscribe} Disables this observer even if a commit already captured it.
   * @example
   * const registry = new SubscriptionRegistry<number>(() => 0);
   * const dispatcher = new NotificationDispatcher<number>();
   * const observed: number[] = [];
   * const stop = registry.subscribeCommit(commit => observed.push(commit.sequence));
   * dispatcher.enqueue(
   *   { state: 1, previousState: 0, sequence: 1, source: undefined },
   *   registry.capture(),
   * );
   * // observed: [1]
   * stop();
   */
  subscribeCommit(listener: (commit: StoreCommit<T>) => void): Unsubscribe {
    return register(this.observers, listener);
  }

  /**
   * @description Establishes the initial selection immediately and advances it before each changed delivery.
   * @param {Selector<T, Selection>} selector - Projects the captured snapshot.
   * @param {SelectorListener<Selection>} listener - Receives the changed selection and its previous baseline.
   * @param {EqualityFn<Selection>} equalityFn - Equal selections retain the previous baseline.
   * @returns {Unsubscribe} Disables delivery to this selector registration.
   * @example
   * const registry = new SubscriptionRegistry<{ count: number }>(() => ({ count: 0 }));
   * const dispatcher = new NotificationDispatcher<{ count: number }>();
   * const observed: number[] = [];
   * const stop = registry.subscribeSelector(state => state.count, next => observed.push(next), Object.is);
   * dispatcher.enqueue(
   *   { state: { count: 1 }, previousState: { count: 0 }, sequence: 1, source: undefined },
   *   registry.capture(),
   * );
   * // observed: [1]
   * stop();
   */
  subscribeSelector<Selection>(
    selector: Selector<T, Selection>,
    listener: SelectorListener<Selection>,
    equalityFn: EqualityFn<Selection>
  ): Unsubscribe {
    let previousSelection = selector(this.readState());
    return register(this.subscriptions, state => {
      const nextSelection = selector(state);
      if (equalityFn(previousSelection, nextSelection)) {
        return;
      }
      const previous = previousSelection;
      previousSelection = nextSelection;
      listener(nextSelection, previous);
    });
  }

  /**
   * @description Takes an ordered membership snapshot while leaving later cancellation effective.
   * @returns {SubscriptionTargets<T>} Targets present when the commit was recorded.
   * - subscriptions `readonly Registration<Snapshot<T>>[]` - Ordinary listeners, including selector registrations.
   * - observers `readonly Registration<StoreCommit<T>>[]` - Commit observers in registration order.
   * @example
   * const registry = new SubscriptionRegistry<number>(() => 0);
   * const stop = registry.subscribe(() => {});
   * const targets = registry.capture();
   * stop();
   * targets.subscriptions[0]?.active; // false
   */
  capture(): SubscriptionTargets<T> {
    return { subscriptions: [...this.subscriptions], observers: [...this.observers] };
  }
}
