/**
 * @description Groups internal delivery failures without unpacking user-thrown errors.
 * @example
 * const error = new NotificationError([new Error("listener failed")], "Delivery failed");
 * error.errors.length; // 1
 */
export class NotificationError extends AggregateError {}

/**
 * @description Owns the shared notification and computation queues.
 * @example
 * Scheduler.runBatch(() => Scheduler.scheduleComputation(() => {}));
 */
export class Scheduler {
  private static batchDepth = 0;
  private static batchSequence = 0;
  private static notificationDepth = 0;
  private static flushing = false;
  private static readonly notifications: Array<() => void> = [];
  private static readonly computations = new Set<() => void>();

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
      Scheduler.drainQueues(errors);
    } finally {
      Scheduler.notifications.length = 0;
      Scheduler.computations.clear();
      Scheduler.flushing = false;
    }
  }

  private static canFlush(): boolean {
    return Scheduler.batchDepth === 0 && Scheduler.notificationDepth === 0 && !Scheduler.flushing;
  }

  private static drainQueues(errors: unknown[]): void {
    let index = 0;
    while (index < Scheduler.notifications.length || Scheduler.computations.size > 0) {
      // Ordinary FIFO delivery settles before derived publication. Derived reads
      // pull their inputs, so registration order cannot introduce diamond glitches.
      const next = index < Scheduler.notifications.length
        ? Scheduler.notifications[index++]
        : Scheduler.computations.values().next().value;
      if (next === undefined) {
        break;
      }
      Scheduler.execute(next, errors);
    }
  }

  private static execute(next: () => void, errors: unknown[]): void {
    Scheduler.computations.delete(next);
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
    return Scheduler.batchDepth > 0 ? Scheduler.batchSequence : undefined;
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
    return Scheduler.notifications.length > 0;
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
    Scheduler.notifications.push(notify);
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
    Scheduler.computations.add(compute);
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
    Scheduler.computations.delete(compute);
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
    Scheduler.notificationDepth++;
    try {
      notify();
    } catch (error) {
      Scheduler.collect(errors, error);
    } finally {
      Scheduler.notificationDepth--;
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
    if (Scheduler.batchDepth === 0) {
      Scheduler.batchSequence++;
    }
    Scheduler.batchDepth++;
    try {
      result = callback();
    } catch (error) {
      failed = true;
      failure = error;
    } finally {
      Scheduler.batchDepth--;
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