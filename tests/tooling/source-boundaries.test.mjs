import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import ts from 'typescript';

const root = path.resolve(import.meta.dirname, '../../src');

test('source directories: all modules -> define a public index', async () => {
  const entries = await readdir(root, { recursive: true, withFileTypes: true });
  const directories = [root, ...entries.filter(entry => entry.isDirectory())
    .map(entry => path.join(entry.parentPath, entry.name))];
  const files = new Set(entries.filter(entry => entry.isFile())
    .map(entry => path.join(entry.parentPath, entry.name)));

  for (const directory of directories) {
    assert.ok(files.has(path.join(directory, 'index.ts')),
      `${path.relative(root, directory) || '.'} is missing index.ts`);
  }
});

test('source imports: cross-directory dependencies -> use public indexes without reversing shared/core dependencies', async () => {
  const files = (await readdir(root, { recursive: true }))
    .filter(file => file.endsWith('.ts'));

  for (const file of files) {
    const directory = path.dirname(path.join(root, file));
    const source = await readFile(path.join(root, file), 'utf8');
    for (const { fileName: specifier } of ts.preProcessFile(source, true, true).importedFiles) {
      if (!specifier.startsWith('.')) {
        continue;
      }
      const target = path.resolve(directory, specifier);
      const targetDirectory = path.dirname(target);
      const isIndex = path.basename(target) === 'index.js';
      if (targetDirectory !== directory) {
        assert.ok(isIndex, `${file} bypasses the public API: ${specifier}`);
      } else {
        assert.ok(!isIndex, `${file} imports its own barrel: ${specifier}`);
      }
      const fromLayer = file.split(path.sep)[0];
      const toLayer = path.relative(root, target).split(path.sep)[0];
      assert.ok(fromLayer !== 'core' || toLayer !== 'utils',
        `${file} introduces a core-to-utils dependency: ${specifier}`);
      assert.ok(fromLayer !== 'shared' || toLayer === 'shared',
        `${file} introduces a shared-to-upper-layer dependency: ${specifier}`);
    }
  }
});
