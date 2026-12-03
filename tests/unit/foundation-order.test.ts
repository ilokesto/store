import { expect, it } from "vitest";
import { Store } from "../../src/index";
import { derived } from "../../src/utils/index";

it("derived: callback writes an independent store -> ordinary middleware delivery stays synchronous", () => {
  const input = new Store(0);
  const view = derived(input, value => value);
  const other = new Store(0);
  const order: string[] = [];
  other.addMiddleware((action, next) => {
    order.push("before");
    next(action);
    order.push("after");
  }, { position: "append" });
  const stopOther = other.subscribe(() => order.push("notify"));
  const stopView = view.subscribe(() => other.set(1));
  try {
    input.set(1);

    expect(order).toEqual(["before", "notify", "after"]);
  } finally {
    stopView();
    stopOther();
    view.dispose();
  }
});
