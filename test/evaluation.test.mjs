import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createEvaluationEnvironment, evaluationScenarios, runEvaluation } from '../scripts/evaluate.mjs';

test('all mandatory demonstrations and resilience cases through HTTP', async (t) => {
  const report = await runEvaluation({
    mode: 'offline',
    scenarios: evaluationScenarios,
    createEnvironment: createEvaluationEnvironment,
  });
  assert.equal(report.summary.mandatory.total, 5);
  for (const result of report.results) {
    await t.test(`${result.id} — ${result.name}`, () => {
      assert.ok(result.passed, result.error);
    });
  }
});
