/**
 * Turns CLI arguments and the layered config files into resolved run options.
 *
 * @module
 */
import type { CommanderError } from '@commander-js/extra-typings';
import type { PathsConfig } from './config.ts';
import type { CaseOptions } from './run-case.ts';
import type { PreflightOptions } from './preflight.ts';
import type { ResultsOptions } from './results.ts';
import path from 'node:path';
import { DEFAULT_AGENT } from './agents.ts';
import { loadConfigLayers } from './config-layers.ts';
import { buildProgram } from './program.ts';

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
  const { config, paths, projectFile, skillSource } = loadConfigLayers(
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

function _parseArguments(argv: string[], cwd: string) {
  const program = buildProgram();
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
