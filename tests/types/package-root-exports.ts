import { expectTypeOf } from "vitest";

expectTypeOf<keyof typeof import("@ilokesto/store")>().toEqualTypeOf<"Store" | "batch">();
expectTypeOf<keyof typeof import("@ilokesto/store/utils")>()
  .toEqualTypeOf<"derived" | "createStoreFamily" | "withLifecycle">();
expectTypeOf<"setState" extends keyof import("@ilokesto/store").Store<number> ? true : false>().toEqualTypeOf<false>();
expectTypeOf<keyof import("@ilokesto/store").Store<number>>().toEqualTypeOf<
  "getState" | "getInitialState" | "getCommitSequence" | "subscribeCommit" |
  "set" | "update" | "addMiddleware" | "subscribe"
>();
expectTypeOf<"setState" extends keyof import("@ilokesto/store").WritableStore<number> ? true : false>().toEqualTypeOf<false>();

export { batch, Store } from "@ilokesto/store";
export {
    createStoreFamily,
    derived,
    withLifecycle
} from "@ilokesto/store/utils";

export type {
    Dispatch,
    EqualityFn,
    Listener,
    Middleware,
    MiddlewareOptions,
    ReadableStore,
    Selector,
    SelectorListener,
    SetOptions,
    SetStateAction,
    Snapshot,
    StoreCommit,
    SubscribableStore,
    SubscribeOptions,
    Unsubscribe,
    WritableStore
} from "@ilokesto/store";

export type {
    DerivedOptions,
    DisposableStore,
    LifecycleScope,
    LifecycleStart,
    SourceValues,
    StoreFamily,
    StoreFamilyOptions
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
type Subscribable = import("@ilokesto/store").SubscribableStore<number>;
type Disposable = import("@ilokesto/store/utils").DisposableStore;
expectTypeOf<keyof Readable>().toEqualTypeOf<"getState" | "getInitialState">();
expectTypeOf<keyof Writable>().toEqualTypeOf<"set" | "update">();
expectTypeOf<keyof Subscribable>().toEqualTypeOf<"subscribe">();
expectTypeOf<"subscribeSelector" extends keyof import("@ilokesto/store").Store<number> ? true : false>().toEqualTypeOf<false>();
expectTypeOf<keyof Disposable>().toEqualTypeOf<"dispose">();
type SetOptions = import("@ilokesto/store").SetOptions;
expectTypeOf<Parameters<import("@ilokesto/store").Store<number>["set"]>>()
  .toEqualTypeOf<[value: number, options?: SetOptions]>();
expectTypeOf<Parameters<Writable["set"]>>().toEqualTypeOf<[value: number]>();
expectTypeOf<"replaceState" extends keyof import("@ilokesto/store").Store<number> ? true : false>().toEqualTypeOf<false>();
expectTypeOf<{ bypassMiddleware: true; source: symbol }>().toExtend<SetOptions>();
expectTypeOf<{ bypassMiddleware: false }>().toExtend<SetOptions>();
expectTypeOf<{ source: symbol }>().not.toExtend<SetOptions>();
expectTypeOf<{ bypassMiddleware: false; source: symbol }>().not.toExtend<SetOptions>();
expectTypeOf<import("@ilokesto/store").Store<number>>().toExtend<Readable & Writable & Subscribable>();
expectTypeOf<import("@ilokesto/store").Store<number>>().not.toExtend<Disposable>();
expectTypeOf<import("@ilokesto/store/utils").StoreFamily<string, Readable>>().toExtend<Disposable>();
expectTypeOf<Readable & Subscribable & Disposable>().not.toExtend<Writable>();
expectTypeOf<Writable>().not.toExtend<Readable | Subscribable | Disposable>();

const readableOnly: Readable = { getState: () => 1, getInitialState: () => 0 };
const writableOnly: Writable = { set: () => undefined, update: () => undefined };
const subscribableOnly: Subscribable = { subscribe: () => () => undefined };
const disposableOnly: Disposable = { dispose: () => undefined };
expectTypeOf(readableOnly).toEqualTypeOf<Readable>();
expectTypeOf(writableOnly).toEqualTypeOf<Writable>();
expectTypeOf(subscribableOnly).toEqualTypeOf<Subscribable>();
expectTypeOf(disposableOnly).toEqualTypeOf<Disposable>();
