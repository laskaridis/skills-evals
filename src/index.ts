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
} from './lib/checks/checks.ts';

export type { RunOptions } from './lib/cli/arguments.ts';

export type { RunResults } from './lib/results/results.ts';

export type { Transport } from './lib/agents/execution.ts';

export {
  exactKeys,
  nonempty,
  object,
  readablePath,
  readJSON,
} from './lib/utils.ts';

export { main } from './lib/cli/cli.ts';
