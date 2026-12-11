import { test } from 'vitest';
import assert from 'node:assert/strict';
import { printCalibration } from '../../src/lib/ui/calibration.ts';
import { capture, control, finding, useTerminal } from './helpers.ts';

useTerminal();

test('printCalibration reports agreement for passing controls', () => {
  // Given
  const lines = capture();
  const calibration: any = {
    status: 'pass',
    controls: [
      control(
        'good',
        'pass',
        { status: 'ok', verdicts: [finding('a', 'pass')] },
        { a: 'pass' },
      ),
    ],
  };

  // When
  printCalibration(calibration);

  // Then
  assert.ok(lines[0].includes('calibration'));
  assert.match(lines[1], /✔ good\s+judge agreed with all 1 expected verdicts/);
});

test('printCalibration reports a judge error with its status', () => {
  // Given
  const lines = capture();
  const calibration: any = {
    status: 'judge_error',
    controls: [
      control(
        'broken',
        'judge_error',
        { status: 'timeout', verdicts: [] },
        { a: 'pass' },
      ),
    ],
  };

  // When
  printCalibration(calibration);

  // Then
  assert.match(lines[1], /✖ broken\s+judge timeout/);
});

test('printCalibration counts mismatched and missing verdicts on disagreement', () => {
  // Given
  const lines = capture();
  const calibration: any = {
    status: 'grader_disagreement',
    controls: [
      control(
        'bad',
        'grader_disagreement',
        {
          status: 'ok',
          verdicts: [finding('a', 'fail'), finding('b', 'pass')],
        },
        { a: 'pass', b: 'pass', c: 'fail' },
      ),
    ],
  };

  // When
  printCalibration(calibration);

  // Then
  assert.match(lines[1], /✖ bad\s+judge disagreed on 2\/3 expected verdicts/);
});

test('printCalibration prints one line with the reason when unavailable', () => {
  // Given
  const lines = capture();
  const calibration: any = { status: 'unavailable', reason: 'no controls' };

  // When
  printCalibration(calibration);

  // Then
  assert.equal(lines.length, 2);
  assert.match(lines[1], /– unavailable\s+no controls/);
});

test('printCalibration shows the first line of a harness error', () => {
  // Given
  const lines = capture();
  const calibration: any = {
    status: 'harness_error',
    reason: 'Error: nope\n    at somewhere',
  };

  // When
  printCalibration(calibration);

  // Then
  assert.equal(lines.length, 2);
  assert.match(lines[1], /✖ harness error\s+Error: nope$/);
});

test('printCalibration falls back when the reason is missing', () => {
  // Given
  const lines = capture();

  // When
  printCalibration({ status: 'unavailable' } as any);

  // Then
  assert.match(lines[1], /– unavailable$/);
});

test('printCalibration names an unknown harness error when no reason is given', () => {
  // Given
  const lines = capture();

  // When
  printCalibration({ status: 'harness_error' } as any);

  // Then
  assert.match(lines[1], /✖ harness error\s+unknown error$/);
});

test('printCalibration prints only the heading when there are no controls', () => {
  // Given
  const lines = capture();

  // When
  printCalibration({ status: 'pass' } as any);

  // Then
  assert.equal(lines.length, 1);
});
