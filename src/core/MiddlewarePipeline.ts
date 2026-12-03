import type { Dispatch, Middleware, MiddlewareOptions, SetStateAction } from "./types.js";
import { createDisposer } from "../shared/index.js";

/**
 * @description Composes middleware in registration order; a saved continuation keeps its original chain.
 * @example
 * let state = 0;
 * const pipeline = new MiddlewarePipeline<number>(action => {
 *   state = typeof action === "function" ? action(state) : action;
 * });
 * const remove = pipeline.add((action, next) => next(typeof action === "number" ? action * 2 : action), { position: "append" });
 * pipeline.dispatch(1);
 * state; // 2
 * remove();
 */
export class MiddlewarePipeline<T> {
  private readonly middlewares: { readonly middleware: Middleware<T> }[] = [];
  private cachedRunner: Dispatch<SetStateAction<T>> | undefined;

  /**
   * @description Sets the terminal invoked only when middleware forwards an action.
   * @param {Dispatch<SetStateAction<T>>} terminal - Resolves the action against the then-current state.
   * @example
   * let state = 0;
   * const pipeline = new MiddlewarePipeline<number>(action => {
   *   state = typeof action === "function" ? action(state) : action;
   * });
   * pipeline.dispatch(1);
   * state; // 1
   */
  constructor(private readonly terminal: Dispatch<SetStateAction<T>>) {}

  /**
   * @description Registers an interceptor for future dispatches at the specified end.
   * Removal affects only this registration; captured continuations keep their chain.
   * @param {Middleware<T>} middleware - Interceptor to register.
   * @param {MiddlewareOptions} options - Required insertion position.
   * @param {"prepend" | "append"} options.position - Before or after existing interceptors.
   * @returns {() => void} Idempotent remover that releases its registration references.
   * @example
   * let state = 0;
   * const pipeline = new MiddlewarePipeline<number>(action => {
   *   state = typeof action === "function" ? action(state) : action;
   * });
   * const remove = pipeline.add((action, next) => next(typeof action === "number" ? action * 2 : action), { position: "append" });
   * pipeline.dispatch(3);
   * state; // 6
   * remove();
   * pipeline.dispatch(3);
   * state; // 3
   */
  add(middleware: Middleware<T>, options: MiddlewareOptions): () => void {
    const entry = { middleware };
    switch (options?.position) {
      case "append":
        this.middlewares.push(entry);
        break;
      case "prepend":
        this.middlewares.unshift(entry);
        break;
      default:
        throw new TypeError('Middleware position must be "prepend" or "append"');
    }
    this.cachedRunner = undefined;
    return createDisposer(() => {
      const index = this.middlewares.indexOf(entry);
      if (index !== -1) {
        this.middlewares.splice(index, 1);
        this.cachedRunner = undefined;
      }
    }).dispose;
  }

  /**
   * @description Sends an action through the current chain without changing previously captured continuations.
   * @param {SetStateAction<T>} action - Replacement or updater passed to the first interceptor.
   * @example
   * let state = 0;
   * const pipeline = new MiddlewarePipeline<number>(action => {
   *   state = typeof action === "function" ? action(state) : action;
   * });
   * pipeline.dispatch(previous => previous + 1);
   * state; // 1
   */
  dispatch(action: SetStateAction<T>): void {
    this.cachedRunner ??= this.middlewares.reduceRight<Dispatch<SetStateAction<T>>>(
      (next, { middleware }) => value => middleware(value, next),
      value => this.terminal(value)
    );
    this.cachedRunner(action);
  }
}
