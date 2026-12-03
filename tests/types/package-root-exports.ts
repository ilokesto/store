import { expectTypeOf } from "vitest";

expectTypeOf<keyof typeof import("@ilokesto/store")>().toEqualTypeOf<"Store" | "batch">();
expectTypeOf<keyof typeof import("@ilokesto/store/utils")>()
  .toEqualTypeOf<"derived" | "createStoreFamily" | "memoizeSelector" | "withLifecycle">();
expectTypeOf<"setState" extends keyof import("@ilokesto/store").Store<number> ? true : false>().toEqualTypeOf<false>();
expectTypeOf<"setState" extends keyof import("@ilokesto/store").StoreApi<number> ? true : false>().toEqualTypeOf<false>();
expectTypeOf<"setState" extends keyof import("@ilokesto/store/utils").WritableDerivedStore<number> ? true : false>().toEqualTypeOf<false>();

export { Store, batch } from "@ilokesto/store";
export {
  derived,
  createStoreFamily,
  memoizeSelector,
  withLifecycle,
} from "@ilokesto/store/utils";

export type {
  Listener,
  Unsubscribe,
  Dispatch,
  SetStateAction,
  Snapshot,
  Selector,
  SelectorListener,
  EqualityFn,
  Middleware,
  MiddlewareOptions,
  ReadableStore,
  StoreApi,
  StoreCommit,
} from "@ilokesto/store";

export type {
  DerivedOptions,
  SourceValues,
  WritableDerivedStore,
  StoreFamily,
  StoreFamilyOptions,
  MemoizedSelector,
  MemoizeSelectorOptions,
  DisposableReadableStore,
  LifecycleScope,
  LifecycleStart,
} from "@ilokesto/store/utils";

type MiddlewareRegistration = import("@ilokesto/store").StoreApi<number>["addMiddleware"];
expectTypeOf<Parameters<MiddlewareRegistration>>().toEqualTypeOf<[
  middleware: import("@ilokesto/store").Middleware<number>,
  options: import("@ilokesto/store").MiddlewareOptions
]>();
expectTypeOf<ReturnType<MiddlewareRegistration>>().toEqualTypeOf<() => void>();
expectTypeOf<Extract<"pushMiddleware" | "unshiftMiddleware", keyof import("@ilokesto/store").Store<number>>>()
  .toEqualTypeOf<never>();
expectTypeOf<Extract<"pushMiddleware" | "unshiftMiddleware", keyof import("@ilokesto/store").StoreApi<number>>>()
  .toEqualTypeOf<never>();
