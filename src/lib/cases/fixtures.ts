/**
 * Validates a case's fixtures tree so it can be copied safely into a
 * workspace next to the installed skill.
 *
 * @module
 */

import * as fs from 'node:fs/promises';
import path from 'node:path';
import { files } from '../utils.ts';

/**
 * Validates a case's fixtures directory and lists its files.
 * @param fixtures Path to an existing fixtures directory.
 * @param installedSkill Workspace-relative path where the skill is installed;
 * no fixture may occupy it or one of its ancestors.
 * @returns Relative POSIX paths of the fixture files, without `.gitkeep` markers.
 * @throws On a `.git` entry, a name with a backslash or line break, a collision
 * with the installed skill, or a symlink or other non-regular file.
 */
export async function listFixtureFiles(
  fixtures: string,
  installedSkill: string,
): Promise<string[]> {
  await _inspect(fixtures, installedSkill);

  return (await files(fixtures)).filter(
    (file) => path.posix.basename(file) !== '.gitkeep',
  );
}

// Walks the tree itself rather than relying on files(), so empty directories
// and .git entries are checked too.
async function _inspect(
  fixtures: string,
  installedSkill: string,
  relative = '',
) {
  for (const item of await fs.readdir(path.join(fixtures, relative), {
    withFileTypes: true,
  })) {
    const name = relative ? `${relative}/${item.name}` : item.name;

    if (
      item.name === '.git' ||
      item.name.includes('\\') ||
      item.name.includes('\n') ||
      item.name.includes('\r') ||
      name === installedSkill ||
      (!item.isDirectory() && installedSkill.startsWith(`${name}/`))
    ) {
      throw new Error(
        `Unsafe fixture path or installed-skill collision: ${path.join(fixtures, name)}`,
      );
    }

    if (item.isDirectory()) {
      await _inspect(fixtures, installedSkill, name);
    } else if (!item.isFile()) {
      throw new Error(`Non-regular fixture file: ${path.join(fixtures, name)}`);
    }
  }
}
