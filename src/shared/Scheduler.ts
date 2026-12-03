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
 * scheduler.runBatch(() => scheduler.scheduleComputation(() => {}));
 */
class Scheduler {
  private batchDepth = 0;
  private batchSequence = 0;
  private notificationDepth = 0;
  private flushing = false;
  private readonly notifications: Array<() => void> = [];
  private readonly computations = new Set<() => void>();

  private collect(errors: unknown[], error: unknown): void {
    if (error instanceof NotificationError) {
      errors.push(...error.errors);
    } else {
      errors.push(error);
    }
  }

  private flush(errors: unknown[]): void {
    if (!this.canFlush()) {
      return;
    }

    this.flushing = true;
    try {
      this.drainQueues(errors);
    } finally {
      this.notifications.length = 0;
      this.computations.clear();
      this.flushing = false;
    }
  }

  private canFlush(): boolean {
    return this.batchDepth === 0 && this.notificationDepth === 0 && !this.flushing;
  }

  private drainQueues(errors: unknown[]): void {
    let index = 0;
    while (index < this.notifications.length || this.computations.size > 0) {
      // Ordinary FIFO delivery settles before derived publication. Derived reads
      // pull their inputs, so registration order cannot introduce diamond glitches.
      const next = index < this.notifications.length
        ? this.notifications[index++]
        : this.computations.values().next().value;
      if (next === undefined) {
        break;
      }
      this.execute(next, errors);
    }
  }

  private execute(next: () => void, errors: unknown[]): void {
    this.computations.delete(next);
    try {
      next();
    } catch (error) {
      this.collect(errors, error);
    }
  }

  /**
   * @description Identifies the current synchronous batch, if any.
   * @returns {number | undefined} Current batch identity, or undefined outside a batch.
   * @example
   * const sequence = scheduler.runBatch(() => scheduler.getBatchSequence());
   * sequence !== undefined; // true
   * scheduler.getBatchSequence(); // undefined
   */
  getBatchSequence(): number | undefined {
    return this.batchDepth > 0 ? this.batchSequence : undefined;
  }

  /**
   * @description Reports whether ordinary notifications are waiting for delivery.
   * @returns {boolean} Whether the deferred notification queue is nonempty.
   * @example
   * const pending = scheduler.runBatch(() => {
   *   scheduler.deferNotification(() => {});
   *   return scheduler.hasDeferredNotifications();
   * });
   * // pending: true
   * scheduler.hasDeferredNotifications(); // false
   */
  hasDeferredNotifications(): boolean {
    return this.notifications.length > 0;
  }

  /**
   * @description Queues ordinary delivery until the outer notification or batch drains.
   * @param {() => void} notify - Delivery callback appended in FIFO order.
   * @example
   * const order: string[] = [];
   * scheduler.runBatch(() => {
   *   scheduler.deferNotification(() => order.push("notification"));
   *   order.push("write");
   * });
   * // order: ["write", "notification"]
   */
  deferNotification(notify: () => void): void {
    this.notifications.push(notify);
  }

  /**
   * @description Deduplicates a computation and runs it after ordinary delivery settles.
   * @param {() => void} compute - Stable callback identity used for deduplication.
   * @example
   * const results: string[] = [];
   * const publish = () => { results.push("computed"); };
   * scheduler.runBatch(() => {
   *   scheduler.scheduleComputation(publish);
   *   scheduler.scheduleComputation(publish);
   * });
   * // results: ["computed"]
   */
  scheduleComputation(compute: () => void): void {
    this.computations.add(compute);
    const errors: unknown[] = [];
    this.flush(errors);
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
   * scheduler.runBatch(() => {
   *   scheduler.scheduleComputation(publish);
   *   scheduler.cancelComputation(publish);
   * });
   * // results: []
   */
  cancelComputation(compute: () => void): void {
    this.computations.delete(compute);
  }

  /**
   * @description Runs delivery and drains deferred work before throwing collected failures.
   * @param {() => void} notify - Synchronous delivery operation.
   * @example
   * const order: string[] = [];
   * scheduler.runNotifications(() => {
   *   order.push("current");
   *   scheduler.deferNotification(() => order.push("deferred"));
   * });
   * // order: ["current", "deferred"]
   */
  runNotifications(notify: () => void): void {
    const errors: unknown[] = [];
    this.notificationDepth++;
    try {
      notify();
    } catch (error) {
      this.collect(errors, error);
    } finally {
      this.notificationDepth--;
      this.flush(errors);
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
   * const result = scheduler.runBatch(() => {
   *   scheduler.deferNotification(() => order.push("notification"));
   *   order.push("write");
   *   return 1;
   * });
   * // result: 1; order: ["write", "notification"]
   */
  runBatch<Result>(callback: () => Result): Result {
    let result: Result | undefined;
    let failed = false;
    let failure: unknown;
    const errors: unknown[] = [];
    if (this.batchDepth === 0) {
      this.batchSequence++;
    }
    this.batchDepth++;
    try {
      result = callback();
    } catch (error) {
      failed = true;
      failure = error;
    } finally {
      this.batchDepth--;
      this.flush(errors);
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

/** The single scheduler used by core and composed views. */
export const scheduler = new Scheduler();
