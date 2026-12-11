import { test } from 'vitest';
import assert from 'node:assert/strict';
import { printSummary } from '../../src/lib/ui/run.ts';
import {
  capture,
  caseResult,
  emptyComparison,
  finding,
  useTerminal,
} from './helpers.ts';

useTerminal();

test('printSummary skips the baseline section when the comparison is empty', () => {
  // Given
  const lines = capture();
  const results: any = {
    cases: [caseResult('ok', 'pass', [finding('a', 'pass')])],
    comparison: emptyComparison(),
  };

  // When
  printSummary(results, '/tmp/run', 5000);

  // Then
  assert.ok(lines.every((line) => !line.includes('compared with baseline')));
});

test('printSummary marks regressions, improvements, and limitations', () => {
  // Given
  const lines = capture();
  const comparison = emptyComparison();

  comparison.limitations = ['inputs_hash differs'];
  comparison.changes = [
    {
      case: 'one',
      channel: 'requirement',
      requirement: 'r',
      before: 'pass',
      after: 'fail',
      direction: 'regression',
    },
    {
      case: 'two',
      channel: 'checks',
      before: 'fail',
      after: 'pass',
      direction: 'improvement',
    },
    {
      case: 'three',
      channel: 'checks',
      before: 'pass',
      after: 'pass',
      direction: 'unchanged',
    },
  ];

  const results: any = {
    cases: [caseResult('ok', 'pass', [finding('a', 'pass')])],
    comparison,
  };

  // When
  printSummary(results, '/tmp/run', 5000);

  // Then
  assert.ok(lines.some((line) => line.includes('compared with baseline')));
  assert.ok(lines.some((line) => /one\s+▼ r pass → fail/.test(line)));
  assert.ok(lines.some((line) => /two\s+▲ checks fail → pass/.test(line)));
  assert.ok(lines.some((line) => /three\s+unchanged/.test(line)));
  assert.ok(lines.some((line) => /⚠ inputs_hash differs/.test(line)));
});

test('printSummary marks availability changes in the baseline comparison', () => {
  // Given
  const lines = capture();
  const comparison = emptyComparison();

  comparison.changes = [
    {
      case: 'one',
      channel: 'checks',
      before: 'pass',
      after: 'unavailable',
      direction: 'availability_change',
    },
  ];

  const results: any = {
    cases: [caseResult('ok', 'pass', [finding('a', 'pass')])],
    comparison,
  };

  // When
  printSummary(results, '/tmp/run', 5000);

  // Then
  assert.ok(
    lines.some((line) => /one\s+◆ checks pass → unavailable/.test(line)),
  );
});

test('printSummary lists added, removed, and excluded cases and requirements', () => {
  // Given
  const lines = capture();
  const comparison = emptyComparison();

  comparison.added_cases = ['new-case'];
  comparison.removed_cases = ['old-case'];
  comparison.excluded_cases = ['skipped-case'];
  comparison.added_requirements = [{ skill: 's', case: 'c', id: 'fresh' }];
  comparison.removed_requirements = [{ skill: 's', case: 'c', id: 'gone' }];

  const results: any = {
    cases: [caseResult('ok', 'pass', [finding('a', 'pass')])],
    comparison,
  };

  // When
  printSummary(results, '/tmp/run', 5000);

  // Then
  assert.ok(lines.some((line) => /removed cases: old-case/.test(line)));
  assert.ok(lines.some((line) => /removed requirements: c\/gone/.test(line)));
  assert.ok(lines.some((line) => /added cases: new-case/.test(line)));
  assert.ok(lines.some((line) => /added requirements: c\/fresh/.test(line)));
  assert.ok(lines.some((line) => /excluded cases: skipped-case/.test(line)));
});
