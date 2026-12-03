import { expectTypeOf } from "vitest";

expectTypeOf<keyof typeof import("@ilokesto/store")>().toEqualTypeOf<"Store" | "batch">();

export { Store, batch } from "@ilokesto/store";
export {
  derived,
  focus,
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
  WritableFocus,
  StoreFamily,
  StoreFamilyOptions,
  MemoizedSelector,
  MemoizeSelectorOptions,
  TrackedDerivedOptions,
  DisposableReadableStore,
  LifecycleScope,
  LifecycleStart,
} from "@ilokesto/store/utils";
