/**
 * Runs the few Git commands the harness needs: initializing a workspace
 * repository, detecting files changed in a workspace and recording the state
 * of a checkout.
 *
 * @module
 */

import { spawnSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import path from 'node:path';

/**
 * Creates an empty Git repository in `cwd`.
 * @throws When git is unavailable or fails.
 */
export function gitInit(cwd: string) {
  _git(['init', '--quiet'], cwd);
}

/**
 * Records every file and link under `workTree` as a Git tree in the repository
 * at `gitDir`, creating it if needed. `gitDir` must lie outside `workTree`, so
 * the workspace's own `.git` and anything an agent does to it are not involved.
 * Ignored files and files inside nested repositories are included; every
 * `.git` entry and its contents are not.
 * @returns The tree ID, to pass to `gitChangedFiles`.
 * @throws When git is unavailable or fails.
 */
export function gitTree(workTree: string, gitDir: string): string {
  const env = { GIT_DIR: gitDir, GIT_WORK_TREE: workTree };

  _git(['init', '--quiet'], workTree, env);
  _git(['read-tree', '--empty'], workTree, env);
  // `git add` stops at nested repositories, so list the files ourselves.
  _git(
    ['update-index', '--add', '-z', '--stdin'],
    workTree,
    env,
    _files(workTree).join('\0'),
  );

  return _git(['write-tree'], workTree, env).trim();
}

/**
 * Lists the files added, modified or deleted under `workTree` since `gitTree`
 * returned `tree` for the same `gitDir`, as sorted POSIX paths relative to
 * `workTree`.
 * @throws When git is unavailable or fails.
 */
export function gitChangedFiles(
  workTree: string,
  gitDir: string,
  tree: string,
): string[] {
  const now = gitTree(workTree, gitDir);

  return _git(['diff-tree', '-r', '-z', '--name-only', tree, now], workTree, {
    GIT_DIR: gitDir,
  })
    .split('\0')
    .filter(Boolean)
    .sort();
}

/**
 * Returns the HEAD commit of `cwd` and whether its tree has uncommitted
 * changes; both null when `cwd` is not a Git checkout.
 */
export function gitState(cwd: string) {
  const head = spawnSync('git', ['rev-parse', 'HEAD'], {
    cwd,
    encoding: 'utf8',
  });
  const status = spawnSync('git', ['status', '--porcelain'], {
    cwd,
    encoding: 'utf8',
  });

  if (head.status !== 0 || status.status !== 0) {
    return { commit: null, dirty: null };
  }

  return { commit: head.stdout.trim(), dirty: status.stdout.trim() !== '' };
}

function _files(root: string): string[] {
  return readdirSync(root, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() || entry.isSymbolicLink())
    .map((entry) =>
      path.relative(root, path.join(entry.parentPath, entry.name)),
    )
    .filter((relative) => !relative.split(path.sep).includes('.git'))
    .map((relative) => relative.split(path.sep).join('/'));
}

function _git(args: string[], cwd: string, env = {}, input?: string): string {
  const result = spawnSync('git', args, {
    cwd,
    encoding: 'utf8',
    env: { ...process.env, ...env },
    input,
  });

  if (result.status !== 0) {
    throw new Error(`git ${args[0]}: ${result.stderr || result.error}`);
  }

  return result.stdout;
}
