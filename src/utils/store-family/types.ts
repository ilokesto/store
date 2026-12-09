import type { ReadableStore } from "../../shared/index.js";

export type FamilyStore = ReadableStore<NonNullable<unknown> | null | undefined>;

/** Lifecycle callbacks for entries owned by one family. */
export interface StoreFamilyOptions<Key, Instance> {
  /** Called after caching a new instance; same-key lookups reuse it. */
  readonly onCreate?: (instance: Instance, key: Key) => void;
  /** Called after removal and disposal, including when disposal throws. */
  readonly onRemove?: (instance: Instance, key: Key) => void;
}
