import test from 'node:test';
import assert from 'node:assert/strict';

import {
  MAX_TRIALS,
  MIN_TRIALS,
  PlanLinkError,
  buildAssumptionNote,
  buildDecisionRule,
  buildHypothesis,
  buildPlanningTable,
  buildProtocolText,
  buildShareUrl,
  buildValidityChecks,
  decodePlan,
  encodePlan,
  formatNumber,
  parseDecimal,
  planFromHash,
  sampleSizePerCondition,
  validatePlan,
} from './logic.mjs';

const HAPPY = {
  question: 'Does a 10-minute walk before a quiz improve recall?',
  conditionA: 'Sit quietly for 10 minutes',
  conditionB: 'Walk for 10 minutes',
  outcome: 'Quiz score',
  unit: 'points',
  sigma: 8,
  delta: 4,
  direction: 'higher',
};

function b64url(value) {
  return Buffer.from(JSON.stringify(value), 'utf8').toString('base64url');
}

test('sample size matches the known two-sample values', () => {
  assert.equal(sampleSizePerCondition(1, 1).planned, 16);
  assert.equal(sampleSizePerCondition(1, 0.5).planned, 63);
  assert.equal(sampleSizePerCondition(1, 2).planned, 4);
  assert.equal(sampleSizePerCondition(2, 1).planned, 63);
  assert.equal(sampleSizePerCondition(1, 0.1).planned, 200);
  assert.equal(sampleSizePerCondition(1, 0.1).capped, true);
  assert.equal(sampleSizePerCondition(1, 0.1).unclamped, 1570);
});

test('sample size is monotonic in variation and inverse in the target difference', () => {
  const base = sampleSizePerCondition(1, 1).unclamped;
  assert.ok(sampleSizePerCondition(2, 1).unclamped > base);
  assert.ok(sampleSizePerCondition(4, 1).unclamped > sampleSizePerCondition(2, 1).unclamped);
  assert.ok(sampleSizePerCondition(1, 0.5).unclamped > base);
  assert.ok(sampleSizePerCondition(1, 0.25).unclamped > sampleSizePerCondition(1, 0.5).unclamped);
});

test('sample size caps at 200 and floors at 3 without losing the raw value', () => {
  const capped = sampleSizePerCondition(1, 0.05);
  assert.equal(capped.planned, MAX_TRIALS);
  assert.equal(capped.capped, true);
  assert.ok(capped.unclamped > MAX_TRIALS);

  const floored = sampleSizePerCondition(1, 3);
  assert.equal(floored.planned, MIN_TRIALS);
  assert.equal(floored.floored, true);
  assert.equal(floored.capped, false);
});

test('sample size rejects zero, negative, non-finite, and non-number inputs', () => {
  for (const value of [0, -1, NaN, Infinity, '1', null, undefined]) {
    assert.throws(() => sampleSizePerCondition(value, 1), RangeError);
    assert.throws(() => sampleSizePerCondition(1, value), RangeError);
  }
});

test('validatePlan accepts a complete plan and normalizes whitespace', () => {
  const result = validatePlan({
    ...HAPPY,
    question: '  Does a 10-minute walk   before a quiz improve recall?  ',
    conditionA: '  Sit quietly for 10 minutes ',
  });
  assert.equal(result.ok, true);
  assert.equal(result.errors && Object.keys(result.errors).length, 0);
  assert.equal(result.plan.question, HAPPY.question);
  assert.equal(result.plan.conditionA, HAPPY.conditionA);
  assert.equal(result.plan.sigma, 8);
  assert.equal(result.plan.delta, 4);
  assert.equal(result.plan.direction, 'higher');
  assert.equal(result.warnings.length, 0);
});

test('validatePlan accepts decimal strings and rejects non-decimal text', () => {
  const numericStrings = validatePlan({ ...HAPPY, sigma: '8', delta: '4' });
  assert.equal(numericStrings.ok, true);
  assert.equal(numericStrings.plan.sigma, 8);

  for (const bad of ['', 'abc', '1,5', '0x10', 'Infinity', 'NaN', '1.2.3']) {
    const result = validatePlan({ ...HAPPY, sigma: bad });
    assert.equal(result.ok, false);
    assert.match(result.errors.sigma, /positive number/);
  }
});

test('validatePlan reports every missing required field', () => {
  const result = validatePlan({});
  assert.equal(result.ok, false);
  for (const key of ['question', 'conditionA', 'conditionB', 'outcome', 'unit', 'sigma', 'delta']) {
    assert.ok(result.errors[key], `expected an error for ${key}`);
  }
  assert.equal(result.plan, null);
});

test('validatePlan rejects a short question, identical conditions, and overlong text', () => {
  const shortQuestion = validatePlan({ ...HAPPY, question: 'Too short' });
  assert.match(shortQuestion.errors.question, /at least 10/);

  const sameConditions = validatePlan({
    ...HAPPY,
    conditionA: 'Walk',
    conditionB: '  walk  ',
  });
  assert.match(sameConditions.errors.conditionB, /must be different/);

  const longQuestion = validatePlan({ ...HAPPY, question: 'q'.repeat(281) });
  assert.match(longQuestion.errors.question, /under 280/);

  const longCondition = validatePlan({ ...HAPPY, conditionA: 'a'.repeat(81) });
  assert.match(longCondition.errors.conditionA, /under 80/);

  const longUnit = validatePlan({ ...HAPPY, unit: 'u'.repeat(25) });
  assert.match(longUnit.errors.unit, /under 24/);
});

test('validatePlan rejects non-positive and gigantic numbers without NaN leakage', () => {
  for (const value of [0, -4, '0', '-1']) {
    const result = validatePlan({ ...HAPPY, sigma: value });
    assert.equal(result.ok, false);
    assert.match(result.errors.sigma, /positive number/);
    assert.equal(Number.isNaN(result.values.sigma), false);
  }

  const tooLarge = validatePlan({ ...HAPPY, sigma: 1e12 });
  assert.match(tooLarge.errors.sigma, /too large/);

  const tooLargeDelta = validatePlan({ ...HAPPY, delta: 1e12 });
  assert.match(tooLargeDelta.errors.delta, /too large/);

  const tooSmallSigma = validatePlan({ ...HAPPY, sigma: 1e-12 });
  assert.match(tooSmallSigma.errors.sigma, /at least/);

  const tooSmallDelta = validatePlan({ ...HAPPY, delta: 1e-12 });
  assert.match(tooSmallDelta.errors.delta, /at least/);
});

test('validatePlan flags a large target difference and a tiny one', () => {
  const large = validatePlan({ ...HAPPY, sigma: 2, delta: 9 });
  assert.ok(large.warnings.some((warning) => warning.code === 'large-delta'));

  const tiny = validatePlan({ ...HAPPY, sigma: 10, delta: 0.5 });
  assert.ok(tiny.warnings.some((warning) => warning.code === 'small-delta'));
  assert.ok(tiny.warnings.some((warning) => warning.code === 'capped'));
});

test('validatePlan rejects an unknown prediction but defaults an omitted one', () => {
  const omitted = validatePlan({ ...HAPPY, direction: undefined });
  assert.equal(omitted.ok, true);
  assert.equal(omitted.plan.direction, 'higher');

  const bad = validatePlan({ ...HAPPY, direction: 'sideways' });
  assert.equal(bad.ok, false);
  assert.match(bad.errors.direction, /higher, lower, or different/);
});

test('the biggest threat is optional, trimmed, bounded, and shared', () => {
  const blank = validatePlan({ ...HAPPY, threat: undefined });
  assert.equal(blank.ok, true);
  assert.equal(blank.plan.threat, '');

  const filled = validatePlan({ ...HAPPY, threat: '  Students may guess the condition.  ' });
  assert.equal(filled.ok, true);
  assert.equal(filled.plan.threat, 'Students may guess the condition.');
  assert.equal(decodePlan(encodePlan(filled.plan)).threat, 'Students may guess the condition.');

  const tooLong = validatePlan({ ...HAPPY, threat: 'x'.repeat(201) });
  assert.equal(tooLong.ok, false);
  assert.match(tooLong.errors.threat, /under 200/);
});

test('decision rule names the sample, unit, direction, and inconclusive outcome', () => {
  const plan = validatePlan(HAPPY).plan;
  const rule = buildDecisionRule(plan, 63);
  assert.match(rule, /63 observations per condition/);
  assert.match(rule, /126 total/);
  assert.match(rule, /at least 4 points/);
  assert.match(rule, /higher than/);
  assert.match(rule, /95% confidence interval/);
  assert.match(rule, /inconclusive/);

  const different = buildDecisionRule({ ...plan, direction: 'different' }, 16);
  assert.match(different, /either direction/);
  assert.match(different, /at least 4 points/);

  assert.throws(() => buildDecisionRule(plan, 0), RangeError);
  assert.throws(() => buildDecisionRule(plan, 2.5), RangeError);
});

test('hypothesis is generated from the same validated values', () => {
  const plan = validatePlan(HAPPY).plan;
  const hypothesis = buildHypothesis(plan);
  assert.match(hypothesis, /Walk for 10 minutes is compared with Sit quietly/);
  assert.match(hypothesis, /mean Quiz score will be higher/);
  assert.match(hypothesis, /at least 4 points/);

  const lower = buildHypothesis({ ...plan, direction: 'lower' });
  assert.match(lower, /mean Quiz score will be lower/);

  const different = buildHypothesis({ ...plan, direction: 'different' });
  assert.match(different, /mean Quiz score will differ/);
});

test('assumption note is honest about power, normality, and caps', () => {
  const small = buildAssumptionNote(validatePlan(HAPPY).plan, sampleSizePerCondition(1, 1));
  assert.match(small, /95% confidence, 80% power/);
  assert.match(small, /not a guarantee/);
  assert.match(small, /fewer than 30/);

  const large = buildAssumptionNote(validatePlan(HAPPY).plan, sampleSizePerCondition(1, 0.5));
  assert.doesNotMatch(large, /fewer than 30/);

  const capped = buildAssumptionNote(validatePlan(HAPPY).plan, sampleSizePerCondition(1, 0.05));
  assert.match(capped, /caps the plan at 200/);
});

test('validity checks use the student outcomes and conditions', () => {
  const plan = validatePlan(HAPPY).plan;
  const checks = buildValidityChecks(plan);
  assert.equal(checks.length, 6);
  for (const check of checks) {
    assert.ok(check.title.length > 0);
    assert.ok(check.body.length > 0);
  }
  assert.ok(checks.some((check) => check.body.includes('Quiz score')));
  assert.ok(checks.some((check) => check.body.includes('points')));
  assert.ok(checks.some((check) => check.body.includes('walk')) || checks.some((check) => check.body.includes('Walk')));
});

test('planning table shows the expected 4, 16, 63, and capped rows', () => {
  const rows = buildPlanningTable(8);
  assert.equal(rows.length, 4);
  assert.deepEqual(
    rows.map((row) => [row.ratio, row.n, row.capped]),
    [
      [2, 4, false],
      [1, 16, false],
      [0.5, 63, false],
      [0.25, 200, true],
    ],
  );
  assert.equal(rows[3].unclamped, 252);
  assert.deepEqual(buildPlanningTable(0), []);
});

test('protocol text is a complete, honest artifact', () => {
  const plan = validatePlan(HAPPY).plan;
  const size = sampleSizePerCondition(plan.sigma, plan.delta);
  const checks = buildValidityChecks(plan);
  const text = buildProtocolText(plan, size, checks, { generatedAt: '13 Dec 2026' });

  assert.match(text, /TESTABLE — PROTOCOL CARD/);
  assert.match(text, /Generated: 13 Dec 2026/);
  assert.match(text, /Does a 10-minute walk/);
  assert.match(text, /63 observations per condition; 126 total observations/);
  assert.match(text, /at least 4 points/);
  assert.match(text, /Randomize the order/);
  assert.match(text, /BIGGEST THREAT TO VALIDITY\nNot recorded\./);
  assert.match(text, /not a result/);

  const threatened = buildProtocolText(
    { ...plan, threat: 'Students may guess the condition.' },
    size,
    checks,
    { generatedAt: '13 Dec 2026' },
  );
  assert.match(threatened, /BIGGEST THREAT TO VALIDITY\nStudents may guess the condition\./);

  const cappedText = buildProtocolText(
    plan,
    sampleSizePerCondition(1, 0.05),
    checks,
    { generatedAt: '13 Dec 2026' },
  );
  assert.match(cappedText, /Cap note: the formula asks for 6280 per condition/);
});

test('share links round-trip unicode plans through the URL fragment', () => {
  const input = {
    ...HAPPY,
    question: 'Does café lighting change reading speed?',
    conditionA: 'Warm light',
    conditionB: 'Cool light',
    outcome: 'Words per minute',
    unit: 'wpm',
    sigma: 12,
    delta: 6,
    threat: 'Café noise could differ between the two rooms.',
  };
  const plan = validatePlan(input).plan;
  const token = encodePlan(plan);

  assert.match(token, /^[A-Za-z0-9_-]+$/);
  assert.deepEqual(decodePlan(token), plan);

  const payload = JSON.parse(Buffer.from(token, 'base64url').toString('utf8'));
  assert.equal(payload.v, 2);
  assert.equal(payload.t, 'Café noise could differ between the two rooms.');

  const url = buildShareUrl('https://example.test/app?x=1#old', plan);
  assert.ok(url.startsWith('https://example.test/app?x=1#p='));
  assert.deepEqual(planFromHash(url.slice(url.indexOf('#'))), plan);
  assert.equal(planFromHash('#something-else'), null);
});

test('damaged, oversized, and wrong-version links fail with a recoverable error', () => {
  assert.throws(() => decodePlan(''), PlanLinkError);
  assert.throws(() => decodePlan('not base64!!'), PlanLinkError);
  assert.throws(() => decodePlan('abc'), PlanLinkError);
  assert.throws(() => decodePlan('A'.repeat(5000)), PlanLinkError);
  assert.throws(() => planFromHash('#p=bad'), PlanLinkError);

  const wrongVersion = b64url({ v: 3, q: HAPPY.question, a: 'A', b: 'B', o: 'O', u: 'u', s: 1, d: 0.5, dir: 'higher' });
  assert.throws(() => decodePlan(wrongVersion), /different version/);

  const badThreat = b64url({ v: 2, q: HAPPY.question, a: 'A', b: 'B', o: 'O', u: 'u', s: 1, d: 0.5, t: 42, dir: 'higher' });
  assert.throws(() => decodePlan(badThreat), /invalid threat/);

  const missing = b64url({ v: 1, q: HAPPY.question, b: 'B', o: 'O', u: 'u', s: 1, d: 0.5, dir: 'higher' });
  assert.throws(() => decodePlan(missing), /missing condition A/);

  const stringNumber = b64url({ v: 1, q: HAPPY.question, a: 'A', b: 'B', o: 'O', u: 'u', s: '1', d: 0.5, dir: 'higher' });
  assert.throws(() => decodePlan(stringNumber), /invalid typical variation/);
});

test('version 1 links still open with an empty optional threat', () => {
  const v1 = b64url({
    v: 1,
    q: HAPPY.question,
    a: HAPPY.conditionA,
    b: HAPPY.conditionB,
    o: HAPPY.outcome,
    u: HAPPY.unit,
    s: HAPPY.sigma,
    d: HAPPY.delta,
    dir: HAPPY.direction,
  });
  const decoded = decodePlan(v1);
  assert.equal(decoded.threat, '');
  assert.equal(decoded.question, HAPPY.question);
});

test('decoding ignores extra and prototype-shaped keys', () => {
  const payload = JSON.parse(
    '{"v":1,"q":"Does a 10-minute walk before a quiz improve recall?","a":"Sit quietly","b":"Walk","o":"Quiz score","u":"points","s":8,"d":4,"dir":"higher","admin":true,"__proto__":{"polluted":true}}',
  );
  const decoded = decodePlan(b64url(payload));

  assert.equal(decoded.question, HAPPY.question);
  assert.equal(Object.prototype.hasOwnProperty.call(decoded, '__proto__'), false);
  assert.equal(Object.prototype.hasOwnProperty.call(decoded, 'admin'), false);
  assert.equal({}.polluted, undefined);
});

test('parseDecimal is strict about locale commas and non-finite values', () => {
  assert.equal(parseDecimal('8'), 8);
  assert.equal(parseDecimal(' 0.5 '), 0.5);
  assert.equal(parseDecimal('1e-3'), 0.001);
  assert.equal(parseDecimal('-2'), -2);
  assert.equal(parseDecimal(''), null);
  assert.equal(parseDecimal('abc'), null);
  assert.equal(parseDecimal('1,5'), null);
  assert.equal(parseDecimal('Infinity'), null);
  assert.equal(parseDecimal(true), null);
});

test('formatNumber keeps display values short and deterministic', () => {
  assert.equal(formatNumber(4), '4');
  assert.equal(formatNumber(0.1 + 0.2), '0.3');
  assert.equal(formatNumber(2000.123456), '2000.1235');
  assert.equal(formatNumber(0.000001), '1.00e-6');
  assert.equal(formatNumber(NaN), '—');
  assert.equal(formatNumber(Infinity), '—');
});
