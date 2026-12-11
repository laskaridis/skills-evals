/**
 * Public API of `@laskaridis/skills-evals`.
 *
 * Responsibilities:
 * - expose the contract and helpers for a suite's deterministic check hook
 * - expose the programmatic entry point and its results format
 *
 * @module
 */

export type {
  CheckCase,
  CheckContext,
  CheckResult,
  CheckStatus,
} from './lib/checks.ts';

export type { Snapshot } from './lib/utils.ts';

export type { RunOptions } from './lib/arguments.ts';

export type { RunResults } from './lib/results.ts';

export type { Transport } from './lib/execution.ts';

export {
  exactKeys,
  nonempty,
  object,
  readablePath,
  readJSON,
  snapshot,
} from './lib/utils.ts';

export { main } from './lib/cli.ts';
