import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as core from '@ilokesto/store';
import * as utils from '@ilokesto/store/utils';

test('package exports: core and utils entry points -> expose disjoint public APIs', () => {
  assert.deepEqual(Object.keys(core).sort(), ['Store', 'batch']);
  assert.deepEqual(Object.keys(utils).sort(), [
    'createStoreFamily', 'derived', 'focus', 'memoizeSelector', 'trackedDerived', 'withLifecycle',
  ]);
});

test('package exports: internal paths -> reject direct imports', async () => {
  for (const path of [
    '@ilokesto/store/core',
    '@ilokesto/store/core/Store',
    '@ilokesto/store/utils/derived/derived',
    '@ilokesto/store/dist/core/scheduling/scheduler.js',
  ]) {
    await assert.rejects(import(path), { code: 'ERR_PACKAGE_PATH_NOT_EXPORTED' });
  }
});

test('package exports: store and writable focus -> expose only explicit state writers', () => {
  const store = new core.Store({ count: 0 });
  const count = utils.focus(store, state => state.count, (state, value) => ({ ...state, count: value }));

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

test('package exports: batched core writes -> utils derived publishes only the final value', () => {
  const source = new core.Store(0);
  const view = utils.derived(source, value => value * 2);
  const observed = [];
  view.subscribeSelector(value => value, value => observed.push(value));

  try {
    core.batch(() => {
      source.set(1);
      source.set(2);
    });

    assert.deepEqual(observed, [4]);
  } finally {
    view.dispose();
  }
});
