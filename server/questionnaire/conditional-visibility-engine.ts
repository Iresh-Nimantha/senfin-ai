import type {
  AnswerValue,
  ConditionEvalOutcome,
  ConditionExpression,
} from './types';

function isPresent(value: AnswerValue | undefined): boolean {
  if (value === undefined || value === null) return false;
  if (typeof value === 'boolean') return true;
  if (typeof value === 'string') return value.trim().length > 0;
  if (Array.isArray(value)) return value.length > 0;
  return false;
}

function toComparableNumber(value: AnswerValue | undefined): number | null {
  if (typeof value !== 'string') return null;
  const cleaned = value.replace(/,/g, '').trim();
  if (!cleaned) return null;
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : null;
}

function valuesEqual(a: AnswerValue | undefined, b: string | number | boolean): boolean {
  if (a === undefined || a === null) return false;
  if (typeof b === 'boolean') {
    if (typeof a === 'boolean') return a === b;
    if (typeof a === 'string') {
      if (a.toLowerCase() === 'true' || a.toLowerCase() === 'yes') return b === true;
      if (a.toLowerCase() === 'false' || a.toLowerCase() === 'no') return b === false;
    }
    return false;
  }
  if (typeof b === 'number') {
    const num = toComparableNumber(a);
    return num !== null && num === b;
  }
  if (typeof a === 'string') {
    return a.trim().toLowerCase() === b.trim().toLowerCase();
  }
  return String(a).toLowerCase() === String(b).toLowerCase();
}

/**
 * Deterministic, allowlisted condition evaluator.
 * - Never executes JavaScript expressions, eval, or model-generated SQL.
 * - Preserves `unknown` and `requires_review` states — NEVER treats unknown as optional/false.
 */
export function evaluateCondition(
  expr: ConditionExpression,
  values: Readonly<Record<string, AnswerValue | undefined>>,
): ConditionEvalOutcome {
  switch (expr.op) {
    case 'always':
      return 'true';
    case 'never':
      return 'false';
    case 'pending_rule_approval':
      return 'requires_review';
    case 'exists': {
      const val = values[expr.fieldKey];
      return isPresent(val) ? 'true' : 'false';
    }
    case 'missing': {
      const val = values[expr.fieldKey];
      return isPresent(val) ? 'false' : 'true';
    }
    case 'equals': {
      const val = values[expr.fieldKey];
      if (val === undefined || val === null || (typeof val === 'string' && !val.trim())) {
        return 'unknown';
      }
      return valuesEqual(val, expr.value) ? 'true' : 'false';
    }
    case 'not_equals': {
      const val = values[expr.fieldKey];
      if (val === undefined || val === null || (typeof val === 'string' && !val.trim())) {
        return 'unknown';
      }
      return valuesEqual(val, expr.value) ? 'false' : 'true';
    }
    case 'in': {
      const val = values[expr.fieldKey];
      if (val === undefined || val === null || (typeof val === 'string' && !val.trim())) {
        return 'unknown';
      }
      return expr.values.some((candidate) => valuesEqual(val, candidate)) ? 'true' : 'false';
    }
    case 'not_in': {
      const val = values[expr.fieldKey];
      if (val === undefined || val === null || (typeof val === 'string' && !val.trim())) {
        return 'unknown';
      }
      return expr.values.some((candidate) => valuesEqual(val, candidate)) ? 'false' : 'true';
    }
    case 'greater_than': {
      const num = toComparableNumber(values[expr.fieldKey]);
      if (num === null) return 'unknown';
      return num > expr.value ? 'true' : 'false';
    }
    case 'less_than': {
      const num = toComparableNumber(values[expr.fieldKey]);
      if (num === null) return 'unknown';
      return num < expr.value ? 'true' : 'false';
    }
    case 'all': {
      let sawUnknown = false;
      let sawReview = false;
      for (const child of expr.conditions) {
        const res = evaluateCondition(child, values);
        if (res === 'false') return 'false';
        if (res === 'requires_review') sawReview = true;
        if (res === 'unknown') sawUnknown = true;
      }
      if (sawReview) return 'requires_review';
      if (sawUnknown) return 'unknown';
      return 'true';
    }
    case 'any': {
      let sawUnknown = false;
      let sawReview = false;
      for (const child of expr.conditions) {
        const res = evaluateCondition(child, values);
        if (res === 'true') return 'true';
        if (res === 'requires_review') sawReview = true;
        if (res === 'unknown') sawUnknown = true;
      }
      if (sawReview) return 'requires_review';
      if (sawUnknown) return 'unknown';
      return 'false';
    }
  }
}

export function extractConditionFieldRefs(expr: ConditionExpression): string[] {
  const refs = new Set<string>();
  const walk = (node: ConditionExpression) => {
    switch (node.op) {
      case 'always':
      case 'never':
      case 'pending_rule_approval':
        return;
      case 'all':
      case 'any':
        node.conditions.forEach(walk);
        return;
      default:
        refs.add(node.fieldKey);
    }
  };
  walk(expr);
  return [...refs];
}
