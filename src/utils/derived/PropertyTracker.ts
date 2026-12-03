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
    return {
      get: (target, key) => this.observeValue(target, key),
      has: (target, key) => this.observePresence(target, key),
      ownKeys: target => this.observeKeys(target),
      getOwnPropertyDescriptor: (target, key) => this.observeDescriptor(target, key),
      isExtensible: target => this.observeExtensibility(target),
      set: PropertyTracker.rejectMutation,
      deleteProperty: PropertyTracker.rejectMutation,
      defineProperty: PropertyTracker.rejectMutation,
      setPrototypeOf: PropertyTracker.rejectMutation,
      preventExtensions: PropertyTracker.rejectMutation,
    };
  }

  private observeValue(target: object, key: PropertyKey): unknown {
    // Raw nested references preserve identity and frozen-property invariants.
    const value = Reflect.get(target, key, target);
    this.values.set(key, value);
    return value;
  }

  private observePresence(target: object, key: PropertyKey): boolean {
    const present = Reflect.has(target, key);
    this.presence.set(key, present);
    return present;
  }

  private observeKeys(target: object): Array<string | symbol> {
    const keys = Reflect.ownKeys(target);
    this.keys = keys;
    return keys;
  }

  private observeDescriptor(target: object, key: PropertyKey): PropertyDescriptor | undefined {
    const descriptor = Reflect.getOwnPropertyDescriptor(target, key);
    // Callers may edit the returned descriptor; keep our baseline separate.
    this.descriptors.set(key, descriptor && { ...descriptor });
    return descriptor;
  }

  private observeExtensibility(target: object): boolean {
    this.extensible = Reflect.isExtensible(target);
    return this.extensible;
  }

  private static rejectMutation(): never {
    throw new TypeError("Shallow derived compute must not mutate its input");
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
