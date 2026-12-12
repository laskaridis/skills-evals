import { test } from 'vitest';
import assert from 'node:assert/strict';
import { printSummary } from '../../src/lib/ui/run.ts';
import {
  capture,
  caseResult,
  ESCAPE,
  verdict,
  useTerminal,
} from './helpers.ts';

useTerminal();

test('printSummary reports PASSED with the report path and no escape codes off a TTY', () => {
  // Given
  const lines = capture();
  const results: any = {
    cases: [caseResult('ok', 'pass', [verdict('a', 'pass')])],
  };

  // When
  printSummary(results, '/tmp/run', 5000);

  // Then
  assert.ok(lines.every((line) => !line.includes(ESCAPE)));
  assert.ok(lines.some((line) => line.includes('PASSED')));
  assert.ok(lines.some((line) => line.includes('1 passed')));
  assert.ok(lines.some((line) => line.includes('5.0s')));
  assert.ok(lines.some((line) => /report\s+\/tmp\/run\/report\.md/.test(line)));
});

test('printSummary reports failure when a requirement fails', () => {
  // Given
  const lines = capture();
  const results: any = {
    cases: [caseResult('ok', 'pass', [verdict('a', 'fail')])],
  };

  // When
  printSummary(results, '/tmp/run', 5000);

  // Then
  assert.ok(lines.some((line) => line.includes('FAILED')));
  assert.ok(lines.some((line) => line.includes('1 failed')));
});

test('printSummary counts errored cases and reports FAILED', () => {
  // Given
  const lines = capture();
  const results: any = {
    cases: [
      caseResult('ok', 'pass', [verdict('a', 'pass')]),
      caseResult('execution_error', 'pass', [verdict('a', 'ungradable')]),
    ],
  };

  // When
  printSummary(results, '/tmp/run', 5000);

  // Then
  assert.ok(lines.some((line) => line.includes('FAILED')));
  assert.ok(lines.some((line) => line.includes('1 passed')));
  assert.ok(lines.some((line) => line.includes('0 failed')));
  assert.ok(lines.some((line) => line.includes('1 errored')));
});

test('printSummary omits the errored count when there are none', () => {
  // Given
  const lines = capture();
  const results: any = {
    cases: [caseResult('ok', 'pass', [verdict('a', 'pass')])],
  };

  // When
  printSummary(results, '/tmp/run', 5000);

  // Then
  assert.ok(lines.every((line) => !line.includes('errored')));
});

test('printSummary counts a case with skipped checks and passing requirements as passed', () => {
  // Given
  const lines = capture();
  const results: any = {
    cases: [caseResult('ok', 'skipped', [verdict('a', 'pass')])],
  };

  // When
  printSummary(results, '/tmp/run', 5000);

  // Then
  assert.ok(lines.some((line) => line.includes('PASSED')));
  assert.ok(lines.some((line) => line.includes('1 passed')));
  assert.ok(lines.every((line) => !line.includes('errored')));
});

test('printSummary counts a case with skipped checks and a failing requirement as failed', () => {
  // Given
  const lines = capture();
  const results: any = {
    cases: [caseResult('ok', 'skipped', [verdict('a', 'fail')])],
  };

  // When
  printSummary(results, '/tmp/run', 5000);

  // Then
  assert.ok(lines.some((line) => line.includes('1 failed')));
});

test('printSummary does not report PASSED when calibration disagrees', () => {
  // Given
  const lines = capture();
  const results: any = {
    cases: [caseResult('ok', 'pass', [verdict('a', 'pass')])],
    calibration: { status: 'grader_disagreement' },
  };

  // When
  printSummary(results, '/tmp/run', 5000);

  // Then
  assert.ok(lines.some((line) => line.includes('FAILED')));
  assert.ok(lines.every((line) => !line.includes('PASSED')));
});

test('printSummary reports FAILED on an infrastructure failure', () => {
  // Given
  const lines = capture();
  const results: any = {
    cases: [caseResult('ok', 'pass', [verdict('a', 'pass')])],
    calibration: { status: 'harness_error' },
  };

  // When
  printSummary(results, '/tmp/run', 5000);

  // Then
  assert.ok(lines.some((line) => line.includes('FAILED')));
});

test('printSummary marks calibration as passing', () => {
  // Given
  const lines = capture();
  const results: any = {
    cases: [caseResult('ok', 'pass', [verdict('a', 'pass')])],
    calibration: { status: 'pass' },
  };

  // When
  printSummary(results, '/tmp/run', 5000);

  // Then
  assert.ok(lines.some((line) => line.includes('calibration ✔')));
  assert.ok(lines.some((line) => line.includes('PASSED')));
});
