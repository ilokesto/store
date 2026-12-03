import type { FamilyStore, StoreFamily, StoreFamilyOptions } from "./types.js";
import { StoreFamilyCache } from "./StoreFamilyCache.js";

/**
 * @description Reuses instances by Map key identity (SameValueZero, object reference identity).
 * Entries are strongly retained until explicitly removed, cleared, or disposed.
 * The family calls an instance's dispose method when releasing ownership.
 * @param {(key: Key) => Instance} create - Creates an instance on the first lookup of each key.
 * @param {StoreFamilyOptions<Key, Instance>} [options] - Lifecycle observers for cached instances.
 * @param {(instance: Instance, key: Key) => void} [options.onCreate] - Called after caching an instance; failure releases it.
 * @param {(instance: Instance, key: Key) => void} [options.onRemove] - Called after removal and attempted disposal, even on disposal failure.
 * @returns {StoreFamily<Key, Instance>} Strongly retained keyed cache with explicit ownership.
 * - get `(key: Key) => Instance` - Reuses or creates the instance for a key.
 * - has `(key: Key) => boolean` - Reports whether the key is cached.
 * - size `number` - Number of cached entries.
 * - remove `(key: Key) => boolean` - Removes and disposes one entry, returning whether it existed.
 * - clear `() => void` - Releases the current entries, retaining entries created during cleanup.
 * - dispose `() => void` - Permanently releases entries and rejects future lookups.
 * @example
 * import { Store } from "@ilokesto/store";
 * import { createStoreFamily } from "@ilokesto/store/utils";
 *
 * const counters = createStoreFamily((id: string) => new Store({ id, count: 0 }));
 * const first = counters.get("one");
 * const second = counters.get("one");
 * first === second; // true
 * counters.remove("one");
 * const replacement = counters.get("one");
 * first === replacement; // false
 * counters.dispose();
 */
export function createStoreFamily<Key, Instance extends FamilyStore>(
  create: (key: Key) => Instance,
  options: StoreFamilyOptions<Key, Instance> = {}
): StoreFamily<Key, Instance> {
  const cache = new StoreFamilyCache(create, options);
  return {
    get: key => cache.get(key),
    has: key => cache.has(key),
    get size() {
      return cache.size;
    },
    remove: key => cache.remove(key),
    clear: () => cache.clear(),
    dispose: () => cache.dispose(),
  };
}
