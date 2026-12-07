/**
 * Command-line interface of the skill evaluation harness (`skills-evals`).
 * The executable entry is `bin.ts`; this module has no import side effects.
 *
 * Responsibilities:
 * - parse arguments and layer config files into run options
 * - locate the skill, the suite and the grading files
 * - run a suite's cases and calibration, then persist results and report
 *
 * @module
 */
import type { Control } from './controls.ts';
import type { CaseDefinition } from './cases.ts';
import type { Transport } from './execution.ts';
import * as fs from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  Command,
  type CommanderError,
  InvalidArgumentError,
  Option,
} from '@commander-js/extra-typings';
import { createCase, loadCases } from './cases.ts';
import { calibrate } from './calibration.ts';
import { loadJudgeControls } from './controls.ts';
import {
  PROJECT_CONFIG_FILE,
  SUITE_CONFIG_FILE,
  loadConfigFile,
  type ExecutionConfig,
  type PathsConfig,
} from './config.ts';
import { loadDeterministicChecksFor } from './checks.ts';
import { AGENT_NAMES, DEFAULT_AGENT, getAgent } from './agents.ts';
import { writeJSON } from './utils.ts';
import {
  compareResults,
  infrastructureFailure,
  observedSettings,
  report,
} from './reporting.ts';
import { preflight, type PreflightOptions } from './preflight.ts';
import {
  buildRunResults,
  type ResultsOptions,
  type RunResults,
} from './results.ts';
import { runCase, type CaseOptions } from './run-case.ts';
import {
  busy,
  printCalibration,
  printCase,
  printHeader,
  printSummary,
} from './ui.ts';

/** Resolved settings for an eval run, including optional injectable transport and checks. */
export interface RunOptions
  extends CaseOptions, PreflightOptions, ResultsOptions {
  create?: boolean;
  help?: boolean;
  /** Config file given by --config; absolute once resolved. */
  config?: string;
  /** Directory holding the skills; `<skillsDir>/<skill>` is the default skill. */
  skillsDir: string;
  /** Directory holding the suites; `<suitesDir>/<skill>` is the suite. */
  suitesDir: string;
}

/** Package root, holding `package.json` and the default `grading/` files. */
const PACKAGE_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
  '..',
);

/** Default layout paths, relative to the project directory. */
const DEFAULT_PATHS = {
  skills: 'skills',
  suites: path.join('evals', 'skills'),
};

/**
 * Parses CLI arguments into run options. Each execution setting comes from
 * the most specific source that sets it: CLI flag, `--config FILE`,
 * `<suites>/<skill>/config.yml`, the project `skills-evals.config.yml`, then
 * the built-in default. Paths (`--skills-dir`, `--suites-dir`,
 * `--grading-dir`) come from a CLI flag, `--config FILE`, the project file,
 * then the defaults `skills/`, `evals/skills/` and the packaged `grading/`.
 * @param argv Arguments after the script name: the skill name, then flags.
 * @param cwd Project directory: holds the project config file, anchors the
 * default paths and resolves relative path flags.
 * @throws When arguments or a config file are invalid, or no model is set.
 */
export function argumentsFor(argv: string[], cwd = process.cwd()): RunOptions {
  const { options: parsed, flagPaths } = _parseArguments(argv, cwd);
  // Config layering below fills the required fields that flags leave unset.
  const options = parsed as RunOptions;

  if (options.help) {
    return options;
  }

  if (!options.skillName) {
    throw new Error('A skill name is required; use --help');
  }

  if (!/^[a-zA-Z0-9][a-zA-Z0-9_-]*$/.test(options.skillName)) {
    throw new Error('Unsafe skill name');
  }

  if (options.config) {
    options.config = path.resolve(cwd, options.config);
  }

  // Loaded before --create so an invalid or missing config fails early.
  const { config, paths, projectFile, skillSource } = _loadConfig(
    cwd,
    options.skillName,
    options.config,
    flagPaths,
  );

  options.skillsDir = paths.skills;
  options.suitesDir = paths.suites;
  options.grading = paths.grading;

  if (options.create) {
    if (!options.case) {
      throw new Error('--create requires --case');
    }

    return options;
  }

  options.agent ??= config.agent ?? DEFAULT_AGENT;
  const model = options.model ?? config.model;

  if (!model) {
    throw new Error(
      '--model is required (or execution.agent_model in a config file); use --help',
    );
  }

  options.model = model;
  options.reasoning ??= config.reasoning ?? 'high';
  options.judgeModel ??= config.judgeModel ?? options.model;
  options.judgeReasoning ??= config.judgeReasoning ?? options.reasoning;

  if (options.noSkill) {
    options.skill = '';
  } else if (options.skill) {
    options.skill = path.resolve(cwd, options.skill);
  } else if (config.skill) {
    // The root config applies to every suite; guard against installing the wrong skill.
    const name = path.basename(config.skill);

    if (skillSource === projectFile && name !== options.skillName) {
      throw new Error(
        `execution.skill_dir in ${skillSource} points to '${name}' but the suite is '${options.skillName}'; use --skill or --no-skill`,
      );
    }

    options.skill = config.skill;
  } else {
    options.skill = path.join(options.skillsDir, options.skillName);
  }

  if (options.compare) {
    options.compare = path.resolve(cwd, options.compare);
  }

  return options;
}

/** A prepared suite run: its options, directories, inputs and results sink. */
export interface SuiteRun {
  // options.signal cancels the run: no new case or calibration starts after it.
  options: RunOptions;
  runtime: string;
  directory: string;
  cases: CaseDefinition[];
  controls: Control[] | null;
  results: RunResults;
  persist: () => Promise<void>;
}

/**
 * Runs the selected cases (then calibration) into `results`, persisting after
 * each step. Never touches `process`: signals and exit codes belong to the
 * caller. Stops starting new work once `options.signal` is aborted.
 */
export async function runSuite({
  options,
  runtime,
  directory,
  cases,
  controls,
  results,
  persist,
}: SuiteRun): Promise<void> {
  const cancelled = () => options.signal?.aborted ?? false;

  for (const item of cases.filter(
    (c) => !options.case || c.id === options.case,
  )) {
    if (cancelled()) {
      break;
    }

    const result = await busy(item.id, () =>
      runCase(options, runtime, directory, item),
    );

    results.cases.push(result);
    printCase(result);
    await persist();
  }

  if (options.calibrate && !cancelled()) {
    const selected =
      controls && options.case
        ? controls.filter((c) => c.caseId === options.case)
        : controls;

    results.calibration =
      selected && options.case && selected.length === 0
        ? {
            status: 'unavailable',
            reason: `No judge controls for case ${options.case}.`,
          }
        : await busy('calibration', () =>
            calibrate(options, runtime, directory, cases, selected),
          );
    printCalibration(results.calibration);
  }

  results.cancelled = cancelled() || undefined;
  await persist();
}

/**
 * Runs the CLI: prints help, scaffolds a case (`--create`) or evaluates a
 * suite. Sets `process.exitCode` to 2 on infrastructure failure and 130 when
 * cancelled by SIGINT or SIGTERM.
 * @param argv Arguments after the script name.
 * @param context `cwd`: project directory (see `argumentsFor`); `transport`:
 * optional replacement for spawning the agent CLI, for offline use.
 * @returns The run directory and results; nothing for help or `--create`.
 * @throws On invalid arguments, config or suite inputs, before any model call.
 */
export async function main(
  argv = process.argv.slice(2),
  {
    cwd = process.cwd(),
    transport,
  }: { cwd?: string; transport?: Transport } = {},
) {
  const options = argumentsFor(argv, cwd);

  if (options.help) {
    console.log(_buildProgram().helpInformation());
    return;
  }

  if (options.create) {
    const created = await createCase(
      path.join(options.suitesDir, options.skillName),
      options.case!,
    );

    console.log(`Created ${created}`);
    console.log(
      `Edit prompt.md, expected.md and fixtures/, then run: skills-evals ${options.skillName} --case ${options.case} --model MODEL`,
    );
    return;
  }

  options.transport = transport;
  const agent = getAgent(options.agent);
  const suite = path.join(options.suitesDir, options.skillName);
  const { previous, cliVersion } = await preflight(options, suite);

  const started = Date.now();
  const runId =
    new Date().toISOString().replace(/[:.]/g, '-') + '-' + process.pid;
  const directory = path.join(suite, 'artifacts', runId);

  await fs.mkdir(directory, { recursive: true });
  const cases = await loadCases(suite, options.skillName, agent.skillDir);

  // Everything loads from the live sources; skill_hash and inputs_hash record
  // which versions this run used.
  options.checkCase = options.noChecks
    ? undefined
    : (await loadDeterministicChecksFor(suite))?.checkCase;
  const controls = options.calibrate
    ? await loadJudgeControls(suite, cases)
    : null;
  const results = await buildRunResults({
    options,
    agent,
    runId,
    cliVersion,
    suite,
    repo: cwd,
    harness: HARNESS_VERSION,
  });

  const persist = async () => {
    results.observed_settings = observedSettings(results);

    if (previous) {
      results.comparison = compareResults(previous, results);
    }

    await writeJSON(path.join(directory, 'results.json'), results);
    await fs.writeFile(path.join(directory, 'report.md'), report(results));
  };

  const runtime = await fs.mkdtemp(
    path.join(os.tmpdir(), 'skill-eval-runtime-'),
  );

  const cancellation = new AbortController();
  const onInterrupt = () => cancellation.abort();

  options.signal = cancellation.signal;
  process.once('SIGINT', onInterrupt);
  process.once('SIGTERM', onInterrupt);

  try {
    await agent.prepareRuntime(runtime);

    printHeader(results, directory);
    await persist();

    await runSuite({
      options,
      runtime,
      directory,
      cases,
      controls,
      results,
      persist,
    });

    printSummary(results, directory, Date.now() - started);

    if (results.cancelled) {
      process.exitCode = 130;
    } else if (infrastructureFailure(results)) {
      process.exitCode = 2;
    }

    return { directory, results };
  } finally {
    process.removeListener('SIGINT', onInterrupt);
    process.removeListener('SIGTERM', onInterrupt);
    await fs.rm(runtime, { recursive: true, force: true });
  }
}

const HARNESS_VERSION = _harnessVersion();

/**
 * A flag value, trimmed: rejects a blank value and a missing value that
 * swallowed the next flag.
 */
function _flagValue(value: string) {
  const trimmed = value.trim();

  if (trimmed === '' || trimmed.startsWith('--')) {
    throw new InvalidArgumentError('Value is missing.');
  }

  return trimmed;
}

/** Builds the commander program describing the CLI flags. */
function _buildProgram() {
  const value = <Flags extends string>(flags: Flags, description: string) =>
    new Option(flags, description).argParser(_flagValue);

  return new Command()
    .name('skills-evals')
    .usage('SKILL [options]')
    .description(
      'Evaluate an agent skill on repeatable cases.\nCreate a case: skills-evals SKILL --case CASE_ID --create',
    )
    .argument('[skill]', 'name of the skill and its suite')
    .addOption(value('--model <model>', 'agent model'))
    .addOption(value('--config <file>', 'config file'))
    .addOption(
      new Option('--agent <agent>', 'agent to run').choices(AGENT_NAMES),
    )
    .addOption(value('--skill <dir>', 'skill directory to install'))
    .option('--no-skill', 'run without the skill')
    .option('--no-checks', 'skip the suite checks')
    .addOption(value('--case <id>', 'run (or create) only this case'))
    .addOption(value('--judge-model <model>', 'judge model'))
    .addOption(value('--reasoning <effort>', 'agent reasoning effort'))
    .addOption(value('--judge-reasoning <effort>', 'judge reasoning effort'))
    .addOption(value('--compare <file>', 'results file to compare against'))
    .option('--calibrate', 'calibrate the judge with its controls')
    .option('--create', 'scaffold the case given by --case')
    .addOption(value('--skills-dir <dir>', 'directory holding the skills'))
    .addOption(value('--suites-dir <dir>', 'directory holding the suites'))
    .addOption(value('--grading-dir <dir>', 'directory holding grading files'))
    .option('--help', 'show this help')
    .helpOption(false)
    .allowExcessArguments(false)
    .exitOverride()
    .configureOutput({ writeErr: () => {} });
}

/** Parses the flags into run options and the path overrides they carry. */
function _parseArguments(argv: string[], cwd: string) {
  const program = _buildProgram();
  const given = new Set<string>();

  for (const name of ['skill', 'no-skill']) {
    program.on(`option:${name}`, () => given.add(name));
  }

  try {
    program.parse(argv, { from: 'user' });
  } catch (error) {
    // exitOverride makes commander throw only CommanderError.
    throw new Error((error as CommanderError).message.replace(/^error: /, ''), {
      cause: error,
    });
  }

  if (given.size === 2) {
    throw new Error('--no-skill and --skill are mutually exclusive');
  }

  const flags = program.opts();
  const flagPaths: PathsConfig = {};

  for (const [flag, key] of [
    ['skillsDir', 'skills'],
    ['suitesDir', 'suites'],
    ['gradingDir', 'grading'],
  ] as const) {
    if (flags[flag]) {
      flagPaths[key] = path.resolve(cwd, flags[flag]);
    }
  }

  const options = {
    skillName: program.args[0],
    agent: flags.agent,
    model: flags.model,
    config: flags.config,
    skill: typeof flags.skill === 'string' ? flags.skill : undefined,
    noSkill: flags.skill === false || undefined,
    noChecks: flags.checks === false || undefined,
    case: flags.case,
    judgeModel: flags.judgeModel,
    reasoning: flags.reasoning,
    judgeReasoning: flags.judgeReasoning,
    compare: flags.compare,
    calibrate: flags.calibrate === true,
    create: flags.create,
    help: flags.help,
  } satisfies Partial<RunOptions>;

  return { options, flagPaths };
}

/**
 * Merges config layers per key, least to most specific: the project file, the
 * suite file, then the --config file (which must exist). Paths come from the
 * project and --config files, then `flagPaths`; the suite file is located by
 * them, so it cannot set paths.
 * @returns The merged settings, the resolved paths, the project file and the
 * file that supplied skill_dir.
 */
function _loadConfig(
  cwd: string,
  skillName: string,
  explicit: string | undefined,
  flagPaths: PathsConfig,
) {
  const projectFile = path.join(cwd, PROJECT_CONFIG_FILE);
  const project = loadConfigFile(projectFile, { required: false, paths: true });
  const custom = explicit
    ? loadConfigFile(explicit, { required: true, paths: true })
    : null;
  const paths = {
    skills: path.resolve(cwd, DEFAULT_PATHS.skills),
    suites: path.resolve(cwd, DEFAULT_PATHS.suites),
    grading: path.join(PACKAGE_ROOT, 'grading'),
    ...project.paths,
    ...custom?.paths,
    ...flagPaths,
  };
  const suiteFile = path.join(paths.suites, skillName, SUITE_CONFIG_FILE);
  const layers = [
    { file: projectFile, execution: project.execution },
    {
      file: suiteFile,
      execution: loadConfigFile(suiteFile, { required: false }).execution,
    },
    ...(custom ? [{ file: explicit!, execution: custom.execution }] : []),
  ];
  let config: ExecutionConfig = {};
  let skillSource = '';

  for (const { file, execution } of layers) {
    if (execution.skill) {
      skillSource = file;
    }

    config = { ...config, ...execution };
  }

  return { config, paths, projectFile, skillSource };
}

// Identifies the harness code by package name and version.
function _harnessVersion() {
  const pkg = JSON.parse(
    readFileSync(path.join(PACKAGE_ROOT, 'package.json'), 'utf8'),
  );

  return `${pkg.name}@${pkg.version}`;
}
