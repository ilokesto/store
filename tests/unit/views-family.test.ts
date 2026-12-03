import { describe, expect, it, vi } from "vitest";
import { batch, Store } from "../../src/index";
import type { Middleware, ReadableStore, SubscribableStore } from "../../src/index";
import { createStoreFamily, derived, withLifecycle } from "../../src/utils/index";
import type { DisposableStore, StoreFamily } from "../../src/utils/index";

describe("derived writable views", () => {
  it("derived: nested immutable writes -> parent middleware and untouched references are preserved", () => {
    const initial = { user: { name: "Ada", age: 30 }, items: [1] };
    const parent = new Store(initial);
    const middleware = vi.fn((action, next) => next(action));
    parent.addMiddleware(middleware, { position: "append" });
    const name = derived(parent, state => state.user.name,
      (state, name) => ({ ...state, user: { ...state.user, name } }));

    name.update(previous => previous + " Lovelace");

    expect(parent.getState()).toEqual({ user: { name: "Ada Lovelace", age: 30 }, items: [1] });
    expect(parent.getState()).not.toBe(initial);
    expect(parent.getState().user).not.toBe(initial.user);
    expect(parent.getState().items).toBe(initial.items);
    expect(initial.user.name).toBe("Ada");
    expect(middleware).toHaveBeenCalledTimes(1);
    expect(name.getInitialState()).toBe("Ada");
    name.dispose();
  });

  it("derived: middleware delays writes -> updater uses the latest parent and selected value", () => {
    const parent = new Store({ count: 1, other: 0 });
    const pending: Array<() => void> = [];
    parent.addMiddleware((action, next) => pending.push(() => next(action)), { position: "append" });
    const count = derived(parent, state => state.count,
      (state, count) => ({ ...state, count }));
    count.update(previous => previous + 1);
    parent.set({ count: 10, other: 2 }, { bypassMiddleware: true });

    pending.shift()?.();

    expect(parent.getState()).toEqual({ count: 11, other: 2 });
    count.dispose();
  });

  it("derived: source update accessor changes -> writes retain the original method and receiver", () => {
    const parent = new Store({ count: 0 });
    const original = parent.update;
    const replacement = vi.fn();
    let reads = 0;
    Object.defineProperty(parent, "update", {
      get: () => reads++ === 0 ? original : replacement,
    });
    const count = derived(parent, state => state.count, (state, value) => ({ ...state, count: value }));

    count.set(1);
    count.update(value => value + 1);

    expect(parent.getState()).toEqual({ count: 2 });
    expect(replacement).not.toHaveBeenCalled();
    count.dispose();
  });

  it("derived: blocked middleware -> write-back and notification never run", () => {
    const parent = new Store({ count: 1 });
    const write = vi.fn((state, count: number) => ({ ...state, count }));
    parent.addMiddleware(() => undefined, { position: "append" });
    const count = derived(parent, state => state.count, write);
    const listener = vi.fn();
    count.subscribe(listener);

    count.set(2);

    expect(parent.getState()).toEqual({ count: 1 });
    expect(write).not.toHaveBeenCalled();
    expect(listener).not.toHaveBeenCalled();
    count.dispose();
  });

  it("derived: same selection and unrelated parent updates -> no write-back or delivery", () => {
    const parent = new Store({ count: 1, other: 0 });
    const write = vi.fn((state, count: number) => ({ ...state, count }));
    const count = derived(parent, state => state.count, write);
    const listener = vi.fn();
    count.subscribe(listener);

    count.set(1);
    parent.update(state => ({ ...state, other: 2 }));

    expect(write).not.toHaveBeenCalled();
    expect(listener).not.toHaveBeenCalled();
    expect(parent.getCommitSequence()).toBe(1);
    count.dispose();
  });

  it("derived: writable overload with fourth-argument options -> retains equal outputs and caches earlier inputs", () => {
    const first = { count: 0 };
    const second = { count: 2 };
    const parent = new Store(first);
    const compute = vi.fn((state: Readonly<{ count: number }>) => ({ parity: state.count % 2 }));
    const view = derived(parent, compute, (state, selection) => ({ ...state, count: selection.parity }), {
      cacheSize: 2,
      equalityFn: (previous, next) => previous.parity === next.parity,
    });
    const initial = view.getState();
    const listener = vi.fn();
    const stop = view.subscribe(listener);

    parent.set(second);
    parent.set(first);

    expect(view.getState()).toBe(initial);
    expect(compute).toHaveBeenCalledTimes(2);
    expect(listener).not.toHaveBeenCalled();
    stop();
    view.dispose();
  });

  it("derived: function selection -> set stores literals and update transforms values", () => {
    const initial = () => 1;
    const replacement = () => 2;
    const parent = new Store({ callback: initial });
    const callback = derived(parent, state => state.callback,
      (state, callback) => ({ ...state, callback }));

    callback.set(replacement);
    callback.update(previous => () => previous() + 1);

    expect(parent.getState().callback()).toBe(3);
    expect(callback.getInitialState()).toBe(initial);
    callback.dispose();
  });

  it("derived: optional selection -> caller explicitly creates and deletes missing values", () => {
    const parent = new Store<{ user?: { name: string } }>({});
    const name = derived(parent, state => state.user?.name,
      (_state, name) => name === undefined ? {} : { user: { name } });

    name.set("Ada");
    expect(parent.getState()).toEqual({ user: { name: "Ada" } });
    name.set(undefined);

    expect(parent.getState()).toEqual({});
    name.dispose();
  });

  it("derived: readonly parent -> exposes only disposable readable methods and output equality", () => {
    const parent = new Store({ count: 1 });
    const readable: ReadableStore<{ count: number }> & SubscribableStore<{ count: number }> = parent;
    const parity = derived(readable, state => ({ parity: state.count % 2 }), {
      equalityFn: (previous, next) => previous.parity === next.parity,
    });
    const initial = parity.getState();
    const listener = vi.fn();
    parity.subscribe(listener);

    parent.set({ count: 3 });

    expect("set" in parity).toBe(false);
    expect("update" in parity).toBe(false);
    expect("setState" in parity).toBe(false);
    expect(parity.getState()).toBe(initial);
    expect(listener).not.toHaveBeenCalled();
    parity.dispose();
  });

  it("derived: reentrant writes and duplicate listeners -> FIFO baselines and independent removal", () => {
    const parent = new Store({ count: 0 });
    const count = derived(parent, state => state.count,
      (state, count) => ({ ...state, count }));
    const observed: number[][] = [];
    count.subscribeSelector(value => value, next => {
      if (next < 3) count.set(next + 1);
    });
    const listener = vi.fn();
    const first = count.subscribe(listener);
    const second = count.subscribe(listener);
    first();
    count.subscribeSelector(value => value, (next, previous) => observed.push([next, previous]));

    count.update(previous => previous + 1);

    expect(observed).toEqual([[1, 0], [2, 1], [3, 2]]);
    expect(listener).toHaveBeenCalledTimes(3);
    second();
    count.dispose();
  });

  it("derived: disposal during batch -> pending notifications and all writes become terminal", () => {
    const parent = new Store({ count: 0 });
    const count = derived(parent, state => state.count,
      (state, count) => ({ ...state, count }));
    const listener = vi.fn();
    const stop = count.subscribe(listener);

    batch(() => {
      count.set(1);
      count.dispose();
    });

    expect(listener).not.toHaveBeenCalled();
    expect(() => count.getState()).toThrow();
    expect(() => count.subscribe(listener)).toThrow();
    expect(() => count.set(2)).toThrow();
    expect(() => count.update(value => value + 1)).toThrow();
    expect(() => { count.dispose(); stop(); }).not.toThrow();
    parent.set({ count: 3 });
    expect(parent.getState().count).toBe(3);
  });

  it("derived: queued middleware action after disposal -> parent remains unchanged", () => {
    const parent = new Store({ count: 0 });
    let queued: (() => void) | undefined;
    parent.addMiddleware((action, next) => { queued = () => next(action); }, { position: "append" });
    const count = derived(parent, state => state.count,
      (state, count) => ({ ...state, count }));
    count.set(1);
    count.dispose();

    expect(() => queued?.()).toThrow();

    expect(parent.getState()).toEqual({ count: 0 });
  });

  it("derived: nested views -> writes traverse the root middleware once", () => {
    const parent = new Store({ user: { name: "Ada" }, other: 1 });
    const middleware = vi.fn<Middleware<{ user: { name: string }; other: number }>>(
      (action, next) => next(action)
    );
    parent.addMiddleware(middleware, { position: "append" });
    const user = derived(parent, state => state.user, (state, user) => ({ ...state, user }));
    const name = derived(user, state => state.name, (state, name) => ({ ...state, name }));

    name.set("Grace");

    expect(parent.getState()).toEqual({ user: { name: "Grace" }, other: 1 });
    expect(middleware).toHaveBeenCalledTimes(1);
    name.dispose();
    expect(user.getState()).toEqual({ name: "Grace" });
    user.dispose();
  });
});

describe("createStoreFamily", () => {
  it("createStoreFamily: primitive and object keys -> caches by SameValueZero and reference identity", () => {
    const create = vi.fn((key: unknown) => new Store(key));
    const family = createStoreFamily(create);
    const object = { id: 1 };

    expect(family.get(object)).toBe(family.get(object));
    expect(family.get({ id: 1 })).not.toBe(family.get(object));
    expect(family.get(NaN)).toBe(family.get(NaN));
    expect(family.get(-0)).toBe(family.get(0));

    expect(family.size).toBe(4);
    expect(create).toHaveBeenCalledTimes(4);
    family.dispose();
  });

  it("createStoreFamily: remove and clear -> callbacks run once and lookups create fresh instances", () => {
    const events: string[] = [];
    const family = createStoreFamily((key: string) => new Store(key), {
      onCreate: (_instance, key) => events.push(`create:${key}`),
      onRemove: (_instance, key) => events.push(`remove:${key}`),
    });
    const first = family.get("one");
    family.get("two");

    expect(family.remove("one")).toBe(true);
    expect(family.remove("one")).toBe(false);
    expect(family.get("one")).not.toBe(first);
    family.clear();
    family.clear();

    expect(events).toEqual(["create:one", "create:two", "remove:one", "create:one", "remove:two", "remove:one"]);
    expect(family.size).toBe(0);
    expect(family.has("one")).toBe(false);
    family.dispose();
  });

  it("createStoreFamily: active derived entries removed in batch -> resources and pending deliveries release", () => {
    const parent = new Store({ count: 0 });
    const cleanup = vi.fn();
    const input = withLifecycle(parent, () => cleanup);
    const family = createStoreFamily((_key: string) => derived(input, state => state.count));
    const instance = family.get("one");
    const listener = vi.fn();
    const stop = instance.subscribe(listener);

    batch(() => {
      parent.set({ count: 1 });
      family.remove("one");
    });

    expect(listener).not.toHaveBeenCalled();
    expect(cleanup).toHaveBeenCalledTimes(1);
    expect(() => instance.getState()).toThrow();
    expect(() => stop()).not.toThrow();
    expect(parent.getState()).toEqual({ count: 1 });
    family.dispose();
    input.dispose();
  });

  it("createStoreFamily: disposal fails -> all entries and removal callbacks still release", () => {
    const cleanup = vi.fn();
    const removed = vi.fn();
    const family = createStoreFamily((key: string) => ({
      ...withLifecycle(new Store(key), () => undefined),
      dispose() {
        cleanup(key);
        throw new Error(key);
      },
    }), { onRemove: removed });
    family.get("one");
    family.get("two");

    expect(() => family.dispose()).toThrow(AggregateError);

    expect(cleanup.mock.calls).toEqual([["one"], ["two"]]);
    expect(removed).toHaveBeenCalledTimes(2);
    expect(family.size).toBe(0);
    expect(() => family.get("three")).toThrow();
    expect(() => { family.dispose(); family.clear(); }).not.toThrow();
  });

  it("createStoreFamily: onCreate fails -> new instance is removed and disposed before retry", () => {
    const cleanup = vi.fn();
    const removed = vi.fn();
    let fail = true;
    const family = createStoreFamily((key: string) => ({
      ...withLifecycle(new Store(key), () => undefined),
      dispose: cleanup,
    }), {
      onCreate: () => { if (fail) throw new Error("creation"); },
      onRemove: removed,
    });

    expect(() => family.get("one")).toThrow(AggregateError);

    expect(family.size).toBe(0);
    expect(cleanup).toHaveBeenCalledTimes(1);
    expect(removed).toHaveBeenCalledTimes(1);
    fail = false;
    expect(family.get("one").getState()).toBe("one");
    family.dispose();
  });

  it("createStoreFamily: reentrant callback lookup -> cached entry is visible before onCreate", () => {
    const observed: unknown[] = [];
    const family: StoreFamily<string, Store<string>> =
      createStoreFamily((key: string) => new Store(key), {
        onCreate: (instance, key) => observed.push(family.get(key) === instance),
      });

    family.get("one");

    expect(observed).toEqual([true]);
    family.dispose();
  });

  it("createStoreFamily: clear cleanup recreates key -> new ownership survives the snapshot clear", () => {
    let recreate = true;
    const family: StoreFamily<string, Store<string>> =
      createStoreFamily((key: string) => new Store(key), {
        onRemove: (_instance, key) => {
          if (recreate) {
            recreate = false;
            family.get(key);
          }
        },
      });
    const previous = family.get("one");

    family.clear();

    expect(family.size).toBe(1);
    expect(family.get("one")).not.toBe(previous);
    family.dispose();
  });

  it("createStoreFamily: recursive factory and factory failure -> no partial entries and retry works", () => {
    let recurse = true;
    const family: StoreFamily<string, Store<string>> =
      createStoreFamily((key: string) => recurse ? family.get(key) : new Store(key));

    expect(() => family.get("one")).toThrow("Recursive");

    expect(family.size).toBe(0);
    recurse = false;
    expect(family.get("one").getState()).toBe("one");
    family.dispose();
  });

  it("createStoreFamily: factory disposes its family -> newly returned instance is still released", () => {
    const cleanup = vi.fn();
    const family: StoreFamily<string, ReadableStore<string> & DisposableStore> =
      createStoreFamily((key: string) => {
        family.dispose();
        return { ...withLifecycle(new Store(key), () => undefined), dispose: cleanup };
      });

    expect(() => family.get("one")).toThrow("disposed");

    expect(cleanup).toHaveBeenCalledTimes(1);
    expect(family.size).toBe(0);
    expect(() => family.get("one")).toThrow();
  });

  it("createStoreFamily: onCreate disposes its family -> lookup cannot return a disposed instance", () => {
    const cleanup = vi.fn();
    const family: StoreFamily<string, ReadableStore<string> & DisposableStore> =
      createStoreFamily((key: string) => ({
        ...withLifecycle(new Store(key), () => undefined),
        dispose: cleanup,
      }), { onCreate: () => family.dispose() });

    expect(() => family.get("one")).toThrow("disposed");

    expect(cleanup).toHaveBeenCalledTimes(1);
    expect(family.size).toBe(0);
  });
});
