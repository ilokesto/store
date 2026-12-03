import type { ReadableStore, SubscribableStore, SubscribeArguments, WritableStore } from "../../shared/index.js";
import { withLifecycle } from "../lifecycle/index.js";
import type { DisposableStore } from "../lifecycle/index.js";
import { DerivedConnection } from "./DerivedConnection.js";
import { DerivedState } from "./DerivedState.js";
import type { DerivedWriter } from "./DerivedWriter.js";
import type { DerivedOptions, DerivedSource } from "./types.js";

/**
 * @description Owns a derived computation, connection, and disposable handle.
 * @example
 * const source = new Store(2);
 * const owner = new DerivedView([source], ([value]) => Number(value) * 2, {});
 * const view = owner.createHandle();
 * view.getState(); // 4
 * view.dispose();
 */
export class DerivedView<State, Selection> {
  private readonly state: DerivedState<Selection>;
  private readonly connection: DerivedConnection<Selection>;
  private readonly owned: ReadableStore<Selection> & SubscribableStore<Selection> & DisposableStore;

  /**
   * @description Creates a view owner without subscribing to its inputs.
   * @param {readonly DerivedSource[]} inputs - Ordered source snapshots and subscriptions.
   * @param {(states: readonly unknown[]) => Selection} evaluate - Derives a selection from the snapshots.
   * @param {DerivedOptions<Selection>} options - Selection and input comparison policies.
   * @param {"identity" | "shallow"} [options.tracking] - Input tracking policy.
   * @param {EqualityFn<Selection>} [options.equalityFn] - Output equality.
   * @param {number} [options.cacheSize] - Maximum identity input cache size.
   * @param {DerivedWriter<State, Selection>} [writer] - Optional write-back owner.
   * @example
   * const source = new Store(2);
   * const owner = new DerivedView([source], ([value]) => Number(value) + 1, {});
   * const view = owner.createHandle();
   * view.getState(); // 3
   * view.dispose();
   */
  constructor(
    inputs: readonly DerivedSource[],
    evaluate: (states: readonly unknown[]) => Selection,
    options: DerivedOptions<Selection>,
    private readonly writer?: DerivedWriter<State, Selection>
  ) {
    this.state = new DerivedState(inputs, evaluate, options);
    this.connection = new DerivedConnection(inputs, this.state);
    const readable: ReadableStore<Selection> & SubscribableStore<Selection> = {
      getState: () => this.state.getState(),
      getInitialState: () => this.state.getInitialState(),
      subscribe: <Selected>(...args: SubscribeArguments<Selection, Selected>) => this.subscribe(...args),
    };
    this.owned = withLifecycle(readable, scope => this.connection.connect(scope));
  }

  /**
   * @description Exposes the view's detached-safe methods, adding writes only when a writer exists.
   * @returns {(ReadableStore<Selection> & SubscribableStore<Selection> & DisposableStore) | (ReadableStore<Selection> & SubscribableStore<Selection> & WritableStore<Selection> & DisposableStore)} The owned view handle.
   * - getState `() => Snapshot<Selection>` - Reads the latest selection.
   * - getInitialState `() => Snapshot<Selection>` - Reads the initial selection.
   * - subscribe `SubscribableStore<Selection>["subscribe"]` - Subscribes to invalidations or selected values.
   * - dispose `() => void` - Releases owned subscriptions and cache.
   * - set `(value: Selection) => void` - Writes a literal through the optional writer.
   * - update `(updater: (previous: Selection) => Selection) => void` - Updates through the optional writer.
   * @example
   * const source = new Store(2);
   * const owner = new DerivedView([source], ([value]) => Number(value) * 2, {});
   * const { getState, dispose } = owner.createHandle();
   * getState(); // 4
   * dispose();
   */
  createHandle(): (ReadableStore<Selection> & SubscribableStore<Selection> & DisposableStore) |
    (ReadableStore<Selection> & SubscribableStore<Selection> & WritableStore<Selection> & DisposableStore) {
    const view = { ...this.owned, dispose: () => this.dispose() };
    const writer = this.writer;
    if (writer === undefined) {
      return view;
    }
    return {
      ...view,
      set: value => writer.update(() => value),
      update: updater => writer.update(updater),
    };
  }

  private subscribe<Selected>(...args: SubscribeArguments<Selection, Selected>) {
    if (args.length === 1) {
      return this.connection.getOutput().subscribe(args[0]);
    }
    const [selector, listener, options] = args;
    const equalityFn = options?.equalityFn ?? Object.is;
    let previous = selector(this.state.getState());
    return this.connection.getOutput().subscribe(
      state => state,
      state => {
        const next = selector(state);
        if (equalityFn(previous, next)) {
          return;
        }
        const before = previous;
        previous = next;
        listener(next, before);
      },
      { equalityFn: () => false }
    );
  }

  private dispose(): void {
    this.writer?.dispose();
    try {
      this.owned.dispose();
    } finally {
      this.state.clear();
      this.connection.clearOutput();
    }
  }
}
