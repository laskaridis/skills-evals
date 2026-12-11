/**
 * Tests hashing, JSON, value checks and file tree helpers.
 *
 * @module
 */

import { test } from 'vitest';
import assert from 'node:assert/strict';
import * as fs from 'node:fs/promises';
import path from 'node:path';
import { temporary, put } from './helpers.ts';
import {
  sha,
  nonempty,
  object,
  exactKeys,
  readJSON,
  writeJSON,
  files,
  readablePath,
  optionalStat,
} from '../src/lib/utils.ts';

test('scalar helpers validate hashes, strings, objects and keys', () => {
  // Given
  const blanks = [null, [], 42, '', ' '];
  const nonObjects = [null, [], 42, 'x'];

  // When
  const blankResults = blanks.map((value) => nonempty(value));
  const nonObjectResults = nonObjects.map((value) => object(value));
  const digest = sha('abc');

  // Then
  assert.deepEqual(blankResults, [false, false, false, false, false]);
  assert.deepEqual(nonObjectResults, [false, false, false, false]);

  assert.equal(
    digest,
    'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
  );

  assert.equal(nonempty(' a '), true);
  assert.equal(object({}), true);

  assert.equal(exactKeys({ a: 1, b: 2 }, ['b', 'a']), true);
  assert.equal(exactKeys({}, ['a']), false);
});

test('JSON round trips and rejects malformed or missing files', async (t) => {
  // Given
  const root = await temporary(t);
  const file = path.join(root, 'data.json');

  await put(root, 'bad', '{');

  // When
  await writeJSON(file, { a: 1 });
  const written = await readJSON(file);

  // Then
  assert.deepEqual(written, { a: 1 });

  await assert.rejects(readJSON(path.join(root, 'bad')));
  await assert.rejects(readJSON(path.join(root, 'absent')));
});

test('file traversal sorts and only skips root Git directory', async (t) => {
  // Given
  const root = await temporary(t);

  await put(root, 'z');
  await put(root, 'a/first');
  await put(root, 'a/.git/kept');
  await put(root, '.git/omitted');

  // When
  const visible = await files(root);
  const all = await files(root, '', true);

  // Then
  assert.deepEqual(visible, ['a/.git/kept', 'a/first', 'z']);
  assert.deepEqual(all, ['.git/omitted', 'a/.git/kept', 'a/first', 'z']);
});

test('readablePath accepts only ordinary files with safe relative components', async (t) => {
  // Given
  const root = await temporary(t);

  await put(root, 'dir/file', 'content');
  await fs.symlink('dir', path.join(root, 'alias'));
  await fs.symlink('dir/file', path.join(root, 'link'));

  // When / Then
  assert.equal(await readablePath(root, 'dir/file'), true);

  for (const relative of [
    null,
    '',
    ' ',
    '/absolute',
    'a\\b',
    '../outside',
    'dir/../file',
    './dir/file',
    'dir//file',
    'dir/',
    'dir',
    'link',
    'alias/file',
  ]) {
    assert.equal(await readablePath(root, relative), false, String(relative));
  }

  await assert.rejects(readablePath(root, 'missing'), /ENOENT/);
});

test('optionalStat stats without following links and is null only when missing', async (t) => {
  // Given
  const root = await temporary(t);

  await put(root, 'file', 'content');
  await fs.symlink('file', path.join(root, 'link'));

  // When
  const link = await optionalStat(path.join(root, 'link'));
  const missing = await optionalStat(path.join(root, 'missing'));
  const act = () => optionalStat(path.join(root, 'file/inner'));

  // Then
  assert.equal(link?.isSymbolicLink(), true);
  assert.equal(missing, null);
  await assert.rejects(act, /ENOTDIR/);
});
