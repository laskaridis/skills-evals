/**
 * Hashes the live sources a run depends on, so results record exactly which
 * skill and suite inputs produced them.
 *
 * @module
 */

import * as fs from 'node:fs/promises';
import path from 'node:path';
import { sha, snapshot } from './utils.ts';
import { CHECKS_FILES } from './checks.ts';

/**
 * Returns one SHA-256 hash over every file of the skill directory `skill`.
 * @throws When the directory holds a non-regular file.
 */
export async function hashSkill(skill: string): Promise<string> {
  return sha(JSON.stringify(await _hashTree(skill)));
}

/**
 * Returns one SHA-256 hash over the `grading` directory and the suite's
 * `cases/`, optional `judge-controls/`, check hook files and README. Other
 * suite content, such as run artifacts, is ignored.
 * @throws When a hashed input is not an ordinary file.
 */
export async function hashInputs(
  suite: string,
  grading: string,
): Promise<string> {
  return sha(JSON.stringify(await _inputsSnapshot(suite, grading)));
}

const SUITE_FILES = [...CHECKS_FILES, 'README.md'];

// Rejects non-regular files, as copying the inputs into a workspace would.
async function _hashTree(
  root: string,
  prefix = '',
): Promise<Record<string, string>> {
  const hashes: Record<string, string> = {};

  for (const [file, hash] of Object.entries(await snapshot(root))) {
    if (hash === 'NON_REGULAR_FILE') {
      throw new Error(`Non-regular input file: ${path.join(root, file)}`);
    }

    hashes[prefix + file] = hash;
  }

  return hashes;
}

async function _inputsSnapshot(
  suite: string,
  grading: string,
): Promise<Record<string, string>> {
  const controls = path.join(suite, 'judge-controls');
  const hashes = {
    ...(await _hashTree(grading, 'grading/')),
    ...(await _hashTree(path.join(suite, 'cases'), 'cases/')),
    ...(await fs.access(controls).then(
      () => _hashTree(controls, 'judge-controls/'),
      () => ({}),
    )),
  };

  for (const name of SUITE_FILES) {
    try {
      const file = path.join(suite, name);

      if (!(await fs.lstat(file)).isFile()) {
        throw new Error(`Expected ordinary suite file: ${file}`);
      }

      hashes[`suite/${name}`] = sha(await fs.readFile(file));
    } catch (error: any) {
      if (error.code !== 'ENOENT') {
        throw error;
      }
    }
  }

  return hashes;
}
