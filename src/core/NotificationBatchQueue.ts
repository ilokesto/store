import type { Snapshot } from "../shared/index.js";
import { Scheduler } from "../shared/index.js";
import type { BatchedNotification, Notification, Registration, StoreCommit } from "./types.js";

/**
 * @description Owns one store's pending batch and preserves the order of deferred state notifications.
 * @example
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
export class NotificationBatchQueue<T> {
  private pending: BatchedNotification<T> | undefined;

  /**
   * @description Supplies the dispatcher callback that resumes deferred state delivery.
   * @param {(notification: BatchedNotification<T>) => void} deliver - Delivers a deferred notification.
   * @example
   * const queue = new NotificationBatchQueue<number>(notification => {
   *   for (const target of notification.stateSubscriptions) {
   *     if (target.active) target.notify?.(notification.state);
   *   }
   * });
   */
  constructor(private readonly deliver: (notification: BatchedNotification<T>) => void) {}

  /**
   * @description Merges notifications in the same batch or defers ordinary delivery behind queued work.
   * @param {Notification<T>} notification - Captured state change and its delivery targets.
   * @param {Snapshot<T>} notification.state - Committed state.
   * @param {StoreCommit<T>} notification.commit - Individual commit.
   * @param {Snapshot<T>} notification.commit.state - Committed state.
   * @param {Snapshot<T>} notification.commit.previousState - Previous state.
   * @param {number} notification.commit.sequence - Store-local commit number.
   * @param {unknown} notification.commit.source - Commit source.
   * @param {readonly Registration<Snapshot<T>>[]} notification.stateSubscriptions - State delivery targets.
   * @param {readonly Registration<StoreCommit<T>>[]} notification.commitSubscriptions - Commit delivery targets.
   * @param {number | undefined} notification.batchSequence - Batch identity, when present.
   * @returns {boolean} Whether state delivery has been deferred.
   * @example
   * const observed: number[] = [];
   * const queue = new NotificationBatchQueue<number>(notification => observed.push(notification.state));
   * Scheduler.runBatch(() => {
   *   queue.deferIfNeeded({
   *     state: 1,
   *     commit: { state: 1, previousState: 0, sequence: 1, source: undefined },
   *     stateSubscriptions: [],
   *     commitSubscriptions: [],
   *     batchSequence: Scheduler.getBatchSequence(),
   *   });
   * });
   * // observed: [1]
   */
  deferIfNeeded(notification: Notification<T>): boolean {
    if (notification.batchSequence !== undefined) {
      this.merge(notification, notification.batchSequence);
      return true;
    }
    if (Scheduler.hasDeferredNotifications()) {
      this.deferOrdinary(notification);
      return true;
    }
    return false;
  }

  private deferOrdinary(notification: Notification<T>): void {
    // An intervening non-batched commit must not overtake a queued batch.
    this.pending = undefined;
    Scheduler.deferNotification(() => this.deliver({
      state: notification.state,
      stateSubscriptions: new Set(notification.stateSubscriptions),
    }));
  }

  private merge(notification: Notification<T>, batchSequence: number): void {
    let pending = this.pending;
    if (pending?.batchSequence !== batchSequence) {
      pending = {
        state: notification.state,
        stateSubscriptions: new Set(),
        batchSequence,
      };
      this.pending = pending;
      this.deferBatch(pending);
    }
    pending.state = notification.state;
    for (const subscription of notification.stateSubscriptions) {
      pending.stateSubscriptions.add(subscription);
    }
  }

  private deferBatch(pending: BatchedNotification<T>): void {
    Scheduler.deferNotification(() => this.deliverBatch(pending));
  }

  private deliverBatch(pending: BatchedNotification<T>): void {
    if (this.pending === pending) {
      this.pending = undefined;
    }
    this.deliver(pending);
  }
}
