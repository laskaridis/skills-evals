/**
 * In-process fake transport that stands in for agent and judge CLIs, records
 * each call and can be configured to fail at a given stage.
 *
 * @module
 */

import type { InvocationMode } from '../src/lib/agents/agent.ts';
import type {
  ExecutionOptions,
  Transport,
} from '../src/lib/agents/execution.ts';
import * as fs from 'node:fs/promises';
import path from 'node:path';
import { readJSON, writeJSON, type JsonRecord } from '../src/lib/utils.ts';
import { finding, put } from './helpers.ts';

/** One call the fake transport received. */
export interface TransportCall {
  workspace: string;
  directory: string;
  prompt: string;
  mode: InvocationMode;
  bundle: JsonRecord;
  stage: string;
}

/** Behaviour switches of the fake transport. */
export interface FakeConfig {
  onCall?: (
    call: TransportCall & { options: ExecutionOptions; runtime: string },
  ) => void | Promise<void>;
  [key: string]: any;
}

/**
 * Returns a transport that edits `document.md` as the agent, replies with
 * passing findings as the judge, and appends every call to `calls`.
 */
export function fakeTransport(
  config: FakeConfig = {},
  calls: TransportCall[] = [],
): Transport {
  return async (
    options,
    runtime,
    workspace,
    directory,
    prompt,
    mode: InvocationMode = {},
  ) => {
    const bundle = mode.judge
      ? await readJSON(path.join(workspace, 'bundle.json'))
      : {};
    const stage = bundle?.stage ?? (mode.judge ? 'final' : 'agent');

    calls.push({ workspace, directory, prompt, mode, bundle, stage });
    await fs.mkdir(directory, { recursive: true });
    await config.onCall?.({
      options,
      runtime,
      workspace,
      directory,
      prompt,
      mode,
      bundle,
      stage,
    });

    if (config.throwAt === stage) {
      throw Object.assign(new Error('transport broke'), {
        stack: config.noStack ? undefined : 'transport stack',
      });
    }

    let response;

    if (mode.judge) {
      response =
        config.rawJudge ??
        JSON.stringify(finding(bundle.requirements, config.quality ?? 'pass'));

      if (config.mutateJudge) {
        await put(workspace, 'rubric.md', 'Changed');
      }
    } else {
      if (!config.noEdit) {
        await put(workspace, 'document.md', 'Edited');
      }

      if (config.deleteEvidence) {
        await fs.rm(path.join(workspace, 'document.md'), { force: true });
      }

      response = config.noResponse ? '' : 'Document updated.';
    }

    const result = {
      status:
        config.failAt === stage ? (config.failure ?? 'execution_error') : 'ok',
      session_id: 'exact-session',
      final_response: response,
    };

    await put(directory, 'final.txt', response);
    await put(directory, 'stderr.txt');
    await put(
      directory,
      'trace.jsonl',
      JSON.stringify({ type: 'turn.completed' }),
    );
    await writeJSON(path.join(directory, 'execution.json'), result);
    return result;
  };
}
