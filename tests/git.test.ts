/**
 * Tests Git repository initialization and checkout state.
 *
 * @module
 */

import { test } from 'vitest';
import assert from 'node:assert/strict';
import * as fs from 'node:fs/promises';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { temporary, put } from './helpers.ts';
import { gitInit, gitState } from '../src/lib/git.ts';

test('Git initialization creates an isolated repository', async (t) => {
  // Given
  const root = await temporary(t);

  // When
  gitInit(root);

  // Then
  await fs.access(path.join(root, '.git'));
});

test('Git initialization reports unavailable executable', async (t) => {
  // Given
  const root = await temporary(t);
  const old = process.env.PATH;

  t.onTestFinished(() => {
    process.env.PATH = old;
  });
  process.env.PATH = root;

  // When
  const act = () => gitInit(root);

  // Then
  assert.throws(act, /git init:/);
});

test('Git initialization reports executable failures', async (t) => {
  // Given
  const root = await temporary(t);
  const old = process.env.PATH;

  await put(root, 'git', '#!/bin/sh\necho failure >&2\nexit 2\n');
  await fs.chmod(path.join(root, 'git'), 0o755);

  t.onTestFinished(() => {
    process.env.PATH = old;
  });
  process.env.PATH = root;

  // When
  const act = () => gitInit(root);

  // Then
  assert.throws(act, /failure/);
});

test('Git state is unknown outside a repository', async (t) => {
  // Given
  const root = await temporary(t);

  // When
  const state = gitState(root);

  // Then
  assert.deepEqual(state, { commit: null, dirty: null });
});

test('Git state records the commit and whether the tree is dirty', async (t) => {
  // Given
  const root = await temporary(t);
  const git = (...args: string[]) =>
    spawnSync('git', args, { cwd: root, encoding: 'utf8' });

  gitInit(root);
  await put(root, 'file.txt', 'one');
  git('add', '.');
  git(
    '-c',
    'user.name=test',
    '-c',
    'user.email=test@example.invalid',
    'commit',
    '--quiet',
    '-m',
    'init',
  );
  const head = git('rev-parse', 'HEAD').stdout.trim();

  // When
  const clean = gitState(root);

  await put(root, 'file.txt', 'two');
  const dirty = gitState(root);

  // Then
  assert.deepEqual(clean, { commit: head, dirty: false });
  assert.deepEqual(dirty, { commit: head, dirty: true });
});
