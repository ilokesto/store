import { describe, expect, it, vi } from "vitest";
import { batch, Store } from "../../src/index";
import {
  derived,
  withLifecycle,
} from "../../src/utils/index";
import { SelectorCache } from "../../src/utils/derived/SelectorCache";
import type { ReadableStore, SubscribableStore } from "../../src/index";

describe("derived shallow", () => {
  it("derived shallow: related and unrelated writes -> only observed values recompute", () => {
    const source = new Store({ count: 1, unrelated: 0 });
    const compute = vi.fn((state: Readonly<{ count: number }>) => state.count * 2);
    const result = derived(source, compute, { tracking: "shallow" });
    const listener = vi.fn();
    expect(compute).not.toHaveBeenCalled();
    const stop = result.subscribe(value => value, listener);

    source.update(state => ({ ...state, unrelated: 1 }));
    source.update(state => ({ ...state, count: 2 }));

    expect(result.getState()).toBe(4);
    expect(compute).toHaveBeenCalledTimes(2);
    expect(listener).toHaveBeenCalledExactlyOnceWith(4, 2);
    stop();
  });

  it("derived shallow: changed branch -> replaces rather than accumulates dependencies", () => {
    const source = new Store({ useLeft: true, left: 1, right: 2 });
    const compute = vi.fn((state: Readonly<{ useLeft: boolean; left: number; right: number }>) =>
      state.useLeft ? state.left : state.right);
    const result = derived(source, compute, { tracking: "shallow" });
    const observed: number[] = [];
    result.subscribe(() => observed.push(result.getState()));

    source.update(state => ({ ...state, right: 3 }));
    source.update(state => ({ ...state, useLeft: false }));
    source.update(state => ({ ...state, left: 4 }));
    source.update(state => ({ ...state, right: 5 }));

    expect(observed).toEqual([3, 5]);
    expect(compute).toHaveBeenCalledTimes(3);
  });

  it("derived shallow: optional missing reads -> insertion and removal refresh the selection", () => {
    const source = new Store<{ label?: string; other: number }>({ other: 0 });
    const compute = vi.fn((state: Readonly<{ label?: string }>) => state.label ?? "missing");
    const result = derived(source, compute, { tracking: "shallow" });
    const observed: string[] = [];
    result.subscribe(() => observed.push(result.getState()));

    source.set({ other: 1 });
    source.set({ label: "present", other: 1 });
    source.set({ other: 1 });

    expect(observed).toEqual(["present", "missing"]);
    expect(compute).toHaveBeenCalledTimes(3);
  });

  it("derived shallow: in and hasOwn -> distinguish missing keys from undefined values", () => {
    const source = new Store<{ optional?: undefined }>({});
    const inherited = derived(source, state => "optional" in state, { tracking: "shallow" });
    const own = derived(source, state => Object.hasOwn(state, "optional"), { tracking: "shallow" });
    const values: boolean[][] = [];
    inherited.subscribe(value => value, (next, before) => values.push([next, before]));
    own.subscribe(value => value, (next, before) => values.push([next, before]));

    source.set({ optional: undefined });
    source.set({});

    expect(values).toEqual([[true, false], [true, false], [false, true], [false, true]]);
  });

  it("derived shallow: Reflect.ownKeys -> observes key order and symbols but not values", () => {
    const symbol = Symbol("entry");
    const source = new Store<Record<PropertyKey, number>>({ a: 1, b: 2 });
    const compute = vi.fn((state: Readonly<Record<PropertyKey, number>>) => Reflect.ownKeys(state));
    const result = derived(source, compute, { tracking: "shallow" });
    result.subscribe(() => undefined);
    const initial = result.getState();

    source.set({ a: 2, b: 3 });
    expect(result.getState()).toBe(initial);
    source.set({ b: 3, a: 2 });
    expect(result.getState()).toEqual(["b", "a"]);
    source.set({ b: 3, a: 2, [symbol]: 4 });

    expect(result.getState()).toEqual(["b", "a", symbol]);
    expect(compute).toHaveBeenCalledTimes(3);
  });

  it("derived shallow: Object.keys and for-in -> refresh on key and enumerability changes", () => {
    const source = new Store<Record<string, number>>({ a: 1 });
    const keys = derived(source, state => Object.keys(state).join(","), { tracking: "shallow" });
    const enumerated = derived(source, state => {
      const result: string[] = [];
      for (const key in state) {
        result.push(key);
      }
      return result.join(",");
    }, { tracking: "shallow" });
    keys.subscribe(() => undefined);
    enumerated.subscribe(() => undefined);
    const hidden = Object.defineProperty({ a: 1, b: 2 }, "a", { enumerable: false });

    source.set({ a: 1, b: 2 });
    expect(keys.getState()).toBe("a,b");
    expect(enumerated.getState()).toBe("a,b");
    source.set(hidden);

    expect(keys.getState()).toBe("b");
    expect(enumerated.getState()).toBe("b");
  });

  it("derived shallow: own descriptors -> observes values and flags without a mutable baseline", () => {
    const source = new Store({ count: 1 });
    const result = derived(source, state => {
      const descriptor = Object.getOwnPropertyDescriptor(state, "count");
      const selection = [descriptor?.value, descriptor?.writable];
      if (descriptor) {
        descriptor.value = 99;
      }
      return selection;
    }, { tracking: "shallow" });
    result.subscribe(() => undefined);

    source.set({ count: 2 });
    expect(result.getState()).toEqual([2, true]);
    source.set(Object.freeze({ count: 2 }));

    expect(result.getState()).toEqual([2, false]);
  });

  it("derived shallow: sparse arrays -> tracks index presence length and visited elements", () => {
    const source = new Store<Array<number | undefined>>([1, , 3]);
    const compute = vi.fn((state: readonly (number | undefined)[]) =>
      state.map(value => (value ?? 0) * 2).join(","));
    const result = derived(source, compute, { tracking: "shallow" });
    const observed: string[] = [];
    result.subscribe(() => observed.push(result.getState()));

    source.set([1, , 3]);
    source.set([1, 2, 3]);
    source.set([1, 2]);

    expect(observed).toEqual(["2,4,6", "2,4"]);
    expect(compute).toHaveBeenCalledTimes(3);
  });

  it("derived shallow: array index selection -> unrelated indices do not recompute", () => {
    const source = new Store([1, 2]);
    const compute = vi.fn((state: readonly number[]) => state[0]);
    const result = derived(source, compute, { tracking: "shallow" });
    result.subscribe(() => undefined);

    source.set([1, 3, 4]);
    source.set([2, 3, 4]);

    expect(result.getState()).toBe(2);
    expect(compute).toHaveBeenCalledTimes(2);
  });

  it("derived shallow: frozen nested objects -> tracks their identity without deep proxies", () => {
    const user: Readonly<{ name: string; age: number }> = Object.freeze({ name: "Ada", age: 30 });
    const source = new Store<Readonly<{ user: typeof user; other: number }>>(
      Object.freeze({ user, other: 0 })
    );
    const compute = vi.fn((state: Readonly<{ user: typeof user }>) => {
      expect(state.user).toBe(source.getState().user);
      return state.user.name;
    });
    const result = derived(source, compute, { tracking: "shallow" });
    const listener = vi.fn();
    result.subscribe(listener);

    source.set(Object.freeze({ user, other: 1 }));
    source.set(Object.freeze({ user: Object.freeze({ ...user, age: 31 }), other: 1 }));

    expect(compute).toHaveBeenCalledTimes(2);
    expect(listener).not.toHaveBeenCalled();
  });

  it("derived shallow: nested exotic values -> preserves receivers and invalidates by identity", () => {
    const map = new Map([["count", 1]]);
    const source = new Store({ map, date: new Date(0), other: 0 });
    const compute = vi.fn((state: Readonly<{ map: Map<string, number>; date: Date }>) =>
      (state.map.get("count") ?? 0) + state.date.getTime());
    const result = derived(source, compute, { tracking: "shallow" });
    result.subscribe(() => undefined);

    source.update(state => ({ ...state, other: 1 }));
    source.update(state => ({ ...state, map: new Map([["count", 2]]) }));
    source.update(state => ({ ...state, date: new Date(3) }));

    expect(result.getState()).toBe(5);
    expect(compute).toHaveBeenCalledTimes(3);
  });

  it("derived shallow: Date root -> changed internal slots cannot compare falsely equal", () => {
    const source = new Store(new Date(0));
    const compute = vi.fn((date: Readonly<Date>) => date.getTime());
    const result = derived(source, compute, { tracking: "shallow" });
    result.subscribe(() => undefined);

    source.set(new Date(5));
    source.set(new Date(5));

    expect(result.getState()).toBe(5);
    expect(compute).toHaveBeenCalledTimes(3);
  });

  it("derived shallow: Map and Set roots -> use whole-snapshot fallback with valid receivers", () => {
    const map = new Store(new Map([["count", 1]]));
    const set = new Store(new Set(["first"]));
    const selectedMap = derived(map, value => value.get("count"), { tracking: "shallow" });
    const selectedSet = derived(set, value => value.has("second"), { tracking: "shallow" });
    selectedMap.subscribe(() => undefined);
    selectedSet.subscribe(() => undefined);

    map.set(new Map([["count", 2]]));
    set.set(new Set(["second"]));

    expect(selectedMap.getState()).toBe(2);
    expect(selectedSet.getState()).toBe(true);
  });

  it("derived shallow: class roots -> preserves private fields instead of proxying instances", () => {
    class Counter {
      #count: number;
      constructor(count: number) { this.#count = count; }
      get count() { return this.#count; }
    }
    const source = new Store(new Counter(1));
    const result = derived(source, state => state.count, { tracking: "shallow" });
    result.subscribe(() => undefined);

    source.set(new Counter(2));

    expect(result.getState()).toBe(2);
  });

  it("derived shallow: primitive nullish and object transitions -> selects current input kind", () => {
    const source = new Store<{ count: number } | number | null>(null);
    const result = derived(source, state =>
      state === null ? -1 : typeof state === "number" ? state : state.count, { tracking: "shallow" });
    const observed: number[] = [];
    result.subscribe(() => observed.push(result.getState()));

    source.set({ count: 1 });
    source.set(2);
    source.set(null);

    expect(observed).toEqual([1, 2, -1]);
  });

  it("derived shallow: prototype and extensibility observations -> reflect changed object shape", () => {
    const source = new Store<object>({});
    const result = derived(source, state =>
      `${Object.getPrototypeOf(state) === null}:${Object.isExtensible(state)}`, { tracking: "shallow" });
    const observed: string[] = [];
    result.subscribe(() => observed.push(result.getState()));

    source.set(Object.create(null));
    source.set(Object.preventExtensions(Object.create(null)));

    expect(observed).toEqual(["true:true", "true:false"]);
  });

  it("derived shallow: getters -> reads with the original receiver and compares their results", () => {
    const make = (count: number) => ({
      count,
      get doubled() { return this.count * 2; },
    });
    const source = new Store(make(1));
    const compute = vi.fn((state: Readonly<ReturnType<typeof make>>) => state.doubled);
    const result = derived(source, compute, { tracking: "shallow" });
    result.subscribe(() => undefined);

    source.set(make(1));
    source.set(make(2));

    expect(result.getState()).toBe(4);
    expect(compute).toHaveBeenCalledTimes(2);
  });

  it("derived shallow: direct root or nested result -> publishes raw references not proxies", () => {
    const first = { user: { name: "Ada" } };
    const source = new Store(first);
    const whole = derived(source, state => state, { tracking: "shallow" });
    const nested = derived(source, state => state.user, { tracking: "shallow" });
    whole.subscribe(() => undefined);
    nested.subscribe(() => undefined);
    expect(whole.getState()).toBe(first);
    expect(nested.getState()).toBe(first.user);
    const next = { user: { name: "Grace" } };

    source.set(next);

    expect(whole.getState()).toBe(next);
    expect(nested.getState()).toBe(next.user);
  });

  it("derived shallow: escaped input and root mutation -> fail instead of changing dependencies", () => {
    const source = new Store({ count: 1 });
    let escaped: Readonly<{ count: number }> | undefined;
    const result = derived(source, state => {
      escaped = state;
      return state.count;
    }, { tracking: "shallow" });
    result.getState();
    const mutating = derived(source, state => Reflect.set(state, "count", 2), { tracking: "shallow" });

    expect(() => escaped?.count).toThrow(TypeError);
    expect(() => mutating.getState()).toThrow(TypeError);

    expect(source.getState()).toEqual({ count: 1 });
  });

  it("derived shallow: reconnecting a structural source -> refreshes values and owns one connection", () => {
    const source = new Store({ count: 1, other: 0 });
    const start = vi.fn();
    const cleanup = vi.fn();
    const input: ReadableStore<{ count: number; other: number }> & SubscribableStore<{ count: number; other: number }> =
      withLifecycle(source, () => { start(); return cleanup; });
    const compute = vi.fn((state: Readonly<{ count: number }>) => state.count);
    const result = derived(input, compute, { tracking: "shallow" });
    const listener = vi.fn();
    const stop = result.subscribe(listener);
    const second = result.subscribe(listener);
    stop();
    second();

    source.set({ count: 2, other: 0 });
    expect(compute).toHaveBeenCalledTimes(1);
    const again = result.subscribe(listener);
    source.set({ count: 3, other: 0 });
    again();

    expect(result.getState()).toBe(3);
    expect(start).toHaveBeenCalledTimes(2);
    expect(cleanup).toHaveBeenCalledTimes(2);
    expect(listener).toHaveBeenCalledTimes(1);
    expect(compute).toHaveBeenCalledTimes(3);
  });

  it("derived shallow: initial snapshot reads -> remain separate from current cached outputs", () => {
    const source = new Store({ count: 1 });
    source.set({ count: 2 });
    const result = derived(source, state => state.count * 2, { tracking: "shallow" });
    expect(result.getState()).toBe(4);
    expect(result.getInitialState()).toBe(2);

    source.set({ count: 3 });

    expect(result.getState()).toBe(6);
    expect(result.getInitialState()).toBe(2);
  });

  it("derived shallow: batches and downstream derived graphs -> settle once at current values", () => {
    const source = new Store({ count: 1, other: 0 });
    const compute = vi.fn((state: Readonly<{ count: number }>) => state.count * 2);
    const tracked = derived(source, compute, { tracking: "shallow" });
    const total = derived([source, tracked], ([state, doubled]) => state.count + doubled);
    const observed: number[] = [];
    total.subscribe(() => observed.push(total.getState()));

    batch(() => {
      source.set({ count: 2, other: 1 });
      source.set({ count: 3, other: 2 });
    });

    expect(observed).toEqual([9]);
    expect(compute).toHaveBeenCalledTimes(2);
  });

  it("derived shallow: equal outputs -> advances tracked dependencies but retains output identity", () => {
    const source = new Store({ useLeft: true, left: 1, right: 3 });
    const compute = vi.fn((state: Readonly<{ useLeft: boolean; left: number; right: number }>) =>
      ({ parity: (state.useLeft ? state.left : state.right) % 2 }));
    const result = derived(source, compute, {
      tracking: "shallow",
      equalityFn: (previous, next) => previous.parity === next.parity,
    });
    const initial = result.getState();
    const listener = vi.fn();
    result.subscribe(listener);

    source.set({ useLeft: false, left: 1, right: 3 });
    source.set({ useLeft: false, left: 2, right: 3 });
    expect(result.getState()).toBe(initial);
    expect(listener).not.toHaveBeenCalled();
    source.set({ useLeft: false, left: 2, right: 4 });

    expect(result.getState()).toEqual({ parity: 0 });
    expect(compute).toHaveBeenCalledTimes(3);
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it("derived shallow: failed computation -> retains delivered baseline and retries failed input", () => {
    const source = new Store({ count: 0 });
    const compute = vi.fn((state: Readonly<{ count: number }>) => {
      if (state.count === 1) { throw new Error("compute"); }
      return state.count;
    });
    const result = derived(source, compute, { tracking: "shallow" });
    const listener = vi.fn();
    result.subscribe(value => value, listener);

    expect(() => source.set({ count: 1 })).toThrow(AggregateError);
    expect(() => result.getState()).toThrow("compute");
    source.set({ count: 2 });

    expect(listener).toHaveBeenCalledExactlyOnceWith(2, 0);
    expect(compute).toHaveBeenCalledTimes(4);
  });

  it("derived shallow: disposal during a batch -> cancels work and terminates the readable", () => {
    const source = new Store({ count: 0 });
    const cleanup = vi.fn();
    const input = withLifecycle(source, () => cleanup);
    const result = derived(input, state => state.count, { tracking: "shallow" });
    const listener = vi.fn();
    const stop = result.subscribe(listener);

    batch(() => {
      source.set({ count: 1 });
      result.dispose();
    });

    expect(listener).not.toHaveBeenCalled();
    expect(cleanup).toHaveBeenCalledTimes(1);
    expect(() => result.getState()).toThrow();
    expect(() => result.getInitialState()).toThrow();
    expect(() => result.subscribe(listener)).toThrow();
    expect(() => result.subscribe(value => value, listener)).toThrow();
    expect(() => { stop(); result.dispose(); }).not.toThrow();
  });

  it("derived shallow: 100 unrelated writes -> fewer calculations than root identity memoization", () => {
    const source = new Store({ count: 1, other: 0 });
    const trackedCompute = vi.fn((state: Readonly<{ count: number }>) => state.count * 2);
    const memoCompute = vi.fn((state: Readonly<{ count: number }>) => state.count * 2);
    const tracked = derived(source, trackedCompute, { tracking: "shallow" });
    const cache = new SelectorCache(memoCompute);
    const memoized = derived(source, state => cache.evaluate(state));
    const trackedDelivery = vi.fn();
    const memoDelivery = vi.fn();
    tracked.subscribe(trackedDelivery);
    memoized.subscribe(memoDelivery);

    for (let other = 1; other <= 100; other++) {
      source.set({ count: 1, other });
    }
    source.set({ count: 2, other: 100 });

    expect(trackedCompute).toHaveBeenCalledTimes(2);
    expect(memoCompute).toHaveBeenCalledTimes(102);
    expect(trackedDelivery).toHaveBeenCalledTimes(1);
    expect(memoDelivery).toHaveBeenCalledTimes(1);
  });

  it("derived shallow: allocated object outputs -> avoids unrelated render invalidations", () => {
    const source = new Store({ count: 1, other: 0 });
    const compute = (state: Readonly<{ count: number }>) => ({ doubled: state.count * 2 });
    const tracked = derived(source, compute, { tracking: "shallow" });
    const cache = new SelectorCache(compute);
    const memoized = derived(source, state => cache.evaluate(state));
    const trackedDelivery = vi.fn();
    const memoDelivery = vi.fn();
    tracked.subscribe(trackedDelivery);
    memoized.subscribe(memoDelivery);

    for (let other = 1; other <= 100; other++) {
      source.set({ count: 1, other });
    }
    source.set({ count: 2, other: 100 });

    expect(trackedDelivery).toHaveBeenCalledTimes(1);
    expect(memoDelivery).toHaveBeenCalledTimes(101);
    expect(tracked.getState()).toEqual({ doubled: 4 });
    expect(memoized.getState()).toEqual({ doubled: 4 });
  });
});
