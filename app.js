import {
  MAX_TRIALS,
  MIN_TRIALS,
  PlanLinkError,
  buildAssumptionNote,
  buildCiMethod,
  buildDecisionRule,
  buildHypothesis,
  buildInputsLine,
  buildPlanningTable,
  buildProtocolText,
  buildShareUrl,
  buildValidityChecks,
  decodePlan,
  formatNumber,
  parseDecimal,
  sampleSizePerCondition,
  validatePlan,
} from './logic.mjs';
import { afterEdit } from './form-state.mjs';

const STORAGE_KEY = 'testable.plan.v1';
const FIELD_IDS = [
  'question',
  'conditionA',
  'conditionB',
  'outcome',
  'unit',
  'threat',
  'direction',
  'design',
  'sigma',
  'delta',
];
const FIELD_LABELS = {
  question: 'Question',
  conditionA: 'Condition A',
  conditionB: 'Condition B',
  outcome: 'Outcome',
  unit: 'Unit',
  threat: 'Biggest threat',
  direction: 'Prediction',
  design: 'Design',
  sigma: 'Standard deviation',
  delta: 'Smallest difference',
};

const EXAMPLES = [
  {
    label: 'Walk & recall',
    designLabel: 'independent groups',
    values: {
      question: 'Does a 10-minute walk before a quiz improve recall?',
      conditionA: 'Sit quietly for 10 minutes',
      conditionB: 'Walk for 10 minutes',
      outcome: 'Quiz score',
      unit: 'points',
      sigma: 8,
      delta: 4,
      design: 'independent',
      threat: 'Students in the walking group might arrive more alert for reasons other than the walk.',
      direction: 'higher',
    },
  },
  {
    label: 'Light & seedlings',
    designLabel: 'independent groups',
    values: {
      question: 'Does blue light change seedling height after two weeks?',
      conditionA: 'White light',
      conditionB: 'Blue light',
      outcome: 'Height after 14 days',
      unit: 'cm',
      sigma: 1.8,
      delta: 1,
      design: 'independent',
      threat: 'The blue lamp might also run hotter, so light and temperature change together.',
      direction: 'different',
    },
  },
  {
    label: 'Spaced practice',
    designLabel: 'paired / within-student',
    values: {
      question: 'Does spaced practice improve weekly test scores?',
      conditionA: 'Massed practice',
      conditionB: 'Spaced practice',
      outcome: 'Weekly test score',
      unit: 'points',
      sigma: 10,
      delta: 5,
      design: 'paired',
      threat: 'The two practice sets might differ in difficulty, so use matched material and randomize which set gets which schedule.',
      direction: 'higher',
    },
  },
];

const form = document.getElementById('plan-form');
const errorSummary = document.getElementById('form-error-summary');
const loadNote = document.getElementById('load-note');
const storageNote = document.getElementById('storage-note');
const resultEmpty = document.getElementById('result-empty');
const resultFilled = document.getElementById('result-filled');
const resultPanel = document.getElementById('result-panel');
const emptyNote = document.getElementById('empty-note');
const exportStatus = document.getElementById('export-status');
const fallbackWrap = document.getElementById('fallback-wrap');
const fallbackText = document.getElementById('fallback-text');
const shareUrlInput = document.getElementById('share-url');
const liveStatus = document.getElementById('live-status');
const exampleChips = [...document.querySelectorAll('[data-example]')];

let currentPlan = null;
let currentSize = null;
let currentChecks = [];
let storageEnabled = true;
let exampleIndex = 0;
let liveTimer = null;
let hasAttemptedBuild = false;

function storageIsAvailable() {
  try {
    const probe = '__testable_probe__';
    window.localStorage.setItem(probe, '1');
    window.localStorage.removeItem(probe);
    return true;
  } catch {
    return false;
  }
}

function showStorageNote() {
  storageNote.textContent =
    'This browser blocked local storage (or it is full). Your plan stays in this tab only — copy the share link before closing.';
  storageNote.hidden = false;
}

function setLoadNote(message) {
  loadNote.textContent = message;
  loadNote.hidden = !message;
}

/**
 * The example chips are one-shot actions, but the last one used is the source
 * of the current form. aria-pressed reports that state without pretending the
 * plan is still valid after an edit; callers clear it on input.
 */
function setActiveExample(index) {
  for (const chip of exampleChips) {
    chip.setAttribute('aria-pressed', String(Number(chip.dataset.example) === index));
  }
}

function setExportStatus(message, tone = '') {
  exportStatus.textContent = message;
  exportStatus.hidden = !message;
  exportStatus.className = 'export-status';
  if (message && tone) exportStatus.classList.add(`is-${tone}`);
}

function clearFallback() {
  fallbackWrap.hidden = true;
  fallbackText.value = '';
}

function clearFieldErrors() {
  for (const id of FIELD_IDS) {
    const field = document.getElementById(id);
    const error = document.getElementById(`${id}-error`);
    if (field) field.removeAttribute('aria-invalid');
    if (error) {
      error.textContent = '';
      error.hidden = true;
    }
  }
  errorSummary.replaceChildren();
  errorSummary.hidden = true;
}

function makeSummaryItem(key, message) {
  const item = document.createElement('li');
  item.dataset.field = key;
  const link = document.createElement('a');
  link.href = `#${key}`;
  link.textContent = `${FIELD_LABELS[key] || key}: ${message}`;
  link.addEventListener('click', (event) => {
    event.preventDefault();
    const field = document.getElementById(key);
    if (field) field.focus();
  });
  item.appendChild(link);
  return item;
}

function renderErrors(errors, { focus = false } = {}) {
  clearFieldErrors();
  const entries = Object.entries(errors);
  if (entries.length === 0) return;

  const title = document.createElement('p');
  title.className = 'error-summary__title';
  title.textContent = 'Check these fields';
  const list = document.createElement('ul');

  let firstField = null;
  for (const [key, message] of entries) {
    const field = document.getElementById(key);
    const error = document.getElementById(`${key}-error`);

    if (field) {
      field.setAttribute('aria-invalid', 'true');
      if (!firstField) firstField = field;
    }
    if (error) {
      error.textContent = message;
      error.hidden = false;
    }

    list.appendChild(makeSummaryItem(key, message));
  }

  errorSummary.append(title, list);
  errorSummary.hidden = false;

  if (!focus) return;
  if (firstField) {
    firstField.focus();
  } else {
    errorSummary.focus();
  }
}

/**
 * Revalidate the whole form after an edit. Only an actually valid field loses
 * its error; typing a space into an invalid field never hides the message.
 */
function syncErrors(errors) {
  for (const id of FIELD_IDS) {
    const message = errors[id] || '';
    const field = document.getElementById(id);
    const error = document.getElementById(`${id}-error`);
    const existing = errorSummary.querySelector(`[data-field="${id}"]`);

    if (message) {
      if (field) field.setAttribute('aria-invalid', 'true');
      if (error) {
        error.textContent = message;
        error.hidden = false;
      }
      if (existing) {
        const link = existing.querySelector('a');
        if (link) link.textContent = `${FIELD_LABELS[id] || id}: ${message}`;
      } else {
        let list = errorSummary.querySelector('ul');
        if (!list) {
          const title = document.createElement('p');
          title.className = 'error-summary__title';
          title.textContent = 'Check these fields';
          list = document.createElement('ul');
          errorSummary.append(title, list);
        }
        list.appendChild(makeSummaryItem(id, message));
      }
    } else {
      if (field) field.removeAttribute('aria-invalid');
      if (error) {
        error.textContent = '';
        error.hidden = true;
      }
      if (existing) existing.remove();
    }
  }

  const list = errorSummary.querySelector('ul');
  if (!list || list.children.length === 0) {
    errorSummary.replaceChildren();
    errorSummary.hidden = true;
  } else {
    errorSummary.hidden = false;
  }
}

function handleEdit() {
  setActiveExample(null);
  updateDesignHints();
  invalidateRenderedPlan();

  const state = afterEdit(readForm(), { attempted: hasAttemptedBuild });
  if (!hasAttemptedBuild) return;

  syncErrors(state.errors);
  showEmptyState(state.emptyMessage);
  liveStatus.textContent = state.emptyMessage;
}

function invalidateRenderedPlan() {
  if (!currentPlan) return;
  if (liveTimer) {
    window.clearTimeout(liveTimer);
    liveTimer = null;
  }
  currentPlan = null;
  currentSize = null;
  currentChecks = [];
  shareUrlInput.value = '';
  setExportStatus('');
  clearFallback();
  showEmptyState('The form changed. Build the plan again to refresh the card.');
  liveStatus.textContent = 'The form changed. Build the plan again to refresh the card.';
  try {
    window.history.replaceState(null, '', window.location.pathname + window.location.search);
  } catch {
    // The stale fragment is harmless if History API is unavailable.
  }
}

function readForm() {
  return {
    question: document.getElementById('question').value,
    conditionA: document.getElementById('conditionA').value,
    conditionB: document.getElementById('conditionB').value,
    outcome: document.getElementById('outcome').value,
    unit: document.getElementById('unit').value,
    threat: document.getElementById('threat').value,
    direction: document.getElementById('direction').value,
    design: document.getElementById('design').value,
    sigma: parseDecimal(document.getElementById('sigma').value),
    delta: parseDecimal(document.getElementById('delta').value),
  };
}

function applyPlanToForm(plan) {
  for (const key of ['question', 'conditionA', 'conditionB', 'outcome', 'unit', 'threat']) {
    document.getElementById(key).value = plan[key] || '';
  }
  document.getElementById('sigma').value = String(plan.sigma);
  document.getElementById('delta').value = String(plan.delta);
  document.getElementById('direction').value = plan.direction;
  document.getElementById('design').value = plan.design === 'paired' ? 'paired' : 'independent';
  updateDesignHints();
}

function updateDesignHints() {
  const design = document.getElementById('design').value;
  const sigmaHint = document.getElementById('sigma-hint');
  if (!sigmaHint) return;
  sigmaHint.textContent =
    design === 'paired'
      ? 'The SD of each participant’s within-pair difference (B minus A). About 4 SDs cover most differences; if you only know the range of changes, divide it by 4.'
      : 'The SD of the outcome across people or units. About 4 SDs cover most values; if you only know the range, divide it by 4.';
}

function formatDate(date = new Date()) {
  try {
    return new Intl.DateTimeFormat('en', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    }).format(date);
  } catch {
    return date.toISOString().slice(0, 10);
  }
}

function showEmptyState(message = '') {
  resultFilled.hidden = true;
  resultEmpty.hidden = false;
  emptyNote.textContent = message;
  emptyNote.hidden = !message;
}

function renderChecks(checks) {
  const list = document.getElementById('out-checks');
  list.replaceChildren();
  for (const check of checks) {
    const item = document.createElement('li');
    const title = document.createElement('strong');
    title.textContent = `${check.title}. `;
    item.append(title, document.createTextNode(check.body));
    list.appendChild(item);
  }
}

function renderTable(plan) {
  const body = document.getElementById('out-table');
  body.replaceChildren();
  const rows = buildPlanningTable(plan.sigma, plan.delta, plan.design);
  const variationLabel = plan.design === 'paired' ? 'SD of differences' : 'SD';

  for (const row of rows) {
    const tr = document.createElement('tr');
    const th = document.createElement('th');
    th.scope = 'row';
    th.textContent = `${formatNumber(row.ratio)}× ${variationLabel}`;

    const td = document.createElement('td');
    td.textContent = row.capped ? `${MAX_TRIALS} (capped)` : String(row.n);
    if (row.capped) td.title = `The formula asks for ${row.unclamped}`;

    if (row.current) {
      tr.classList.add('is-current');
      const marker = document.createElement('span');
      marker.className = 'table__mark';
      marker.textContent = 'Your plan';
      th.appendChild(marker);
    }

    tr.append(th, td);
    body.appendChild(tr);
  }
}

function renderWarnings(warnings) {
  const box = document.getElementById('out-warnings');
  const remaining = warnings.filter(
    (warning) => warning.code !== 'capped' && warning.code !== 'floored',
  );

  if (remaining.length === 0) {
    box.replaceChildren();
    box.hidden = true;
    return;
  }

  const title = document.createElement('p');
  title.className = 'warnings__title';
  title.textContent = 'Worth checking';
  const list = document.createElement('ul');
  for (const warning of remaining) {
    const item = document.createElement('li');
    item.textContent = warning.message;
    list.appendChild(item);
  }
  box.replaceChildren(title, list);
  box.hidden = false;
}

function renderResult(plan, warnings) {
  const size = sampleSizePerCondition(plan.sigma, plan.delta, plan.design);
  const checks = buildValidityChecks(plan);

  currentPlan = plan;
  currentSize = size;
  currentChecks = checks;

  document.getElementById('out-question').textContent = plan.question;
  document.getElementById('out-n').textContent = String(size.planned);
  document.getElementById('out-total').textContent = String(size.planned * 2);
  document.getElementById('out-delta').textContent = formatNumber(plan.delta);
  document.getElementById('out-delta-unit').textContent = `${plan.unit} to detect`;
  document.getElementById('out-inputs').textContent = buildInputsLine(plan, size);
  document.getElementById('out-assumption').textContent = buildAssumptionNote(plan, size);
  document.getElementById('out-rule').textContent = buildDecisionRule(plan, size.planned);
  document.getElementById('out-method').textContent = buildCiMethod(plan, size);
  document.getElementById('out-hypothesis').textContent = buildHypothesis(plan);
  document.getElementById('out-iv').textContent = `${plan.conditionA} vs ${plan.conditionB}`;
  document.getElementById('out-dv').textContent = `${plan.outcome} (${plan.unit})`;

  const threat = document.getElementById('out-threat');
  threat.textContent = plan.threat
    ? plan.threat
    : 'Not recorded. Add the most likely way this test could mislead you in the form.';
  threat.classList.toggle('is-empty', !plan.threat);

  renderChecks(checks);
  renderTable(plan);
  renderWarnings(warnings);

  const capNote = document.getElementById('out-cap-note');
  if (size.capped) {
    capNote.textContent = `Your target needs ${size.unclamped} per condition by the formula. The card caps at ${MAX_TRIALS}, so this plan is underpowered for the target (below 80% power); increase the smallest difference or reduce the SD.`;
    capNote.hidden = false;
  } else if (size.floored) {
    capNote.textContent = `The formula suggests ${size.unclamped} per condition. The card uses ${MIN_TRIALS}, which meets or exceeds the 80% target.`;
    capNote.hidden = false;
  } else {
    capNote.textContent = '';
    capNote.hidden = true;
  }

  document.getElementById('print-date').textContent = `Generated ${formatDate()}`;
  resultEmpty.hidden = true;
  resultFilled.hidden = false;
  clearFallback();
  setExportStatus('');
}

function announceResult(plan, warnings) {
  const size = sampleSizePerCondition(plan.sigma, plan.delta, plan.design);
  let message = `Plan built: ${size.planned} observations per condition, ${size.planned * 2} total observations.`;
  if (size.capped) {
    message += ` The formula asked for ${size.unclamped} per condition; the capped plan is underpowered for the target.`;
  } else if (size.floored) {
    message += ` The formula asked for fewer than ${MIN_TRIALS}; the minimum meets or exceeds 80% power.`;
  }
  if (warnings.some((warning) => warning.code === 'large-delta' || warning.code === 'small-delta')) {
    message += ' Check the warnings.';
  }

  if (liveTimer) window.clearTimeout(liveTimer);
  liveStatus.textContent = '';
  liveTimer = window.setTimeout(() => {
    liveStatus.textContent = message;
  }, 40);
}

function maybeScrollToResult() {
  if (!resultPanel) return;
  // On desktop the form and card sit side by side; scrolling would move the
  // form out of view. Only bring the card up on the single-column layout.
  if (typeof window.matchMedia !== 'function' || !window.matchMedia('(max-width: 980px)').matches) {
    return;
  }
  const rect = resultPanel.getBoundingClientRect();
  if (rect.top < window.innerHeight) return;
  const reduce =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  resultPanel.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
}

function persist(plan) {
  try {
    if (!storageEnabled) throw new Error('Storage is unavailable.');
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ v: 1, plan }));
    storageEnabled = true;
    storageNote.hidden = true;
  } catch {
    storageEnabled = false;
    showStorageNote();
  }
}

function readSavedPlan() {
  if (!storageEnabled) return null;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || parsed.v !== 1 || !parsed.plan) return null;
    const result = validatePlan(parsed.plan);
    return result.ok ? result.plan : null;
  } catch {
    return null;
  }
}

function buildFromValues(values, options = {}) {
  const result = validatePlan(values);
  hasAttemptedBuild = true;

  if (!result.ok) {
    renderErrors(result.errors, { focus: true });
    showEmptyState('Fix the highlighted fields to build the plan.');
    liveStatus.textContent = 'Plan not built. Check the highlighted fields.';
    setExportStatus('');
    clearFallback();
    currentPlan = null;
    currentSize = null;
    currentChecks = [];
    shareUrlInput.value = '';
    try {
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
    } catch {
      // A browser without History API still gets the inline errors.
    }
    return false;
  }

  clearFieldErrors();
  renderResult(result.plan, result.warnings);
  setLoadNote('');

  let shareUrl = '';
  try {
    shareUrl = buildShareUrl(window.location.href, result.plan);
  } catch {
    shareUrl = '';
  }
  shareUrlInput.value = shareUrl;

  if (options.updateHash !== false && shareUrl) {
    try {
      const token = shareUrl.slice(shareUrl.indexOf('#p=') + 3);
      window.history.replaceState(null, '', `#p=${token}`);
    } catch {
      // The share link still works even if the address bar cannot be updated.
    }
  }
  if (options.save !== false) persist(result.plan);

  if (options.announce !== false) {
    announceResult(result.plan, result.warnings);
    maybeScrollToResult();
  }
  return true;
}

function loadExample(index) {
  const example = EXAMPLES[index % EXAMPLES.length];
  exampleIndex = (index + 1) % EXAMPLES.length;
  setActiveExample(index % EXAMPLES.length);
  applyPlanToForm(example.values);
  clearFieldErrors();
  setLoadNote('');
  const success = buildFromValues(readForm(), { announce: true, updateHash: true, save: true });
  if (success) {
    setExportStatus(`Loaded the “${example.label}” example. Edit any field and build again.`, 'ok');
  }
}

async function copyText(text, successMessage) {
  clearFallback();

  try {
    if (!navigator.clipboard || typeof navigator.clipboard.writeText !== 'function') {
      throw new Error('Clipboard API unavailable');
    }
    await navigator.clipboard.writeText(text);
    setExportStatus(successMessage, 'ok');
    return;
  } catch {
    // Fall through to the local selection fallback.
  }

  const scratch = document.createElement('textarea');
  scratch.value = text;
  scratch.setAttribute('readonly', '');
  scratch.setAttribute('aria-hidden', 'true');
  scratch.className = 'copy-scratch';
  document.body.appendChild(scratch);
  scratch.select();
  let copied = false;
  try {
    copied = document.execCommand('copy');
  } catch {
    copied = false;
  }
  scratch.remove();

  if (copied) {
    setExportStatus(successMessage, 'ok');
    return;
  }

  fallbackText.value = text;
  fallbackWrap.hidden = false;
  fallbackText.focus();
  fallbackText.select();
  setExportStatus(
    'Automatic copy was blocked. The text is selected below — press Ctrl/Cmd+C, or on a phone long-press and choose Copy.',
    'warn',
  );
}

function restoreFromHash() {
  if (!window.location.hash.startsWith('#p=')) return 'none';

  try {
    const plan = decodePlan(window.location.hash.slice(3));
    applyPlanToForm(plan);
    const success = buildFromValues(plan, { announce: false, updateHash: false, save: true });
    if (success) {
      setExportStatus('Loaded this plan from the share link.', 'ok');
    }
    return 'loaded';
  } catch (error) {
    const message =
      error instanceof PlanLinkError
        ? error.message
        : 'This share link could not be read.';
    setLoadNote(`${message} The form is ready for a new plan.`);
    showEmptyState('This share link is damaged or from an older version. Build a new plan below.');
    currentPlan = null;
    currentSize = null;
    currentChecks = [];
    shareUrlInput.value = '';
    setExportStatus('');
    clearFallback();
    try {
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
    } catch {
      // Leave the bad fragment alone if History API is unavailable.
    }
    return 'failed';
  }
}

function restoreOnLoad() {
  if (restoreFromHash() !== 'none') return;

  const saved = readSavedPlan();
  if (saved) {
    applyPlanToForm(saved);
    const success = buildFromValues(saved, { announce: false, updateHash: false, save: false });
    if (success) {
      setExportStatus('Restored the last plan saved in this browser.', 'ok');
    }
  }
}

function resetAll() {
  form.reset();
  document.getElementById('direction').value = 'higher';
  document.getElementById('design').value = 'independent';
  updateDesignHints();
  hasAttemptedBuild = false;
  setActiveExample(null);
  clearFieldErrors();
  setLoadNote('');
  setExportStatus('');
  clearFallback();
  showEmptyState();
  currentPlan = null;
  currentSize = null;
  currentChecks = [];
  shareUrlInput.value = '';
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Storage was already unavailable; the visible note explains the fallback.
  }
  try {
    window.history.replaceState(null, '', window.location.pathname + window.location.search);
  } catch {
    // Nothing else is required for reset.
  }
  liveStatus.textContent = 'Form cleared.';
  document.getElementById('question').focus();
}

function init() {
  storageEnabled = storageIsAvailable();
  if (!storageEnabled) showStorageNote();
  updateDesignHints();

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    buildFromValues(readForm(), { announce: true, updateHash: true, save: true });
  });

  form.addEventListener('input', handleEdit);
  form.addEventListener('change', handleEdit);

  document.getElementById('reset-button').addEventListener('click', resetAll);
  document.getElementById('example-button').addEventListener('click', () => {
    loadExample(exampleIndex);
  });

  for (const button of document.querySelectorAll('[data-example]')) {
    button.addEventListener('click', () => {
      const index = Number(button.dataset.example);
      if (Number.isInteger(index)) loadExample(index);
    });
  }

  document.getElementById('copy-button').addEventListener('click', () => {
    if (!currentPlan) return;
    let link = shareUrlInput.value;
    if (!link) {
      try {
        link = buildShareUrl(window.location.href, currentPlan);
      } catch {
        setExportStatus('This plan could not be encoded as a share link. Use Copy plain text instead.', 'warn');
        return;
      }
    }
    copyText(link, 'Share link copied. It contains the plan, not any collected data.');
  });

  document.getElementById('copy-text-button').addEventListener('click', () => {
    if (!currentPlan || !currentSize) return;
    const text = buildProtocolText(currentPlan, currentSize, currentChecks, {
      generatedAt: formatDate(),
    });
    copyText(text, 'Protocol text copied.');
  });

  document.getElementById('print-button').addEventListener('click', () => {
    if (!currentPlan) return;
    document.getElementById('print-date').textContent = `Generated ${formatDate()}`;
    window.print();
  });

  window.addEventListener('beforeprint', () => {
    if (currentPlan) {
      document.getElementById('print-date').textContent = `Generated ${formatDate()}`;
    }
  });

  window.addEventListener('hashchange', () => {
    if (window.location.hash.startsWith('#p=')) restoreFromHash();
  });

  restoreOnLoad();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init, { once: true });
} else {
  init();
}
