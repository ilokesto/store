import { expectTypeOf } from "vitest";

expectTypeOf<keyof typeof import("@ilokesto/store")>().toEqualTypeOf<"Store" | "batch">();
expectTypeOf<keyof typeof import("@ilokesto/store/utils")>()
  .toEqualTypeOf<"derived" | "createStoreFamily" | "withLifecycle">();
expectTypeOf<"setState" extends keyof import("@ilokesto/store").Store<number> ? true : false>().toEqualTypeOf<false>();
expectTypeOf<"setState" extends keyof import("@ilokesto/store").WritableStore<number> ? true : false>().toEqualTypeOf<false>();
expectTypeOf<"setState" extends keyof import("@ilokesto/store/utils").DisposableWritableStore<number> ? true : false>().toEqualTypeOf<false>();

export { Store, batch } from "@ilokesto/store";
export {
  derived,
  createStoreFamily,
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
  WritableStore,
  StoreCommit,
} from "@ilokesto/store";

export type {
  DerivedOptions,
  SourceValues,
  DisposableWritableStore,
  StoreFamily,
  StoreFamilyOptions,
  DisposableReadableStore,
  LifecycleScope,
  LifecycleStart,
} from "@ilokesto/store/utils";

type MiddlewareRegistration = import("@ilokesto/store").Store<number>["addMiddleware"];
expectTypeOf<Parameters<MiddlewareRegistration>>().toEqualTypeOf<[
  middleware: import("@ilokesto/store").Middleware<number>,
  options: import("@ilokesto/store").MiddlewareOptions
]>();
expectTypeOf<ReturnType<MiddlewareRegistration>>().toEqualTypeOf<() => void>();
expectTypeOf<Extract<"pushMiddleware" | "unshiftMiddleware", keyof import("@ilokesto/store").Store<number>>>()
  .toEqualTypeOf<never>();
expectTypeOf<Extract<"pushMiddleware" | "unshiftMiddleware", keyof import("@ilokesto/store").WritableStore<number>>>()
  .toEqualTypeOf<never>();

type Readable = import("@ilokesto/store").ReadableStore<number>;
type Writable = import("@ilokesto/store").WritableStore<number>;
type DisposableReadable = import("@ilokesto/store/utils").DisposableReadableStore<number>;
type DisposableWritable = import("@ilokesto/store/utils").DisposableWritableStore<number>;
expectTypeOf<keyof Writable>().toEqualTypeOf<keyof Readable | "set" | "update">();
expectTypeOf<keyof DisposableReadable>().toEqualTypeOf<keyof Readable | "dispose">();
expectTypeOf<keyof DisposableWritable>().toEqualTypeOf<keyof Writable | "dispose">();
expectTypeOf<import("@ilokesto/store").Store<number>>().toExtend<Writable>();
expectTypeOf<DisposableWritable>().toExtend<Writable>();
expectTypeOf<DisposableWritable>().toExtend<DisposableReadable>();
expectTypeOf<DisposableReadable>().not.toExtend<Writable>();
expectTypeOf<Writable>().not.toExtend<DisposableWritable>();
