import type { TransportCall } from '../fake-transport.ts';
import { test } from 'vitest';
import assert from 'node:assert/strict';
import * as fs from 'node:fs/promises';
import path from 'node:path';
import { fixture } from '../helpers.ts';
import { fakeTransport } from '../fake-transport.ts';
import { runCase } from '../../src/lib/run/case.ts';
import { files } from '../../src/lib/utils.ts';

test('workspace evidence excludes installed skill and represents unsafe artifacts', async (t) => {
  // Given
  const { root, options, item } = await fixture(t);
  const calls: TransportCall[] = [];
  const transport = fakeTransport(
    {
      onCall: async ({ stage, workspace }) => {
        if (stage === 'agent') {
          await fs.symlink('/outside', path.join(workspace, 'link'));
        }
      },
    },
    calls,
  );

  // When
  await runCase({ ...options, transport }, root, root, item);
  const evidence = calls.find((c) => c.stage === 'final')!.bundle;

  // Then
  assert.deepEqual(Object.keys(evidence.input_files), ['document.md']);
  assert.deepEqual(Object.keys(evidence.workspace_files).sort(), [
    'document.md',
    'link',
  ]);

  assert.equal(
    evidence.workspace_files.link,
    '[non-regular or unsafe artifact]',
  );
});

test('case folder does not contain initial snapshot or initial workspace', async (t) => {
  // Given
  const { root, options, item } = await fixture(t);
  const directory = path.join(root, item.id);

  // When
  await runCase({ ...options, transport: fakeTransport() }, root, root, item);

  // Then
  await assert.rejects(
    fs.access(path.join(directory, 'initial-snapshot.json')),
  );
  await assert.rejects(fs.access(path.join(directory, 'initial-workspace')));
  await assert.rejects(
    fs.access(path.join(directory, 'initial-workspace.manifest.json')),
  );
  await assert.doesNotReject(fs.access(path.join(directory, 'workspace')));
});

test('agent never sees expected checklist or grader files', async (t) => {
  // Given
  const { root, options, item } = await fixture(t);
  const hidden = ['expected.md', 'rubric.md', 'schema.json'];

  // When
  const result = runCase(
    {
      ...options,
      transport: fakeTransport({
        onCall: async ({ workspace, mode }) => {
          if (!mode.judge) {
            for (const f of hidden) {
              await assert.rejects(fs.access(path.join(workspace, f)));
            }
          }
        },
      }),
    },
    root,
    root,
    item,
  );

  // Then
  await assert.doesNotReject(result);
});

for (const agent of ['codex', 'claude'] as const) {
  test(`no-skill run leaves the skill out of the ${agent} workspace`, async (t) => {
    // Given
    const { root, options, item } = await fixture(t);
    let workspaceFiles: string[] = [];
    const transport = fakeTransport({
      onCall: async ({ workspace, mode }) => {
        if (!mode.judge) {
          workspaceFiles = await files(workspace);
        }
      },
    });

    // When
    const result = await runCase(
      {
        ...options,
        agent,
        noSkill: true,
        transport,
        checkCase: () => ({ status: 'pass', failures: [] }),
      },
      root,
      root,
      item,
    );
    const archived = await files(path.join(root, item.id, 'workspace'));

    // Then
    assert.deepEqual(workspaceFiles, ['document.md']);
    assert.deepEqual(archived, ['document.md']);

    assert.equal(result.execution.status, 'ok');
    assert.equal(result.checks.status, 'pass');
    assert.equal(result.judge.status, 'ok');
  });
}

for (const agent of ['codex', 'claude'] as const) {
  test(`no-skill run sends ${agent} the raw case prompt`, async (t) => {
    // Given
    const { root, options, item } = await fixture(t);
    const calls: TransportCall[] = [];
    const transport = fakeTransport({}, calls);

    // When
    await runCase(
      { ...options, agent, skill: '', noSkill: true, transport },
      root,
      root,
      item,
    );

    // Then
    assert.equal(calls[0].stage, 'agent');
    assert.equal(calls[0].prompt, item.prompt);
  });
}
