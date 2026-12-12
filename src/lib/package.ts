/**
 * Facts about the installed harness package: where it lives and its version.
 *
 * @module
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/** Package root, holding `package.json` and the default `grading/` files. */
export const PACKAGE_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
  '..',
);

/** Identifies the harness code as `<package name>@<version>`. */
export const HARNESS_VERSION = _harnessVersion();

function _harnessVersion() {
  const pkg = JSON.parse(
    readFileSync(path.join(PACKAGE_ROOT, 'package.json'), 'utf8'),
  );

  return `${pkg.name}@${pkg.version}`;
}
