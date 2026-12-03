import type { EqualityFn, Selector, Snapshot } from "../../shared/index.js";
import type { MemoizeSelectorOptions } from "./types.js";

/**
 * @description Owns a bounded least-recently-used selector cache.
 * Failed computations are never cached.
 * @example
 * const cache = new SelectorCache((value: number) => value * 2);
 * cache.evaluate(2); // 4
 * cache.clear();
 */
export class SelectorCache<T, Selection> {
  private readonly maxSize: number;
  private readonly equals: EqualityFn<Snapshot<T>>;
  private readonly entries: Array<{ input: Snapshot<T>; result: Selection }> = [];

  /**
   * @description Creates an empty cache for a pure selector.
   * @param {Selector<T, Selection>} selector - Computes an uncached selection.
   * @param {MemoizeSelectorOptions<T>} [options] - Input cache policy.
   * @param {number} [options.maxSize] - Positive safe integer limit; defaults to one.
   * @param {EqualityFn<Snapshot<T>>} [options.equalityFn] - Input equality; defaults to Object.is.
   * @example
   * const cache = new SelectorCache((value: number) => value * 2, { maxSize: 2 });
   * cache.size; // 0
   * cache.clear();
   */
  constructor(
    private readonly selector: Selector<T, Selection>,
    options: MemoizeSelectorOptions<T> = {}
  ) {
    this.maxSize = options.maxSize ?? 1;
    if (!Number.isSafeInteger(this.maxSize) || this.maxSize < 1) {
      throw new RangeError("maxSize must be a positive safe integer");
    }
    this.equals = options.equalityFn ?? Object.is;
  }

  /**
   * @description Reuses a matching input or evaluates and caches a new result.
   * @param {Snapshot<T>} input - Input snapshot.
   * @returns {Selection} Cached or computed result.
   * @example
   * const cache = new SelectorCache((value: number) => ({ value }));
   * cache.evaluate(1) === cache.evaluate(1); // true
   * cache.clear();
   */
  evaluate(input: Snapshot<T>): Selection {
    const equals = this.equals;
    const index = this.entries.findIndex(entry => equals(entry.input, input));
    if (index !== -1) {
      const [entry] = this.entries.splice(index, 1);
      this.entries.unshift(entry);
      return entry.result;
    }
    const selector = this.selector;
    const result = selector(input);
    this.entries.unshift({ input, result });
    if (this.entries.length > this.maxSize) {
      this.entries.pop();
    }
    return result;
  }

  /**
   * @description Counts retained input and result pairs.
   * @returns {number} Current cache size.
   * @example
   * const cache = new SelectorCache((value: number) => value);
   * cache.evaluate(1);
   * cache.size; // 1
   * cache.clear();
   */
  get size(): number {
    return this.entries.length;
  }

  /**
   * @description Releases all cached inputs and results.
   * @example
   * const cache = new SelectorCache((value: number) => value);
   * cache.evaluate(1);
   * cache.clear();
   * cache.size; // 0
   */
  clear(): void {
    this.entries.length = 0;
  }
}
