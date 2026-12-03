import { Store } from "../../core/index.js";
import type { Unsubscribe } from "../../shared/index.js";
import { Scheduler } from "../../shared/index.js";
import type { LifecycleScope } from "../lifecycle/index.js";
import type { DerivedState } from "./DerivedState.js";
import type { DerivedSource } from "./types.js";

/**
 * @description Connects a derived view's output store to its sources for one activation at a time.
 * @example
 * const count = new Store(2);
 * const state = new DerivedState([count], ([value]) => Number(value) * 2, {});
 * const connection = new DerivedConnection([count], state);
 * const output = connection.getOutput();
 * output.getState(); // 4
 * connection.clearOutput();
 * state.clear();
 */
export class DerivedConnection<Selection> {
  private connected = false;
  private output: Store<Selection> | undefined;

  /**
   * @description Prepares lazy publication without opening upstream subscriptions.
   * @param {readonly DerivedSource[]} inputs - Ordered sources, with repeated sources connected only once.
   * @param {DerivedState<Selection>} state - Calculation shared between direct reads and publication.
   * @example
   * const count = new Store(2);
   * const state = new DerivedState([count], ([value]) => Number(value) * 2, {});
   * const connection = new DerivedConnection([count], state);
   * const output = connection.getOutput();
   * output.getState(); // 4
   * connection.clearOutput();
   * state.clear();
   */
  constructor(
    private readonly inputs: readonly DerivedSource[],
    private readonly state: DerivedState<Selection>
  ) {}

  /**
   * @description Provides the subscription target, refreshing it before a disconnected registration.
   * @returns {Store<Selection>} Output store shared by the view's registrations.
   * @example
   * const count = new Store(2);
   * const state = new DerivedState([count], ([value]) => Number(value) * 2, {});
   * const connection = new DerivedConnection([count], state);
   * const output = connection.getOutput();
   * count.set(3);
   * connection.getOutput() === output; // true
   * output.getState(); // 6
   * connection.clearOutput();
   * state.clear();
   */
  getOutput(): Store<Selection> {
    if (this.output === undefined) {
      this.output = new Store<Selection>(this.state.getState());
    } else if (!this.connected) {
      this.output.set(this.state.getState(), { bypassMiddleware: true });
    }
    return this.output;
  }

  /**
   * @description Acquires one subscription per unique source and registers rollback before acquisition.
   * @param {LifecycleScope} scope - Activation that releases the subscriptions on failure or shutdown.
   * @param {(cleanup: Unsubscribe) => void} scope.onCleanup - Registers reverse-order cleanup.
   * @example
   * const count = new Store(2);
   * const state = new DerivedState([count], ([value]) => Number(value) * 2, {});
   * const connection = new DerivedConnection([count], state);
   * const output = connection.getOutput();
   * const live = withLifecycle(output, scope => connection.connect(scope));
   * const observed: number[] = [];
   * const stop = live.subscribe(() => observed.push(live.getState()));
   * count.set(3);
   * // observed: [6]
   * stop();
   * live.dispose();
   * connection.clearOutput();
   * state.clear();
   */
  connect({ onCleanup }: LifecycleScope): void {
    const stops: Unsubscribe[] = [];
    this.connected = true;
    onCleanup(() => this.disconnect(stops));
    this.subscribeInputs(stops);
    this.invalidate();
  }

  private subscribeInputs(stops: Unsubscribe[]): void {
    for (const input of new Set(this.inputs)) {
      stops.push(input.subscribe(this.invalidate));
    }
  }

  private disconnect(stops: Unsubscribe[]): void {
    // A source cleanup may write another input before its subscription is removed.
    this.connected = false;
    Scheduler.cancelComputation(this.publish);
    const errors: unknown[] = [];
    for (const stop of stops.reverse()) {
      try {
        stop();
      } catch (error) {
        errors.push(error);
      }
    }
    if (errors.length > 0) {
      throw new AggregateError(errors, "Derived source cleanup failed");
    }
  }

  /**
   * @description Releases the output store after terminal disposal, even if disconnection failed.
   * @example
   * const count = new Store(2);
   * const state = new DerivedState([count], ([value]) => Number(value) * 2, {});
   * const connection = new DerivedConnection([count], state);
   * const output = connection.getOutput();
   * const live = withLifecycle(output, scope => connection.connect(scope));
   * live.dispose();
   * connection.clearOutput();
   * state.clear();
   */
  clearOutput(): void {
    this.output = undefined;
  }

  private readonly publish = () => {
    if (this.connected) {
      const next = this.state.getState();
      this.output?.set(next, { bypassMiddleware: true });
    }
  };

  private readonly invalidate = () => {
    if (this.connected) {
      Scheduler.scheduleComputation(this.publish);
    }
  };
}
