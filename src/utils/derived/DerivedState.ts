import type { EqualityFn, Listener, ReadableStore, Snapshot, Unsubscribe } from "../../shared/index.js";
import type { MemoizedSelector } from "./memoizeSelector.js";
import { memoizeSelector } from "./memoizeSelector.js";
import { TrackedComputation } from "./TrackedComputation.js";

// Readonly<unknown> does not retain nullish snapshots in a mapped-type bound.
export type DerivedSource<State = NonNullable<unknown> | null | undefined> = ReadableStore<State> & {
  subscribe(listener: Listener): Unsubscribe;
};

/** Equality and bounded input memoization using snapshot identity. */
export interface IdentityDerivedOptions<Selection> {
  /** Defaults to whole-snapshot identity. */
  readonly tracking?: "identity";
  /** Output equality; equal results retain the previous output reference. */
  readonly equalityFn?: EqualityFn<Selection>;
  /** Positive integer LRU input-tuple limit; defaults to one. */
  readonly cacheSize?: number;
}

/** Equality and shallow observation for a single readable source. */
export type DerivedOptions<Selection> = IdentityDerivedOptions<Selection> | {
  readonly tracking: "shallow";
  readonly equalityFn?: EqualityFn<Selection>;
  readonly cacheSize?: never;
};

/**
 * @description Owns the current and initial selections of one derived view.
 * @example
 * const count = new Store(2);
 * const state = new DerivedState([count], ([value]) => Number(value) * 2, {});
 * state.getState(); // 4
 * count.set(3);
 * state.getState(); // 6
 * state.clear();
 */
export class DerivedState<Selection> {
  private readonly memoized: MemoizedSelector<readonly unknown[], Selection>;
  private readonly equals: EqualityFn<Selection>;
  private readonly tracked?: TrackedComputation<unknown, Selection>;
  private readonly evaluate: (states: readonly unknown[]) => Selection;
  private current: { value: Selection } | undefined;
  private initial: { value: Selection } | undefined;

  /**
   * @description Prepares a bounded input cache without reading any source.
   * @param {readonly DerivedSource[]} inputs - Sources in computation order, including duplicates.
   * @param {(states: readonly unknown[]) => Selection} evaluate - Computes a selection from ordered snapshots.
   * @param {DerivedOptions<Selection>} options - Cache and output comparison policies.
   * @param {"identity" | "shallow"} [options.tracking] - Snapshot identity or single-root shallow observation.
   * @param {EqualityFn<Selection>} [options.equalityFn] - Comparison that retains equal output references.
   * @param {number} [options.cacheSize] - Maximum number of recent input tuples.
   * @example
   * const price = new Store(2);
   * const state = new DerivedState([price], ([p]) => Number(p), { cacheSize: 2 });
   * state.getState(); // 2
   * state.clear();
   */
  constructor(
    private readonly inputs: readonly DerivedSource[],
    evaluate: (states: readonly unknown[]) => Selection,
    options: DerivedOptions<Selection>
  ) {
    if (options.tracking === "shallow") {
      const tracked = new TrackedComputation<unknown, Selection>(state => evaluate([state]));
      this.tracked = tracked;
      this.evaluate = states => tracked.evaluate(states[0]);
    } else {
      this.evaluate = evaluate;
    }
    this.memoized = memoizeSelector(this.evaluate, {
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
   * const count = new Store(2);
   * const state = new DerivedState([count], ([value]) => Number(value) * 2, {});
   * const total = state.getState(); // 4
   * state.clear();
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
   * const count = new Store(2);
   * const state = new DerivedState([count], ([value]) => Number(value) * 2, {});
   * count.set(3);
   * const original = state.getInitialState(); // 4
   * state.clear();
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
   * const count = new Store(2);
   * const state = new DerivedState([count], ([value]) => Number(value) * 2, {});
   * state.getState(); // 4
   * state.clear();
   */
  clear(): void {
    this.memoized.clear();
    this.tracked?.clear();
    this.current = undefined;
    this.initial = undefined;
  }
}
