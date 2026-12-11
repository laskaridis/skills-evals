/**
 * Copies input trees into case workspaces and archives workspaces as evidence.
 *
 * @module
 */

import * as fs from 'node:fs/promises';
import path from 'node:path';
import { files, sha, writeJSON } from './utils.ts';

/**
 * Copies the directory `source` into `destination`, skipping `.git`.
 * @throws When `source` is not an ordinary directory or holds an entry that is
 * neither a file nor a directory.
 */
export async function copyTree(
  source: string,
  destination: string,
): Promise<void> {
  if (!(await fs.lstat(source)).isDirectory()) {
    throw new Error(`Expected ordinary directory: ${source}`);
  }

  await fs.mkdir(destination, { recursive: true });

  for (const entry of await fs.readdir(source, { withFileTypes: true })) {
    if (entry.name === '.git') {
      continue;
    }

    const from = path.join(source, entry.name);
    const to = path.join(destination, entry.name);

    if (entry.isDirectory()) {
      await copyTree(from, to);
    } else if (entry.isFile()) {
      await fs.copyFile(from, to);
    } else {
      throw new Error(`Non-regular input file: ${from}`);
    }
  }
}

/**
 * Copies the regular files of `source` to `<directory>/<label>` and writes
 * `<directory>/<label>.manifest.json`, recording each entry's type and either
 * its SHA-256 hash or, for a symlink, its target. Links and special files are
 * recorded but not copied.
 */
export async function archiveWorkspace(
  source: string,
  directory: string,
  label: string,
) {
  const destination = path.join(directory, label);
  const manifest: Record<
    string,
    { type: string; sha256?: string; target?: string | null }
  > = {};

  await fs.mkdir(destination, { recursive: true });

  for (const file of await files(source)) {
    const from = path.join(source, file);
    const stat = await fs.lstat(from);

    if (stat.isFile()) {
      const to = path.join(destination, file);

      await fs.mkdir(path.dirname(to), { recursive: true });
      await fs.copyFile(from, to);
      manifest[file] = { type: 'file', sha256: sha(await fs.readFile(from)) };
    } else {
      // Preserve evidence without following or recreating links in the archive.
      manifest[file] = {
        type: stat.isSymbolicLink() ? 'symlink' : 'other',
        target: stat.isSymbolicLink() ? await fs.readlink(from) : null,
      };
    }
  }

  await writeJSON(path.join(directory, `${label}.manifest.json`), manifest);
}
