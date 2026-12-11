/**
 * Builds a case's isolated workspace and reads its files back as judge evidence.
 *
 * @module
 */

import type { CaseDefinition } from './cases.ts';
import * as fs from 'node:fs/promises';
import path from 'node:path';
import { gitInit } from './git.ts';
import { files, readablePath, snapshot, type Snapshot } from './utils.ts';
import { copyTree } from './workspace.ts';

/** A skill to install into a workspace. */
export interface InstalledSkill {
  /** Directory holding the skill. */
  source: string;
  /** Install location, relative to the workspace, using `/` separators. */
  target: string;
}

/**
 * Fills the empty `workspace` with the skill (if given) and the case's fixture
 * files, then makes it a git repository.
 *
 * @returns The snapshot of the workspace before the agent runs.
 */
export async function prepareWorkspace(
  workspace: string,
  item: CaseDefinition,
  skill?: InstalledSkill,
): Promise<Snapshot> {
  if (skill) {
    await copyTree(skill.source, path.join(workspace, skill.target));
  }

  for (const file of item.fixtureFiles) {
    const to = path.join(workspace, file);

    await fs.mkdir(path.dirname(to), { recursive: true });
    await fs.copyFile(path.join(item.fixtures, file), to);
  }

  gitInit(workspace);
  return snapshot(workspace);
}

/**
 * Reads every workspace file except those under `skillTarget`, keyed by relative
 * path. Links and other non-regular or unsafe files get a placeholder text.
 * Edited fixtures are included: protected-input and output-path rules belong to
 * the suite's optional checks, not the harness.
 */
export async function workspaceContents(
  workspace: string,
  skillTarget: string,
): Promise<Record<string, string>> {
  const contents: Record<string, string> = {};
  const installed = `${skillTarget}/`;

  for (const file of await files(workspace)) {
    if (file.startsWith(installed)) {
      continue;
    }

    contents[file] = (await readablePath(workspace, file))
      ? await fs.readFile(path.join(workspace, file), 'utf8')
      : '[non-regular or unsafe artifact]';
  }

  return contents;
}
