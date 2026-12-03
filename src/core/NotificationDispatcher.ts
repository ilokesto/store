import type { Snapshot } from "../shared/index.js";
import { NotificationError, Scheduler } from "../shared/index.js";
import type { BatchedNotification, Notification, Registration, StoreCommit, SubscriptionTargets } from "./types.js";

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
   * @param {readonly Registration<Snapshot<T>>[]} targets.stateSubscriptions - Registrations eligible for ordinary delivery.
   * @param {readonly Registration<StoreCommit<T>>[]} targets.commitSubscriptions - Registrations eligible for commit observation.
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
    this.notifications.push({ ...targets, state: commit.state, commit, batchSequence: Scheduler.getBatchSequence() });
    this.flushNotifications();
  }

  private flushNotifications(initial?: BatchedNotification<T>): void {
    if (!this.notifying) {
      Scheduler.runNotifications(() => this.deliverNotifications(initial));
    }
  }

  private deliverNotifications(initial?: BatchedNotification<T>): void {
    this.notifying = true;
    const errors: unknown[] = [];
    try {
      if (initial !== undefined) {
        this.deliverTargets(initial.state, initial.stateSubscriptions, errors);
      }
      // Reentrant commits append to this queue; they never recurse into delivery.
      for (const notification of this.notifications) {
        this.deliverTargets(notification.commit, notification.commitSubscriptions, errors);
        this.deliverOrDefer(notification, errors);
      }
    } finally {
      this.notifications.length = 0;
      this.notifying = false;
    }
    if (errors.length > 0) {
      throw new NotificationError(errors, "Store notification failed");
    }
  }

  private deliverTargets<Value>(value: Value, targets: Iterable<Registration<Value>>, errors: unknown[]): void {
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
  }

  private deliverOrDefer(notification: Notification<T>, errors: unknown[]): void {
    if (notification.batchSequence !== undefined) {
      this.mergeBatchedNotification(notification, notification.batchSequence);
    } else if (Scheduler.hasDeferredNotifications()) {
      // An intervening non-batched commit must not overtake a queued batch.
      this.batchedNotification = undefined;
      Scheduler.deferNotification(() => this.flushNotifications({
        state: notification.state,
        stateSubscriptions: new Set(notification.stateSubscriptions),
      }));
    } else {
      this.deliverTargets(notification.state, notification.stateSubscriptions, errors);
    }
  }

  private mergeBatchedNotification(notification: Notification<T>, batchSequence: number): void {
    let pending = this.batchedNotification;
    if (pending?.batchSequence !== batchSequence) {
      pending = {
        state: notification.state,
        stateSubscriptions: new Set(),
        batchSequence,
      };
      this.batchedNotification = pending;
      this.deferBatch(pending);
    }
    pending.state = notification.state;
    for (const subscription of notification.stateSubscriptions) {
      pending.stateSubscriptions.add(subscription);
    }
  }

  private deferBatch(pending: BatchedNotification<T>): void {
    Scheduler.deferNotification(() => this.deliverDeferredBatch(pending));
  }

  private deliverDeferredBatch(pending: BatchedNotification<T>): void {
    if (this.batchedNotification === pending) {
      this.batchedNotification = undefined;
    }
    this.flushNotifications(pending);
  }
}
