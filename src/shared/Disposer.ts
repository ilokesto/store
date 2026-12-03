import type { Unsubscribe } from "./types.js";

/**
 * @description Creates independent one-shot cleanup handles.
 * @example
 * let calls = 0;
 * const handle = Disposer.create(() => { calls++; });
 * handle.dispose();
 * handle.dispose();
 * // calls: 1
 */
export class Disposer {
  private constructor() {}

  /**
   * @description Creates an independent one-shot cleanup handle.
   * Clearing its action before invocation releases references even on failure or
   * reentry. An owner may also clear the handle when it performs cleanup itself.
   * @param {Unsubscribe} cleanup - Owned cleanup action.
   * @returns {{ dispose: Unsubscribe; clear: Unsubscribe }} Cleanup handle and owner-side invalidation.
   * - dispose `Unsubscribe` - Executes the action at most once.
   * - clear `Unsubscribe` - Releases the action without executing it.
   * @example
   * let calls = 0;
   * const { dispose } = Disposer.create(() => { calls++; });
   * dispose();
   * dispose();
   * // calls: 1
   */
  static create(cleanup: Unsubscribe): { dispose: Unsubscribe; clear: Unsubscribe } {
    let pending: Unsubscribe | undefined = cleanup;
    return {
      dispose() {
        const current = pending;
        pending = undefined;
        current?.();
      },
      clear() {
        pending = undefined;
      },
    };
  }
}
