import { describe, expect, it } from "vitest";
import { Store } from "../../src/index";
import type { Middleware } from "../../src/index";

describe("addMiddleware", () => {
  it("addMiddleware: duplicate callbacks separated by another registration -> removes only the matching registration", () => {
    const store = new Store(0);
    const order: string[] = [];
    const repeated: Middleware<number> = (action, next) => {
      order.push("repeated");
      next(action);
    };
    const first = store.addMiddleware(repeated, { position: "append" });
    const middle = store.addMiddleware((action, next) => {
      order.push("middle");
      next(action);
    }, { position: "append" });
    const last = store.addMiddleware(repeated, { position: "append" });
    store.set(1);
    expect(order).toEqual(["repeated", "middle", "repeated"]);
    order.length = 0;

    last();
    last();
    store.set(2);

    expect(order).toEqual(["repeated", "middle"]);
    order.length = 0;
    first();
    store.set(3);
    expect(order).toEqual(["middle"]);
    middle();
    store.set(4);
    expect(store.getState()).toBe(4);
    expect(order).toEqual(["middle"]);
  });

  it("addMiddleware: removal during dispatch -> preserves the current chain but changes subsequent writes", () => {
    const store = new Store(0);
    const order: string[] = [];
    const removeTail = store.addMiddleware((action, next) => {
      order.push("tail");
      next(action);
    }, { position: "append" });
    const removeHead = store.addMiddleware((action, next) => {
      order.push("head");
      removeTail();
      next(action);
    }, { position: "prepend" });

    store.set(1);
    store.set(2);

    expect(order).toEqual(["head", "tail", "head"]);
    expect(store.getState()).toBe(2);
    removeHead();
  });

  it("addMiddleware: removal before a deferred continuation -> preserves its original pipeline", () => {
    const store = new Store(0);
    const pending: Array<() => void> = [];
    const removeDelay = store.addMiddleware((action, next) => {
      pending.push(() => next(action));
    }, { position: "append" });
    const removeDouble = store.addMiddleware((action, next) => {
      next(typeof action === "number" ? action * 2 : action);
    }, { position: "append" });
    store.set(3);

    removeDouble();
    removeDelay();
    store.set(5);
    pending[0]();

    expect(store.getState()).toBe(6);
    store.set(7);
    expect(store.getState()).toBe(7);
  });
});
