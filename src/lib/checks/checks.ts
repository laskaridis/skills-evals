/**
 * Defines the contract of a suite's optional deterministic check hook and
 * loads it.
 *
 * @module
 */

import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { optionalStat } from '../utils.ts';

/**
 * Outcome of a case's deterministic checks. 'pass' has no failures, 'fail' has at
 * least one; 'error' when the hook threw or returned an invalid result; 'not_run' is used when checks never ran; 'skipped' when the run
 * was started with --no-checks.
 */
export type CheckStatus = 'pass' | 'fail' | 'error' | 'not_run' | 'skipped';

/** A case's deterministic check outcome and the reasons it failed. */
export interface CheckResult {
  status: CheckStatus;
  failures: string[];
}

/** Input passed to a case's check function: the workspace after the run and the agent's final answer. */
export interface CheckContext {
  caseId: string;
  workspace: string;
  /** Files the agent added, modified or deleted, as sorted paths relative to `workspace`. */
  changedFiles: string[];
  finalResponse: string;
}

/** Deterministic check for a case. Returns a `CheckResult` (sync or async). */
export type CheckCase = (
  context: CheckContext,
) => CheckResult | Promise<CheckResult>;

/**
 * Loads the suite's optional check hook module.
 * @param suite Path to the suite directory.
 * @returns The hook module, or null when the suite has none.
 * @throws When the suite has more than one hook, a hook is not an ordinary
 * file, or it does not export `checkCase`.
 */
export async function loadDeterministicChecksFor(suite: string) {
  const found: { name: string; file: string }[] = [];

  for (const name of CHECKS_FILES) {
    const file = path.join(suite, name);
    const stat = await optionalStat(file);

    if (stat && !stat.isFile()) {
      throw new Error(`Expected ordinary module: ${file}`);
    }

    if (stat) {
      found.push({ name, file });
    }
  }

  if (found.length > 1) {
    throw new Error(
      `Suite has more than one check hook: ${found.map((f) => f.name).join(', ')}`,
    );
  }

  if (!found.length) {
    return null;
  }

  const hooks = await import(pathToFileURL(found[0].file).href);

  if (typeof hooks.checkCase !== 'function') {
    throw new Error(`${found[0].name} must export checkCase`);
  }

  return hooks;
}

// File names a suite's check hook may use. A suite has at most one. TypeScript
// hooks load through Node's type stripping, so they must use erasable syntax.
const CHECKS_FILES = ['checks.ts', 'checks.mts', 'checks.js', 'checks.mjs'];
