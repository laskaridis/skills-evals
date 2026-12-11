import { test, vi } from 'vitest';
import assert from 'node:assert/strict';
import * as fs from 'node:fs/promises';

vi.mock('node:fs/promises', async (importOriginal) => ({
  ...(await importOriginal<typeof import('node:fs/promises')>()),
}));

import path from 'node:path';
import type { TransportCall } from './fake-transport.ts';
import { main } from '../src/lib/cli.ts';
import { readJSON } from '../src/lib/utils.ts';
import { environment } from './cli-environment.ts';
import { fakeTransport } from './fake-transport.ts';
import { put, putControl } from './helpers.ts';

for (const [name, mutate, extra] of [
  ['unknown case', async () => {}, ['--case', 'unknown']],
  [
    'invalid hook',
    (e) => put(e.suite, 'checks.ts', 'export const wrong=1;'),
    [],
  ],
  ['nonregular hook', (e) => fs.mkdir(path.join(e.suite, 'checks.ts')), []],
  [
    'bad control',
    (e) =>
      put(e.suite, 'judge-controls/controls.yml', 'version: 1\ncontrols: {}\n'),
    ['--calibrate'],
  ],
  [
    'bad baseline',
    (e) => put(e.root, 'baseline.json', '{"format_version":99,"cases":[]}'),
    ['--compare', 'BASELINE'],
  ],
  [
    'non-directory skill',
    async (e) => {
      await fs.rm(path.join(e.root, 'skill'), { recursive: true });
      await put(e.root, 'skill');
    },
    [],
  ],
  [
    'non-file skill definition',
    async (e) => {
      await fs.unlink(path.join(e.root, 'skill/SKILL.md'));
      await fs.mkdir(path.join(e.root, 'skill/SKILL.md'));
    },
    [],
  ],
  [
    'unavailable codex',
    async (e) => {
      process.env.PATH = e.root;
    },
    [],
  ],
  [
    'failed version',
    async (e) => {
      await put(e.bin, 'codex', '#!/bin/sh\necho failed >&2\nexit 2\n');
      await fs.chmod(path.join(e.bin, 'codex'), 0o755);
    },
    [],
  ],
  [
    'nonregular archival suite file',
    (e) => fs.mkdir(path.join(e.suite, 'README.md')),
    [],
  ],
] as [string, (e: any) => Promise<unknown>, string[]][]) {
  test(`main rejects ${name} before model calls`, async (t) => {
    // Given
    const e = await environment(t);
    let called = false;

    await mutate(e);

    e.deps.transport = async () => {
      called = true;
      throw new Error('must not call');
    };

    const flags = extra.map((x) =>
      x === 'BASELINE' ? path.join(e.root, 'baseline.json') : x,
    );

    // When
    const result = main([...e.args, ...flags], e.deps);

    // Then
    await assert.rejects(result);

    assert.equal(called, false);
  });
}

test('optional suite module propagates non-missing filesystem errors before calls', async (t) => {
  // Given
  const e = await environment(t);
  const lstat = fs.lstat;
  const spy = vi.spyOn(fs, 'lstat').mockImplementation((file, ...args) => {
    if (String(file).endsWith('checks.ts')) {
      return Promise.reject(
        Object.assign(new Error('disk failed'), { code: 'EIO' }),
      );
    }

    return lstat(file, ...args);
  });

  t.onTestFinished(() => spy.mockRestore());

  // When
  const result = main(e.args, e.deps);

  // Then
  await assert.rejects(result, /disk failed/);
});

test('orchestrator falls back to home authentication path without reading real credentials', async (t) => {
  // Given
  const { default: os } = await import('node:os');
  const e = await environment(t);
  const spy = vi
    .spyOn(os, 'homedir')
    .mockReturnValue(path.join(e.root, 'synthetic-home'));

  t.onTestFinished(() => spy.mockRestore());
  delete process.env.CODEX_HOME;

  // When
  const result = await main([...e.args, '--case', 'a-first'], e.deps);

  // Then
  assert.equal(result!.results.cases[0].execution.status, 'ok');
});

test('SIGTERM during the first case cancels the whole suite', async (t) => {
  // Given
  const { args, deps, suite } = await environment(t);
  const calls: TransportCall[] = [];
  const initialInt = process.listenerCount('SIGINT');
  const initialTerm = process.listenerCount('SIGTERM');

  await putControl(suite, 'z-last');
  deps.transport = fakeTransport(
    {
      onCall: ({ stage }) => {
        if (stage === 'agent') {
          process.emit('SIGTERM');
        }
      },
    },
    calls,
  );

  // When
  const result = await main([...args, '--calibrate'], deps);
  const saved = await readJSON(path.join(result!.directory, 'results.json'));

  // Then
  assert.equal(process.exitCode, 130);
  assert.deepEqual(
    calls.map((c) => c.stage),
    ['agent'],
  );
  assert.equal(result!.results.cancelled, true);
  assert.equal(result!.results.calibration, undefined);
  assert.deepEqual(
    saved.cases.map((c: { case: string }) => c.case),
    ['a-first'],
  );
  assert.equal(saved.cancelled, true);
  assert.equal(saved.calibration, undefined);

  await fs.access(path.join(result!.directory, 'a-first/result.json'));
  await fs.access(path.join(result!.directory, 'report.md'));
  await assert.rejects(fs.access(path.join(result!.directory, 'z-last')));

  assert.equal(process.listenerCount('SIGINT'), initialInt);
  assert.equal(process.listenerCount('SIGTERM'), initialTerm);
});
