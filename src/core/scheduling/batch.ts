import { runBatch } from "./scheduler.js";

/**
 * @description Coalesces ordinary notifications until the outermost synchronous callback ends.
 * Writes and commit observers remain immediate; errors never roll state back.
 * Promise-returning callbacks are rejected by the type contract. Async work after
 * a callback returns is outside the batch.
 * @param {() => Result} callback - Synchronous work whose writes share deferred delivery.
 * @returns {Result} Callback result after deferred notifications finish.
 * @example
 * batch(() => { first.set(1); second.set(2); });
 */
export function batch<Result>(
  callback: () => Result & (
    Extract<Result, PromiseLike<unknown>> extends never ? unknown : never
  )
): Result {
  return runBatch(callback);
}
