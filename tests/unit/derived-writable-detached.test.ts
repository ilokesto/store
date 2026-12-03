import { expect, it } from "vitest";
import { Store } from "../../src/index";
import { derived } from "../../src/utils/index";

it("derived: detached writable methods -> write through the parent until detached disposal", () => {
  const parent = new Store({ count: 1 });
  const { set, update, dispose } = derived(parent, state => state.count,
    (state, count) => ({ ...state, count }));

  set(2);
  update(count => count + 3);
  update(count => count * 2);
  dispose();

  expect(parent.getState().count).toBe(10);
  expect(() => set(4)).toThrow("Writable derived store is disposed");
});
