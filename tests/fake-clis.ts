/**
 * Fake `codex` and `claude` executables for tests that spawn a real agent CLI
 * process.
 *
 * @module
 */

import * as fs from 'node:fs/promises';
import path from 'node:path';
import { put } from './helpers.ts';

/**
 * Writes a fake `codex` into `root/bin` and returns that directory. Without
 * `body` it saves a response, prints a session trace and writes session
 * context according to `FAKE_CONTEXT`.
 */
export async function fakeCodex(root: string, body = '') {
  const bin = path.join(root, 'bin');
  const file = await put(
    bin,
    'codex',
    `#!${process.execPath}\n${
      body ||
      `
import fs from 'node:fs';
import path from 'node:path';
if (process.argv.includes('--version')) { console.log('fake-codex'); process.exit(0); }
const args = process.argv.slice(2);
if (process.env.FAKE_CODEX_ARGS) fs.writeFileSync(process.env.FAKE_CODEX_ARGS, JSON.stringify(args));
const home = process.env.CODEX_HOME;
const session = 'fake-session';
const mode = process.env.FAKE_CONTEXT || 'full';
if (mode !== 'missing') {
 fs.mkdirSync(path.join(home, 'sessions'), {recursive:true});
 fs.writeFileSync(path.join(home, 'sessions', (mode === 'unmatched' ? 'other' : session) + '.jsonl'),
 mode === 'malformed' ? 'invalid' : JSON.stringify({type: mode === 'none' ? 'other' : 'turn_context', payload: mode === 'empty' ? {} : {model:'observed',effort:'high',sandbox_policy:'workspace-write',approval_policy:'never'}}));
}
fs.writeFileSync(args[args.indexOf('-o')+1], 'Saved response');
console.log(JSON.stringify({type:'thread.started',thread_id:session}));
console.log(JSON.stringify({type:'turn.completed'}));
`
    }`,
  );

  // Extensionless executable is CommonJS, so use a .mjs launcher target.
  await fs.rename(file, file + '.mjs');
  await put(
    bin,
    'codex',
    `#!/bin/sh\nexec '${process.execPath}' '${file}.mjs' "$@"\n`,
  );
  await fs.chmod(file, 0o755);
  return bin;
}

/**
 * Writes a fake `claude` into `root/bin` and returns that directory. It prints
 * a stream-json session and records its arguments in `FAKE_CLAUDE_ARGS`.
 */
export async function fakeClaude(root: string) {
  const bin = path.join(root, 'bin');
  const file = await put(
    bin,
    'claude',
    `#!${process.execPath}
import fs from 'node:fs';
if (process.argv.includes('--version')) { console.log('fake-claude'); process.exit(0); }
const args = process.argv.slice(2);
const schema = args.includes('--json-schema');
console.log(JSON.stringify({type:'system',subtype:'init',session_id:'fake-session',model:'observed',permissionMode:'bypassPermissions'}));
console.log(JSON.stringify({type:'assistant',message:{content:[{type:'text',text:'Working'}]}}));
console.log(JSON.stringify({type:'result',subtype:'success',is_error:false,session_id:'fake-session',usage:{input_tokens:1},result:'Saved response',...(schema ? {structured_output:{findings:[]}} : {})}));
fs.writeFileSync(process.env.FAKE_CLAUDE_ARGS || '/dev/null', JSON.stringify({args, env: process.env.CLAUDE_CONFIG_DIR ?? null}));
`,
  );

  // Extensionless executable is CommonJS, so use a .mjs launcher target.
  await fs.rename(file, file + '.mjs');
  await put(
    bin,
    'claude',
    `#!/bin/sh\nexec '${process.execPath}' '${file}.mjs' "$@"\n`,
  );
  await fs.chmod(file, 0o755);
  return bin;
}
