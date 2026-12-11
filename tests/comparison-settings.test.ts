/**
 * Tests the limitations compareResults reports for differing agents, skill modes and checks modes.
 *
 * @module
 */

import { test } from 'vitest';
import assert from 'node:assert/strict';
import { compareResults } from '../src/lib/comparison.ts';
import { run } from './run-results-fixture.ts';

test('comparison reports differing agents and treats missing agents as codex', () => {
  // Given
  const before = run();
  const legacy = run();
  const after = run();

  before.settings.agent = 'codex';
  after.settings.agent = 'claude';

  // When
  const differing = compareResults(before, after);
  const same = compareResults(legacy, before);

  // Then
  assert.ok(differing.limitations.some((x) => x.includes('Agent differs')));
  assert.ok(!same.limitations.some((x) => x.includes('Agent differs')));
});

const runWithSkillMode = (skillMode?: string) => {
  const value = run();

  if (skillMode) {
    value.settings.skill_mode = skillMode;
  }

  return value;
};

for (const [previous, current, expected] of [
  ['none', 'installed', 'baseline ran without the skill, current ran with it'],
  ['none', undefined, 'baseline ran without the skill, current ran with it'],
  ['installed', 'none', 'baseline ran with the skill, current ran without it'],
  [undefined, 'none', 'baseline ran with the skill, current ran without it'],
] as const) {
  test(`comparison of skill mode ${previous} to ${current} is labelled as with/without skill`, () => {
    // Given
    const before = runWithSkillMode(previous);
    const after = runWithSkillMode(current);

    // When
    const { limitations } = compareResults(before, after);

    // Then
    assert.ok(
      limitations.includes(
        `With/without-skill comparison: ${expected}; changes reflect the skill's presence, not an edit to it`,
      ),
    );
    assert.ok(limitations.includes('Runtime settings differ'));
  });
}

for (const [previous, current] of [
  [undefined, undefined],
  [undefined, 'installed'],
  ['installed', undefined],
  ['installed', 'installed'],
  ['none', 'none'],
] as const) {
  test(`comparison of skill mode ${previous} to ${current} adds no limitation`, () => {
    // Given
    const before = runWithSkillMode(previous);
    const after = runWithSkillMode(current);

    // When
    const { limitations } = compareResults(before, after);

    // Then
    assert.ok(!limitations.some((x) => x.includes('skill')));
    assert.ok(!limitations.includes('Runtime settings differ'));
  });
}

const runWithChecksMode = (checksMode?: string) => {
  const value = run();

  if (checksMode) {
    value.settings.checks_mode = checksMode;
  }

  return value;
};

for (const [previous, current, side] of [
  ['skipped', 'run', 'baseline'],
  ['skipped', undefined, 'baseline'],
  ['run', 'skipped', 'current'],
  [undefined, 'skipped', 'current'],
] as const) {
  test(`comparison of checks mode ${previous} to ${current} notes the skipped checks`, () => {
    // Given
    const before = runWithChecksMode(previous);
    const after = runWithChecksMode(current);

    // When
    const { limitations } = compareResults(before, after);

    // Then
    assert.ok(
      limitations.includes(
        `Checks were skipped in the ${side} run; checks changes are not comparable`,
      ),
    );
    assert.ok(limitations.includes('Runtime settings differ'));
  });
}

for (const [previous, current] of [
  [undefined, undefined],
  [undefined, 'run'],
  ['run', undefined],
  ['skipped', 'skipped'],
] as const) {
  test(`comparison of checks mode ${previous} to ${current} adds no limitation`, () => {
    // Given
    const before = runWithChecksMode(previous);
    const after = runWithChecksMode(current);

    // When
    const { limitations } = compareResults(before, after);

    // Then
    assert.ok(!limitations.some((x) => x.includes('Checks')));
    assert.ok(!limitations.includes('Runtime settings differ'));
  });
}
