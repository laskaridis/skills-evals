/**
 * Commander definition of the `skills-evals` flags, shared by argument
 * parsing and the help text.
 *
 * @module
 */
import {
  Command,
  InvalidArgumentError,
  Option,
} from '@commander-js/extra-typings';
import { AGENT_NAMES } from './agents.ts';

/**
 * Builds a fresh commander program describing the CLI flags. It throws
 * instead of exiting and writes no error output, leaving both to the caller.
 */
export function buildProgram() {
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

function _flagValue(value: string) {
  const trimmed = value.trim();

  // A value starting with -- is the next flag, swallowed for a missing value.
  if (trimmed === '' || trimmed.startsWith('--')) {
    throw new InvalidArgumentError('Value is missing.');
  }

  return trimmed;
}
