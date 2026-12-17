import test from 'node:test';
import assert from 'node:assert/strict';

import { afterEdit } from './form-state.mjs';

const HAPPY = {
  question: 'Does a 10-minute walk before a quiz improve recall?',
  conditionA: 'Sit quietly for 10 minutes',
  conditionB: 'Walk for 10 minutes',
  outcome: 'Quiz score',
  unit: 'points',
  sigma: '8',
  delta: '4',
  direction: 'higher',
  design: 'independent',
  threat: '',
};

test('an untouched form does not show errors before the first build', () => {
  const state = afterEdit({}, { attempted: false });
  assert.equal(state.showSummary, false);
  assert.deepEqual(state.errors, {});
  assert.equal(state.emptyMessage, '');
});

test('a whitespace-only question keeps its error after an edit', () => {
  const empty = afterEdit({}, { attempted: true });
  assert.match(empty.errors.question, /Write the question/);
  assert.equal(empty.showSummary, true);

  const stillEmpty = afterEdit({ ...HAPPY, question: '   ' }, { attempted: true });
  assert.match(stillEmpty.errors.question, /Write the question/);
  assert.equal(stillEmpty.showSummary, true);

  const tooShort = afterEdit({ ...HAPPY, question: 'Walk?' }, { attempted: true });
  assert.match(tooShort.errors.question, /at least 10/);
  assert.equal(tooShort.showSummary, true);
});

test('only a field that became valid loses its error', () => {
  const broken = afterEdit(
    { ...HAPPY, question: 'Walk?', unit: '' },
    { attempted: true },
  );
  assert.match(broken.errors.question, /at least 10/);
  assert.match(broken.errors.unit, /Give the unit/);

  const fixedQuestion = afterEdit(
    {
      ...HAPPY,
      question: 'Does a short walk before a quiz improve recall?',
      unit: '',
    },
    { attempted: true },
  );
  assert.equal(fixedQuestion.errors.question, undefined);
  assert.match(fixedQuestion.errors.unit, /Give the unit/);
  assert.equal(fixedQuestion.showSummary, true);

  const fixedBoth = afterEdit(HAPPY, { attempted: true });
  assert.equal(fixedBoth.ok, true);
  assert.equal(fixedBoth.showSummary, false);
  assert.deepEqual(fixedBoth.errors, {});
  assert.match(fixedBoth.emptyMessage, /Ready to build/);
});

test('a valid plan reports the ready message while an invalid one asks for fixes', () => {
  const valid = afterEdit(HAPPY, { attempted: true });
  assert.equal(valid.ok, true);
  assert.match(valid.emptyMessage, /Ready to build/);

  const invalid = afterEdit({ ...HAPPY, delta: '0' }, { attempted: true });
  assert.equal(invalid.ok, false);
  assert.match(invalid.errors.delta, /positive number/);
  assert.match(invalid.emptyMessage, /Fix the highlighted fields/);
});
