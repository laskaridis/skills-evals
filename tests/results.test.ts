/**
 * Tests creating the initial results of a run and validating saved results.
 *
 * @module
 */

import { test, type TestContext } from 'vitest';
import assert from 'node:assert/strict';
import path from 'node:path';
import type { RunOptions } from '../src/lib/arguments.ts';
import { buildRunResults, normalizeResults } from '../src/lib/results.ts';
import { TIMEOUT } from '../src/lib/execution.ts';
import { getAgent } from '../src/lib/agents.ts';
import { temporary, put, fixture } from './helpers.ts';

async function _liveRun(t: TestContext, overrides: Partial<RunOptions> = {}) {
  const root = await temporary(t);
  const suite = path.join(root, 'evals/skills/synthetic');

  await put(root, 'skill/SKILL.md', '# Synthetic');
  await put(root, 'grading/rubric.md', 'Rubric');
  await put(suite, 'cases/a-first/prompt.md', 'Improve');
  await put(suite, 'checks.ts', 'export const checkCase = () => {};');
  await put(suite, 'README.md', 'Suite');

  const { options } = await fixture(t);
  const runOptions: RunOptions = {
    ...options,
    skillName: 'synthetic',
    skill: path.join(root, 'skill'),
    grading: path.join(root, 'grading'),
    model: 'model-x',
    judgeModel: 'judge-x',
    case: 'a-first',
    ...overrides,
  };

  return () =>
    buildRunResults({
      options: runOptions,
      agent: getAgent('codex'),
      runId: 'run-1',
      cliVersion: 'cli-1',
      suite,
      repo: root,
      harness: 'skills-evals@1.2.3',
    });
}

test('buildRunResults records identity, selection and settings of the run', async (t) => {
  // Given
  const build = await _liveRun(t);

  // When
  const results = await build();

  // Then
  assert.equal(results.format_version, 3);
  assert.equal(results.skill, 'synthetic');
  assert.equal(results.run_id, 'run-1');
  assert.deepEqual(results.selection, { case: 'a-first' });
  assert.deepEqual(results.cases, []);
  assert.equal(results.settings.agent, 'codex');
  assert.equal(results.settings.model, 'model-x');
  assert.equal(results.settings.judge_model, 'judge-x');
  assert.equal(results.settings.cli_version, 'cli-1');
  assert.equal(results.settings.runs_per_case, 1);
  assert.equal(results.settings.timeout_ms, TIMEOUT);
  assert.deepEqual(results.harness_git, { commit: null, dirty: null });
  assert.equal(results.harness_version, 'skills-evals@1.2.3');
});

test('buildRunResults records the time limit set for the run', async (t) => {
  // Given
  const build = await _liveRun(t, { timeout: 5000 });

  // When
  const results = await build();

  // Then
  assert.equal(results.settings.timeout_ms, 5000);
});

test('buildRunResults records that the skill was installed', async (t) => {
  // Given
  const build = await _liveRun(t);

  // When
  const results = await build();

  // Then
  assert.equal(results.settings.skill_mode, 'installed');
  assert.match(results.skill_hash!, /^[0-9a-f]{64}$/);
  assert.match(results.inputs_hash!, /^[0-9a-f]{64}$/);
});

test('buildRunResults records a no-skill run without hashing a skill', async (t) => {
  // Given
  const build = await _liveRun(t, { skill: '', noSkill: true });

  // When
  const results = await build();

  // Then
  assert.equal(results.settings.skill_mode, 'none');
  assert.equal(results.skill_hash, 'none');
});

test('buildRunResults records that the suite checks ran', async (t) => {
  // Given
  const build = await _liveRun(t);

  // When
  const results = await build();

  // Then
  assert.equal(results.settings.checks_mode, 'run');
});

test('buildRunResults records a no-checks run', async (t) => {
  // Given
  const build = await _liveRun(t, { noChecks: true });

  // When
  const results = await build();

  // Then
  assert.equal(results.settings.checks_mode, 'skipped');
});

test('normalization returns current results unchanged', () => {
  // Given
  const current = { format_version: 3, skill: 'synthetic', cases: [] };

  // When
  const normalized = normalizeResults(current);

  // Then
  assert.equal(normalized, current);
});

for (const value of [
  null,
  {},
  { cases: [], format_version: 99 },
  { format_version: 2, skill: 'x', cases: [] },
  {
    format_version: 3,
    skill: 'x',
    cases: [{ case: 'c', execution: {}, checks: {}, judge: {} }],
  },
  { format_version: 3, cases: [] },
  { format_version: 3, skill: 'x', cases: [{}] },
  { format_version: 1, cases: [{}] },
]) {
  test(`unsupported results ${JSON.stringify(value)}`, () => {
    // When
    const act = () => normalizeResults(value);

    // Then
    assert.throws(act);
  });
}
