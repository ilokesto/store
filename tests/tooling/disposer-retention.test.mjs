import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';

test('disposers: retained inactive handles -> release captured callbacks and owner references', () => {
  const probe = fileURLToPath(new URL('./disposer-retention-probe.mjs', import.meta.url));
  const result = spawnSync(process.execPath, ['--expose-gc', probe], {
    encoding: 'utf8',
    timeout: 30_000,
  });
  assert.ifError(result.error);
  assert.equal(result.status, 0, result.stderr || result.stdout);
});
