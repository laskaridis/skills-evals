import { test } from 'vitest';
import assert from 'node:assert/strict';
import { printCase } from '../../src/lib/ui/case.ts';
import { capture, caseResult, finding, useTerminal } from './helpers.ts';

useTerminal();

test('printCase lists each requirement and the pass count', () => {
  // Given
  const lines = capture();
  const result = caseResult('ok', 'pass', [
    finding('a', 'pass'),
    finding('b', 'fail'),
  ]);

  // When
  printCase(result);

  // Then
  assert.match(lines[3], /✖ requirements\s+1\/2/);
  assert.match(lines[4], /✔ a/);
  assert.match(lines[5], /✖ b/);
});

test('printCase reports ungradable requirements as a warning', () => {
  // Given
  const lines = capture();
  const result = caseResult('ok', 'pass', [finding('a', 'ungradable')]);

  // When
  printCase(result);

  // Then
  assert.match(lines[3], /⚠ requirements\s+ungradable/);
  assert.match(lines[4], /⚠ a/);
});

test('printCase reports requirements as ungradable when the judge failed', () => {
  // Given
  const lines = capture();
  const result = caseResult('ok', 'pass', [], { judge: { status: 'timeout' } });

  // When
  printCase(result);

  // Then
  assert.match(lines[3], /⚠ requirements\s+ungradable/);
  assert.equal(lines.length, 4);
});

test('printCase handles an empty requirement list', () => {
  // Given
  const lines = capture();
  const result = caseResult('ok', 'pass', []);

  // When
  printCase(result);

  // Then
  assert.match(lines[3], /– requirements\s+none/);
});
