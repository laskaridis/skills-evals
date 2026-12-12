import { test, vi } from 'vitest';
import assert from 'node:assert/strict';
import * as fs from 'node:fs/promises';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import type { TransportCall } from '../fake-transport.ts';
import { main } from '../../src/lib/cli/cli.ts';
import { fakeTransport } from '../fake-transport.ts';
import { EVALS, put, temporary } from '../helpers.ts';

test('main scaffolds a case in the suites directory given by flag', async (t) => {
  // Given
  const root = await temporary(t);
  const log = vi.spyOn(console, 'log').mockImplementation(() => {});

  t.onTestFinished(() => log.mockRestore());
  await fs.mkdir(path.join(root, 'suites', 'plan'), { recursive: true });

  // When
  await main(['plan', '--case', 'x', '--create', '--suites-dir', 'suites'], {
    cwd: root,
  });

  // Then
  assert.ok(
    (await fs.stat(path.join(root, 'suites/plan/cases/x/prompt.md'))).isFile(),
  );
  assert.match(log.mock.calls[1][0], /then run: skills-evals plan --case x/);
});

test('main reads the config file from the project directory', async (t) => {
  // Given
  const root = await temporary(t);

  await put(root, 'skills-evals.config.yml', 'execution:\n  agent: unknown\n');

  // When
  const act = main(['plan'], { cwd: root });

  // Then
  await assert.rejects(act, /Unknown execution\.agent/);
});

test('main scaffolds a case without calling the agent', async (t) => {
  // Given
  const root = await temporary(t);

  await fs.mkdir(path.join(root, 'evals', 'skills', 'plan'), {
    recursive: true,
  });
  const calls: TransportCall[] = [];
  const transport = fakeTransport({}, calls);
  const log = vi.spyOn(console, 'log').mockImplementation(() => {});

  t.onTestFinished(() => log.mockRestore());

  // When
  await main(['plan', '--case', 'x', '--create'], {
    cwd: root,
    transport,
  });

  // Then
  const directory = path.join(root, 'evals', 'skills', 'plan', 'cases', 'x');

  assert.ok((await fs.stat(path.join(directory, 'prompt.md'))).isFile());
  assert.ok((await fs.stat(path.join(directory, 'expected.md'))).isFile());
  assert.ok((await fs.stat(path.join(directory, 'fixtures'))).isDirectory());
  assert.equal(calls.length, 0);
});

test('main fails when the scaffolded case already exists', async (t) => {
  // Given
  const root = await temporary(t);
  const log = vi.spyOn(console, 'log').mockImplementation(() => {});

  t.onTestFinished(() => log.mockRestore());
  await put(root, 'evals/skills/plan/cases/x/prompt.md', 'Keep');

  // When
  const act = main(['plan', '--case', 'x', '--create'], { cwd: root });

  // Then
  await assert.rejects(act, /already exists/);
  assert.equal(
    await fs.readFile(
      path.join(root, 'evals/skills/plan/cases/x/prompt.md'),
      'utf8',
    ),
    'Keep',
  );
});

test('CLI exposes help, rejects removed self-test and missing model', () => {
  for (const args of [['--help'], ['--self-test'], []]) {
    // When
    const result = spawnSync(
      process.execPath,
      ['--experimental-strip-types', path.join(EVALS, 'src/bin.ts'), ...args],
      { encoding: 'utf8' },
    );

    // Then
    assert.equal(result.status, args[0] === '--help' ? 0 : 2);

    if (args[0] === '--help') {
      assert.ok(!result.stdout.includes('--self-test'));
      assert.match(result.stdout, /--skill <dir>/);
      assert.match(result.stdout, /--no-skill/);
      assert.match(result.stdout, /--no-checks/);
      assert.match(result.stdout, /--config <file>/);
    }
  }
});

test('main help does not require a suite', async () => {
  // When
  const result = await main(['--help']);

  // Then
  assert.equal(result, undefined);
});
