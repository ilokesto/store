import assert from 'node:assert/strict';
import { setImmediate } from 'node:timers/promises';
import { Store } from '@ilokesto/store';
import { derived, withLifecycle } from '@ilokesto/store/utils';
import { SubscriptionRegistry } from '../../dist/core/SubscriptionRegistry.js';

assert.equal(typeof global.gc, 'function');

function middleware() {
  const store = new Store(0);
  const payload = { marker: 'middleware' };
  const stop = store.addMiddleware((action, next) => {
    if (payload.marker) next(action);
  }, { position: 'append' });
  store.set(1);
  return { stop, refs: [new WeakRef(store), new WeakRef(payload)] };
}

function subscription(kind) {
  const store = new Store(0);
  const payload = { marker: kind };
  const sibling = { marker: 'sibling' };
  store.subscribe(() => sibling.marker);
  let baseline;
  const stop = kind === 'ordinary'
    ? store.subscribe(() => payload.marker)
    : kind === 'commit'
      ? store.subscribeCommit(() => payload.marker)
      : store.subscribe(value => {
        const selected = { value, payload };
        baseline = new WeakRef(selected);
        return selected;
      }, () => undefined);
  return {
    stop,
    refs: [new WeakRef(payload), new WeakRef(sibling), ...(baseline ? [baseline] : [])],
  };
}

function composed(kind, ownerDisposes) {
  const source = new Store(0);
  const payload = { marker: kind };
  const view = kind === 'derived'
    ? derived(source, value => ({ value, payload }))
    : withLifecycle(source, () => { void payload.marker; });
  const stop = view.subscribe(() => undefined);
  return {
    stop,
    release: ownerDisposes ? () => view.dispose() : stop,
    refs: [new WeakRef(payload)],
  };
}

function failedStartup() {
  const source = new Store(0);
  const payload = { marker: 'startup' };
  const error = new Error('startup');
  let stop;
  const view = withLifecycle(source, () => {
    stop = view.subscribe(() => payload.marker);
    throw error;
  });
  assert.throws(() => view.subscribe(() => undefined), error);
  assert.equal(typeof stop, 'function');
  return { stop, release: stop, refs: [new WeakRef(payload)] };
}

function throwingCleanup() {
  const source = new Store(0);
  const payload = { marker: 'cleanup' };
  const error = new Error('cleanup');
  const view = withLifecycle(source, () => () => {
    void payload.marker;
    throw error;
  });
  const stop = view.subscribe(() => undefined);
  return {
    stop,
    release: () => assert.throws(stop, error),
    refs: [new WeakRef(payload)],
  };
}

function capturedRegistration() {
  const registry = new SubscriptionRegistry(() => 0);
  const payload = { marker: 'captured callback' };
  const stop = registry.subscribe(() => payload.marker);
  return { stop, refs: [new WeakRef(payload)], captured: registry.capture() };
}

async function collect() {
  // A WeakRef target is kept alive until the end of the current JS job.
  // Each full GC runs in a fresh job before any dereference checks.
  for (let i = 0; i < 8; i++) {
    await setImmediate();
    global.gc();
  }
}

const scenarios = [
  ['middleware', middleware()],
  ...['ordinary', 'selector', 'commit'].map(kind => [kind, subscription(kind)]),
  ['lifecycle unsubscribe', composed('lifecycle', false)],
  ['lifecycle dispose', composed('lifecycle', true)],
  ['derived unsubscribe', composed('derived', false)],
  ['derived dispose', composed('derived', true)],
  ['failed startup', failedStartup()],
  ['throwing cleanup', throwingCleanup()],
  ['captured registration', capturedRegistration()],
];

await collect();
for (const [name, scenario] of scenarios) {
  // The sibling registration may be reachable exclusively through the
  // ordinary/selector disposer, but not through a commit observer's set.
  if (name === 'failed startup') continue;
  const activeRefs = name === 'commit' ? scenario.refs.slice(0, 1) : scenario.refs;
  assert.ok(activeRefs.every(ref => ref.deref() !== undefined), `${name}: active ownership`);
}
for (const [, scenario] of scenarios) {
  (scenario.release ?? scenario.stop)();
  scenario.release = undefined;
}
await collect();
for (const [name, scenario] of scenarios) {
  assert.ok(scenario.refs.every(ref => ref.deref() === undefined), `${name}: retained after cleanup`);
  assert.doesNotThrow(scenario.stop, `${name}: repeated cleanup`);
}
const captured = scenarios.at(-1)[1].captured;
assert.equal(captured.stateSubscriptions[0].active, false);
