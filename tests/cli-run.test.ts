import { test } from 'vitest';
import assert from 'node:assert/strict';
import * as fs from 'node:fs/promises';
import path from 'node:path';
import type { TransportCall } from './fake-transport.ts';
import { main } from '../src/lib/cli.ts';
import { readJSON } from '../src/lib/utils.ts';
import { environment } from './cli-environment.ts';
import { fakeTransport } from './fake-transport.ts';
import { put, putControl } from './helpers.ts';

test('orchestrator with no-checks never runs the suite checks', async (t) => {
  // Given
  const { args, deps, suite } = await environment(t);

  await put(
    suite,
    'checks.ts',
    "export function checkCase() { throw new Error('checks ran'); }",
  );

  // When
  const result = await main(
    [...args, '--no-checks', '--case', 'a-first'],
    deps,
  );
  const saved = await readJSON(path.join(result!.directory, 'results.json'));

  // Then
  assert.equal(saved.settings.checks_mode, 'skipped');
  assert.deepEqual(saved.cases[0].checks, { status: 'skipped', failures: [] });
  assert.equal(saved.cases[0].harness_error, undefined);
});

test('orchestrator with no-checks never loads the suite checks module', async (t) => {
  // Given
  const { args, deps, suite } = await environment(t);

  await put(suite, 'checks.ts', "throw new Error('checks loaded');");

  // When
  const result = await main(
    [...args, '--no-checks', '--case', 'a-first'],
    deps,
  );

  // Then
  assert.equal(result!.results.settings.checks_mode, 'skipped');
  assert.deepEqual(result!.results.cases[0].checks, {
    status: 'skipped',
    failures: [],
  });
});

test('orchestrator runs sorted cases and archives exact inputs without credentials', async (t) => {
  // Given
  const { args, deps } = await environment(t);
  const calls: TransportCall[] = [];

  await put(process.env.CODEX_HOME!, 'auth.json', 'SYNTHETIC AUTH');

  deps.transport = fakeTransport({}, calls);

  // When
  const result = await main(args, deps);
  const saved = await readJSON(path.join(result!.directory, 'results.json'));

  // Then
  assert.deepEqual(
    result!.results.cases.map((c) => c.case),
    ['a-first', 'z-last'],
  );

  assert.equal(result!.results.format_version, 3);
  assert.ok(result!.results.skill_hash);
  assert.equal(saved.cases.length, 2);

  assert.ok(saved.skill_hash);
  assert.ok(saved.inputs_hash);
  assert.ok(saved.harness_git);
  assert.match(
    saved.harness_version,
    /^@laskaridis\/skills-evals@\d+\.\d+\.\d+/,
  );

  await assert.rejects(fs.access(path.join(result!.directory, 'inputs')));
});

test('orchestrator compares baseline and single selection calibrates only the selected case controls', async (t) => {
  // Given
  const { args, deps, suite } = await environment(t);

  await put(
    suite,
    'checks.ts',
    "export const checkCase = () => ({status:'pass',failures:[]});",
  );
  await put(suite, 'README.md', 'Suite');
  await putControl(suite, 'a-first');

  const baseline = await main(args, deps);

  // When
  const result = await main(
    [
      ...args,
      '--case',
      'a-first',
      '--compare',
      path.join(baseline!.directory, 'results.json'),
      '--calibrate',
    ],
    deps,
  );

  // Then
  assert.equal(result!.results.cases.length, 1);
  assert.equal(result!.results.cases[0].checks.status, 'pass');

  assert.equal(result!.results.calibration!.status, 'pass');
  assert.equal(result!.results.calibration!.controls![0].case, 'a-first');

  assert.deepEqual(result!.results.comparison!.excluded_cases, [
    'synthetic/z-last',
  ]);

  assert.ok(result!.results.comparison);

  await assert.rejects(
    fs.access(path.join(result!.directory, 'baseline.json')),
    {
      code: 'ENOENT',
    },
  );
});

test('orchestrator runs a no-skill baseline that a with-skill run can compare against', async (t) => {
  // Given
  const { args, deps } = await environment(t);
  const calls: TransportCall[] = [];

  deps.transport = fakeTransport({}, calls);

  // When
  const baseline = await main(
    ['synthetic', '--model', 'fake', '--no-skill', '--case', 'a-first'],
    deps,
  );
  const compared = await main(
    [
      ...args,
      '--case',
      'a-first',
      '--compare',
      path.join(baseline!.directory, 'results.json'),
    ],
    deps,
  );

  // Then
  assert.equal(baseline!.results.skill_hash, 'none');
  assert.equal(baseline!.results.settings.skill_mode, 'none');
  assert.equal(calls[0].prompt, 'Improve');

  assert.ok(
    compared!.results.comparison!.limitations.some((x) =>
      x.startsWith('With/without-skill comparison'),
    ),
  );
});

test('calibration without module is unavailable and infrastructure failures set exit 2', async (t) => {
  // Given
  const { args, deps } = await environment(t);

  deps.transport = fakeTransport({ failAt: 'agent' });

  // When
  const result = await main([...args, '--calibrate'], deps);

  // Then
  assert.equal(result!.results.calibration!.status, 'unavailable');
  assert.equal(process.exitCode, 2);
});
