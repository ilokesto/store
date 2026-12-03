import type { Selector, Snapshot } from "../../shared/index.js";
import type { ParentUpdate } from "./types.js";

/**
 * @description Writes a selection through its source's middleware while the derived view is active.
 * @example
 * const store = new Store({ count: 0 });
 * const writer = new DerivedWriter({ receiver: store, update: store.update },
 *   state => state.count, (state, count) => ({ ...state, count }));
 * writer.update(count => count + 1);
 * store.getState(); // { count: 1 }
 * writer.dispose();
 */
export class DerivedWriter<State, Selection> {
  private disposed = false;

  /**
   * @description Retains the parent's original update method and the selection projections.
   * @param {ParentUpdate<State>} parent - Method captured when the writable derived view was created.
   * @param {object} parent.receiver - Parent used as the method receiver.
   * @param {WritableStore<State>["update"]} parent.update - Submits an updater through the parent.
   * @param {Selector<State, Selection>} read - Selects from the state supplied when the parent executes the updater.
   * @param {(state: State, value: Selection) => State} write - Returns the parent state with a changed selection.
   * @example
   * const store = new Store({ name: "Ada" });
   * const writer = new DerivedWriter({ receiver: store, update: store.update },
   *   state => state.name, (state, name) => ({ ...state, name }));
   * writer.update(() => "Grace");
   * store.getState(); // { name: "Grace" }
   * writer.dispose();
   */
  constructor(
    private readonly parent: ParentUpdate<State>,
    private readonly read: Selector<State, Selection>,
    private readonly write: (state: State, value: Selection) => State
  ) {}

  /**
   * @description Transforms the selection at execution time; an identical result preserves the parent snapshot.
   * @param {(previous: Selection) => Selection} updater - Computes the next selection from its current value.
   * @example
   * const store = new Store({ count: 0 });
   * const writer = new DerivedWriter({ receiver: store, update: store.update },
   *   state => state.count, (state, count) => ({ ...state, count }));
   * writer.update(count => count + 1);
   * store.getState(); // { count: 1 }
   * writer.dispose();
   */
  update(updater: (previous: Selection) => Selection): void {
    this.assertActive();
    this.parent.update.call(this.parent.receiver, state => this.transform(state, updater));
  }

  private transform(state: State, updater: (previous: Selection) => Selection): State {
    this.assertActive();
    const { read, write } = this;
    const previous = read(state as Snapshot<State>);
    const next = updater(previous);
    return Object.is(previous, next) ? state : write(state, next);
  }

  /**
   * @description Rejects both future writes and previously submitted updaters that have not executed.
   * @example
   * const store = new Store({ count: 0 });
   * const writer = new DerivedWriter({ receiver: store, update: store.update },
   *   state => state.count, (state, count) => ({ ...state, count }));
   * writer.dispose();
   * // Subsequent writes through writer throw without modifying store.
   */
  dispose(): void {
    this.disposed = true;
  }

  private assertActive(): void {
    if (this.disposed) {
      throw new Error("Writable derived store is disposed");
    }
  }
}
