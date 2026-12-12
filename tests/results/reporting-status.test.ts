/**
 * Tests the classification of infrastructure failures and the collection of observed settings.
 *
 * @module
 */

import { test } from 'vitest';
import assert from 'node:assert/strict';
import {
  infrastructureFailure,
  observedSettings,
} from '../../src/lib/results/reporting.ts';
import { run } from './run-results-fixture.ts';

test('observations preserve missing contexts and all available invocation contexts', () => {
  // Given
  const missing = run();
  const value = run();

  value.cases[0].execution.calls[0].observed_settings = { model: 'a' };
  value.cases[0].judge.execution = { observed_settings: { model: 'c' } };

  // When
  const absent = observedSettings(missing);
  const observed = observedSettings(value);

  // Then
  assert.equal(absent.basic.agent[0], null);

  assert.equal(observed.basic.quality_judge!.model, 'c');
});

for (const [field, status] of [
  ['execution', 'timeout'],
  ['checks', 'error'],
  ['judge', 'invalid_response'],
  ['harness_error', 'broken'],
  ['calibration', 'judge_error'],
  ['calibration', 'harness_error'],
]) {
  test(`infrastructure classification for ${field} ${status}`, () => {
    // Given
    const value = run();

    if (field === 'harness_error') {
      value.cases[0].harness_error = status;
    } else if (field === 'calibration') {
      value.calibration = { status };
    } else {
      value.cases[0][field].status = status;
    }

    // When
    const failed = infrastructureFailure(value);

    // Then
    assert.equal(failed, true);
  });
}

test('quality failures, absent judges and disagreements are successful experiments', () => {
  // Given
  const value = run();

  value.cases[0].checks.status = 'fail';
  value.cases[0].judge.status = 'not_run';
  value.cases[0].judge.verdicts[0].status = 'fail';
  value.calibration = { status: 'grader_disagreement' };

  // When
  const failed = infrastructureFailure(value);

  // Then
  assert.equal(failed, false);
});

test('skipped checks are not an infrastructure failure', () => {
  // Given
  const value = run();

  value.cases[0].checks = { status: 'skipped', failures: [] };

  // When
  const failed = infrastructureFailure(value);

  // Then
  assert.equal(failed, false);
});
