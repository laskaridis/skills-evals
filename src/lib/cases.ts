/**
 * Owns a suite's on-disk case format: loads and validates cases and scaffolds
 * new ones.
 *
 * @module
 */

import * as fs from 'node:fs/promises';
import path from 'node:path';
import { listFixtureFiles } from './case-fixtures.ts';
import { parseChecklist } from './checklist.ts';
import { nonempty, sha, snapshot } from './utils.ts';

/** A single expected behavior of a case, identified by a stable `id`. */
export interface Requirement {
  id: string;
  text: string;
}

/** A test case loaded from disk: its prompt, fixtures and graded requirements. */
export interface CaseDefinition {
  id: string;
  fixtures: string;
  fixtureFiles: string[];
  prompt: string;
  requirements: Requirement[];
  expectedMarkdown?: string;
  inputHash: string;
}

/**
 * Loads and validates the cases under `<suite>/cases`, sorted by ID.
 * @param suite Path to the suite directory.
 * @param skill Name of the skill under test; must be a safe identifier.
 * @param skillDir Where the skill is installed in a case workspace; fixtures
 * must not collide with it.
 * @returns At least one case, each with its prompt, fixtures and checklist.
 * @throws When the layout, a fixture path or a checklist is invalid.
 */
export async function loadCases(
  suite: string,
  skill: string,
  skillDir = '.agents/skills',
): Promise<CaseDefinition[]> {
  if (!identifier.test(skill)) {
    throw new Error(`Unsafe skill name: ${skill}`);
  }

  const root = path.join(suite, 'cases');

  await _assertOrdinaryDirectory(root);
  const cases: CaseDefinition[] = [];

  for (const entry of (await fs.readdir(root, { withFileTypes: true })).sort(
    (a, b) => (a.name < b.name ? -1 : 1),
  )) {
    if (!identifier.test(entry.name) || !entry.isDirectory()) {
      throw new Error(
        `Expected safe case directory: ${path.join(root, entry.name)}`,
      );
    }

    cases.push(
      await _loadCase(path.join(root, entry.name), `${skillDir}/${skill}`),
    );
  }

  if (!cases.length) {
    throw new Error(`No cases in ${root}`);
  }

  return cases;
}

/**
 * Scaffolds a new case with placeholder prompt, checklist and fixtures.
 * @param suite Path to an existing suite directory; `cases/` is created if absent.
 * @param caseId Case directory name; must be a safe identifier.
 * @returns The path of the new case directory.
 * @throws When the ID is unsafe, the suite is missing or the case exists. A
 * partially scaffolded case is removed on failure.
 */
export async function createCase(suite: string, caseId: string) {
  if (!identifier.test(caseId)) {
    throw new Error(`Unsafe case name: ${caseId}`);
  }

  await _assertOrdinaryDirectory(suite);

  const cases = path.join(suite, 'cases');
  const target = path.join(cases, caseId);

  await fs.mkdir(cases, { recursive: true });

  try {
    await fs.mkdir(target);
  } catch (error: any) {
    if (error.code === 'EEXIST') {
      throw new Error(`Case already exists: ${target}`, { cause: error });
    }

    throw error;
  }

  // The target is ours from here on, so remove it if scaffolding fails.
  try {
    await fs.mkdir(path.join(target, 'fixtures'));
    await fs.writeFile(path.join(target, 'fixtures', '.gitkeep'), '');
    await fs.writeFile(
      path.join(target, 'prompt.md'),
      "Describe the user's task here.\n",
    );
    await fs.writeFile(
      path.join(target, 'expected.md'),
      '- [requirement_id] Describe what the judge should verify.\n',
    );
  } catch (error) {
    await fs.rm(target, { recursive: true, force: true });
    throw error;
  }

  return target;
}

const identifier = /^[a-zA-Z0-9][a-zA-Z0-9_-]*$/;

async function _loadCase(
  directory: string,
  installedSkill: string,
): Promise<CaseDefinition> {
  const fixtures = path.join(directory, 'fixtures');

  await _assertOrdinaryDirectory(fixtures);
  const fixtureFiles = await listFixtureFiles(fixtures, installedSkill);
  const prompt = await _readOptionalText(path.join(directory, 'prompt.md'));
  const expectedMarkdown = await _readOptionalText(
    path.join(directory, 'expected.md'),
  );
  const id = path.basename(directory);

  if (prompt === null || expectedMarkdown === null) {
    throw new Error(`Case ${id} requires prompt.md and expected.md`);
  }

  return {
    id,
    fixtures,
    fixtureFiles,
    prompt,
    expectedMarkdown,
    requirements: parseChecklist(
      expectedMarkdown,
      path.join(directory, 'expected.md'),
    ),
    inputHash: sha(JSON.stringify(await snapshot(directory))),
  };
}

async function _assertOrdinaryDirectory(file: string) {
  let stat;

  try {
    stat = await fs.lstat(file);
  } catch {
    throw new Error(`Missing directory: ${file}`);
  }

  if (!stat.isDirectory()) {
    throw new Error(`Expected ordinary directory: ${file}`);
  }
}

async function _readOptionalText(file: string) {
  let stat;

  try {
    stat = await fs.lstat(file);
  } catch (error: any) {
    if (error.code === 'ENOENT') {
      return null;
    }

    throw error;
  }

  if (!stat.isFile()) {
    throw new Error(`Expected ordinary file: ${file}`);
  }

  const text = await fs.readFile(file, 'utf8');

  if (!nonempty(text)) {
    throw new Error(`Empty file: ${file}`);
  }

  return text;
}
