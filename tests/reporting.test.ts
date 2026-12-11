/**
 * Tests the Markdown report rendered for a run.
 *
 * @module
 */

import { test } from 'vitest';
import assert from 'node:assert/strict';
import { report } from '../src/lib/reporting.ts';
import { run } from './run-results-fixture.ts';

test('reports include relevant evidence links and escape comparison cells', () => {
  // Given
  const value = run();
  const c = value.cases[0];

  c.execution.calls.push({ status: 'ok' });
  c.execution.error = 'Execution error';
  c.harness_error = 'Harness error';
  c.checks.failures = ['Check failed'];

  value.calibration = {
    status: 'grader_disagreement',
    reason: 'Reason',
    controls: [
      {
        id: 'control',
        status: 'grader_disagreement',
        expected: { works: 'pass' },
        judge: { verdicts: [{ id: 'works', status: 'fail' }] },
      },
      {
        id: 'missing',
        status: 'judge_error',
        expected: { works: 'pass' },
        judge: { verdicts: [] },
      },
    ],
  };

  value.comparison = {
    changes: [
      {
        skill: 'x',
        case: 'basic',
        channel: 'requirement',
        requirement: 'works',
        before: 'a|b\nc',
        after: 'fail',
        direction: 'regression',
      },
      {
        skill: 'x',
        case: 'basic',
        channel: 'execution',
        before: 'ok',
        after: 'timeout',
        direction: 'availability_change',
      },
    ],
    limitations: ['Limited'],
    added_cases: ['x/added'],
    removed_cases: [],
    excluded_cases: [],
    added_requirements: [{ skill: 'x', case: 'basic', id: 'works' }],
    removed_requirements: [],
  };

  // When
  const text = report(value);

  // Then
  for (const expected of [
    'agent/final.txt',
    'Judge bundle',
    'Check failed',
    'expected pass; observed fail',
    'observed unavailable',
    'a\\|b c',
    'added_cases: x/added',
    'x/basic/works',
    'Limitation: Limited',
  ]) {
    assert.ok(text.includes(expected), expected);
  }
});

test('reports do not link an initial snapshot', () => {
  // Given
  const value = run();

  // When
  const text = report(value);

  // Then
  assert.ok(!text.includes('Initial snapshot'));
  assert.ok(!text.includes('initial-snapshot.json'));
  assert.ok(text.includes('Final workspace'));
});

test('reports omit judge links when the judge was not run', () => {
  // Given
  const value = run();

  value.cases[0].judge.status = 'not_run';

  // When
  const plain = report(value);

  // Then
  assert.ok(plain.includes('agent/final.txt'));
  assert.ok(!plain.includes('Judge bundle'));
});

test('reports flag cancelled runs as partial', () => {
  // Given
  const value = run();
  const plain = report(run());

  value.cancelled = true;

  // When
  const text = report(value);

  // Then
  assert.ok(text.includes('Cancelled by SIGINT/SIGTERM'));
  assert.ok(!plain.includes('Cancelled'));
});

test('reports identify a no-skill run instead of a skill hash', () => {
  // Given
  const value = run();

  value.skill_hash = 'none';
  value.settings.skill_mode = 'none';

  // When
  const text = report(value);

  // Then
  assert.ok(
    text.includes(
      'Skill: none (baseline run, skill not installed or invoked).',
    ),
  );
  assert.ok(!text.includes('Skill SHA-256'));
});

test('reports state that the suite checks were skipped', () => {
  // Given
  const value = run();

  value.settings.checks_mode = 'skipped';
  value.cases[0].checks = { status: 'skipped', failures: [] };

  // When
  const text = report(value);

  // Then
  assert.ok(text.includes('Checks: skipped (--no-checks).'));
  assert.ok(text.includes('| ok | skipped | ok |'));
});

test('reports of runs with checks do not mention skipped checks', () => {
  // Given
  const value = run();

  // When
  const text = report(value);

  // Then
  assert.ok(!text.includes('Checks: skipped'));
});
