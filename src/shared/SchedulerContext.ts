/**
 * @description Tracks nested synchronous batches and notification delivery scopes.
 * @example
 * const context = new SchedulerContext();
 * context.beginBatch();
 * context.getBatchSequence(); // 1
 * context.endBatch();
 * context.isIdle(); // true
 */
export class SchedulerContext {
  private batchDepth = 0;
  private batchSequence = 0;
  private notificationDepth = 0;

  /**
   * @description Enters a batch, assigning a new identity only at the outermost boundary.
   * @example
   * const context = new SchedulerContext();
   * context.beginBatch();
   * context.beginBatch();
   * context.getBatchSequence(); // 1
   * context.endBatch();
   * context.endBatch();
   */
  beginBatch(): void {
    if (this.batchDepth === 0) {
      this.batchSequence++;
    }
    this.batchDepth++;
  }

  /**
   * @description Leaves the current batch scope.
   * @example
   * const context = new SchedulerContext();
   * context.beginBatch();
   * context.endBatch();
   * context.getBatchSequence(); // undefined
   */
  endBatch(): void {
    this.batchDepth--;
  }

  /**
   * @description Enters a synchronous notification delivery scope.
   * @example
   * const context = new SchedulerContext();
   * context.beginNotification();
   * context.isIdle(); // false
   * context.endNotification();
   */
  beginNotification(): void {
    this.notificationDepth++;
  }

  /**
   * @description Leaves the current notification delivery scope.
   * @example
   * const context = new SchedulerContext();
   * context.beginNotification();
   * context.endNotification();
   * context.isIdle(); // true
   */
  endNotification(): void {
    this.notificationDepth--;
  }

  /**
   * @description Identifies the active outermost batch.
   * @returns {number | undefined} Batch identity or undefined outside a batch.
   * @example
   * const context = new SchedulerContext();
   * context.beginBatch();
   * context.getBatchSequence(); // 1
   * context.endBatch();
   */
  getBatchSequence(): number | undefined {
    return this.batchDepth > 0 ? this.batchSequence : undefined;
  }

  /**
   * @description Reports whether all batch and delivery scopes have exited.
   * @returns {boolean} Whether no synchronous scopes are active.
   * @example
   * const context = new SchedulerContext();
   * context.isIdle(); // true
   */
  isIdle(): boolean {
    return this.batchDepth === 0 && this.notificationDepth === 0;
  }
}
