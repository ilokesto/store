import type { EqualityFn, Selector, SelectorListener, Snapshot } from "./types.js";

/**
 * @description Owns a subscription's selection baseline and change delivery.
 * @example
 * const observer = new SelectionObserver(0, value => value, console.log, Object.is);
 * observer.notify(1); // logs 1, 0
 */
export class SelectionObserver<T, Selection> {
  private previous: Selection;

  /**
   * @description Establishes the baseline from an initial snapshot.
   * @param {Snapshot<T>} initial - Initial captured snapshot.
   * @param {Selector<T, Selection>} selector - Projects snapshots.
   * @param {SelectorListener<Selection>} listener - Receives changed selections.
   * @param {EqualityFn<Selection>} equals - Compares the previous and next selection.
   * @example
   * const observed: number[] = [];
   * const observer = new SelectionObserver(0, value => Number(value), next => observed.push(next), Object.is);
   * observer.notify(1);
   * // observed: [1]
   */
  constructor(
    initial: Snapshot<T>,
    private readonly selector: Selector<T, Selection>,
    private readonly listener: SelectorListener<Selection>,
    private readonly equals: EqualityFn<Selection>,
  ) {
    this.previous = selector(initial);
  }

  /**
   * @description Delivers unequal selections after advancing the baseline.
   * @param {Snapshot<T>} snapshot - Captured snapshot for delivery.
   * @example
   * const observed: number[] = [];
   * const observer = new SelectionObserver(0, value => Number(value), next => observed.push(next), Object.is);
   * observer.notify(0);
   * observer.notify(1);
   * // observed: [1]
   */
  notify(snapshot: Snapshot<T>): void {
    const { selector, listener, equals } = this;
    const next = selector(snapshot);
    if (equals(this.previous, next)) {
      return;
    }
    const before = this.previous;
    this.previous = next;
    listener(next, before);
  }
}
