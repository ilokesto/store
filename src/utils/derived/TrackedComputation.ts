import { PropertyTracker } from "./PropertyTracker.js";

/**
 * @description Retains the last successful shallow observation and its selection for one selector.
 * @example
 * const count = (state: { count: number }) => state.count;
 * const computation = new TrackedComputation(count);
 * computation.evaluate({ count: 1 }); // 1
 * computation.clear();
 */
export class TrackedComputation<Input, Selection> {
  private cached?: { readonly tracker: PropertyTracker; readonly result: Selection };

  /**
   * @description Associates one selector with its own observation cache.
   * @param {(state: Input) => Selection} compute - Pure synchronous selector for all snapshots.
   * @example
   * const computation = new TrackedComputation((state: { count: number }) => state.count);
   * computation.evaluate({ count: 1 }); // 1
   * computation.clear();
   */
  constructor(private readonly compute: (state: Input) => Selection) {}

  /**
   * @description Reuses the previous result when observed properties match, or runs the selector.
   * @param {Input} state - Current immutable source snapshot.
   * @returns {Selection} The selected value, unwrapping a direct proxy result to the raw root.
   * @example
   * const computation = new TrackedComputation(
   *   (state: { count: number; other: number }) => ({ count: state.count }),
   * );
   * const first = computation.evaluate({ count: 1, other: 0 });
   * const second = computation.evaluate({ count: 1, other: 1 });
   * first === second; // true
   * computation.clear();
   */
  evaluate(state: Input): Selection {
    const { compute } = this;
    if (!TrackedComputation.isTrackable(state)) {
      const selection = compute(state);
      this.cached = undefined;
      return selection;
    }
    if (this.cached !== undefined && this.cached.tracker.matches(state)) {
      return this.cached.result;
    }

    const { tracker, proxy, revoke } = PropertyTracker.open(state);
    try {
      const selection = compute(proxy);
      if (Object.is(selection, proxy)) {
        // Returning the whole input observes its identity, not zero properties.
        this.cached = undefined;
        return state as Selection;
      }
      this.cached = { tracker, result: selection };
      return selection;
    } finally {
      // Escaped reads must not silently add dependencies after cache publication.
      revoke();
    }
  }

  /**
   * @description Releases the last observation and selected value when the owning view is disposed.
   * @example
   * const computation = new TrackedComputation((state: { count: number }) => ({ count: state.count }));
   * const first = computation.evaluate({ count: 1 });
   * computation.clear();
   * const second = computation.evaluate({ count: 1 });
   * first === second; // false
   * computation.clear();
   */
  clear(): void {
    this.cached = undefined;
  }

  private static isTrackable(value: unknown): value is object {
    if (value === null || typeof value !== "object") {
      return false;
    }
    const prototype = Reflect.getPrototypeOf(value);
    return Array.isArray(value)
      ? prototype === Array.prototype
      : prototype === Object.prototype || prototype === null;
  }
}
