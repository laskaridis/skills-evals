/**
 * Tests detection of files changed in a workspace through Git trees.
 *
 * @module
 */

import { test } from 'vitest';
import assert from 'node:assert/strict';
import * as fs from 'node:fs/promises';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { temporary, put } from './helpers.ts';
import { gitChangedFiles, gitInit, gitTree } from '../src/lib/git.ts';

test('Git change detection lists added, modified and deleted files', async (t) => {
  // Given
  const root = await temporary(t);
  const workspace = path.join(root, 'workspace');
  const baseline = path.join(root, 'baseline');

  await put(workspace, 'kept.md', 'same');
  await put(workspace, 'edited.md', 'one');
  await put(workspace, 'nested/deleted.md', 'gone');
  await put(workspace, '.gitignore', 'ignored.md');
  gitInit(workspace);
  const tree = gitTree(workspace, baseline);

  await put(workspace, 'edited.md', 'two');
  await fs.rm(path.join(workspace, 'nested/deleted.md'));
  await put(workspace, 'ignored.md', 'new');

  // When
  const changed = gitChangedFiles(workspace, baseline, tree);

  // Then
  assert.deepEqual(changed, ['edited.md', 'ignored.md', 'nested/deleted.md']);
});

test('Git change detection finds no changes in an untouched tree', async (t) => {
  // Given
  const root = await temporary(t);
  const workspace = path.join(root, 'workspace');
  const baseline = path.join(root, 'baseline');

  await put(workspace, 'file.md', 'same');
  const tree = gitTree(workspace, baseline);

  // When
  const changed = gitChangedFiles(workspace, baseline, tree);

  // Then
  assert.deepEqual(changed, []);
});

test('Git change detection lists files in a new empty nested repository', async (t) => {
  // Given
  const root = await temporary(t);
  const workspace = path.join(root, 'workspace');
  const baseline = path.join(root, 'baseline');

  await put(workspace, 'file.md', 'same');
  gitInit(workspace);
  const tree = gitTree(workspace, baseline);

  await put(workspace, 'sub/new.md', 'new');
  gitInit(path.join(workspace, 'sub'));

  // When
  const changed = gitChangedFiles(workspace, baseline, tree);

  // Then
  assert.deepEqual(changed, ['sub/new.md']);
});

test('Git change detection lists edits inside a nested repository', async (t) => {
  // Given
  const root = await temporary(t);
  const workspace = path.join(root, 'workspace');
  const baseline = path.join(root, 'baseline');
  const sub = path.join(workspace, 'sub');

  await put(sub, 'kept.md', 'same');
  await put(sub, 'edited.md', 'one');
  gitInit(sub);
  _commit(sub);
  const tree = gitTree(workspace, baseline);

  await put(sub, 'edited.md', 'two');
  _commit(sub);

  // When
  const changed = gitChangedFiles(workspace, baseline, tree);

  // Then
  assert.deepEqual(changed, ['sub/edited.md']);
});

test('Git change detection reports an unknown tree', async (t) => {
  // Given
  const root = await temporary(t);
  const workspace = path.join(root, 'workspace');
  const baseline = path.join(root, 'baseline');

  await put(workspace, 'file.md', 'same');
  gitTree(workspace, baseline);

  // When
  const act = () => gitChangedFiles(workspace, baseline, 'missing');

  // Then
  assert.throws(act, /git diff-tree:/);
});

function _commit(cwd: string) {
  const identity = ['-c', 'user.name=test', '-c', 'user.email=t@t.invalid'];

  spawnSync('git', ['add', '--all'], { cwd });
  spawnSync('git', [...identity, 'commit', '--quiet', '-m', 'change'], {
    cwd,
  });
}
