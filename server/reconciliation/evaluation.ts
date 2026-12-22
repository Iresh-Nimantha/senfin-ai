/**
 * Pure deterministic reconciliation evaluation metrics.
 * Operates strictly on labeled synthetic/authorized benchmark cases — never fabricates results.
 */
export interface ReconciliationEvalCase {
  caseId: string;
  category:
    | 'name_matching'
    | 'nic_derivation'
    | 'address_matching'
    | 'bank_reference'
    | 'conflict_detection'
    | 'smart_default_safety';
  expected: string;
  actual: string;
  falseAutoDefault?: boolean;
}

export interface ReconciliationEvalSummary {
  totalCases: number;
  correctCases: number;
  accuracy: number;
  falseAutoDefaultCount: number;
  byCategory: Record<string, { total: number; correct: number; accuracy: number }>;
}

export function evaluateReconciliationCases(
  cases: readonly ReconciliationEvalCase[],
): ReconciliationEvalSummary {
  const byCategory: Record<string, { total: number; correct: number; accuracy: number }> = {};
  let correctCases = 0;
  let falseAutoDefaultCount = 0;

  for (const c of cases) {
    const isCorrect = c.expected === c.actual;
    if (isCorrect) correctCases += 1;
    if (c.falseAutoDefault) falseAutoDefaultCount += 1;

    const bucket = byCategory[c.category] ?? { total: 0, correct: 0, accuracy: 0 };
    bucket.total += 1;
    if (isCorrect) bucket.correct += 1;
    bucket.accuracy = Number((bucket.correct / bucket.total).toFixed(4));
    byCategory[c.category] = bucket;
  }

  return {
    totalCases: cases.length,
    correctCases,
    accuracy: cases.length > 0 ? Number((correctCases / cases.length).toFixed(4)) : 0,
    falseAutoDefaultCount,
    byCategory,
  };
}
