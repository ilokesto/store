import type { ReadableStore } from "../../shared/index.js";
import type { DisposableStore } from "../lifecycle/index.js";

export type FamilyStore = ReadableStore<NonNullable<unknown> | null | undefined>;

/** Lifecycle callbacks for entries owned by one family. */
export interface StoreFamilyOptions<Key, Instance> {
  /** Called after caching a new instance; same-key lookups reuse it. */
  readonly onCreate?: (instance: Instance, key: Key) => void;
  /** Called after removal and disposal, including when disposal throws. */
  readonly onRemove?: (instance: Instance, key: Key) => void;
}

/** A strongly retained, explicitly owned keyed store cache. */
export interface StoreFamily<Key, Instance> extends DisposableStore {
  /** Reuses the cached instance or creates one; throws after disposal. */
  get(key: Key): Instance;
  /** Reports whether this key currently owns a cached instance. */
  has(key: Key): boolean;
  /** Number of strongly retained entries. */
  readonly size: number;
  /** Releases one entry; a subsequent lookup creates a fresh instance. */
  remove(key: Key): boolean;
  /** Releases the current entries; entries created by cleanup are retained. */
  clear(): void;
}
