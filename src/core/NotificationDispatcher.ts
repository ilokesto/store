import {
  deferNotification,
  getBatchSequence,
  hasDeferredNotifications,
  NotificationError,
  runNotifications,
} from "../shared/index.js";
import type { Registration, SubscriptionTargets } from "./SubscriptionRegistry.js";
import type { StoreCommit } from "./types.js";
import type { Snapshot } from "../shared/index.js";

type Notification<T> = SubscriptionTargets<T> & {
  readonly state: Snapshot<T>;
  readonly commit: StoreCommit<T>;
  readonly batchSequence: number | undefined;
};

type BatchedNotification<T> = {
  state: Snapshot<T>;
  readonly subscriptions: Set<Registration<Snapshot<T>>>;
  readonly batchSequence?: number;
};

/**
 * @description Delivers one store's notifications in commit order and coordinates ordinary batched delivery with other stores.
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
export class NotificationDispatcher<T> {
  private readonly notifications: Notification<T>[] = [];
  private notifying = false;
  private batchedNotification: BatchedNotification<T> | undefined;

  /**
   * @description Queues captured targets and drains synchronous delivery unless an outer delivery already owns the queue.
   * @param {StoreCommit<T>} commit - Changed commit observed before ordinary listeners run.
   * @param {Snapshot<T>} commit.state - Captured committed snapshot.
   * @param {Snapshot<T>} commit.previousState - Snapshot before this change.
   * @param {number} commit.sequence - Store-local change number.
   * @param {unknown} commit.source - Identity associated with this change.
   * @param {SubscriptionTargets<T>} targets - Membership captured at commit time.
   * @param {readonly Registration<Snapshot<T>>[]} targets.subscriptions - Registrations eligible for ordinary delivery.
   * @param {readonly Registration<StoreCommit<T>>[]} targets.observers - Registrations eligible for commit observation.
   * @example
   * const registry = new SubscriptionRegistry<number>(() => 0);
   * const dispatcher = new NotificationDispatcher<number>();
   * const observed: number[] = [];
   * const stop = registry.subscribeSelector(value => value, next => observed.push(next), Object.is);
   * dispatcher.enqueue(
   *   { state: 1, previousState: 0, sequence: 1, source: undefined },
   *   registry.capture(),
   * );
   * // observed: [1]
   * stop();
   */
  enqueue(commit: StoreCommit<T>, targets: SubscriptionTargets<T>): void {
    this.notifications.push({ ...targets, state: commit.state, commit, batchSequence: getBatchSequence() });
    this.flushNotifications();
  }

  private flushNotifications(initial?: BatchedNotification<T>): void {
    if (!this.notifying) {
      runNotifications(() => this.deliverNotifications(initial));
    }
  }

  private deliverNotifications(initial?: BatchedNotification<T>): void {
    this.notifying = true;
    const errors: unknown[] = [];
    const deliver = <Value>(value: Value, targets: Iterable<Registration<Value>>) => {
      for (const target of targets) {
        if (!target.active) {
          continue;
        }
        try {
          target.notify?.(value);
        } catch (error) {
          errors.push(error);
        }
      }
    };
    try {
      if (initial !== undefined) {
        deliver(initial.state, initial.subscriptions);
      }
      // Reentrant commits append to this queue; they never recurse into delivery.
      for (const notification of this.notifications) {
        deliver(notification.commit, notification.observers);
        if (notification.batchSequence !== undefined) {
          if (this.batchedNotification?.batchSequence !== notification.batchSequence) {
            const pending: BatchedNotification<T> = {
              state: notification.state,
              subscriptions: new Set(),
              batchSequence: notification.batchSequence,
            };
            this.batchedNotification = pending;
            deferNotification(() => {
              if (this.batchedNotification === pending) {
                this.batchedNotification = undefined;
              }
              this.flushNotifications(pending);
            });
          }
          this.batchedNotification.state = notification.state;
          for (const subscription of notification.subscriptions) {
            this.batchedNotification.subscriptions.add(subscription);
          }
        } else if (hasDeferredNotifications()) {
          // An intervening non-batched commit must not overtake a queued batch.
          this.batchedNotification = undefined;
          deferNotification(() => this.flushNotifications({
            state: notification.state,
            subscriptions: new Set(notification.subscriptions),
          }));
        } else {
          deliver(notification.state, notification.subscriptions);
        }
      }
    } finally {
      this.notifications.length = 0;
      this.notifying = false;
    }
    if (errors.length > 0) {
      throw new NotificationError(errors, "Store notification failed");
    }
  }
}
