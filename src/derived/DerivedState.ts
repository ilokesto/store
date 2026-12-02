import { memoizeSelector } from "../selector/memoizeSelector.js";
import type { MemoizedSelector } from "../selector/memoizeSelector.js";
import type { EqualityFn, ReadableStore, Snapshot } from "../store/types.js";

// Readonly<unknown> does not retain nullish snapshots in a mapped-type bound.
export type DerivedSource = ReadableStore<NonNullable<unknown> | null | undefined>;

/** Equality and bounded input memoization for one derived instance. */
export interface DerivedOptions<Selection> {
  /** Output equality; equal results retain the previous output reference. */
  readonly equalityFn?: EqualityFn<Selection>;
  /** Positive integer LRU input-tuple limit; defaults to one. */
  readonly cacheSize?: number;
}

/**
 * @description Owns the current and initial selections of one derived view.
 * @example
 * const state = new DerivedState([count], ([value]) => Number(value) * 2, {});
 */
export class DerivedState<Selection> {
  private readonly memoized: MemoizedSelector<readonly unknown[], Selection>;
  private readonly equals: EqualityFn<Selection>;
  private current: { value: Selection } | undefined;
  private initial: { value: Selection } | undefined;

  /**
   * @description Prepares a bounded input cache without reading any source.
   * @param {readonly DerivedSource[]} inputs - Sources in computation order, including duplicates.
   * @param {(states: readonly unknown[]) => Selection} evaluate - Computes a selection from ordered snapshots.
   * @param {DerivedOptions<Selection>} options - Cache and output comparison policies.
   * @param {EqualityFn<Selection>} [options.equalityFn] - Comparison that retains equal output references.
   * @param {number} [options.cacheSize] - Maximum number of recent input tuples.
   * @example
   * const state = new DerivedState([price], ([p]) => Number(p), { cacheSize: 2 });
   */
  constructor(
    private readonly inputs: readonly DerivedSource[],
    private readonly evaluate: (states: readonly unknown[]) => Selection,
    options: DerivedOptions<Selection>
  ) {
    this.memoized = memoizeSelector(evaluate, {
      maxSize: options.cacheSize,
      equalityFn: (previous, next) =>
        previous.length === next.length &&
        previous.every((state, index) => Object.is(state, next[index])),
    });
    this.equals = options.equalityFn ?? Object.is;
  }

  /**
   * @description Pulls fresh snapshots, reusing the previous result when output equality permits.
   * @returns {Snapshot<Selection>} Current selection, retaining its identity on equality.
   * @example
   * const total = state.getState();
   */
  getState(): Snapshot<Selection> {
    const next = this.memoized(this.inputs.map(input => input.getState()));
    const equals = this.equals;
    if (this.current === undefined || !equals(this.current.value, next)) {
      this.current = { value: next };
    }
    return this.current.value as Snapshot<Selection>;
  }

  /**
   * @description Computes the initial selection once, independently of current input memoization.
   * @returns {Snapshot<Selection>} Selection of the original source snapshots.
   * @example
   * const original = state.getInitialState();
   */
  getInitialState(): Snapshot<Selection> {
    if (this.initial === undefined) {
      this.initial = { value: this.evaluate(this.inputs.map(input => input.getInitialState())) };
    }
    return this.initial.value as Snapshot<Selection>;
  }

  /**
   * @description Releases both selections and all memoized input/result pairs.
   * @example
   * state.clear();
   */
  clear(): void {
    this.memoized.clear();
    this.current = undefined;
    this.initial = undefined;
  }
}
