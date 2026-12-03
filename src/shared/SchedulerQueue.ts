/**
 * @description Owns deferred notifications and deduplicated computations in delivery order.
 * @example
 * const queue = new SchedulerQueue();
 * const order: string[] = [];
 * queue.scheduleComputation(() => order.push("compute"));
 * queue.deferNotification(() => order.push("notify"));
 * queue.drain(next => next());
 * queue.clear();
 * // order: ["notify", "compute"]
 */
export class SchedulerQueue {
  private readonly deferredNotificationCallbacks: Array<() => void> = [];
  private readonly computations = new Set<() => void>();

  /**
   * @description Reports whether the deferred notification queue is nonempty during the current drain.
   * @returns {boolean} Whether deferred notifications have been queued.
   * @example
   * const queue = new SchedulerQueue();
   * queue.deferNotification(() => {});
   * queue.hasDeferredNotifications(); // true
   * queue.clear();
   */
  hasDeferredNotifications(): boolean {
    return this.deferredNotificationCallbacks.length > 0;
  }

  /**
   * @description Appends an ordinary notification in FIFO order.
   * @param {() => void} notify - Deferred delivery callback.
   * @example
   * const queue = new SchedulerQueue();
   * const order: string[] = [];
   * queue.deferNotification(() => order.push("notify"));
   * queue.drain(next => next());
   * queue.clear();
   * // order: ["notify"]
   */
  deferNotification(notify: () => void): void {
    this.deferredNotificationCallbacks.push(notify);
  }

  /**
   * @description Queues a computation once by callback identity.
   * @param {() => void} compute - Stable computation callback.
   * @example
   * const queue = new SchedulerQueue();
   * const results: number[] = [];
   * const compute = () => { results.push(1); };
   * queue.scheduleComputation(compute);
   * queue.scheduleComputation(compute);
   * queue.drain(next => next());
   * queue.clear();
   * // results: [1]
   */
  scheduleComputation(compute: () => void): void {
    this.computations.add(compute);
  }

  /**
   * @description Removes a queued computation without running it.
   * @param {() => void} compute - Previously scheduled callback.
   * @example
   * const queue = new SchedulerQueue();
   * const compute = () => {};
   * queue.scheduleComputation(compute);
   * queue.cancelComputation(compute);
   * queue.drain(next => next());
   * queue.clear();
   */
  cancelComputation(compute: () => void): void {
    this.computations.delete(compute);
  }

  /**
   * @description Drains notifications before computations, including work appended during execution.
   * @param {(next: () => void) => void} execute - Executes a selected callback with the scheduler's error policy.
   * @example
   * const queue = new SchedulerQueue();
   * const order: number[] = [];
   * queue.deferNotification(() => {
   *   order.push(1);
   *   queue.deferNotification(() => order.push(2));
   * });
   * queue.drain(next => next());
   * queue.clear();
   * // order: [1, 2]
   */
  drain(execute: (next: () => void) => void): void {
    let index = 0;
    while (index < this.deferredNotificationCallbacks.length || this.computations.size > 0) {
      // Ordinary FIFO delivery settles before derived publication. Derived reads
      // pull their inputs, so registration order cannot introduce diamond glitches.
      const next = index < this.deferredNotificationCallbacks.length
        ? this.deferredNotificationCallbacks[index++]
        : this.computations.values().next().value;
      if (next === undefined) {
        break;
      }
      this.computations.delete(next);
      execute(next);
    }
  }

  /**
   * @description Releases all queued callbacks after a drain.
   * @example
   * const queue = new SchedulerQueue();
   * queue.deferNotification(() => {});
   * queue.clear();
   * queue.hasDeferredNotifications(); // false
   */
  clear(): void {
    this.deferredNotificationCallbacks.length = 0;
    this.computations.clear();
  }
}
