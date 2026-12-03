import { SchedulerContext } from "./SchedulerContext.js";
import { SchedulerQueue } from "./SchedulerQueue.js";

/**
 * @description Groups internal delivery failures without unpacking user-thrown errors.
 * @example
 * const error = new NotificationError([new Error("listener failed")], "Delivery failed");
 * error.errors.length; // 1
 */
export class NotificationError extends AggregateError {}

/**
 * @description Coordinates synchronous scopes and drains the shared notification and computation queues.
 * @example
 * Scheduler.runBatch(() => Scheduler.scheduleComputation(() => {}));
 */
export class Scheduler {
  private static readonly context = new SchedulerContext();
  private static readonly queue = new SchedulerQueue();
  private static flushing = false;

  private constructor() {}

  private static collect(errors: unknown[], error: unknown): void {
    if (error instanceof NotificationError) {
      errors.push(...error.errors);
    } else {
      errors.push(error);
    }
  }

  private static flush(errors: unknown[]): void {
    if (!Scheduler.canFlush()) {
      return;
    }

    Scheduler.flushing = true;
    try {
      Scheduler.queue.drain(next => Scheduler.execute(next, errors));
    } finally {
      Scheduler.queue.clear();
      Scheduler.flushing = false;
    }
  }

  private static canFlush(): boolean {
    return Scheduler.context.isIdle() && !Scheduler.flushing;
  }

  private static execute(next: () => void, errors: unknown[]): void {
    try {
      next();
    } catch (error) {
      Scheduler.collect(errors, error);
    }
  }

  /**
   * @description Identifies the current synchronous batch, if any.
   * @returns {number | undefined} Current batch identity, or undefined outside a batch.
   * @example
   * const sequence = Scheduler.runBatch(() => Scheduler.getBatchSequence());
   * sequence !== undefined; // true
   * Scheduler.getBatchSequence(); // undefined
   */
  static getBatchSequence(): number | undefined {
    return Scheduler.context.getBatchSequence();
  }

  /**
   * @description Reports whether ordinary notifications are waiting for delivery.
   * @returns {boolean} Whether the deferred notification queue is nonempty.
   * @example
   * const pending = Scheduler.runBatch(() => {
   *   Scheduler.deferNotification(() => {});
   *   return Scheduler.hasDeferredNotifications();
   * });
   * // pending: true
   * Scheduler.hasDeferredNotifications(); // false
   */
  static hasDeferredNotifications(): boolean {
    return Scheduler.queue.hasDeferredNotifications();
  }

  /**
   * @description Queues ordinary delivery until the outer notification or batch drains.
   * @param {() => void} notify - Delivery callback appended in FIFO order.
   * @example
   * const order: string[] = [];
   * Scheduler.runBatch(() => {
   *   Scheduler.deferNotification(() => order.push("notification"));
   *   order.push("write");
   * });
   * // order: ["write", "notification"]
   */
  static deferNotification(notify: () => void): void {
    Scheduler.queue.deferNotification(notify);
  }

  /**
   * @description Deduplicates a computation and runs it after ordinary delivery settles.
   * @param {() => void} compute - Stable callback identity used for deduplication.
   * @example
   * const results: string[] = [];
   * const publish = () => { results.push("computed"); };
   * Scheduler.runBatch(() => {
   *   Scheduler.scheduleComputation(publish);
   *   Scheduler.scheduleComputation(publish);
   * });
   * // results: ["computed"]
   */
  static scheduleComputation(compute: () => void): void {
    Scheduler.queue.scheduleComputation(compute);
    const errors: unknown[] = [];
    Scheduler.flush(errors);
    if (errors.length > 0) {
      throw new NotificationError(errors, "Store notification failed");
    }
  }

  /**
   * @description Removes a queued computation without invoking it.
   * @param {() => void} compute - Previously scheduled callback identity.
   * @example
   * const results: string[] = [];
   * const publish = () => { results.push("computed"); };
   * Scheduler.runBatch(() => {
   *   Scheduler.scheduleComputation(publish);
   *   Scheduler.cancelComputation(publish);
   * });
   * // results: []
   */
  static cancelComputation(compute: () => void): void {
    Scheduler.queue.cancelComputation(compute);
  }

  /**
   * @description Runs delivery and drains deferred work before throwing collected failures.
   * @param {() => void} notify - Synchronous delivery operation.
   * @example
   * const order: string[] = [];
   * Scheduler.runNotifications(() => {
   *   order.push("current");
   *   Scheduler.deferNotification(() => order.push("deferred"));
   * });
   * // order: ["current", "deferred"]
   */
  static runNotifications(notify: () => void): void {
    const errors: unknown[] = [];
    Scheduler.context.beginNotification();
    try {
      notify();
    } catch (error) {
      Scheduler.collect(errors, error);
    } finally {
      Scheduler.context.endNotification();
      Scheduler.flush(errors);
    }
    if (errors.length > 0) {
      throw new NotificationError(errors, "Store notification failed");
    }
  }

  /**
   * @description Runs a synchronous batch and drains the shared scheduler at the outermost boundary.
   * @param {() => Result} callback - Synchronous work whose writes share deferred delivery.
   * @returns {Result} Callback result after deferred notifications finish.
   * @example
   * const order: string[] = [];
   * const result = Scheduler.runBatch(() => {
   *   Scheduler.deferNotification(() => order.push("notification"));
   *   order.push("write");
   *   return 1;
   * });
   * // result: 1; order: ["write", "notification"]
   */
  static runBatch<Result>(callback: () => Result): Result {
    let result: Result | undefined;
    let failed = false;
    let failure: unknown;
    const errors: unknown[] = [];
    Scheduler.context.beginBatch();
    try {
      result = callback();
    } catch (error) {
      failed = true;
      failure = error;
    } finally {
      Scheduler.context.endBatch();
      Scheduler.flush(errors);
    }
    if (failed) {
      if (errors.length === 0) {
        throw failure;
      }
      throw new NotificationError([failure, ...errors], "Batch callback and notification failed");
    }
    if (errors.length > 0) {
      throw new NotificationError(errors, "Store notification failed");
    }
    return result as Result;
  }
}
