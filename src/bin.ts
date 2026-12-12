#!/usr/bin/env node
/**
 * Executable entry of `skills-evals`: runs the CLI with the process arguments.
 * Kept apart from `lib/cli/cli.ts` so that suite check hooks importing the package do
 * not wait on this module's top-level await.
 *
 * @module
 */

import { main } from './lib/cli/cli.ts';

await main().catch((error) => {
  console.error(error.stack);
  process.exitCode = 2;
});
