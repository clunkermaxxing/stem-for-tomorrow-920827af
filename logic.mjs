/**
 * Testable — pure planning logic.
 *
 * No DOM, no network, no storage. Every function here is exercised by
 * logic.test.mjs with known values and property-style checks.
 */

export const SCHEMA_VERSION = 3;

/**
 * Version 1 links predate the optional threat field; version 2 links predate
 * the explicit design field. Both still open with safe defaults.
 */
const SUPPORTED_LINK_VERSIONS = new Set([1, 2, SCHEMA_VERSION]);

/** Two-sided 95% confidence. */
export const Z_975 = 1.959963984540054;
/** 80% power. */
export const Z_80 = 0.8416212335729143;

export const MIN_TRIALS = 3;
export const MAX_TRIALS = 200;

export const LIMITS = Object.freeze({
  question: 280,
  conditionA: 80,
  conditionB: 80,
  outcome: 80,
  unit: 24,
  threat: 200,
});

export const DIRECTIONS = Object.freeze(['higher', 'lower', 'different']);

/** Independent groups are randomised between units; paired is within-unit. */
export const DESIGNS = Object.freeze(['independent', 'paired']);

const DIRECTION_SET = new Set(DIRECTIONS);
const DESIGN_SET = new Set(DESIGNS);
const DECIMAL_RE = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i;

export class PlanLinkError extends Error {
  constructor(message) {
    super(message);
    this.name = 'PlanLinkError';
  }
}

function normalizeText(value) {
  if (typeof value !== 'string') return '';
  return value.replace(/\s+/g, ' ').trim();
}

function toFiniteNumber(value) {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : null;
  }
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (trimmed === '' || !DECIMAL_RE.test(trimmed)) return null;
  const number = Number(trimmed);
  return Number.isFinite(number) ? number : null;
}

/** Parse a user-entered decimal without accepting hex, Infinity, or locale commas. */
export function parseDecimal(value) {
  return toFiniteNumber(value);
}

export function formatNumber(value) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '—';
  if (value !== 0 && Math.abs(value) < 0.0001) return value.toExponential(2);
  const rounded = Math.round(value * 10000) / 10000;
  return String(rounded);
}

function assertPositiveNumber(value, label) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
    throw new RangeError(`${label} must be a positive, finite number.`);
  }
}

/**
 * Observations per condition for a comparison of means.
 *
 * Independent groups: n = 2 * (z_(1-alpha/2) + z_power)^2 * (sigma / delta)^2
 * Paired / repeated measures: n = (z_(1-alpha/2) + z_power)^2 * (sigma_diff / delta)^2
 *
 * `sigma` is the outcome SD for independent groups and the SD of within-pair
 * differences for a paired design. The returned `planned` value is clamped to
 * [MIN_TRIALS, MAX_TRIALS]; `unclamped` and the flags preserve what the formula
 * actually said.
 */
export function sampleSizePerCondition(sigma, delta, design = 'independent') {
  assertPositiveNumber(sigma, 'Standard deviation');
  assertPositiveNumber(delta, 'Smallest difference');
  if (!DESIGN_SET.has(design)) {
    throw new RangeError('Design must be "independent" or "paired".');
  }

  const z = Z_975 + Z_80;
  const groups = design === 'paired' ? 1 : 2;
  const raw = groups * z * z * ((sigma / delta) ** 2);
  if (!Number.isFinite(raw)) {
    throw new RangeError('The ratio between variation and difference is too extreme to plan.');
  }
  const unclamped = Math.ceil(raw);

  return {
    raw,
    unclamped,
    planned: Math.max(MIN_TRIALS, Math.min(MAX_TRIALS, unclamped)),
    capped: unclamped > MAX_TRIALS,
    floored: unclamped < MIN_TRIALS,
  };
}

/**
 * Validate a form-shaped plan and return normalized values plus plain-language
 * errors and warnings. Never throws and never returns NaN/Infinity.
 */
export function validatePlan(raw = {}) {
  const input = raw && typeof raw === 'object' ? raw : {};
  const values = {};
  const errors = {};
  const warnings = [];

  for (const key of ['question', 'conditionA', 'conditionB', 'outcome', 'unit', 'threat']) {
    values[key] = normalizeText(input[key]);
  }

  const rawDirection = normalizeText(input.direction);
  if (rawDirection === '') {
    values.direction = 'higher';
  } else if (DIRECTION_SET.has(rawDirection)) {
    values.direction = rawDirection;
  } else {
    values.direction = 'higher';
    errors.direction = 'Choose whether B will be higher, lower, or different.';
  }

  const rawDesign = normalizeText(input.design);
  if (rawDesign === '') {
    values.design = 'independent';
  } else if (DESIGN_SET.has(rawDesign)) {
    values.design = rawDesign;
  } else {
    values.design = 'independent';
    errors.design = 'Choose independent groups or a paired design.';
  }

  if (values.question === '') {
    errors.question = 'Write the question you want to test.';
  } else if (values.question.length < 10) {
    errors.question = 'Add a little more detail — at least 10 characters.';
  } else if (values.question.length > LIMITS.question) {
    errors.question = `Keep the question under ${LIMITS.question} characters.`;
  }

  for (const key of ['conditionA', 'conditionB']) {
    const label = key === 'conditionA' ? 'A' : 'B';
    if (values[key] === '') {
      errors[key] = `Describe condition ${label}.`;
    } else if (values[key].length > LIMITS[key]) {
      errors[key] = `Keep condition ${label} under ${LIMITS[key]} characters.`;
    }
  }

  if (
    !errors.conditionA &&
    !errors.conditionB &&
    values.conditionA.toLowerCase() === values.conditionB.toLowerCase()
  ) {
    errors.conditionB = 'Conditions A and B must be different.';
  }

  if (values.outcome === '') {
    errors.outcome = 'Name the outcome you will measure.';
  } else if (values.outcome.length > LIMITS.outcome) {
    errors.outcome = `Keep the outcome under ${LIMITS.outcome} characters.`;
  }

  if (values.unit === '') {
    errors.unit = 'Give the unit for the outcome.';
  } else if (values.unit.length > LIMITS.unit) {
    errors.unit = `Keep the unit under ${LIMITS.unit} characters.`;
  }

  if (values.threat.length > LIMITS.threat) {
    errors.threat = `Keep the threat under ${LIMITS.threat} characters.`;
  }

  const sigma = toFiniteNumber(input.sigma);
  const delta = toFiniteNumber(input.delta);

  if (sigma === null || sigma <= 0) {
    errors.sigma = 'Enter a positive standard deviation (SD).';
  } else if (sigma < 1e-9) {
    errors.sigma = 'Enter an SD of at least 0.000000001.';
  } else if (sigma > 1e9) {
    errors.sigma = 'That number is too large for this planner.';
  } else {
    values.sigma = sigma;
  }

  if (delta === null || delta <= 0) {
    errors.delta = 'Enter a positive number for the smallest difference.';
  } else if (delta < 1e-9) {
    errors.delta = 'Enter a value of at least 0.000000001 for the smallest difference.';
  } else if (delta > 1e9) {
    errors.delta = 'That number is too large for this planner.';
  } else {
    values.delta = delta;
  }

  if (Object.keys(errors).length === 0) {
    const size = sampleSizePerCondition(values.sigma, values.delta, values.design);

    if (size.capped) {
      warnings.push({
        code: 'capped',
        message: `The formula asks for ${size.unclamped} observations per condition. This planner caps the card at ${MAX_TRIALS}, so the capped plan is underpowered for the target (below 80% power); increase the smallest difference or reduce the SD.`,
      });
    }
    if (size.floored) {
      warnings.push({
        code: 'floored',
        message: `The formula suggests ${size.unclamped} per condition, fewer than the minimum of ${MIN_TRIALS}. The planner uses ${MIN_TRIALS}, which meets or exceeds the 80% target.`,
      });
    }
    if (values.delta > values.sigma * 4) {
      warnings.push({
        code: 'large-delta',
        message:
          'The difference you want to detect is more than 4× the standard deviation. Check that both numbers use the same unit.',
      });
    }
    if (values.delta < values.sigma * 0.1) {
      warnings.push({
        code: 'small-delta',
        message:
          'The difference you want to detect is less than one-tenth of the standard deviation. That usually needs far more observations than the cap allows.',
      });
    }
  }

  const ok = Object.keys(errors).length === 0;
  return {
    ok,
    values,
    plan: ok ? { ...values } : null,
    errors,
    warnings,
  };
}

export function buildHypothesis(plan) {
  const outcome = plan.outcome || 'the outcome';
  const unit = plan.unit || 'units';
  const phrase =
    plan.direction === 'lower'
      ? 'be lower'
      : plan.direction === 'different'
        ? 'differ'
        : 'be higher';
  const amount = `by at least ${formatNumber(plan.delta)} ${unit}`;

  if (plan.design === 'paired') {
    return `If each participant or unit experiences both ${plan.conditionA} and ${plan.conditionB}, with the order randomized, then the mean within-pair difference in ${outcome} (B minus A) will ${phrase} ${amount}.`;
  }

  return `If ${plan.conditionB} is compared with ${plan.conditionA} across different participants or units, then the mean ${outcome} will ${phrase} ${amount}.`;
}

export function buildDecisionRule(plan, observationsPerCondition) {
  if (!Number.isInteger(observationsPerCondition) || observationsPerCondition < 1) {
    throw new RangeError('observationsPerCondition must be a positive integer.');
  }

  const outcome = plan.outcome || 'the outcome';
  const unit = plan.unit || 'units';
  const total = observationsPerCondition * 2;
  const paired = plan.design === 'paired';

  let threshold;
  if (plan.direction === 'lower') {
    threshold = `${plan.conditionB} is lower than ${plan.conditionA} by at least ${formatNumber(plan.delta)} ${unit}`;
  } else if (plan.direction === 'different') {
    threshold = `the difference in either direction is at least ${formatNumber(plan.delta)} ${unit}`;
  } else {
    threshold = `${plan.conditionB} is higher than ${plan.conditionA} by at least ${formatNumber(plan.delta)} ${unit}`;
  }

  const collect = paired
    ? `Collect ${observationsPerCondition} pairs (${total} observations total) by measuring each participant or unit in both conditions. Randomize the order of A and B separately for each participant.`
    : `Collect ${observationsPerCondition} observations per condition (${total} total) by randomly assigning participants or units to A or B.`;
  const compare = paired
    ? `For each participant or unit, compute ${outcome} in B minus ${outcome} in A, then compare the mean of those within-pair differences.`
    : `Compare the mean ${outcome} in condition A with the mean ${outcome} in condition B.`;

  return `${collect} ${compare} Claim support for the hypothesis only if ${threshold} and the 95% confidence interval for the difference excludes zero. Otherwise report the result as inconclusive — not as evidence that there is no effect.`;
}

export function buildAssumptionNote(plan, size) {
  const power = size.capped ? 'a requested 80% power target' : '80% power';
  const base =
    plan.design === 'paired'
      ? `Planning estimate for a paired design: two-sided 95% confidence, ${power}, the entered SD is the SD of within-pair differences, pairs are independent, and the differences are approximately normal. It is a target, not a guarantee.`
      : `Planning estimate for independent groups: two-sided 95% confidence, ${power}, similar SD in both conditions, independent observations, and an approximately normal outcome (or enough observations for the normal approximation). It is a target, not a guarantee.`;

  const parts = [base];

  if (size.capped) {
    parts.push(
      `The formula asks for ${size.unclamped} per condition; the card caps at ${MAX_TRIALS}, so this plan is underpowered for the target (below 80% power). Increase the smallest difference or reduce the SD.`,
    );
  } else if (size.floored) {
    parts.push(
      `The formula asks for fewer than ${MIN_TRIALS} per condition; the card uses ${MIN_TRIALS}, which meets or exceeds the 80% target.`,
    );
  }

  if (size.planned < 30) {
    parts.push('With fewer than 30 per condition, treat the normal approximation as rough.');
  }

  return parts.join(' ');
}

/**
 * Plain-language instructions for the interval the decision rule asks the
 * student to compute. The app stays a planning tool: these are formulas and a
 * worked illustration at the planned n, not an analysis of collected data.
 */
export function buildCiMethod(plan, size) {
  const n = size.planned;
  const paired = plan.design === 'paired';
  const se = paired ? plan.sigma / Math.sqrt(n) : plan.sigma * Math.sqrt(2 / n);
  const margin = Z_975 * se;
  const center = plan.direction === 'lower' ? -plan.delta : plan.delta;
  const low = center - margin;
  const high = center + margin;
  const seFormula = paired
    ? 'SE = s_diff / sqrt(n), where s_diff is the SD of the within-pair differences and n is the number of pairs'
    : 'SE = sqrt(sA^2/nA + sB^2/nB), using each condition’s SD and number of observations';
  const exclude =
    plan.direction === 'lower'
      ? 'the whole interval is below zero'
      : plan.direction === 'different'
        ? 'the whole interval is above zero or the whole interval is below zero'
        : 'the whole interval is above zero';

  return `Compute the difference between the condition means (B minus A). ${seFormula}. The 95% interval is difference ± 1.96 × SE. At your planned n, if the observed difference were exactly your target and the SD stayed at your estimate, SE ≈ ${formatNumber(se)} ${plan.unit} and the interval would be about [${formatNumber(low)}, ${formatNumber(high)}] ${plan.unit}. Claim support only if ${exclude} and the difference reaches the target in the predicted direction (${formatNumber(plan.delta)} ${plan.unit}). This app does not collect your data; do the arithmetic on paper or in a spreadsheet.`;
}

/** A conditional inputs line so clamped plans never imply 80% power. */
export function buildInputsLine(plan, size) {
  const designLabel = plan.design === 'paired' ? 'paired design' : 'independent groups';
  const sdLabel = plan.design === 'paired' ? 'SD of differences' : 'SD';
  let power;
  if (size.capped) {
    power = `target not met at ${MAX_TRIALS} (underpowered)`;
  } else if (size.floored) {
    power = `≥80% power at the ${MIN_TRIALS} minimum`;
  } else {
    power = '80% power';
  }
  return `${sdLabel} ${formatNumber(plan.sigma)} ${plan.unit} · 95% confidence · ${power} · ${designLabel}`;
}

export function buildValidityChecks(plan) {
  const outcome = plan.outcome || 'the outcome';
  const unit = plan.unit || 'units';
  const a = plan.conditionA || 'condition A';
  const b = plan.conditionB || 'condition B';
  const paired = plan.design === 'paired';

  return [
    paired
      ? {
          title: 'Randomize the order',
          body: `Flip a coin separately for each participant to decide whether ${a} or ${b} comes first. Do not run ${a} for everyone first and ${b} second. If order could matter, balance the sequence across participants.`,
        }
      : {
          title: 'Assign at random',
          body: `Randomly assign each participant or unit to ${a} or ${b} with a coin flip or random list. Do not let people choose their condition, and do not run all ${a} first and all ${b} second.`,
        },
    {
      title: 'Hold everything else constant',
      body: `Measure ${outcome} the same way in both conditions: same instrument, instructions, time of day, and duration.`,
    },
    {
      title: 'Score without knowing the condition',
      body: `Label each observation by code, not condition, and have someone score ${outcome} without seeing the label. If that is impossible, score a random sample twice and check agreement.`,
    },
    {
      title: 'Change one thing',
      body: `The only planned difference between ${a} and ${b} should be the change you are testing.`,
    },
    {
      title: 'Pilot the measurement',
      body: `Measure ${outcome} in ${unit} for 3 observations per condition before the full run. If the measurement is unreliable, fix it before collecting the rest.`,
    },
    {
      title: 'Write down what would change your mind',
      body: 'Before collecting data, note what result would make you abandon the hypothesis. The decision rule above is the minimum.',
    },
  ];
}

export const PLANNING_RATIOS = Object.freeze([2, 1, 0.5, 0.25]);

/**
 * A small table showing how the sample size changes with the target
 * difference, holding the user's variation fixed. The user's actual ratio is
 * inserted as its own row (and marked current) so the table never claims a
 * marker that is missing.
 */
export function buildPlanningTable(sigma, delta, design = 'independent') {
  if (typeof sigma !== 'number' || !Number.isFinite(sigma) || sigma <= 0) {
    return [];
  }
  if (!DESIGN_SET.has(design)) return [];

  const currentRatio =
    typeof delta === 'number' && Number.isFinite(delta) && delta > 0 ? delta / sigma : null;
  const ratios = [...PLANNING_RATIOS];
  if (currentRatio !== null && Number.isFinite(currentRatio)) ratios.push(currentRatio);

  const unique = [];
  for (const ratio of ratios) {
    if (!unique.some((known) => Math.abs(known - ratio) < 1e-9)) unique.push(ratio);
  }
  unique.sort((left, right) => right - left);

  return unique.map((ratio) => {
    const rowDelta = sigma * ratio;
    const size = sampleSizePerCondition(sigma, rowDelta, design);
    return {
      ratio,
      delta: rowDelta,
      n: size.planned,
      unclamped: size.unclamped,
      capped: size.capped,
      current: currentRatio !== null && Math.abs(ratio - currentRatio) < 1e-9,
    };
  });
}

export function buildProtocolText(plan, size, checks, options = {}) {
  const generatedAt = typeof options.generatedAt === 'string' ? options.generatedAt : '';
  const lines = [];
  const push = (line = '') => lines.push(line);

  push('TESTABLE — PROTOCOL CARD');
  if (generatedAt) push(`Generated: ${generatedAt}`);
  push();
  push('QUESTION');
  push(plan.question);
  push();
  push('CONDITIONS');
  push(`A: ${plan.conditionA}`);
  push(`B: ${plan.conditionB}`);
  push(`Design: ${plan.design === 'paired' ? 'paired / repeated measures (same units in both conditions)' : 'independent groups (different units in each condition)'}`);
  push(`Prediction: ${plan.direction === 'lower' ? 'B lower than A' : plan.direction === 'different' ? 'B different from A' : 'B higher than A'}`);
  push();
  push('OUTCOME');
  push(`${plan.outcome} (${plan.unit})`);
  push();
  push('PLAN');
  push(`${size.planned} observations per condition; ${size.planned * 2} total observations.`);
  if (size.capped) {
    push(`Cap note: the formula asks for ${size.unclamped} per condition; this planner caps the plan at ${MAX_TRIALS}, so it is underpowered for the target (below 80% power).`);
  }
  if (size.floored) {
    push(`Minimum note: the formula suggests ${size.unclamped} per condition; the planner uses ${MIN_TRIALS}, which meets or exceeds the 80% target.`);
  }
  push(buildAssumptionNote(plan, size));
  push();
  push('OPERATIONAL HYPOTHESIS');
  push(buildHypothesis(plan));
  push();
  push('DECISION RULE');
  push(buildDecisionRule(plan, size.planned));
  push();
  push('HOW TO CHECK THE RULE');
  push(buildCiMethod(plan, size));
  push();
  push('VALIDITY CHECKS');
  checks.forEach((check, index) => {
    push(`${index + 1}. ${check.title}. ${check.body}`);
  });
  push();
  push('BIGGEST THREAT TO VALIDITY');
  push(plan.threat || 'Not recorded. Name the most likely way this test could mislead you.');
  push();
  push('HONESTY NOTE');
  push('This is a planning estimate, not a result. No observations were collected, and this tool did not upload or store your data on a server.');
  push();

  return `${lines.join('\n').trim()}\n`;
}

function toBase64Url(text) {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(token) {
  if (typeof token !== 'string' || !/^[A-Za-z0-9_-]+$/.test(token)) {
    throw new Error('Invalid base64url token.');
  }
  const padded = token.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (token.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
  return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
}

function own(object, key) {
  return Object.prototype.hasOwnProperty.call(object, key) ? object[key] : undefined;
}

function asString(value, maxLength, label) {
  if (typeof value !== 'string') {
    throw new PlanLinkError(`This plan link is missing ${label}.`);
  }
  const text = normalizeText(value);
  if (text === '' || text.length > maxLength) {
    throw new PlanLinkError(`This plan link has an invalid ${label}.`);
  }
  return text;
}

function asNumber(value, label) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
    throw new PlanLinkError(`This plan link has an invalid ${label}.`);
  }
  return value;
}

function asOptionalString(value, maxLength, label) {
  if (value === undefined) return '';
  if (typeof value !== 'string') {
    throw new PlanLinkError(`This plan link has an invalid ${label}.`);
  }
  const text = normalizeText(value);
  if (text.length > maxLength) {
    throw new PlanLinkError(`This plan link has an invalid ${label}.`);
  }
  return text;
}

export function encodePlan(plan) {
  const result = validatePlan(plan);
  if (!result.ok) {
    throw new PlanLinkError('Only a complete, valid plan can be shared.');
  }
  const p = result.plan;
  const payload = {
    v: SCHEMA_VERSION,
    q: p.question,
    a: p.conditionA,
    b: p.conditionB,
    o: p.outcome,
    u: p.unit,
    s: p.sigma,
    d: p.delta,
    t: p.threat,
    dir: p.direction,
    g: p.design,
  };
  return toBase64Url(JSON.stringify(payload));
}

export function decodePlan(token) {
  if (typeof token !== 'string' || token.length < 1) {
    throw new PlanLinkError('This plan link is empty.');
  }
  if (token.length > 4096) {
    throw new PlanLinkError('This plan link is too long to be a Testable plan.');
  }

  let payload;
  try {
    payload = JSON.parse(fromBase64Url(token));
  } catch {
    throw new PlanLinkError('This plan link is damaged and could not be read.');
  }

  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new PlanLinkError('This plan link does not contain a plan.');
  }
  const version = own(payload, 'v');
  if (!SUPPORTED_LINK_VERSIONS.has(version)) {
    throw new PlanLinkError('This plan link was made with a different version of Testable. Rebuild the plan in the form.');
  }

  const candidate = {
    question: asString(own(payload, 'q'), LIMITS.question, 'question'),
    conditionA: asString(own(payload, 'a'), LIMITS.conditionA, 'condition A'),
    conditionB: asString(own(payload, 'b'), LIMITS.conditionB, 'condition B'),
    outcome: asString(own(payload, 'o'), LIMITS.outcome, 'outcome'),
    unit: asString(own(payload, 'u'), LIMITS.unit, 'unit'),
    threat:
      version >= 2
        ? asOptionalString(own(payload, 't'), LIMITS.threat, 'threat')
        : '',
    sigma: asNumber(own(payload, 's'), 'standard deviation'),
    delta: asNumber(own(payload, 'd'), 'smallest difference'),
    direction: asString(own(payload, 'dir'), 16, 'prediction'),
    design: version >= 3 ? asString(own(payload, 'g'), 20, 'design') : 'independent',
  };

  if (!DIRECTION_SET.has(candidate.direction)) {
    throw new PlanLinkError('This plan link has an invalid prediction.');
  }

  const result = validatePlan(candidate);
  if (!result.ok) {
    const first = Object.values(result.errors)[0] || 'This plan link is not a complete plan.';
    throw new PlanLinkError(first);
  }
  return result.plan;
}

export function planFromHash(hash) {
  if (typeof hash !== 'string') return null;
  const raw = hash.startsWith('#') ? hash.slice(1) : hash;
  if (!raw.startsWith('p=')) return null;
  return decodePlan(raw.slice(2));
}

export function buildShareUrl(href, plan) {
  if (typeof href !== 'string') throw new TypeError('href must be a string.');
  const base = href.split('#')[0];
  return `${base}#p=${encodePlan(plan)}`;
}
