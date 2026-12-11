/**
 * Tests how compareResults matches cases and requirements between runs.
 *
 * @module
 */

import { test } from 'vitest';
import assert from 'node:assert/strict';
import { compareResults } from '../src/lib/comparison.ts';
import { caseResult, run } from './run-results-fixture.ts';

for (const [from, to, direction] of [
  ['pass', 'pass', 'unchanged'],
  ['pass', 'fail', 'regression'],
  ['fail', 'pass', 'improvement'],
  ['pass', 'ungradable', 'availability_change'],
]) {
  test(`comparison ${from} to ${to}`, () => {
    // Given
    const before = run();
    const after = run();

    before.cases[0].judge.verdicts[0].status = from;
    after.cases[0].judge.verdicts[0].status = to;

    // When
    const comparison = compareResults(before, after);
    const change = comparison.changes.find((c) => c.requirement === 'works');

    // Then
    assert.equal(change!.direction, direction);
  });
}

test('comparison skips requirements when either judge did not succeed', () => {
  // Given
  const before = run();
  const after = run();

  after.cases[0].judge = { status: 'timeout', verdicts: [] };

  // When
  const c = compareResults(before, after);
  const inverse = compareResults(after, before);

  // Then
  for (const comparison of [c, inverse]) {
    assert.ok(!comparison.changes.some((x) => x.channel === 'requirement'));
    assert.deepEqual(comparison.added_requirements, []);
    assert.deepEqual(comparison.removed_requirements, []);
  }

  assert.ok(
    c.changes.some((x) => x.channel === 'judge' && x.after === 'timeout'),
  );
});

test('comparison identifies additions, removals and changed experiment inputs', () => {
  // Given
  const before = run();
  const after = run();

  before.inputs_hash = 'old';
  after.inputs_hash = 'new';
  after.skill_hash = 'changed';
  after.settings.model = 'other';
  after.observed_settings = { available: true };
  after.cases[0].input_hash = 'changed';
  after.cases[0].judge.verdicts.push({ id: 'new', status: 'pass' });
  after.cases.push({ ...caseResult(), case: 'added' });
  before.cases.push({ ...caseResult(), case: 'removed' });

  // When
  const c = compareResults(before, after);
  const inverse = compareResults(after, before);

  // Then
  assert.deepEqual(c.added_cases, ['synthetic/added']);
  assert.deepEqual(c.removed_cases, ['synthetic/removed']);
  assert.equal(c.added_requirements.length, 1);
  assert.ok(c.limitations.some((x) => x.includes('case inputs')));
  assert.ok(c.limitations.some((x) => x.includes('Observed')));
  assert.ok(c.limitations.some((x) => x.includes('Runtime')));

  assert.equal(inverse.removed_requirements.length, 1);
});

test('comparison excludes cases outside the selection', () => {
  // Given
  const before = run();
  const after = run();

  before.cases.push({ ...caseResult(), case: 'removed' });
  after.selection = { case: 'basic' };
  before.selection = { case: 'basic' };

  // When
  const c = compareResults(before, after);

  // Then
  assert.deepEqual(c.excluded_cases, ['synthetic/removed']);
  assert.equal(c.removed_cases.length, 0);
});

test('comparison reports differing skills', () => {
  // Given
  const before = run();
  const after = run();

  after.skill = 'other';

  // When
  const c = compareResults(before, after);

  // Then
  assert.ok(c.limitations.some((x) => x.includes('Skills differ')));
});
