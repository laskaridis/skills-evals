/**
 * Merges the project, suite and `--config` files into one execution config
 * and resolves the layout paths.
 *
 * @module
 */
import path from 'node:path';
import {
  PROJECT_CONFIG_FILE,
  SUITE_CONFIG_FILE,
  loadConfigFile,
  type ExecutionConfig,
  type PathsConfig,
} from './config.ts';
import { PACKAGE_ROOT } from '../package.ts';

/**
 * Merges config layers per key, least to most specific: the project file, the
 * suite file, then the `--config` file (which must exist). Paths come from the
 * defaults, the project and `--config` files, then `flagPaths`; the suite file
 * is located by them, so it cannot set paths.
 * @param cwd Project directory: holds the project file and anchors the default paths.
 * @param skillName Name of the suite whose config file is a layer.
 * @param explicit Absolute path of the `--config` file, if given.
 * @param flagPaths Absolute paths given by CLI flags.
 * @returns The merged settings, the resolved paths, the project file and the
 * file that supplied skill_dir (empty when none did).
 * @throws When a config file is invalid, or the `--config` file is missing.
 */
export function loadConfigLayers(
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
    skills: path.resolve(cwd, 'skills'),
    suites: path.resolve(cwd, 'evals', 'skills'),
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
