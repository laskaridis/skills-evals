/**
 * Builds minimal results.json values for tests of reporting.
 *
 * @module
 */

/**
 * Returns a fresh run of the `synthetic` skill holding one passing case named
 * `basic` with one `works` requirement.
 */
export const run = (): any => ({
  format_version: 3,
  skill: 'synthetic',
  run_id: 'id',
  settings: { model: 'agent', judge_model: 'judge' },
  cases: [_caseResult()],
});

function _caseResult(): any {
  return {
    case: 'basic',
    input_hash: 'same',
    execution: { status: 'ok', calls: [{}] },
    checks: { status: 'pass', failures: [] },
    judge: {
      status: 'ok',
      verdicts: [{ id: 'works', status: 'pass', evidence: ['output: works'] }],
    },
  };
}
