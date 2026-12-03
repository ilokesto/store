import { expectTypeOf } from "vitest";

expectTypeOf<keyof typeof import("@ilokesto/store")>().toEqualTypeOf<"Store" | "batch">();
expectTypeOf<keyof typeof import("@ilokesto/store/utils")>()
  .toEqualTypeOf<"derived" | "createStoreFamily" | "memoizeSelector" | "trackedDerived" | "withLifecycle">();
expectTypeOf<"setState" extends keyof import("@ilokesto/store").Store<number> ? true : false>().toEqualTypeOf<false>();
expectTypeOf<"setState" extends keyof import("@ilokesto/store").StoreApi<number> ? true : false>().toEqualTypeOf<false>();
expectTypeOf<"setState" extends keyof import("@ilokesto/store/utils").WritableDerivedStore<number> ? true : false>().toEqualTypeOf<false>();

export { Store, batch } from "@ilokesto/store";
export {
  derived,
  createStoreFamily,
  memoizeSelector,
  trackedDerived,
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
  TrackedDerivedOptions,
  DisposableReadableStore,
  LifecycleScope,
  LifecycleStart,
} from "@ilokesto/store/utils";
