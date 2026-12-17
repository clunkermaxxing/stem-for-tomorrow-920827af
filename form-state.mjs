import { validatePlan } from './logic.mjs';

/**
 * Decide what the form should show after an edit.
 *
 * The important rule is that typing does not erase an error: the field is
 * revalidated against its current value, so an invalid question stays invalid
 * until it is actually fixed. Errors are only surfaced after the first build
 * attempt, so a new visitor is not scolded while filling in the form.
 */
export function afterEdit(values, { attempted = false } = {}) {
  const result = validatePlan(values);
  const errors = attempted ? result.errors : {};
  const errorCount = Object.keys(errors).length;

  return {
    ok: result.ok,
    errors,
    showSummary: errorCount > 0,
    emptyMessage: attempted
      ? result.ok
        ? 'Ready to build. Press “Build my plan.”'
        : 'Fix the highlighted fields to build the plan.'
      : '',
  };
}
