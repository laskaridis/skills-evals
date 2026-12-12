/**
 * Tests creating the initial results of a run.
 *
 * @module
 */

import { test, type TestContext } from 'vitest';
import assert from 'node:assert/strict';
import path from 'node:path';
import type { RunOptions } from '../../src/lib/cli/arguments.ts';
import { buildRunResults } from '../../src/lib/results/results.ts';
import { TIMEOUT } from '../../src/lib/agents/execution.ts';
import { getAgent } from '../../src/lib/agents/registry.ts';
import { temporary, fixture } from '../helpers.ts';

async function _liveRun(t: TestContext, overrides: Partial<RunOptions> = {}) {
  const root = await temporary(t);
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
      repo: root,
      harness: 'skills-evals@1.2.3',
    });
}

test('buildRunResults records identity, selection and settings of the run', async (t) => {
  // Given
  const build = await _liveRun(t);

  // When
  const results = build();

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
  const results = build();

  // Then
  assert.equal(results.settings.timeout_ms, 5000);
});

test('buildRunResults records that the skill was installed', async (t) => {
  // Given
  const build = await _liveRun(t);

  // When
  const results = build();

  // Then
  assert.equal(results.settings.skill_mode, 'installed');
});

test('buildRunResults records a no-skill run', async (t) => {
  // Given
  const build = await _liveRun(t, { skill: '', noSkill: true });

  // When
  const results = build();

  // Then
  assert.equal(results.settings.skill_mode, 'none');
});

test('buildRunResults records that the suite checks ran', async (t) => {
  // Given
  const build = await _liveRun(t);

  // When
  const results = build();

  // Then
  assert.equal(results.settings.checks_mode, 'run');
});

test('buildRunResults records a no-checks run', async (t) => {
  // Given
  const build = await _liveRun(t, { noChecks: true });

  // When
  const results = build();

  // Then
  assert.equal(results.settings.checks_mode, 'skipped');
});
