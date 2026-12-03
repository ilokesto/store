import { expectTypeOf } from "vitest";
import type { ReadableStore, SubscribableStore } from "../../src/index";
import { Store } from "../../src/index";
import {
    derived,
    withLifecycle,
} from "../../src/utils/index";
import { SelectorCache } from "../../src/utils/derived/SelectorCache";

type Callback = (value: number) => string;
const callback: Callback = value => `${value}`;
const store = new Store(callback);
const readable: ReadableStore<Callback> & SubscribableStore<Callback> = store;

expectTypeOf(store.getState()).toEqualTypeOf<Callback>();
expectTypeOf(store.getState()(1)).toEqualTypeOf<string>();
expectTypeOf(store.getInitialState()(1)).toEqualTypeOf<string>();
expectTypeOf(readable.getState()(1)).toEqualTypeOf<string>();
store.subscribe(fn => fn(1), (next, previous) => {
  expectTypeOf(next).toEqualTypeOf<string>();
  expectTypeOf(previous).toEqualTypeOf<string>();
}, {
  equalityFn(previous, next) {
    expectTypeOf(previous).toEqualTypeOf<string>();
    expectTypeOf(next).toEqualTypeOf<string>();
    return previous === next;
  },
});
store.subscribeCommit(commit => {
  expectTypeOf(commit.state(1)).toEqualTypeOf<string>();
  expectTypeOf(commit.previousState(1)).toEqualTypeOf<string>();
});

expectTypeOf(derived(store, fn => fn(1)).getState()).toEqualTypeOf<string>();
expectTypeOf(derived([store, new Store(1)], ([fn, value]) => fn(value)).getState())
  .toEqualTypeOf<string>();
const identity = derived(store, fn => fn);
expectTypeOf(identity.getState()(1)).toEqualTypeOf<string>();
expectTypeOf(identity.getInitialState()(1)).toEqualTypeOf<string>();
expectTypeOf(derived(store, fn => fn(1), { tracking: "shallow" }).getState()).toEqualTypeOf<string>();

const live = withLifecycle(store, () => undefined);
expectTypeOf(live.getState()(1)).toEqualTypeOf<string>();
const view = derived(readable, fn => fn);
expectTypeOf(view.getState()(1)).toEqualTypeOf<string>();
const writable = derived(new Store({ callback }), state => state.callback,
  (state, next) => ({ ...state, callback: next }));
expectTypeOf(writable.getState()(1)).toEqualTypeOf<string>();
expectTypeOf(writable.getInitialState()(1)).toEqualTypeOf<string>();

const memoized = new SelectorCache<Callback, string>(fn => fn(1), {
  equalityFn: (previous, next) => previous(1) === next(1),
});
expectTypeOf(memoized.evaluate(callback)).toEqualTypeOf<string>();

const nullable = new Store<Callback | null>(null);
expectTypeOf(nullable.getState()).toEqualTypeOf<Callback | null>();
expectTypeOf(derived(nullable, fn => fn?.(1)).getState())
  .toEqualTypeOf<string | undefined>();

const generic = new Store(<Value>(value: Value): Value => value);
expectTypeOf(generic.getState()(1 as const)).toEqualTypeOf<1>();
interface Overloaded {
  (value: string): string;
  (value: number): number;
}
declare const overloaded: Overloaded;
const overloadedStore = new Store(overloaded);
expectTypeOf(overloadedStore.getState()("value")).toEqualTypeOf<string>();
expectTypeOf(overloadedStore.getState()(1)).toEqualTypeOf<number>();

expectTypeOf(new Store({ count: 1 }).getState())
  .toEqualTypeOf<Readonly<{ count: number }>>();
expectTypeOf(new Store([1, 2]).getState()).toEqualTypeOf<readonly number[]>();
expectTypeOf(new Store([1, "value"] as [number, string]).getState())
  .toEqualTypeOf<readonly [number, string]>();
expectTypeOf(new Store<{ count: number } | null>(null).getState())
  .toEqualTypeOf<Readonly<{ count: number }> | null>();
