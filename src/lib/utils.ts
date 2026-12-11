/**
 * Shared helpers for hashing, JSON, value checks and file trees. Some are part
 * of the public API for suite check hooks.
 *
 * @module
 */

import { createHash } from 'node:crypto';
import * as fs from 'node:fs/promises';
import path from 'node:path';

/** JSON from agent CLI traces and historical results is validated at runtime. */
export type JsonRecord = Record<string, any>;

/**
 * Workspace file snapshot: relative path to the SHA-256 hash of the file's
 * content, or 'NON_REGULAR_FILE' for non-regular entries.
 */
export type Snapshot = Record<string, string>;

/** Returns the hex SHA-256 digest of `data`. */
export const sha = (data: string | Buffer) =>
  createHash('sha256').update(data).digest('hex');

/** Reads and parses a JSON file. The shape `T` is not validated. */
export const readJSON = async <T = JsonRecord>(file: string): Promise<T> =>
  JSON.parse(await fs.readFile(file, 'utf8'));

/** Writes `data` as indented JSON with a trailing newline. */
export const writeJSON = (file: string, data: unknown) =>
  fs.writeFile(file, JSON.stringify(data, null, 2) + '\n');

/** True for a string with at least one non-whitespace character. */
export const nonempty = (value: unknown): value is string =>
  typeof value === 'string' && value.trim().length > 0;

/** True for a plain object value: not null and not an array. */
export const object = (value: unknown): value is JsonRecord =>
  value !== null && typeof value === 'object' && !Array.isArray(value);

/** True for an object whose keys are exactly `keys`, in any order. */
export const exactKeys = (
  value: unknown,
  keys: readonly string[],
): value is JsonRecord =>
  object(value) &&
  Object.keys(value).sort().join('\0') === [...keys].sort().join('\0');

/** Stats a path without following links; null when it does not exist. */
export async function optionalStat(file: string) {
  try {
    return await fs.lstat(file);
  } catch (error: any) {
    if (error.code === 'ENOENT') {
      return null;
    }

    throw error;
  }
}

/**
 * Lists every non-directory entry under `root` as a sorted POSIX path relative
 * to `root`. Links are listed, not followed, since inputs and artifacts must be
 * ordinary files inside their root. The root `.git` is skipped unless
 * `includeGit` is set.
 */
export async function files(
  root: string,
  prefix = '',
  includeGit = false,
): Promise<string[]> {
  const result = [];

  for (const entry of (
    await fs.readdir(path.join(root, prefix), { withFileTypes: true })
  ).sort((a, b) => a.name.localeCompare(b.name))) {
    if (!includeGit && !prefix && entry.name === '.git') {
      continue;
    }

    const relative = prefix ? `${prefix}/${entry.name}` : entry.name;

    if (entry.isDirectory()) {
      result.push(...(await files(root, relative, includeGit)));
    } else {
      result.push(relative);
    }
  }

  return result;
}

/**
 * Hashes every entry under `root` without following links. Compare a snapshot
 * taken before and after a run to find changed, added and removed files.
 */
export async function snapshot(root: string): Promise<Snapshot> {
  const result: Snapshot = {};

  for (const file of await files(root)) {
    const absolute = path.join(root, file);
    const stat = await fs.lstat(absolute);

    result[file] = stat.isFile()
      ? sha(await fs.readFile(absolute))
      : 'NON_REGULAR_FILE';
  }

  return result;
}

/**
 * True when `relative` is a safe POSIX path (no `..`, `.`, empty or absolute
 * parts) naming a readable ordinary file under `root`, with no symlink on the
 * way. Throws when a path part does not exist.
 */
export async function readablePath(root: string, relative: unknown) {
  if (
    !nonempty(relative) ||
    path.posix.isAbsolute(relative) ||
    relative.includes('\\') ||
    relative.split('/').some((part) => part === '..' || part === '.' || !part)
  ) {
    return false;
  }

  let current = root;

  for (const part of relative.split('/')) {
    current = path.join(current, part);

    if ((await fs.lstat(current)).isSymbolicLink()) {
      return false;
    }
  }

  if (!(await fs.stat(current)).isFile()) {
    return false;
  }

  await fs.access(current);
  await fs.readFile(current);

  return true;
}
