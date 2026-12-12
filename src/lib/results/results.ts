/**
 * Defines the results format of a run, as saved in `results.json`, and creates
 * its initial results.
 *
 * @module
 */

import type { Agent } from '../agents/agent.ts';
import type { CaseResult } from '../run/case.ts';
import type { CalibrationResult } from '../judge/calibration.ts';
import type { JsonRecord } from '../utils.ts';
import { gitState } from '../git.ts';
import { TIMEOUT, type ExecutionOptions } from '../agents/execution.ts';

/** Persisted result of a run. `format_version` is the version of this format, currently 3. */
export interface RunResults {
  format_version: number;
  skill: string;
  cases: CaseResult[];
  run_id?: string;
  selection?: { case: string | null };
  settings: JsonRecord;
  /** Git state of the project directory the run started from. */
  harness_git?: { commit: string | null; dirty: boolean | null };
  /** Harness package that ran, as `name@version`; absent in older results. */
  harness_version?: string;
  observed_settings?: JsonRecord;
  calibration?: CalibrationResult;
  cancelled?: boolean;
}

/** The run settings that results record. */
export interface ResultsOptions extends ExecutionOptions {
  skillName: string;
  skill: string;
  /** Baseline run: the skill is neither installed nor invoked; skill is ''. */
  noSkill?: boolean;
  /** The suite's checks are not loaded; checks are recorded as skipped. */
  noChecks?: boolean;
  grading: string;
  case?: string;
}

/** What `buildRunResults` needs to know about the run it records. */
export interface RunResultsSource {
  options: ResultsOptions;
  agent: Agent;
  runId: string;
  cliVersion: string;
  /** Project directory the run started from, whose Git state is recorded. */
  repo: string;
  /** Harness package that runs, as `name@version`. */
  harness: string;
}

/** Creates the results of a run before any case has run. */
export function buildRunResults({
  options,
  agent,
  runId,
  cliVersion,
  repo,
  harness,
}: RunResultsSource): RunResults {
  return {
    format_version: RESULTS_VERSION,
    skill: options.skillName,
    run_id: runId,
    selection: { case: options.case ?? null },
    harness_git: gitState(repo),
    harness_version: harness,
    settings: {
      agent: agent.name,
      skill_mode: options.noSkill ? 'none' : 'installed',
      checks_mode: options.noChecks ? 'skipped' : 'run',
      model: options.model,
      judge_model: options.judgeModel,
      reasoning: options.reasoning,
      judge_reasoning: options.judgeReasoning,
      cli_version: cliVersion,
      node_version: process.version,
      platform: `${process.platform}/${process.arch}`,
      timeout_ms: options.timeout ?? TIMEOUT,
      ...agent.settings(),
      runs_per_case: 1,
    },
    cases: [],
  };
}

const RESULTS_VERSION = 3;
