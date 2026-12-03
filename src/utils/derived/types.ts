import type { EqualityFn, Listener, ReadableStore, Selector, Snapshot, Unsubscribe, WritableStore } from "../../shared/index.js";

// Readonly<unknown> does not retain nullish snapshots in a mapped-type bound.
export type DerivedSource<State = NonNullable<unknown> | null | undefined> = ReadableStore<State> & {
  subscribe(listener: Listener): Unsubscribe;
};

/** Equality and bounded input memoization using snapshot identity. */
export interface IdentityDerivedOptions<Selection> {
  /** Defaults to whole-snapshot identity. */
  readonly tracking?: "identity";
  /** Output equality; equal results retain the previous output reference. */
  readonly equalityFn?: EqualityFn<Selection>;
  /** Positive integer LRU input-tuple limit; defaults to one. */
  readonly cacheSize?: number;
}

/** Equality and shallow observation for a single readable source. */
export type DerivedOptions<Selection> = IdentityDerivedOptions<Selection> | {
  readonly tracking: "shallow";
  readonly equalityFn?: EqualityFn<Selection>;
  readonly cacheSize?: never;
};

/** Snapshot values inferred from a readonly tuple of structural readables. */
export type SourceValues<Sources extends readonly DerivedSource[]> = {
  readonly [Index in keyof Sources]: Sources[Index] extends ReadableStore<infer State>
    ? Snapshot<State>
    : never;
};

export type ParentUpdate<State> = {
  readonly receiver: object;
  readonly update: WritableStore<State>["update"];
};

/** Controls one selector's bounded, least-recently-used input cache. */
export interface MemoizeSelectorOptions<T> {
  /** Positive integer entry limit; defaults to one. */
  readonly maxSize?: number;
  /** Input equality, not output equality; defaults to Object.is. */
  readonly equalityFn?: EqualityFn<Snapshot<T>>;
}

/** A selector with an independently owned cache and explicit release operation. */
export interface MemoizedSelector<T, Selection> extends Selector<T, Selection> {
  /** Number of retained input/result pairs. */
  readonly size: number;
  /** Releases all cached input/result references. */
  clear(): void;
}
