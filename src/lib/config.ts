/**
 * Owns the YAML run configuration files: the project file
 * (`skills-evals.config.yml`), each suite's `config.yml` and `--config FILE`.
 *
 * Responsibilities:
 * - read and validate a config file
 * - map its execution settings to run option names
 * - resolve its paths relative to the file
 *
 * @module
 */

import { readFileSync } from 'node:fs';
import path from 'node:path';
import { parse } from 'yaml';
import { AGENT_NAMES, type AgentName } from './agents.ts';
import { nonempty, object } from './utils.ts';

/**
 * Execution settings from a config file, keyed by run option name. Each is
 * absent when the file does not set it. `skill` is an absolute path.
 */
export interface ExecutionConfig {
  agent?: AgentName;
  model?: string;
  reasoning?: string;
  judgeModel?: string;
  judgeReasoning?: string;
  skill?: string;
}

/**
 * Layout paths from a config file, all absolute. Each is absent when the file
 * does not set it.
 */
export interface PathsConfig {
  /** Directory holding one directory per skill (`<skills>/<skill>/SKILL.md`). */
  skills?: string;
  /** Directory holding one evaluation suite per skill (`<suites>/<skill>/cases/`). */
  suites?: string;
  /** Directory holding the judge's `rubric.md` and `quality.schema.json`. */
  grading?: string;
}

/** Settings read from one config file. */
export interface RunConfig {
  execution: ExecutionConfig;
  paths: PathsConfig;
}

/** File name of the optional project config file in the project directory. */
export const PROJECT_CONFIG_FILE = 'skills-evals.config.yml';

/** File name of the optional config file in each suite directory. */
export const SUITE_CONFIG_FILE = 'config.yml';

/**
 * Reads a config file holding an optional `execution` mapping and, when
 * allowed, an optional `paths` mapping. `execution.skill_dir` and every
 * `paths` value are resolved relative to the file's directory.
 * @param file Path to the config file.
 * @param options `required`: when false, a missing file yields no settings.
 * `paths`: whether the file may set paths. Suite files may not, since the
 * paths locate them.
 * @returns The settings the file sets; none for an empty document or empty
 * mappings.
 * @throws When the file is unreadable (or missing and required), is not valid
 * YAML, or holds unknown keys or invalid values.
 */
export function loadConfigFile(
  file: string,
  { required, paths = false }: { required: boolean; paths?: boolean },
): RunConfig {
  const document = _readConfigFile(file, required);
  const sections = paths ? ['execution', 'paths'] : ['execution'];

  // A missing, empty or all-commented file sets nothing.
  if (document === null) {
    return { execution: {}, paths: {} };
  }

  if (
    !object(document) ||
    Object.entries(document).some(
      ([key, value]) =>
        !sections.includes(key) || (value !== null && !object(value)),
    )
  ) {
    throw new Error(
      `${file} must contain only ${sections.join(' and ')} mappings`,
    );
  }

  return {
    execution: _executionConfig(file, document.execution ?? {}),
    paths: _pathsConfig(file, document.paths ?? {}),
  };
}

const OPTION_NAMES: Record<string, keyof ExecutionConfig> = {
  agent: 'agent',
  agent_model: 'model',
  agent_reasoning: 'reasoning',
  judge_model: 'judgeModel',
  judge_reasoning: 'judgeReasoning',
  skill_dir: 'skill',
};

const PATH_NAMES: string[] = ['skills', 'suites', 'grading'];

function _executionConfig(
  file: string,
  execution: Record<string, unknown>,
): ExecutionConfig {
  const config: ExecutionConfig = {};

  for (const [key, value] of Object.entries(execution)) {
    const name = Object.hasOwn(OPTION_NAMES, key) ? OPTION_NAMES[key] : null;

    if (!name) {
      throw new Error(
        `Unknown key execution.${key} in ${file}; use ${Object.keys(OPTION_NAMES).join(', ')}`,
      );
    }

    if (!nonempty(value)) {
      throw new Error(`execution.${key} in ${file} must be a non-empty string`);
    }

    (config as Record<string, string>)[name] = value;
  }

  if (config.agent && !AGENT_NAMES.includes(config.agent)) {
    throw new Error(
      `Unknown execution.agent in ${file}: ${config.agent}; use ${AGENT_NAMES.join(', ')}`,
    );
  }

  if (config.skill) {
    config.skill = path.resolve(path.dirname(file), config.skill);
  }

  return config;
}

function _pathsConfig(
  file: string,
  paths: Record<string, unknown>,
): PathsConfig {
  const config: Record<string, string> = {};

  for (const [key, value] of Object.entries(paths)) {
    if (!PATH_NAMES.includes(key)) {
      throw new Error(
        `Unknown key paths.${key} in ${file}; use ${PATH_NAMES.join(', ')}`,
      );
    }

    if (!nonempty(value)) {
      throw new Error(`paths.${key} in ${file} must be a non-empty string`);
    }

    config[key] = path.resolve(path.dirname(file), value);
  }

  return config;
}

// Parses the file; null when it is missing and not required, or empty.
function _readConfigFile(file: string, required: boolean): unknown {
  let text: string;

  try {
    text = readFileSync(file, 'utf8');
  } catch (error: any) {
    if (error.code === 'ENOENT' && !required) {
      return null;
    }

    throw new Error(`Cannot read config file ${file}: ${error.message}`, {
      cause: error,
    });
  }

  try {
    return parse(text);
  } catch (error: any) {
    throw new Error(`Invalid YAML in ${file}: ${error.message}`, {
      cause: error,
    });
  }
}
