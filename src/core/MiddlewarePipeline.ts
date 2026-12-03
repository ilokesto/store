import type { Dispatch, Middleware, SetStateAction } from "./types.js";

/**
 * @description Composes middleware in registration order; a saved continuation keeps its original chain.
 * @example
 * const state = new StateContainer(0);
 * const pipeline = new MiddlewarePipeline<number>(action => state.commit(action));
 * pipeline.push((action, next) => next(typeof action === "number" ? action * 2 : action));
 * pipeline.dispatch(1);
 * state.getState(); // 2
 */
export class MiddlewarePipeline<T> {
  private readonly middlewares: Middleware<T>[] = [];
  private cachedRunner: Dispatch<SetStateAction<T>> | undefined;

  /**
   * @description Sets the terminal invoked only when middleware forwards an action.
   * @param {Dispatch<SetStateAction<T>>} terminal - Resolves the action against the then-current state.
   * @example
   * const state = new StateContainer(0);
   * const pipeline = new MiddlewarePipeline<number>(action => state.commit(action));
   * pipeline.dispatch(1);
   * state.getState(); // 1
   */
  constructor(private readonly terminal: Dispatch<SetStateAction<T>>) {}

  /**
   * @description Appends an interceptor to the chain used by future dispatches.
   * @param {Middleware<T>} middleware - Interceptor to run after earlier registrations.
   * @example
   * const state = new StateContainer(0);
   * const pipeline = new MiddlewarePipeline<number>(action => state.commit(action));
   * pipeline.push((action, next) => next(typeof action === "number" ? action * 2 : action));
   * pipeline.dispatch(3);
   * state.getState(); // 6
   */
  push(middleware: Middleware<T>): void {
    this.middlewares.push(middleware);
    this.cachedRunner = undefined;
  }

  /**
   * @description Prepends an interceptor to the chain used by future dispatches.
   * @param {Middleware<T>} middleware - Interceptor to run before earlier registrations.
   * @example
   * const state = new StateContainer(0);
   * const pipeline = new MiddlewarePipeline<number>(action => state.commit(action));
   * pipeline.push((action, next) => next(typeof action === "number" ? action * 2 : action));
   * pipeline.unshift((action, next) => next(typeof action === "number" ? action + 1 : action));
   * pipeline.dispatch(3);
   * state.getState(); // 8
   */
  unshift(middleware: Middleware<T>): void {
    this.middlewares.unshift(middleware);
    this.cachedRunner = undefined;
  }

  /**
   * @description Sends an action through the current chain without changing previously captured continuations.
   * @param {SetStateAction<T>} action - Replacement or updater passed to the first interceptor.
   * @example
   * const state = new StateContainer(0);
   * const pipeline = new MiddlewarePipeline<number>(action => state.commit(action));
   * pipeline.dispatch(previous => previous + 1);
   * state.getState(); // 1
   */
  dispatch(action: SetStateAction<T>): void {
    this.cachedRunner ??= this.middlewares.reduceRight<Dispatch<SetStateAction<T>>>(
      (next, middleware) => value => middleware(value, next),
      value => this.terminal(value)
    );
    this.cachedRunner(action);
  }
}
