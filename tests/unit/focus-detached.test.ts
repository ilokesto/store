import { expect, it } from "vitest";
import { createStore } from "../../src/index";
import { focus } from "../../src/utils/index";

it("focus: detached writable methods -> write through the parent until detached disposal", () => {
  const parent = createStore({ count: 1 });
  const { set, setState, update, dispose } = focus(parent, state => state.count,
    (state, count) => ({ ...state, count }));

  set(2);
  setState(count => count + 3);
  update(count => count * 2);
  dispose();

  expect(parent.getState().count).toBe(10);
  expect(() => set(4)).toThrow("Focus is disposed");
});
