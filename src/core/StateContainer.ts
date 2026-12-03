import type { SetStateAction, StoreCommit } from "./types.js";
import type { Snapshot } from "../shared/index.js";

/**
 * @description Retains a store's original value and numbers only changes to its current value.
 * @example
 * const store = new Store(0);
 * store.update(previous => previous + 1);
 * store.getCommitSequence(); // 1
 */
export abstract class StateContainer<T> {
  private current: T;
  private sequence = 0;

  /**
   * @description Retains the supplied value without evaluating or copying it.
   * @param {T} initialState - Original value of this store.
   * @example
   * const store = new Store(() => "initial");
   * const callback = store.getState();
   * callback(); // "initial"
   */
  constructor(private readonly initialState: T) {
    this.current = initialState;
  }

  /**
   * @description Reads the latest committed value without cloning or freezing, including during notification delivery.
   * @returns {Snapshot<T>} Current value without cloning.
   * @example
   * const store = new Store(0);
   * store.set(1);
   * const current = store.getState(); // 1
   */
  getState(): Snapshot<T> {
    return this.current as Snapshot<T>;
  }

  /**
   * @description Reads the value retained at construction.
   * @returns {Snapshot<T>} Original value without cloning.
   * @example
   * const store = new Store(0);
   * store.set(1);
   * const original = store.getInitialState(); // 0
   */
  getInitialState(): Snapshot<T> {
    return this.initialState as Snapshot<T>;
  }

  /**
   * @description Reads the number of changed commits in this container.
   * @returns {number} Latest sequence, starting at zero.
   * @example
   * const store = new Store(0);
   * store.set(1);
   * store.set(1);
   * const version = store.getCommitSequence(); // 1
   */
  getCommitSequence(): number {
    return this.sequence;
  }

  /**
   * @description Resolves an action against the value at invocation and records a change unless Object.is matches.
   * @param {SetStateAction<T>} action - Replacement or updater forwarded by the writer.
   * @param {unknown} [source] - Identity attached to this commit only.
   * @returns {StoreCommit<T> | undefined} Changed commit, or undefined for an unchanged value.
   * - state `Snapshot<T>` - Resolved value.
   * - previousState `Snapshot<T>` - Value supplied to the updater.
   * - sequence `number` - Store-local commit number.
   * - source `unknown` - Identity supplied by the writer.
   * @example
   * class Counter extends StateContainer<number> {
   *   increment() { return this.commit(previous => previous + 1); }
   * }
   * const state = new Counter(0);
   * const commit = state.increment();
   * // commit: { state: 1, previousState: 0, sequence: 1, source: undefined }
   */
  protected commit(action: SetStateAction<T>, source?: unknown): StoreCommit<T> | undefined {
    const previous = this.current;
    const next = typeof action === "function"
      ? (action as (previous: T) => T)(previous)
      : action;
    if (Object.is(previous, next)) {
      return undefined;
    }
    this.current = next;
    return {
      state: next as Snapshot<T>,
      previousState: previous as Snapshot<T>,
      sequence: ++this.sequence,
      source,
    };
  }
}
