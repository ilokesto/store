/**
 * @description Records one computation's shallow observations for comparison with later roots.
 * @example
 * const { tracker, proxy, revoke } = PropertyTracker.open({ count: 1 });
 * try { void proxy.count; } finally { revoke(); }
 * tracker.matches({ count: 1, other: true }); // true
 */
export class PropertyTracker {
  private readonly values = new Map<PropertyKey, unknown>();
  private readonly presence = new Map<PropertyKey, boolean>();
  private readonly descriptors = new Map<PropertyKey, PropertyDescriptor | undefined>();
  private keys?: Array<string | symbol>;
  private extensible?: boolean;

  private constructor(private readonly prototype: object | null) {}

  /**
   * @description Opens a read-only root proxy and records only observations made through it.
   * @param {Root} root - Plain object or array to observe during one synchronous computation.
   * @returns {{ tracker: PropertyTracker; proxy: Root; revoke: () => void }} The observation and its bounded access.
   * - tracker `PropertyTracker` - Compares this computation's recorded reads with another root.
   * - proxy `Root` - Shallow proxy that preserves raw nested references.
   * - revoke `() => void` - Ends access through the proxy, including after a failed computation.
   * @example
   * const { proxy, revoke } = PropertyTracker.open({ count: 1 });
   * try {
   *   proxy.count; // 1
   * } finally {
   *   revoke();
   * }
   */
  static open<Root extends object>(root: Root) {
    const tracker = new PropertyTracker(Reflect.getPrototypeOf(root));
    const { proxy, revoke } = Proxy.revocable(root, tracker.createHandler<Root>());
    return { tracker, proxy, revoke };
  }

  private createHandler<Root extends object>(): ProxyHandler<Root> {
    const tracker = this;
    const rejectMutation = () => {
      throw new TypeError("Shallow derived compute must not mutate its input");
    };
    return {
      get(target, key) {
        // Raw nested references preserve identity and frozen-property invariants.
        const value = Reflect.get(target, key, target);
        tracker.values.set(key, value);
        return value;
      },
      has(target, key) {
        const present = Reflect.has(target, key);
        tracker.presence.set(key, present);
        return present;
      },
      ownKeys(target) {
        const keys = Reflect.ownKeys(target);
        tracker.keys = keys;
        return keys;
      },
      getOwnPropertyDescriptor(target, key) {
        const descriptor = Reflect.getOwnPropertyDescriptor(target, key);
        // Callers may edit the returned descriptor; keep our baseline separate.
        tracker.descriptors.set(key, descriptor && { ...descriptor });
        return descriptor;
      },
      isExtensible(target) {
        tracker.extensible = Reflect.isExtensible(target);
        return tracker.extensible;
      },
      set: rejectMutation,
      deleteProperty: rejectMutation,
      defineProperty: rejectMutation,
      setPrototypeOf: rejectMutation,
      preventExtensions: rejectMutation,
    };
  }

  /**
   * @description Checks whether the recorded observations still hold on the next snapshot.
   * @param {object} next - Candidate plain object or array root.
   * @returns {boolean} True if no observed value, presence, descriptor, key order or shape changed.
   * @example
   * const { tracker, proxy, revoke } = PropertyTracker.open({ count: 1 });
   * try { void proxy.count; } finally { revoke(); }
   * tracker.matches({ count: 2 }); // false
   */
  matches(next: object): boolean {
    return this.prototype === Reflect.getPrototypeOf(next) &&
      this.matchesValues(next) &&
      this.matchesPresence(next) &&
      this.matchesDescriptors(next) &&
      this.matchesKeys(next) &&
      (this.extensible === undefined || this.extensible === Reflect.isExtensible(next));
  }

  private matchesValues(next: object): boolean {
    for (const [key, value] of this.values) {
      if (!Object.is(value, Reflect.get(next, key, next))) {
        return false;
      }
    }
    return true;
  }

  private matchesPresence(next: object): boolean {
    for (const [key, present] of this.presence) {
      if (present !== Reflect.has(next, key)) {
        return false;
      }
    }
    return true;
  }

  private matchesDescriptors(next: object): boolean {
    for (const [key, descriptor] of this.descriptors) {
      if (!PropertyTracker.sameDescriptor(descriptor, Reflect.getOwnPropertyDescriptor(next, key))) {
        return false;
      }
    }
    return true;
  }

  private matchesKeys(next: object): boolean {
    if (this.keys === undefined) {
      return true;
    }
    const keys = Reflect.ownKeys(next);
    return this.keys.length === keys.length &&
      this.keys.every((key, index) => key === keys[index]);
  }

  private static sameDescriptor(
    previous: PropertyDescriptor | undefined,
    next: PropertyDescriptor | undefined
  ): boolean {
    if (previous === undefined || next === undefined) {
      return previous === next;
    }
    return previous.configurable === next.configurable &&
      previous.enumerable === next.enumerable &&
      previous.writable === next.writable &&
      Object.is(previous.value, next.value) &&
      previous.get === next.get &&
      previous.set === next.set;
  }
}
