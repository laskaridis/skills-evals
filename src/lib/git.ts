/**
 * Runs the few Git commands the harness needs: initializing a workspace
 * repository and recording the state of a checkout.
 *
 * @module
 */

import { spawnSync } from 'node:child_process';

/**
 * Creates an empty Git repository in `cwd`.
 * @throws When git is unavailable or fails.
 */
export function gitInit(cwd: string) {
  const result = spawnSync('git', ['init', '--quiet'], {
    cwd,
    encoding: 'utf8',
  });

  if (result.status !== 0) {
    throw new Error(`git init: ${result.stderr || result.error}`);
  }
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
