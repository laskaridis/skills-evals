/**
 * Runs a CLI as a child process, enforces its timeout and cancellation, saves
 * its output and classifies the outcome.
 *
 * @module
 */

import type { Trace } from './agents/trace.ts';
import type { Execution } from './execution.ts';
import { spawn } from 'node:child_process';
import { createWriteStream } from 'node:fs';
import * as fs from 'node:fs/promises';
import path from 'node:path';
import { finished } from 'node:stream/promises';
import { writeJSON } from './utils.ts';

/** How to run and observe one CLI process. */
export interface CaptureOptions {
  cwd: string;
  env: NodeJS.ProcessEnv;
  /** Receives `prompt.txt`, `trace.jsonl`, `stderr.txt`, `final.txt` and `execution.json`. */
  directory: string;
  /** Text sent on stdin. */
  prompt: string;
  /** Time limit in milliseconds. */
  timeout: number;
  /** Converts the raw stdout into a trace. */
  parse: (raw: string) => Trace;
  /** Aborting stops the process. */
  signal?: AbortSignal;
}

/**
 * Runs `command` without a shell and waits for it to exit. On timeout or
 * cancellation the whole process group is terminated, so tool children stop too.
 *
 * @returns The outcome, with `status` 'ok', 'execution_error', 'timeout' or
 *   'cancelled'. Process failures are reported here rather than thrown.
 */
export async function captureProcess(
  command: string,
  args: string[],
  {
    cwd,
    env,
    directory,
    prompt,
    timeout,
    parse,
    signal: runSignal,
  }: CaptureOptions,
): Promise<Execution> {
  await fs.mkdir(directory, { recursive: true });
  await fs.writeFile(path.join(directory, 'prompt.txt'), prompt);
  const stdout = createWriteStream(path.join(directory, 'trace.jsonl'));
  const stderr = createWriteStream(path.join(directory, 'stderr.txt'));
  const started = Date.now();
  let timedOut = false;
  let cancelled = false;
  let spawnError: string | null = null;
  const child = spawn(command, args, {
    cwd,
    env,
    detached: process.platform !== 'win32',
    stdio: ['pipe', 'pipe', 'pipe'],
  });

  const kill = (signal: NodeJS.Signals) => {
    try {
      /* v8 ignore next 3 -- Windows-only; not reachable through invoke() */
      if (process.platform === 'win32') {
        child.kill(signal);
      } else {
        process.kill(-child.pid!, signal);
      }
    } catch {
      /* already exited, or failed to spawn */
    }
  };

  const onInterrupt = () => {
    cancelled = true;
    kill('SIGTERM');
  };

  runSignal?.addEventListener('abort', onInterrupt, { once: true });

  process.once('SIGINT', onInterrupt);
  process.once('SIGTERM', onInterrupt);
  child.stdout.pipe(stdout);
  child.stderr.pipe(stderr);
  /* v8 ignore next 5 -- stdin errors can't be provoked via invoke() */
  child.stdin.on('error', (error) => {
    if ((error as NodeJS.ErrnoException).code !== 'EPIPE') {
      spawnError = error.message;
    }
  });
  child.stdin.end(prompt);
  const timer = setTimeout(() => {
    timedOut = true;
    kill('SIGTERM');
    setTimeout(() => kill('SIGKILL'), 2000);
  }, timeout);
  const { code, signal } = await new Promise<{
    code: number | null;
    signal: NodeJS.Signals | null;
  }>((resolve) => {
    child.once('error', (error) => {
      spawnError = error.message;
    });
    child.once('close', (code, signal) => resolve({ code, signal }));
  });

  clearTimeout(timer);
  // Keep the forced kill scheduled after a timeout, even if the parent exited first.
  // A referenced timer prevents the runner exiting while tool children remain alive.
  process.removeListener('SIGINT', onInterrupt);
  process.removeListener('SIGTERM', onInterrupt);
  runSignal?.removeEventListener('abort', onInterrupt);
  await Promise.all([finished(stdout), finished(stderr)]);
  const { final, ...trace } = parse(
    await fs.readFile(path.join(directory, 'trace.jsonl'), 'utf8'),
  );
  let finalResponse = final ?? trace.messages.at(-1) ?? '';

  // Codex writes final.txt itself (-o); other CLIs report it in the trace.
  if (final === undefined || final === null) {
    try {
      finalResponse = await fs.readFile(
        path.join(directory, 'final.txt'),
        'utf8',
      );
    } catch {
      /* no final.txt: keep the last trace message */
    }
  }

  const status = timedOut
    ? 'timeout'
    : cancelled
      ? 'cancelled'
      : spawnError ||
          code !== 0 ||
          trace.failed ||
          !trace.completed ||
          trace.parse_errors.length
        ? 'execution_error'
        : 'ok';
  const result = {
    status,
    exit_code: code,
    signal,
    spawn_error: spawnError,
    duration_ms: Date.now() - started,
    ...trace,
    final_response: finalResponse,
  };

  await fs.writeFile(path.join(directory, 'final.txt'), finalResponse);
  await writeJSON(path.join(directory, 'execution.json'), result);
  return result;
}
