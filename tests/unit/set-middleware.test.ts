import { describe, expect, it, vi } from "vitest";
import { Store } from "../../src/index";
import type { SetStateAction } from "../../src/index";

describe("set middleware actions", () => {
  it("set: numeric replacement -> middleware transforms the original action", () => {
    const store = new Store(0);
    const actions: SetStateAction<number>[] = [];
    store.addMiddleware((action, next) => {
      actions.push(action);
      next(typeof action === "number" ? action * 2 : action);
    }, { position: "append" });

    store.set(3);

    expect(actions).toEqual([3]);
    expect(store.getState()).toBe(6);
  });

  it("set: object replacement -> middleware receives its identity and transforms it", () => {
    const store = new Store({ count: 0 });
    const replacement = { count: 3 };
    const actions: SetStateAction<{ count: number }>[] = [];
    store.addMiddleware((action, next) => {
      actions.push(action);
      next(typeof action === "object" ? { count: action.count * 2 } : action);
    }, { position: "append" });

    store.set(replacement);

    expect(actions).toEqual([replacement]);
    expect(actions[0]).toBe(replacement);
    expect(store.getState()).toEqual({ count: 6 });
    expect(replacement).toEqual({ count: 3 });
  });

  it("set: negative replacement -> discard middleware prevents commits and notifications", () => {
    const store = new Store(0);
    const listener = vi.fn();
    store.subscribe(listener);
    store.addMiddleware((action, next) => {
      if (typeof action === "number" && action < 0) return;
      next(action);
    }, { position: "append" });

    store.set(-1);

    expect(store.getState()).toBe(0);
    expect(store.getCommitSequence()).toBe(0);
    expect(listener).not.toHaveBeenCalled();
  });

  it("set: rejected object replacement -> discard middleware keeps the previous snapshot", () => {
    const initial = { allowed: true };
    const store = new Store(initial);
    const listener = vi.fn();
    store.subscribe(listener);
    store.addMiddleware((action, next) => {
      if (typeof action === "object" && !action.allowed) return;
      next(action);
    }, { position: "append" });

    store.set({ allowed: false });

    expect(store.getState()).toBe(initial);
    expect(store.getCommitSequence()).toBe(0);
    expect(listener).not.toHaveBeenCalled();
  });

  it("set: callable replacement -> middleware forwards a protected literal without invoking it", () => {
    const initial = vi.fn(() => 0);
    const replacement = vi.fn(() => 1);
    const store = new Store<() => number>(initial);
    const actions: SetStateAction<() => number>[] = [];
    store.addMiddleware((action, next) => {
      actions.push(action);
      next(action);
    }, { position: "append" });

    store.set(replacement);

    expect(actions).toHaveLength(1);
    expect(typeof actions[0]).toBe("function");
    expect(actions[0]).not.toBe(replacement);
    expect(store.getState()).toBe(replacement);
    expect(store.getInitialState()).toBe(initial);
    expect(initial).not.toHaveBeenCalled();
    expect(replacement).not.toHaveBeenCalled();
  });

  it("set: delayed callable replacement -> commits the literal only when middleware forwards it", () => {
    const initial = vi.fn(() => 0);
    const replacement = vi.fn(() => 1);
    const store = new Store<() => number>(initial);
    const pending: Array<() => void> = [];
    store.addMiddleware((action, next) => pending.push(() => next(action)), { position: "append" });
    store.set(replacement);
    expect(store.getState()).toBe(initial);

    pending[0]();

    expect(store.getState()).toBe(replacement);
    expect(initial).not.toHaveBeenCalled();
    expect(replacement).not.toHaveBeenCalled();
  });
  it("set: explicit bypass with callable replacement -> commits the raw literal and source without invoking middleware", () => {
    const initial = vi.fn(() => 0);
    const replacement = vi.fn(() => 1);
    const store = new Store<() => number>(initial);
    const middleware = vi.fn();
    const source = Symbol("restore");
    const observer = vi.fn();
    const remove = store.addMiddleware(middleware, { position: "append" });
    const stop = store.subscribeCommit(observer);

    store.set(replacement, { bypassMiddleware: true, source });

    expect(store.getState()).toBe(replacement);
    expect(observer).toHaveBeenCalledExactlyOnceWith({ state: replacement, previousState: initial, sequence: 1, source });
    expect(middleware).not.toHaveBeenCalled();
    expect(initial).not.toHaveBeenCalled();
    expect(replacement).not.toHaveBeenCalled();
    stop();
    remove();
  });

  it("set: explicit false or empty options -> retains the ordinary middleware path", () => {
    const store = new Store(0);
    const remove = store.addMiddleware((action, next) => next(typeof action === "number" ? action * 2 : action), { position: "append" });

    store.set(2, { bypassMiddleware: false });
    expect(store.getState()).toBe(4);
    store.set(3, {});

    expect(store.getState()).toBe(6);
    remove();
  });
});

describe("update middleware actions", () => {
  it("update: supplied updater -> middleware receives its identity and can transform its result", () => {
    const store = new Store(2);
    const updater = (previous: number) => previous + 1;
    const actions: SetStateAction<number>[] = [];
    store.addMiddleware((action, next) => {
      actions.push(action);
      next(typeof action === "function" ? previous => action(previous) * 2 : action);
    }, { position: "append" });

    store.update(updater);

    expect(actions).toEqual([updater]);
    expect(actions[0]).toBe(updater);
    expect(store.getState()).toBe(6);
  });

  it("update: deferred middleware -> updater evaluates against the latest committed state", () => {
    const store = new Store(0);
    const updater = vi.fn((previous: number) => previous + 3);
    const pending: Array<() => void> = [];
    store.addMiddleware((action, next) => pending.push(() => next(action)), { position: "append" });
    store.update(updater);
    expect(updater).not.toHaveBeenCalled();
    store.set(10, { bypassMiddleware: true });

    pending[0]();

    expect(updater).toHaveBeenCalledExactlyOnceWith(10);
    expect(store.getState()).toBe(13);
  });

  it("update: middleware discards the action -> updater is not evaluated or committed", () => {
    const store = new Store(0);
    const updater = vi.fn((previous: number) => previous + 1);
    const listener = vi.fn();
    store.subscribe(listener);
    store.addMiddleware(() => {}, { position: "append" });

    store.update(updater);

    expect(updater).not.toHaveBeenCalled();
    expect(store.getState()).toBe(0);
    expect(store.getCommitSequence()).toBe(0);
    expect(listener).not.toHaveBeenCalled();
  });

  it("update: callable state -> updater returns a function without invoking either state value", () => {
    const initial = vi.fn(() => 1);
    const replacement = vi.fn(() => 2);
    const store = new Store<() => number>(initial);
    const updater = vi.fn(() => replacement);

    store.update(updater);

    expect(updater).toHaveBeenCalledExactlyOnceWith(initial);
    expect(store.getState()).toBe(replacement);
    expect(initial).not.toHaveBeenCalled();
    expect(replacement).not.toHaveBeenCalled();
  });
});
