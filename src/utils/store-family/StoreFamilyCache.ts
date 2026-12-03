import type { FamilyStore, StoreFamily, StoreFamilyOptions } from "./types.js";

/**
 * @description Owns a keyed family, including creation and release of cached entries.
 * @example
 * const cache = new StoreFamilyCache((key: string) => new Store(key), {});
 * cache.get("one").getState(); // "one"
 * cache.dispose();
 */
export class StoreFamilyCache<Key, Instance extends FamilyStore> implements StoreFamily<Key, Instance> {
  private readonly entries = new Map<Key, Instance>();
  private readonly creating = new Set<Key>();
  private disposed = false;

  /**
   * @description Creates an empty cache with its entry factory and lifecycle observers.
   * @param {(key: Key) => Instance} create - Factory invoked on a cache miss.
   * @param {StoreFamilyOptions<Key, Instance>} options - Entry ownership observers.
   * @param {(instance: Instance, key: Key) => void} [options.onCreate] - Observes newly cached entries.
   * @param {(instance: Instance, key: Key) => void} [options.onRemove] - Observes released entries.
   * @example
   * const cache = new StoreFamilyCache((key: string) => new Store(key), {});
   * cache.size; // 0
   * cache.dispose();
   */
  constructor(
    private readonly create: (key: Key) => Instance,
    private readonly options: StoreFamilyOptions<Key, Instance>
  ) {}

  /** @description Reuses or creates a cached instance.
   * @param {Key} key - Entry identity.
   * @returns {Instance} Cached or newly created instance.
   * @example
   * const cache = new StoreFamilyCache((key: string) => new Store(key), {});
   * cache.get("one") === cache.get("one"); // true
   * cache.dispose();
   */
  get(key: Key): Instance {
    this.assertActive();
    const cached = this.entries.get(key);
    return cached !== undefined ? cached : this.createEntry(key);
  }

  /** @description Checks for an existing cached entry.
   * @param {Key} key - Entry identity.
   * @returns {boolean} Whether the entry is cached.
   * @example
   * const cache = new StoreFamilyCache((key: string) => new Store(key), {});
   * cache.has("one"); // false
   * cache.dispose();
   */
  has(key: Key): boolean {
    return this.entries.has(key);
  }

  /**
   * @description Counts currently cached entries.
   * @returns {number} Number of entries retained by this cache.
   * @example
   * const cache = new StoreFamilyCache((key: string) => new Store(key), {});
   * cache.get("one");
   * cache.size; // 1
   * cache.dispose();
   */
  get size(): number {
    return this.entries.size;
  }

  /** @description Removes and releases one entry.
   * @param {Key} key - Entry identity.
   * @returns {boolean} Whether an entry existed.
   * @example
   * const cache = new StoreFamilyCache((key: string) => new Store(key), {});
   * cache.get("one");
   * cache.remove("one"); // true
   * cache.dispose();
   */
  remove(key: Key): boolean {
    const instance = this.entries.get(key);
    if (instance === undefined) {
      return false;
    }
    this.entries.delete(key);
    this.releaseEntry(instance, key);
    return true;
  }

  /** @description Releases the currently cached entries, retaining entries created during cleanup.
   * @example
   * const cache = new StoreFamilyCache((key: string) => new Store(key), {});
   * cache.get("one");
   * cache.clear();
   * cache.size; // 0
   * cache.dispose();
   */
  clear(): void {
    const previous = [...this.entries];
    this.entries.clear();
    const errors: unknown[] = [];
    for (const [key, instance] of previous) {
      try {
        this.releaseEntry(instance, key);
      } catch (error) {
        errors.push(error);
      }
    }
    if (errors.length > 0) {
      throw new AggregateError(errors, "Store family cleanup failed");
    }
  }

  /** @description Permanently closes the cache and releases its entries.
   * @example
   * const cache = new StoreFamilyCache((key: string) => new Store(key), {});
   * cache.get("one");
   * cache.dispose();
   * cache.size; // 0
   */
  dispose(): void {
    if (!this.disposed) {
      this.disposed = true;
      this.clear();
    }
  }

  private assertActive(): void {
    if (this.disposed) {
      throw new Error("Store family is disposed");
    }
  }

  private createEntry(key: Key): Instance {
    if (this.creating.has(key)) {
      throw new Error("Recursive store family creation");
    }
    this.creating.add(key);
    try {
      const create = this.create;
      const instance = create(key);
      this.cacheEntry(key, instance);
      this.assertActive();
      return instance;
    } finally {
      this.creating.delete(key);
    }
  }

  private cacheEntry(key: Key, instance: Instance): void {
    if (this.disposed) {
      this.releaseEntry(instance, key);
      this.assertActive();
    }
    this.entries.set(key, instance);
    try {
      this.options.onCreate?.(instance, key);
    } catch (error) {
      this.rollbackCreation(key, instance, error);
    }
  }

  private rollbackCreation(key: Key, instance: Instance, error: unknown): never {
    const errors = [error];
    if (this.entries.get(key) === instance) {
      this.entries.delete(key);
      try {
        this.releaseEntry(instance, key);
      } catch (cleanupError) {
        errors.push(cleanupError);
      }
    }
    throw new AggregateError(errors, "Store family creation failed");
  }

  private releaseEntry(instance: Instance, key: Key): void {
    const errors: unknown[] = [];
    try {
      if ("dispose" in instance && typeof instance.dispose === "function") {
        instance.dispose();
      }
    } catch (error) {
      errors.push(error);
    }
    try {
      this.options.onRemove?.(instance, key);
    } catch (error) {
      errors.push(error);
    }
    if (errors.length > 0) {
      throw new AggregateError(errors, "Store family entry cleanup failed");
    }
  }
}
