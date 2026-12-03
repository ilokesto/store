import type { Unsubscribe } from "../../shared/index.js";

/** Registers owned cleanup, including resources acquired before startup fails. */
export interface LifecycleScope {
  /** Runs once on shutdown, in reverse registration order. */
  onCleanup(cleanup: Unsubscribe): void;
}

/** Starts on the first subscription; may return one additional cleanup. */
export type LifecycleStart = (scope: LifecycleScope) => void | Unsubscribe;

export type Registration = {
  active: boolean;
  stop?: Unsubscribe;
  clearDisposer: Unsubscribe;
};

export type Activation = {
  active: boolean;
  readonly cleanups: Unsubscribe[];
};

/** Ownership capability for terminal, idempotent resource release. */
export interface DisposableStore {
  /** Permanently releases resources owned by this instance. */
  dispose(): void;
}
