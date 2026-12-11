/**
 * Tests snapshotting, copying and archiving of workspace trees.
 *
 * @module
 */

import { test } from 'vitest';
import assert from 'node:assert/strict';
import * as fs from 'node:fs/promises';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { temporary, put } from './helpers.ts';
import { readJSON, sha, snapshot } from '../src/lib/utils.ts';
import { archiveWorkspace, copyTree } from '../src/lib/workspace.ts';

test('snapshots and archives hash regular files and record links and special files without copying them', async (t) => {
  // Given
  const root = await temporary(t);
  const source = path.join(root, 'source');

  await put(source, 'nested/file', 'abc');
  await fs.symlink('/outside', path.join(source, 'link'));

  const mkfifo = spawnSync('mkfifo', [path.join(source, 'fifo')]);

  // When
  const hashes = await snapshot(source);

  await archiveWorkspace(source, root, 'archive');

  const manifest = await readJSON(path.join(root, 'archive.manifest.json'));

  // Then
  assert.equal(mkfifo.status, 0);

  assert.deepEqual(hashes, {
    fifo: 'NON_REGULAR_FILE',
    link: 'NON_REGULAR_FILE',
    'nested/file': sha('abc'),
  });

  assert.deepEqual(manifest.fifo, { type: 'other', target: null });
  assert.deepEqual(manifest.link, { type: 'symlink', target: '/outside' });
  assert.equal(manifest['nested/file'].sha256, sha('abc'));

  await assert.rejects(fs.access(path.join(root, 'archive/link')));
  await assert.rejects(fs.access(path.join(root, 'archive/fifo')));
});

test('copy preserves nested empty directories and omits .git', async (t) => {
  // Given
  const root = await temporary(t);
  const source = path.join(root, 'source');

  await put(source, 'a/file', 'content');
  await put(source, '.git/config');
  await fs.mkdir(path.join(source, 'empty'));

  // When
  await copyTree(source, path.join(root, 'copy'));

  const content = await fs.readFile(path.join(root, 'copy/a/file'), 'utf8');

  // Then
  assert.equal(content, 'content');

  await fs.access(path.join(root, 'copy/empty'));
  await assert.rejects(fs.access(path.join(root, 'copy/.git')));
});

test('copy rejects nonregular inputs', async (t) => {
  // Given
  const root = await temporary(t);
  const source = path.join(root, 'source');

  await put(source, 'a/file', 'content');
  await fs.symlink('/outside', path.join(source, 'link'));

  // When
  const fromFile = copyTree(
    path.join(source, 'a/file'),
    path.join(root, 'bad'),
  );
  const fromLink = copyTree(source, path.join(root, 'bad'));

  // Then
  await assert.rejects(fromFile, /ordinary directory/);
  await assert.rejects(fromLink, /Non-regular/);
});
