/**
 * Tests hashing of the skill and suite inputs a run depends on.
 *
 * @module
 */

import { test, type TestContext } from 'vitest';
import assert from 'node:assert/strict';
import * as fs from 'node:fs/promises';
import path from 'node:path';
import { hashInputs, hashSkill } from '../src/lib/run-inputs.ts';
import { temporary, put } from './helpers.ts';

async function _inputsOnDisk(t: TestContext) {
  const root = await temporary(t);
  const suite = path.join(root, 'evals/skills/synthetic');
  const skill = path.join(root, 'skill');
  const grading = path.join(root, 'grading');

  await put(root, 'skill/SKILL.md', '# Synthetic');
  await put(root, 'grading/rubric.md', 'Rubric');
  await put(suite, 'cases/a-first/prompt.md', 'Improve');
  await put(suite, 'checks.ts', 'export const checkCase = () => {};');
  await put(suite, 'README.md', 'Suite');

  return {
    root,
    suite,
    hashes: async () => ({
      skill: await hashSkill(skill),
      inputs: await hashInputs(suite, grading),
    }),
  };
}

test('the skill is hashed apart from the other inputs', async (t) => {
  // Given
  const { hashes, root, suite } = await _inputsOnDisk(t);
  const before = await hashes();

  // When
  await put(root, 'skill/SKILL.md', '# Changed skill');

  const afterSkillChange = await hashes();

  await put(suite, 'cases/a-first/prompt.md', 'Changed prompt');

  const afterCaseChange = await hashes();

  // Then
  assert.match(before.skill, /^[0-9a-f]{64}$/);
  assert.notEqual(afterSkillChange.skill, before.skill);
  assert.equal(afterSkillChange.inputs, before.inputs);
  assert.notEqual(afterCaseChange.inputs, afterSkillChange.inputs);
  assert.equal(afterCaseChange.skill, afterSkillChange.skill);
});

test('hashes are stable and reflect grading and suite file changes', async (t) => {
  // Given
  const { hashes, root, suite } = await _inputsOnDisk(t);
  const before = await hashes();
  const again = await hashes();

  // When
  await put(root, 'grading/rubric.md', 'Changed rubric');

  const afterGradingChange = await hashes();

  await put(suite, 'checks.ts', 'export const checkCase = () => 1;');

  const afterChecksChange = await hashes();

  // Then
  assert.equal(again.inputs, before.inputs);
  assert.equal(again.skill, before.skill);
  assert.notEqual(afterGradingChange.inputs, before.inputs);
  assert.notEqual(afterChecksChange.inputs, afterGradingChange.inputs);
});

test('the inputs hash reflects judge control declaration and fixture changes', async (t) => {
  // Given
  const { hashes, suite } = await _inputsOnDisk(t);
  const before = await hashes();

  // When
  await put(suite, 'judge-controls/controls.yml', 'version: 1');

  const afterDeclaration = await hashes();

  await put(
    suite,
    'judge-controls/fixtures/prepared/final-message.md',
    'Changed',
  );

  const afterFixture = await hashes();

  // Then
  assert.notEqual(afterDeclaration.inputs, before.inputs);
  assert.notEqual(afterFixture.inputs, afterDeclaration.inputs);
});

test('the inputs hash ignores run artifacts stored in the suite', async (t) => {
  // Given
  const { hashes, suite } = await _inputsOnDisk(t);
  const before = await hashes();

  // When
  await put(suite, 'artifacts/old-run/results.json', '{}');

  const after = await hashes();

  // Then
  assert.equal(after.inputs, before.inputs);
});

test('hashing rejects suite files that are not ordinary files', async (t) => {
  // Given
  const { hashes, suite, root } = await _inputsOnDisk(t);

  await fs.rm(path.join(suite, 'README.md'));
  await put(root, 'elsewhere.md', 'Outside');
  await fs.symlink(
    path.join(root, 'elsewhere.md'),
    path.join(suite, 'README.md'),
  );

  // When
  const act = hashes();

  // Then
  await assert.rejects(act, /Expected ordinary suite file/);
});

test('hashing rejects non-regular files in the inputs it hashes', async (t) => {
  // Given
  const { hashes, suite, root } = await _inputsOnDisk(t);

  await put(root, 'elsewhere.md', 'Outside');
  await fs.symlink(
    path.join(root, 'elsewhere.md'),
    path.join(suite, 'cases/a-first/link.md'),
  );

  // When
  const act = hashes();

  // Then
  await assert.rejects(act, /Non-regular input file/);
});
