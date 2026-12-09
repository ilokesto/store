import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as core from '@ilokesto/store';
import * as utils from '@ilokesto/store/utils';

test('package exports: core and utils entry points -> expose disjoint public APIs', () => {
  assert.deepEqual(Object.keys(core).sort(), ['Store', 'batch']);
  assert.deepEqual(Object.keys(utils).sort(), [
    'StoreFamily', 'derived', 'withLifecycle',
  ]);
  const family = new utils.StoreFamily(key => new core.Store(key));
  try {
    const first = family.get('one');
    assert.equal(first.getState(), 'one');
    assert.equal(family.get('one'), first);
  } finally {
    family.dispose();
  }
});

test('package exports: internal paths -> reject direct imports', async () => {
  for (const path of [
    '@ilokesto/store/core',
    '@ilokesto/store/core/Store',
    '@ilokesto/store/utils/derived/derived',
    '@ilokesto/store/utils/derived/memoizeSelector',
    '@ilokesto/store/dist/utils/derived/memoizeSelector.js',
    '@ilokesto/store/utils/selector',
    '@ilokesto/store/dist/core/scheduling/scheduler.js',
    '@ilokesto/store/shared',
    '@ilokesto/store/shared/createDisposer',
    '@ilokesto/store/shared/Disposer',
    '@ilokesto/store/dist/shared/Disposer.js',
    '@ilokesto/store/shared/scheduler',
    '@ilokesto/store/dist/shared/index.js',
    '@ilokesto/store/dist/shared/Scheduler.js',
  ]) {
    await assert.rejects(import(path), { code: 'ERR_PACKAGE_PATH_NOT_EXPORTED' });
  }
});

test('Store.addMiddleware: missing or invalid position -> rejects without changing the chain', () => {
  const store = new core.Store(0);
  const middleware = (action, next) => next(action * 2);
  assert.equal('pushMiddleware' in store, false);
  assert.equal('unshiftMiddleware' in store, false);

  assert.throws(() => store.addMiddleware(middleware), TypeError);
  assert.throws(() => store.addMiddleware(middleware, {}), TypeError);
  assert.throws(() => store.addMiddleware(middleware, { position: 'middle' }), TypeError);
  store.set(3);

  assert.equal(store.getState(), 3);
});

test('Store.set: source without explicit bypass -> rejects without dispatch or commit', () => {
  const store = new core.Store(0);
  const calls = [];
  const remove = store.addMiddleware((action, next) => { calls.push(action); next(action); }, { position: 'append' });
  assert.equal('replaceState' in store, false);

  assert.throws(() => store.set(1, { source: 'restore' }), TypeError);
  assert.throws(() => store.set(1, { bypassMiddleware: false, source: 'restore' }), TypeError);

  assert.deepEqual(calls, []);
  assert.equal(store.getState(), 0);
  assert.equal(store.getCommitSequence(), 0);
  remove();
});

test('package exports: store and writable derived -> expose only explicit state writers', () => {
  const store = new core.Store({ count: 0 });
  const count = utils.derived(store, state => state.count, (state, value) => ({ ...state, count: value }));

  try {
    assert.equal('setState' in store, false);
    assert.equal('setState' in count, false);
    count.set(1);
    count.update(value => value + 1);
    assert.deepEqual(store.getState(), { count: 2 });
  } finally {
    count.dispose();
  }
});

test('derived: a read-only source or source tuple with a write function -> rejects writable construction', () => {
  const store = new core.Store(0);
  const readonly = utils.derived(store, value => value);
  const write = (_state, value) => value;

  try {
    assert.throws(() => utils.derived(readonly, value => value, write), TypeError);
    assert.throws(() => utils.derived([store], ([value]) => value, write), TypeError);
  } finally {
    readonly.dispose();
  }
});

test('derived: incompatible tracking options -> rejects unsupported combinations', () => {
  const store = new core.Store({ count: 0 });
  const read = state => state.count;
  const write = (state, value) => ({ ...state, count: value });
  const shallow = { tracking: 'shallow' };

  assert.throws(() => utils.derived([store], ([state]) => read(state), shallow), TypeError);
  assert.throws(() => utils.derived(store, read, write, shallow), TypeError);
  assert.throws(() => utils.derived(store, read, { ...shallow, cacheSize: 2 }), TypeError);
  assert.throws(() => utils.derived(store, read, { tracking: 'deep' }), TypeError);
});

test('derived: shallow option at the package entry point -> ignores unrelated snapshot changes', () => {
  const initial = { count: 1, other: 0 };
  const store = new core.Store(initial);
  const tracked = utils.derived(store, state => ({ count: state.count }), { tracking: 'shallow' });
  const identity = utils.derived(store, state => ({ state }), { tracking: 'identity' });
  const first = tracked.getState();

  store.set({ count: 1, other: 1 });

  try {
    assert.equal(tracked.getState(), first);
    assert.equal(identity.getState().state, store.getState());
  } finally {
    tracked.dispose();
    identity.dispose();
  }
});

test('package exports: batched core writes -> utils derived publishes only the final value', () => {
  const source = new core.Store(0);
  const view = utils.derived(source, value => value * 2);
  const observed = [];
  view.subscribe(value => value, value => observed.push(value));

  try {
    core.Store.batch(() => {
      source.set(1);
      core.batch(() => source.set(2));
      assert.deepEqual(observed, []);
    });

    assert.deepEqual(observed, [4]);
  } finally {
    view.dispose();
  }
});

test('subscribe: Store and composed views -> exposes one subscription method and retains commit observers', () => {
  const source = new core.Store({ count: 0 });
  const derived = utils.derived(source, state => state.count);
  const live = utils.withLifecycle(derived, () => undefined);
  const observed = [];
  const commits = [];
  const stopCommit = source.subscribeCommit(commit => commits.push(commit.sequence));
  const stop = live.subscribe(value => value % 2, (next, previous) => observed.push([next, previous]), {
    equalityFn: Object.is,
  });

  try {
    for (const view of [source, derived, live]) {
      assert.equal('subscribeSelector' in view, false);
    }
    core.batch(() => {
      source.set({ count: 2 });
      source.set({ count: 3 });
    });
    assert.deepEqual(observed, [[1, 0]]);
    assert.deepEqual(commits, [1, 2]);
  } finally {
    stop();
    stopCommit();
    live.dispose();
    derived.dispose();
  }
});
