import { expectTypeOf } from "vitest";
import type { Listener, Selector, SelectorListener, SubscribeOptions, Unsubscribe } from "../../src/index";
import { Store } from "../../src/index";

type State = { readonly count: number };

class ExistingStore extends Store<State> {
  override subscribe(listener: Listener): Unsubscribe;
  override subscribe<Selection>(selector: Selector<State, Selection>, listener: SelectorListener<Selection>, options?: SubscribeOptions<Selection>): Unsubscribe;
  override subscribe<Selection>(...args: [Listener] | [Selector<State, Selection>, SelectorListener<Selection>, SubscribeOptions<Selection>?]): Unsubscribe {
    return args.length === 1 ? super.subscribe(args[0]) : super.subscribe(...args);
  }
}

const store = new ExistingStore({ count: 0 });
store.subscribe(() => undefined);
store.subscribe(state => state.count, (next, previous) => {
  expectTypeOf(next).toEqualTypeOf<number>();
  expectTypeOf(previous).toEqualTypeOf<number>();
});
