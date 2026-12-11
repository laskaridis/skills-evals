import { test } from 'vitest';
import assert from 'node:assert/strict';
import { printCase } from '../../src/lib/ui/case.ts';
import { capture, caseResult, verdict, useTerminal } from './helpers.ts';

useTerminal();

test('printCase shows the case, duration, checks and requirements', () => {
  // Given
  const lines = capture();
  const result = caseResult('ok', 'pass', [verdict('a', 'pass')]);

  result.execution.calls = [{ duration_ms: 18456 }];

  // When
  printCase(result);

  // Then
  assert.ok(lines[0].includes('one'));
  assert.match(lines[1], /✔ executed\s+18\.5s/);
  assert.match(lines[2], /✔ checks\s+pass/);
  assert.match(lines[3], /✔ requirements\s+1\/1/);
  assert.match(lines[4], /✔ a/);
});

test('printCase sums call durations and formats minutes', () => {
  // Given
  const lines = capture();
  const result = caseResult('ok', 'pass', [verdict('a', 'pass')]);

  result.execution.calls = [{ duration_ms: 60000 }, { duration_ms: 41000 }];

  // When
  printCase(result);

  // Then
  assert.match(lines[1], /✔ executed\s+1m 41s/);
});

test('printCase pads minutes under ten seconds', () => {
  // Given
  const lines = capture();
  const result = caseResult('ok', 'pass', [verdict('a', 'pass')]);

  result.execution.calls = [{ duration_ms: 65000 }];

  // When
  printCase(result);

  // Then
  assert.match(lines[1], /✔ executed\s+1m 05s/);
});

test('printCase tolerates calls without a duration', () => {
  // Given
  const lines = capture();
  const result = caseResult('ok', 'pass', [verdict('a', 'pass')]);

  // When
  printCase(result);

  // Then
  assert.equal(lines[1], '  ✔ executed');
});

test('printCase reports a failed execution and skips requirements', () => {
  // Given
  const lines = capture();
  const result = caseResult('timeout', 'not_run', []);

  // When
  printCase(result);

  // Then
  assert.match(lines[1], /✖ executed\s+timeout/);
  assert.match(lines[2], /– requirements\s+skipped/);
  assert.equal(lines.length, 3);
});

test('printCase lists the first line of each check failure', () => {
  // Given
  const lines = capture();
  const result = caseResult('ok', 'fail', [verdict('a', 'pass')]);

  result.checks.failures = ['missing file\nmore detail', 'bad heading'];

  // When
  printCase(result);

  // Then
  assert.match(lines[2], /✖ checks\s+fail/);
  assert.match(lines[3], /✖ missing file$/);
  assert.match(lines[4], /✖ bad heading$/);
});

test('printCase marks checks that did not run with a skip icon', () => {
  // Given
  const lines = capture();
  const result = caseResult('ok', 'not_run', [verdict('a', 'pass')]);

  // When
  printCase(result);

  // Then
  assert.match(lines[2], /– checks\s+not_run/);
});

test('printCase marks skipped checks with a skip icon', () => {
  // Given
  const lines = capture();
  const result = caseResult('ok', 'skipped', [verdict('a', 'pass')]);

  // When
  printCase(result);

  // Then
  assert.match(lines[2], /– checks\s+skipped/);
});

test('printCase shows the first line of a harness error', () => {
  // Given
  const lines = capture();
  const result = caseResult('ok', 'pass', [verdict('a', 'pass')], {
    harness_error: 'Error: kaput\n    at somewhere',
  });

  // When
  printCase(result);

  // Then
  assert.match(lines.at(-1) as string, /✖ harness error\s+Error: kaput$/);
  assert.ok(lines.every((line) => !line.includes('somewhere')));
});

test('printCase shows only the harness error when nothing ran', () => {
  // Given
  const lines = capture();
  const result = caseResult('not_run', 'not_run', [], {
    harness_error: 'Error: setup failed',
  });

  // When
  printCase(result);

  // Then
  assert.equal(lines.length, 2);
  assert.match(lines[1], /✖ harness error\s+Error: setup failed/);
});
