/**
 * Defines the results format of a run, as saved in `results.json`, and creates
 * its initial results.
 *
 * @module
 */

import type { Agent } from './agents/agent.ts';
import type { CaseResult } from './run-case.ts';
import type { CalibrationResult } from './calibration.ts';
import type { JsonRecord } from './utils.ts';
import { gitState } from './git.ts';
import { hashInputs, hashSkill } from './run-inputs.ts';
import { TIMEOUT, type ExecutionOptions } from './execution.ts';

/** Persisted result of a run. `format_version` is the version of this format, currently 3. */
export interface RunResults {
  format_version: number;
  skill: string;
  cases: CaseResult[];
  run_id?: string;
  selection?: { case: string | null };
  settings: JsonRecord;
  skill_hash?: string;
  inputs_hash?: string;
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
  /** Live suite directory; `options.skill` and `options.grading` point at live sources. */
  suite: string;
  /** Project directory the run started from, whose Git state is recorded. */
  repo: string;
  /** Harness package that runs, as `name@version`. */
  harness: string;
}

/**
 * Creates the results of a run before any case has run. Reads the skill, grading
 * and suite files to record their hashes.
 *
 * Throws if any hashed input is not an ordinary file.
 */
export async function buildRunResults({
  options,
  agent,
  runId,
  cliVersion,
  suite,
  repo,
  harness,
}: RunResultsSource): Promise<RunResults> {
  const skillHash = options.noSkill ? 'none' : await hashSkill(options.skill);
  const inputsHash = await hashInputs(suite, options.grading);

  return {
    format_version: RESULTS_VERSION,
    skill: options.skillName,
    run_id: runId,
    selection: { case: options.case ?? null },
    skill_hash: skillHash,
    inputs_hash: inputsHash,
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
