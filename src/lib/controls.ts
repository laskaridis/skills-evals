/**
 * Loads a suite's optional judge controls: each controls.yml declaration
 * paired with the specimen output in its fixture folder.
 *
 * @module
 */

import type {
  ControlCases,
  ControlDeclaration,
} from './control-declarations.ts';
import * as fs from 'node:fs/promises';
import path from 'node:path';
import { parse } from 'yaml';
import { validateControls } from './control-declarations.ts';
import { files, nonempty, optionalStat } from './utils.ts';

/** A judge control: a specimen output plus the verdicts the judge must reach. */
export interface Control extends ControlDeclaration {
  generatedFiles: Record<string, string>;
  finalResponse: string;
}

/**
 * Loads and validates the suite's optional judge-controls/, pairing each
 * controls.yml declaration with its fixture folder.
 * @param suite Path to the suite directory.
 * @param cases The suite's cases; controls must name one and its requirements.
 * @returns The controls, or null when judge-controls/ is absent.
 * @throws When declarations are invalid or fixtures are missing or unexpected.
 */
export async function loadJudgeControls(
  suite: string,
  cases: ControlCases,
): Promise<Control[] | null> {
  const root = path.join(suite, 'judge-controls');
  const stat = await optionalStat(root);

  if (!stat) {
    return null;
  }

  if (!stat.isDirectory()) {
    throw new Error(`Expected ordinary directory: ${root}`);
  }

  const declarations = validateControls(
    await _readControlsFile(path.join(root, 'controls.yml')),
    cases,
  );
  const fixtures = path.join(root, 'fixtures');
  const ids = declarations.map((d) => d.id);
  const folders = (await _listEntriesIfPresent(fixtures)).map((entry) => {
    if (!entry.isDirectory() || !ids.includes(entry.name)) {
      throw new Error(
        `Fixture without a control: ${path.join(fixtures, entry.name)}`,
      );
    }

    return entry.name;
  });
  const controls: Control[] = [];

  for (const declaration of declarations) {
    if (!folders.includes(declaration.id)) {
      throw new Error(`Control without a fixture folder: ${declaration.id}`);
    }

    controls.push({
      ...declaration,
      ...(await _readFixture(path.join(fixtures, declaration.id))),
    });
  }

  return controls;
}

async function _readControlsFile(file: string) {
  if (!(await optionalStat(file))?.isFile()) {
    throw new Error(`Expected ordinary file: ${file}`);
  }

  try {
    return parse(await fs.readFile(file, 'utf8'));
  } catch (error: any) {
    throw new Error(`Invalid YAML in ${file}: ${error.message}`, {
      cause: error,
    });
  }
}

async function _listEntriesIfPresent(directory: string) {
  try {
    return await fs.readdir(directory, { withFileTypes: true });
  } catch (error: any) {
    if (error.code === 'ENOENT') {
      return [];
    }

    throw error;
  }
}

async function _readOutputFiles(directory: string) {
  const generatedFiles: Record<string, string> = {};

  for (const file of await files(directory)) {
    const absolute = path.join(directory, file);

    if (!(await fs.lstat(absolute)).isFile()) {
      throw new Error(`Non-regular skill output file: ${absolute}`);
    }

    generatedFiles[file] = await fs.readFile(absolute, 'utf8');
  }

  return generatedFiles;
}

async function _readFixture(folder: string) {
  let finalResponse: string | null = null;
  let generatedFiles: Record<string, string> = {};

  for (const entry of await _listEntriesIfPresent(folder)) {
    const file = path.join(folder, entry.name);

    if (entry.name === 'final-message.md' && entry.isFile()) {
      finalResponse = await fs.readFile(file, 'utf8');
    } else if (entry.name === 'skill-output-files' && entry.isDirectory()) {
      generatedFiles = await _readOutputFiles(file);
    } else {
      throw new Error(`Unexpected control fixture entry: ${file}`);
    }
  }

  if (!nonempty(finalResponse)) {
    throw new Error(
      `Missing or empty final-message.md: ${path.join(folder, 'final-message.md')}`,
    );
  }

  return { generatedFiles, finalResponse };
}
