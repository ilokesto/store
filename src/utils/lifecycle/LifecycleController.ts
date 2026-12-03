import type { Unsubscribe } from "../../shared/index.js";
import { createDisposer } from "../../shared/index.js";

/** Registers owned cleanup, including resources acquired before startup fails. */
export interface LifecycleScope {
  /** Runs once on shutdown, in reverse registration order. */
  onCleanup(cleanup: Unsubscribe): void;
}

/** Starts on the first subscription; may return one additional cleanup. */
export type LifecycleStart = (scope: LifecycleScope) => void | Unsubscribe;

type Registration = {
  active: boolean;
  stop?: Unsubscribe;
  clearDisposer: Unsubscribe;
};

type Activation = {
  active: boolean;
  readonly cleanups: Unsubscribe[];
};

/**
 * @description Owns subscription registrations and serializes startup and shutdown across reentrant calls.
 * @example
 * let active = false;
 * const controller = new LifecycleController(({ onCleanup }) => {
 *   active = true;
 *   onCleanup(() => { active = false; });
 * });
 * const stop = controller.subscribe(() => () => {});
 * // active: true
 * stop();
 * // active: false
 * controller.dispose();
 */
export class LifecycleController {
  private readonly registrations = new Set<Registration>();
  private activation: Activation | undefined;
  private transitioning = false;
  private disposed = false;

  /**
   * @description Creates an idle lifecycle that starts only after registration.
   * @param {LifecycleStart} start - Resource acquisition callback for each activation.
   * @example
   * let active = false;
   * const controller = new LifecycleController(() => {
   *   active = true;
   *   return () => { active = false; };
   * });
   * // active: false (no subscriptions yet)
   * const stop = controller.subscribe(() => () => {});
   * // active: true
   * stop();
   * // active: false
   * controller.dispose();
   */
  constructor(private readonly start: LifecycleStart) {}

  /**
   * @description Rejects reads and registrations once terminal disposal has begun.
   * @example
   * const controller = new LifecycleController(() => {});
   * controller.assertActive(); // Does not throw.
   * controller.dispose();
   * // Subsequent calls to assertActive() throw.
   */
  assertActive(): void {
    if (this.disposed) {
      throw new Error("Readable store is disposed");
    }
  }

  /**
   * @description Owns a registration before calling the source so synchronous reentry can cancel it.
   * @param {() => Unsubscribe} register - Registers on the source and returns its cleanup.
   * @returns {Unsubscribe} Idempotent removal that releases its references even after owner disposal.
   * @example
   * const store = new Store(0);
   * const controller = new LifecycleController(() => {});
   * const observed: number[] = [];
   * const stop = controller.subscribe(() => store.subscribe(() => observed.push(store.getState())));
   * store.set(1);
   * // observed: [1]
   * stop();
   * store.set(2);
   * // observed: [1]
   * controller.dispose();
   */
  subscribe(register: () => Unsubscribe): Unsubscribe {
    this.assertActive();
    const disposer = createDisposer(() => {
      const cleanupErrors: unknown[] = [];
      this.stopRegistration(registration, cleanupErrors);
      this.reconcile(cleanupErrors);
      LifecycleController.throwErrors(cleanupErrors);
    });
    const registration: Registration = { active: true, clearDisposer: disposer.clear };
    const errors: unknown[] = [];
    this.registrations.add(registration);
    try {
      const stop = register();
      if (registration.active) {
        registration.stop = stop;
      } else {
        stop();
      }
    } catch (error) {
      errors.push(error);
      this.stopRegistration(registration, errors);
    }
    this.reconcile(errors);
    LifecycleController.throwErrors(errors);
    return disposer.dispose;
  }

  /**
   * @description Closes the controller permanently, stopping registrations before activation cleanup.
   * @example
   * const store = new Store(0);
   * const controller = new LifecycleController(() => {});
   * const observed: number[] = [];
   * controller.subscribe(() => store.subscribe(() => observed.push(store.getState())));
   * controller.dispose();
   * store.set(1);
   * // observed: []
   */
  dispose(): void {
    if (this.disposed) {
      return;
    }
    this.disposed = true;
    const errors: unknown[] = [];
    for (const registration of this.registrations) {
      this.stopRegistration(registration, errors);
    }
    this.reconcile(errors);
    LifecycleController.throwErrors(errors);
  }

  private stopRegistration(registration: Registration, errors: unknown[]): void {
    if (!registration.active) {
      return;
    }
    registration.active = false;
    registration.clearDisposer();
    this.registrations.delete(registration);
    const stop = registration.stop;
    registration.stop = undefined;
    try {
      stop?.();
    } catch (error) {
      errors.push(error);
    }
  }

  private reconcile(errors: unknown[]): void {
    if (this.transitioning) {
      return;
    }
    this.transitioning = true;
    try {
      while (true) {
        if (this.activation !== undefined && (this.disposed || this.registrations.size === 0)) {
          const previous = this.activation;
          this.activation = undefined;
          previous.active = false;
          for (const cleanup of previous.cleanups.reverse()) {
            try {
              cleanup();
            } catch (error) {
              errors.push(error);
            }
          }
          previous.cleanups.length = 0;
        } else if (this.activation === undefined && !this.disposed && this.registrations.size > 0) {
          const current: Activation = { active: true, cleanups: [] };
          this.activation = current;
          const scope: LifecycleScope = {
            onCleanup(cleanup) {
              if (current.active) {
                current.cleanups.push(cleanup);
              } else {
                cleanup();
              }
            },
          };
          try {
            const start = this.start;
            const cleanup = start(scope);
            if (cleanup !== undefined) {
              scope.onCleanup(cleanup);
            }
          } catch (error) {
            errors.push(error);
            for (const registration of this.registrations) {
              this.stopRegistration(registration, errors);
            }
          }
        } else {
          break;
        }
      }
    } finally {
      this.transitioning = false;
    }
  }

  private static throwErrors(errors: unknown[]): void {
    if (errors.length === 1) {
      throw errors[0];
    }
    if (errors.length > 1) {
      throw new AggregateError(errors, "Readable lifecycle failed");
    }
  }
}
