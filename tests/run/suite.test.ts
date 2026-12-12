import { test } from 'vitest';
import assert from 'node:assert/strict';
import type { Control } from '../../src/lib/judge/controls.ts';
import type { TransportCall } from '../fake-transport.ts';
import type { CaseDefinition } from '../../src/lib/cases/cases.ts';
import type { RunResults } from '../../src/lib/results/results.ts';
import type { RunOptions } from '../../src/lib/cli/arguments.ts';
import { runSuite } from '../../src/lib/run/suite.ts';
import { fakeTransport } from '../fake-transport.ts';
import { fixture } from '../helpers.ts';

async function _suiteRun(
  t: import('vitest').TestContext,
  config: Parameters<typeof fakeTransport>[0] = {},
  overrides: Partial<RunOptions> = {},
) {
  const { root, options, item } = await fixture(t);
  const calls: TransportCall[] = [];
  const cancellation = new AbortController();
  const results = { cases: [] } as unknown as RunResults;
  const persisted: number[] = [];
  const runOptions: RunOptions = {
    ...options,
    transport: fakeTransport(config, calls),
    signal: cancellation.signal,
    ...overrides,
  };

  return {
    root,
    calls,
    cancellation,
    results,
    persisted,
    cases: [item, { ...item, id: 'second' }],
    start: (cases: CaseDefinition[], controls: Control[] | null = null) =>
      runSuite({
        options: runOptions,
        runtime: root,
        directory: root,
        cases,
        controls,
        results,
        persist: async () => {
          persisted.push(results.cases.length);
        },
      }),
  };
}

test('runSuite runs only the selected case and persists after each one', async (t) => {
  // Given
  const run = await _suiteRun(t, {}, { case: 'second' });
  const exitCode = process.exitCode;

  // When
  await run.start(run.cases);

  // Then
  assert.deepEqual(
    run.results.cases.map((c) => c.case),
    ['second'],
  );
  assert.deepEqual(run.persisted, [1, 1]);
  assert.equal(run.results.cancelled, undefined);
  assert.equal(process.exitCode, exitCode);
});

test('runSuite stops starting cases once the run is cancelled', async (t) => {
  // Given
  const cancellation = new AbortController();
  const run = await _suiteRun(
    t,
    { onCall: () => cancellation.abort() },
    { signal: cancellation.signal, calibrate: true },
  );

  // When
  await run.start(run.cases, []);

  // Then
  assert.equal(run.results.cases.length, 1);
  assert.equal(run.results.cancelled, true);
  assert.equal(run.results.calibration, undefined);
  assert.equal(run.calls.length > 0, true);
});

test('runSuite runs every case when no cancellation signal is given', async (t) => {
  // Given
  const run = await _suiteRun(t, {}, { signal: undefined });

  // When
  await run.start(run.cases);

  // Then
  assert.deepEqual(
    run.results.cases.map((c) => c.case),
    ['basic', 'second'],
  );
  assert.equal(run.results.cancelled, undefined);
});

test('runSuite calibrates after the cases unless the run was cancelled', async (t) => {
  // Given
  const control: Control = {
    id: 'bad-output',
    caseId: 'basic',
    generatedFiles: { 'document.md': 'Prepared' },
    finalResponse: 'Done',
    expected: { accurate: 'fail' },
  };
  const run = await _suiteRun(t, { quality: 'fail' }, { calibrate: true });

  // When
  await run.start(run.cases, [control]);

  // Then
  assert.equal(run.results.calibration?.status, 'pass');
  assert.equal(run.results.calibration?.controls?.[0].case, 'basic');
});

function _control(id: string, caseId: string): Control {
  return {
    id,
    caseId,
    generatedFiles: {},
    finalResponse: 'Done',
    expected: { accurate: 'pass' },
  };
}

test('runSuite calibrates only the controls of the selected case', async (t) => {
  // Given
  const run = await _suiteRun(t, {}, { calibrate: true, case: 'second' });

  // When
  await run.start(run.cases, [
    _control('one', 'basic'),
    _control('two', 'second'),
  ]);

  // Then
  assert.deepEqual(
    run.results.calibration?.controls?.map((c) => c.id),
    ['two'],
  );
});

test('runSuite calibrates every control without a case selection', async (t) => {
  // Given
  const run = await _suiteRun(t, {}, { calibrate: true });

  // When
  await run.start(run.cases, [
    _control('one', 'basic'),
    _control('two', 'second'),
  ]);

  // Then
  assert.deepEqual(
    run.results.calibration?.controls?.map((c) => c.id),
    ['one', 'two'],
  );
});

test('runSuite reports calibration unavailable when the case has no controls', async (t) => {
  // Given
  const run = await _suiteRun(t, {}, { calibrate: true, case: 'second' });

  // When
  await run.start(run.cases, [_control('one', 'basic')]);

  // Then
  assert.equal(run.results.calibration?.status, 'unavailable');
  assert.match(run.results.calibration?.reason ?? '', /second/);
});
