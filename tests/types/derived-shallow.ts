import { expectTypeOf } from "vitest";
import type { ReadableStore, SubscribableStore, WritableStore } from "../../src/index";
import { Store } from "../../src/index";
import type {
    DerivedOptions,
    DisposableStore,
} from "../../src/utils/index";
import { derived } from "../../src/utils/index";
import { SelectorCache } from "../../src/utils/derived/SelectorCache";

const source = new Store({ count: 1, label: "item" });
const tracked = derived(source, state => {
  expectTypeOf(state).toEqualTypeOf<Readonly<{ count: number; label: string }>>();
  return state.count * 2;
}, { tracking: "shallow" });
expectTypeOf(tracked).toEqualTypeOf<ReadableStore<number> & SubscribableStore<number> & DisposableStore>();
const structural: ReadableStore<number> & SubscribableStore<number> = tracked;
expectTypeOf(structural.getState()).toEqualTypeOf<number>();
expectTypeOf(derived(structural, count => `${count}`).getState()).toEqualTypeOf<string>();
const cache = new SelectorCache((state: { count: number; label: string }) => state.count * 2);
const identityMemoized = derived(source, state => cache.evaluate(state));
expectTypeOf(identityMemoized.getState()).toEqualTypeOf<number>();
tracked.subscribe(
  value => `${value}`,
  (next, previous) => {
    expectTypeOf(next).toEqualTypeOf<string>();
    expectTypeOf(previous).toEqualTypeOf<string>();
  }
);

const compared = derived(source, state => ({ count: state.count }), {
  tracking: "shallow",
  equalityFn(previous, next) {
    expectTypeOf(previous).toEqualTypeOf<{ count: number }>();
    expectTypeOf(next).toEqualTypeOf<{ count: number }>();
    return previous.count === next.count;
  },
} satisfies DerivedOptions<{ count: number }>);
expectTypeOf(compared.getState()).toEqualTypeOf<Readonly<{ count: number }>>();

const optional = new Store<{ name?: string } | null>(null);
expectTypeOf(derived(optional, state => state?.name, { tracking: "shallow" }).getState())
  .toEqualTypeOf<string | undefined>();
const list = new Store<readonly number[]>([1, 2]);
expectTypeOf(derived(list, state => {
  expectTypeOf(state).toEqualTypeOf<readonly number[]>();
  return state.map(value => value * 2);
}, { tracking: "shallow" }).getState()).toEqualTypeOf<readonly number[]>();

const date = new Store(new Date(0));
expectTypeOf(derived(date, state => state.getTime(), { tracking: "shallow" }).getState())
  .toEqualTypeOf<number>();
expectTypeOf(derived(source, state => state, { tracking: "shallow" }).getState())
  .toEqualTypeOf<Readonly<{ count: number; label: string }>>();
expectTypeOf<"setState" extends keyof typeof tracked ? true : false>().toEqualTypeOf<false>();

type ShallowWithCache = { tracking: "shallow"; cacheSize: number };
expectTypeOf<ShallowWithCache extends DerivedOptions<number> ? true : false>().toEqualTypeOf<false>();
type ShallowTuple = (
  sources: readonly [Store<number>],
  read: (states: readonly [number]) => number,
  options: { tracking: "shallow" }
) => ReadableStore<number> & SubscribableStore<number> & DisposableStore;
expectTypeOf<typeof derived extends ShallowTuple ? true : false>().toEqualTypeOf<false>();
type ShallowWrite = (
  source: Store<number>,
  read: (state: number) => number,
  write: (state: number, value: number) => number,
  options: { tracking: "shallow" }
) => ReadableStore<number> & SubscribableStore<number> & WritableStore<number> & DisposableStore;
expectTypeOf<typeof derived extends ShallowWrite ? true : false>().toEqualTypeOf<false>();
