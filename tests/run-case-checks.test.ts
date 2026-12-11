import type { TransportCall } from './fake-transport.ts';
import { test } from 'vitest';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fixture } from './helpers.ts';
import { fakeTransport } from './fake-transport.ts';
import { runCase } from '../src/lib/run-case.ts';
import { infrastructureFailure } from '../src/lib/reporting.ts';

for (const value of [
  null,
  {},
  { status: 'other', failures: [] },
  { status: 'pass', failures: 'bad' },
  { status: 'pass', failures: ['error'] },
  { status: 'fail', failures: [] },
  { status: 'fail', failures: [' '] },
  { status: 'pass', failures: [], extra: true },
]) {
  test(`invalid validator result ${JSON.stringify(value)}`, async (t) => {
    // Given
    const { root, options, item } = await fixture(t);

    // When
    const result = await runCase(
      {
        ...options,
        transport: fakeTransport(),
        checkCase: (() => value) as any,
      },
      root,
      root,
      item,
    );

    // Then
    assert.equal(result.checks.status, 'error');
    assert.equal(result.judge.status, 'ok');
  });
}

test('setup failure archives workspace and does not run validator without initial snapshot', async (t) => {
  // Given
  const { root, options, item } = await fixture(t);
  let called = false;

  // When
  const result = await runCase(
    {
      ...options,
      skill: path.join(root, 'absent'),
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
  assert.equal(result.execution.status, 'execution_error');
  assert.equal(called, false);

  assert.match(result.harness_error!, /ENOENT/);
});

for (const failAt of [undefined, 'agent'] as const) {
  test(`no-checks run skips the suite checks${failAt ? ' even when the agent fails' : ''}`, async (t) => {
    // Given
    const { root, options, item } = await fixture(t);
    let called = false;

    const checkCase = () => {
      called = true;
      return { status: 'pass' as const, failures: [] };
    };

    // When
    const result = await runCase(
      {
        ...options,
        noChecks: true,
        transport: fakeTransport({ failAt }),
        checkCase,
      },
      root,
      root,
      item,
    );

    // Then
    assert.equal(called, false);
    assert.deepEqual(result.checks, { status: 'skipped', failures: [] });
  });
}

test('no-checks run records skipped checks when no checks module was loaded', async (t) => {
  // Given
  const { root, options, item } = await fixture(t);

  // When
  const result = await runCase(
    {
      ...options,
      noChecks: true,
      transport: fakeTransport(),
      checkCase: undefined,
    },
    root,
    root,
    item,
  );

  // Then
  assert.deepEqual(result.checks, { status: 'skipped', failures: [] });
});

test('no-checks run still judges and tells the judge checks were skipped', async (t) => {
  // Given
  const { root, options, item } = await fixture(t);
  const calls: TransportCall[] = [];

  // When
  const result = await runCase(
    {
      ...options,
      noChecks: true,
      transport: fakeTransport({}, calls),
      checkCase: () => ({ status: 'fail', failures: ['Missing output'] }),
    },
    root,
    root,
    item,
  );
  const judged = calls.find((c) => c.mode.judge);

  // Then
  assert.equal(result.judge.status, 'ok');
  assert.deepEqual(
    result.judge.verdicts.map((v) => v.status),
    ['pass'],
  );
  assert.deepEqual(judged!.bundle.deterministic_checks, {
    status: 'skipped',
    failures: [],
  });

  assert.equal(infrastructureFailure({ cases: [result] }), false);
});
