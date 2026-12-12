/**
 * Common contract every agent CLI adapter implements, plus helpers they share.
 *
 * @module
 */

import { spawnSync } from 'node:child_process';
import type { JsonRecord } from '../utils.ts';
import type { Trace } from './trace.ts';

/** Per-call options for a transport. `judge` marks a grading call; `schema` is the output schema to enforce, if any. */
export interface InvocationMode {
  judge?: boolean;
  schema?: string | null;
}

/**
 * Models and reasoning levels of the agent and the judge; adapters pick the pair matching the call.
 *
 * @public
 */
export interface Models {
  model: string;
  judgeModel: string;
  reasoning: string;
  judgeReasoning: string;
}

/** Supported agents that can run a skill or act as judge. */
export type AgentName = 'codex' | 'claude';

/** Adapts one agent CLI: its command line, runtime home, trace format and settings reporting. */
export interface Agent {
  name: AgentName;
  binary: string;
  /** Workspace-relative directory the CLI discovers skills in. */
  skillDir: string;
  skillPrompt(skill: string, prompt: string): string;
  validateReasoning(level: string): void;
  /** Throws when the CLI is unavailable; returns its version string. */
  version(): string;
  /** Prepares the temporary runtime home (authentication, isolation). */
  prepareRuntime(runtime: string): Promise<void>;
  /** Static settings recorded in results.json. */
  settings(): JsonRecord;
  args(
    options: Models,
    runtime: string,
    directory: string,
    mode: InvocationMode,
  ): Promise<{ args: string[]; env: NodeJS.ProcessEnv }>;
  parseTrace(raw: string): Trace;
  observedSettings(
    runtime: string,
    trace: Partial<Pick<Trace, 'session_id' | 'init'>>,
  ): Promise<JsonRecord | null>;
  settingsNote(observed: JsonRecord | null): string;
}

/**
 * Returns the version reported by `binary --version`.
 *
 * @param label CLI name used in the error message.
 * @param binary Executable looked up on PATH.
 * @throws When the CLI is missing or exits non-zero.
 */
export function cliVersion(label: string, binary: string): string {
  const version = spawnSync(binary, ['--version'], { encoding: 'utf8' });

  if (version.status !== 0) {
    throw new Error(
      `${label} CLI unavailable: ${version.error || version.stderr}`,
    );
  }

  return version.stdout.trim();
}
