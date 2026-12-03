import { expectTypeOf } from "vitest";
import { Store } from "../../src/index";
import type { Listener, ReadableStore, SubscribableStore, Unsubscribe, WritableStore } from "../../src/index";
import { createStoreFamily, derived } from "../../src/utils/index";
import type { DisposableStore, StoreFamily } from "../../src/utils/index";

const parent = new Store({ user: { name: "Ada" }, count: 1 });
const name = derived(parent, state => {
  expectTypeOf(state).toEqualTypeOf<Readonly<{ user: { name: string }; count: number }>>();
  return state.user.name;
}, (state, name) => {
  expectTypeOf(state).toEqualTypeOf<{ user: { name: string }; count: number }>();
  expectTypeOf(name).toEqualTypeOf<string>();
  return { ...state, user: { ...state.user, name } };
}, {
  cacheSize: 2,
  equalityFn(previous, next) {
    expectTypeOf(previous).toEqualTypeOf<string>();
    expectTypeOf(next).toEqualTypeOf<string>();
    return previous === next;
  },
});
expectTypeOf(name).toEqualTypeOf<ReadableStore<string> & SubscribableStore<string> & WritableStore<string> & DisposableStore>();
name.set("Grace");
name.update(previous => previous.toUpperCase());
name.update(previous => previous + "!");
const writable: ReadableStore<string> & SubscribableStore<string> & WritableStore<string> = name;
const nested = derived(writable, value => value.length, (_value, length) => "x".repeat(length));
expectTypeOf(nested).toEqualTypeOf<ReadableStore<number> & SubscribableStore<number> & WritableStore<number> & DisposableStore>();
nested.set(3);

const updateOnly: ReadableStore<string> & { subscribe(listener: Listener): Unsubscribe } & Pick<WritableStore<string>, "update"> = {
  getState: () => name.getState(),
  getInitialState: () => name.getInitialState(),
  subscribe: listener => name.subscribe(listener),
  update: updater => name.update(updater),
};
expectTypeOf(derived(updateOnly, value => value.length, (_value, length) => "x".repeat(length)))
  .toEqualTypeOf<ReadableStore<number> & SubscribableStore<number> & WritableStore<number> & DisposableStore>();

const readable: ReadableStore<{ user: { name: string }; count: number }> & SubscribableStore<{ user: { name: string }; count: number }> = parent;
const count = derived(readable, state => state.count);
expectTypeOf(count).toEqualTypeOf<ReadableStore<number> & SubscribableStore<number> & DisposableStore>();
expectTypeOf<"set" extends keyof typeof count ? true : false>().toEqualTypeOf<false>();
expectTypeOf<"update" extends keyof typeof count ? true : false>().toEqualTypeOf<false>();
expectTypeOf<"setState" extends keyof typeof count ? true : false>().toEqualTypeOf<false>();

type WriteFromReadonly = (
  source: ReadableStore<number> & SubscribableStore<number>,
  compute: (state: number) => number,
  write: (state: number, value: number) => number
) => ReadableStore<number> & SubscribableStore<number> & WritableStore<number> & DisposableStore;
type WriteFromTuple = (
  sources: readonly [Store<number>, Store<number>],
  compute: (states: readonly [number, number]) => number,
  write: (states: readonly [number, number], value: number) => readonly [number, number]
) => ReadableStore<number> & SubscribableStore<number> & WritableStore<number> & DisposableStore;
expectTypeOf<typeof derived extends WriteFromReadonly ? true : false>().toEqualTypeOf<false>();
expectTypeOf<typeof derived extends WriteFromTuple ? true : false>().toEqualTypeOf<false>();

const optional = new Store<{ name?: string }>({});
const optionalName = derived(optional, state => state.name,
  (state, name) => ({ ...state, name }));
expectTypeOf(optionalName).toEqualTypeOf<ReadableStore<string | undefined> & SubscribableStore<string | undefined> & WritableStore<string | undefined> & DisposableStore>();
optionalName.set(undefined);

const callable = derived(new Store({ callback: (): number => 1 }), state => state.callback,
  (state, callback) => ({ ...state, callback }));
expectTypeOf(callable).toEqualTypeOf<ReadableStore<() => number> & SubscribableStore<() => number> & WritableStore<() => number> & DisposableStore>();
callable.set(() => 2);
callable.update(previous => () => previous() + 1);

const nullable = new Store<{ id: number } | null>(null);
const id = derived(nullable, state => state?.id,
  (_state, id) => id === undefined ? null : { id });
expectTypeOf(id).toEqualTypeOf<ReadableStore<number | undefined> & SubscribableStore<number | undefined> & WritableStore<number | undefined> & DisposableStore>();

const family = createStoreFamily((key: { id: number }) => new Store({ id: key.id }), {
  onCreate(instance, key) {
    expectTypeOf(instance).toEqualTypeOf<Store<{ id: number }>>();
    expectTypeOf(key).toEqualTypeOf<{ id: number }>();
  },
  onRemove(instance, key) {
    expectTypeOf(instance.getState()).toEqualTypeOf<Readonly<{ id: number }>>();
    expectTypeOf(key.id).toEqualTypeOf<number>();
  },
});
expectTypeOf(family).toEqualTypeOf<
  StoreFamily<{ id: number }, Store<{ id: number }>>
>();
expectTypeOf(family.get({ id: 1 }).getState()).toEqualTypeOf<Readonly<{ id: number }>>();
expectTypeOf(family.remove({ id: 1 })).toEqualTypeOf<boolean>();
expectTypeOf(family.has({ id: 1 })).toEqualTypeOf<boolean>();
expectTypeOf(family.size).toEqualTypeOf<number>();

const readOnlyFamily = createStoreFamily((key: string): ReadableStore<string> => ({
  getState: () => key,
  getInitialState: () => key,
}));
expectTypeOf(readOnlyFamily.get("one")).toEqualTypeOf<ReadableStore<string>>();
expectTypeOf(readOnlyFamily).toExtend<DisposableStore>();

const views = createStoreFamily((key: string) => derived(parent, state => state.user.name + key));
expectTypeOf(views.get("one")).toEqualTypeOf<ReadableStore<string> & SubscribableStore<string> & DisposableStore>();
