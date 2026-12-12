/**
 * Tests that a case's checks receive the files the agent changed, as detected
 * with Git outside the workspace.
 *
 * @module
 */

import { test } from 'vitest';
import assert from 'node:assert/strict';
import { execSync } from 'node:child_process';
import { fixture, put } from '../helpers.ts';
import { fakeTransport } from '../fake-transport.ts';
import { runCase } from '../../src/lib/run/case.ts';

test('checks receive the files the agent changed, even when it commits them', async (t) => {
  // Given
  const { root, options, item } = await fixture(t);
  let changedFiles: string[] = [];
  const transport = fakeTransport({
    onCall: async ({ workspace, mode }) => {
      if (!mode.judge) {
        await put(workspace, 'added.md', 'New');
        execSync(
          'git add -A && git -c user.name=a -c user.email=a@a commit -qm agent',
          { cwd: workspace },
        );
      }
    },
  });

  // When
  await runCase(
    {
      ...options,
      transport,
      checkCase: (context) => {
        changedFiles = context.changedFiles;
        return { status: 'pass', failures: [] };
      },
    },
    root,
    root,
    item,
  );

  // Then
  assert.deepEqual(changedFiles, ['added.md', 'document.md']);
});

test('checks error without running the validator when change detection fails', async (t) => {
  // Given
  const { root, options, item } = await fixture(t);
  const old = process.env.PATH;
  let called = false;
  const transport = fakeTransport({
    onCall: () => {
      process.env.PATH = root;
    },
  });

  t.onTestFinished(() => {
    process.env.PATH = old;
  });

  // When
  const result = await runCase(
    {
      ...options,
      transport,
      checkCase: () => {
        called = true;
        return { status: 'pass', failures: [] };
      },
    },
    root,
    root,
    item,
  );

  // Then
  assert.equal(called, false);
  assert.equal(result.checks.status, 'error');
  assert.match(result.harness_error!, /git init:/);
});
