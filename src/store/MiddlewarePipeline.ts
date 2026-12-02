import type { Dispatch, Middleware, SetStateAction } from "./types.js";

/**
 * @description Composes middleware in registration order; a saved continuation keeps its original chain.
 * @example
 * const pipeline = new MiddlewarePipeline<number>(action => state.commit(action));
 * pipeline.push((action, next) => next(action));
 * pipeline.dispatch(1);
 */
export class MiddlewarePipeline<T> {
  private readonly middlewares: Middleware<T>[] = [];
  private cachedRunner: Dispatch<SetStateAction<T>> | undefined;

  /**
   * @description Sets the terminal invoked only when middleware forwards an action.
   * @param {Dispatch<SetStateAction<T>>} terminal - Resolves the action against the then-current state.
   * @example const pipeline = new MiddlewarePipeline<number>(action => state.commit(action));
   */
  constructor(private readonly terminal: Dispatch<SetStateAction<T>>) {}

  /**
   * @description Appends an interceptor to the chain used by future dispatches.
   * @param {Middleware<T>} middleware - Interceptor to run after earlier registrations.
   * @example pipeline.push((action, next) => next(action));
   */
  push(middleware: Middleware<T>): void {
    this.middlewares.push(middleware);
    this.cachedRunner = undefined;
  }

  /**
   * @description Prepends an interceptor to the chain used by future dispatches.
   * @param {Middleware<T>} middleware - Interceptor to run before earlier registrations.
   * @example pipeline.unshift((action, next) => next(action));
   */
  unshift(middleware: Middleware<T>): void {
    this.middlewares.unshift(middleware);
    this.cachedRunner = undefined;
  }

  /**
   * @description Sends an action through the current chain without changing previously captured continuations.
   * @param {SetStateAction<T>} action - Replacement or updater passed to the first interceptor.
   * @example pipeline.dispatch(previous => previous + 1);
   */
  dispatch(action: SetStateAction<T>): void {
    this.cachedRunner ??= this.middlewares.reduceRight<Dispatch<SetStateAction<T>>>(
      (next, middleware) => value => middleware(value, next),
      value => this.terminal(value)
    );
    this.cachedRunner(action);
  }
}
