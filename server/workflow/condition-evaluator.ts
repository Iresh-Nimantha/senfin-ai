import type {
  ApplicabilityResult,
  ConditionEvaluationContext,
  ConditionEvaluationResult,
  ConditionExpression,
} from './types';

function evaluateBooleanExpr(
  expr: ConditionExpression,
  ctx: ConditionEvaluationContext,
): { outcome: boolean | 'unknown' | 'requires_review'; reason: string; ruleRef?: string } {
  switch (expr.op) {
    case 'always':
      return { outcome: true, reason: 'Unconditional approved rule.' };
    case 'never':
      return { outcome: false, reason: 'Disabled by rule configuration.' };
    case 'pending_rule_approval':
      if (ctx.approvedRuleFlags.has(expr.ruleRef)) {
        return {
          outcome: true,
          reason: `Approved rule flag '${expr.ruleRef}' is active.`,
          ruleRef: expr.ruleRef,
        };
      }
      return {
        outcome: 'requires_review',
        reason: `Requirement '${expr.ruleRef}' is pending business/compliance approval.`,
        ruleRef: expr.ruleRef,
      };
    case 'answer_equals': {
      if (!(expr.fieldKey in ctx.answers) || ctx.answers[expr.fieldKey] === undefined || ctx.answers[expr.fieldKey] === null) {
        return {
          outcome: 'unknown',
          reason: `Depends on answer '${expr.fieldKey}', which has not been provided yet.`,
        };
      }
      const matches = ctx.answers[expr.fieldKey] === expr.value;
      return {
        outcome: matches,
        reason: matches
          ? `Condition matched: ${expr.fieldKey} equals ${String(expr.value)}.`
          : `Condition not met: ${expr.fieldKey} does not equal ${String(expr.value)}.`,
      };
    }
    case 'answer_in': {
      if (!(expr.fieldKey in ctx.answers) || ctx.answers[expr.fieldKey] === undefined || ctx.answers[expr.fieldKey] === null) {
        return {
          outcome: 'unknown',
          reason: `Depends on answer '${expr.fieldKey}', which has not been provided yet.`,
        };
      }
      const matches = expr.values.includes(ctx.answers[expr.fieldKey] as string | number | boolean);
      return {
        outcome: matches,
        reason: matches
          ? `Condition matched: ${expr.fieldKey} is in the required set.`
          : `Condition not met: ${expr.fieldKey} is outside the required set.`,
      };
    }
    case 'answer_not_empty': {
      const value = ctx.answers[expr.fieldKey];
      if (value === undefined) {
        return {
          outcome: 'unknown',
          reason: `Field '${expr.fieldKey}' has not been provided yet.`,
        };
      }
      const present = value !== null && String(value).trim().length > 0;
      return {
        outcome: present,
        reason: present
          ? `Field '${expr.fieldKey}' is populated.`
          : `Field '${expr.fieldKey}' is empty.`,
      };
    }
    case 'document_present': {
      const present = ctx.presentDocuments.has(expr.documentType);
      return {
        outcome: present,
        reason: present
          ? `Document '${expr.documentType}' is uploaded.`
          : `Document '${expr.documentType}' is not uploaded yet.`,
      };
    }
    case 'document_quality_issue': {
      const hasIssue = ctx.qualityIssueDocuments.has(expr.documentType);
      return {
        outcome: hasIssue,
        reason: hasIssue
          ? `Document '${expr.documentType}' has a quality issue requiring replacement.`
          : `Document '${expr.documentType}' has no recorded quality issue.`,
      };
    }
    case 'has_field_conflict': {
      if (expr.fieldKey) {
        const has = ctx.conflictingFieldKeys.has(expr.fieldKey);
        return {
          outcome: has,
          reason: has
            ? `Unresolved conflict detected on '${expr.fieldKey}'.`
            : `No conflict on '${expr.fieldKey}'.`,
        };
      }
      const hasAny = ctx.conflictingFieldKeys.size > 0;
      return {
        outcome: hasAny,
        reason: hasAny ? 'One or more unresolved field conflicts exist.' : 'No field conflicts detected.',
      };
    }
    case 'has_broker_request': {
      if (expr.documentType) {
        const requested = ctx.brokerRequestedDocuments.has(expr.documentType);
        return {
          outcome: requested,
          reason: requested
            ? `Authorized broker requested '${expr.documentType}'.`
            : `No broker request for '${expr.documentType}'.`,
        };
      }
      return {
        outcome: ctx.hasAnyBrokerCorrection,
        reason: ctx.hasAnyBrokerCorrection
          ? 'Authorized broker correction request is active.'
          : 'No active broker correction request.',
      };
    }
    case 'extraction_failed': {
      if (expr.documentType) {
        const failed = ctx.failedExtractionDocuments.has(expr.documentType);
        return {
          outcome: failed,
          reason: failed
            ? `Extraction failed for '${expr.documentType}'.`
            : `Extraction has not failed for '${expr.documentType}'.`,
        };
      }
      const anyFailed = ctx.failedExtractionDocuments.size > 0;
      return {
        outcome: anyFailed,
        reason: anyFailed ? 'One or more document extractions failed.' : 'No failed document extractions.',
      };
    }
    case 'not': {
      const inner = evaluateBooleanExpr(expr.expr, ctx);
      if (inner.outcome === 'unknown' || inner.outcome === 'requires_review') {
        return inner;
      }
      return {
        outcome: !inner.outcome,
        reason: `Negated condition: ${inner.reason}`,
      };
    }
    case 'all': {
      let sawUnknown = false;
      let sawReview = false;
      let lastReason = 'All conditions satisfied.';
      let ruleRef: string | undefined;
      for (const child of expr.exprs) {
        const res = evaluateBooleanExpr(child, ctx);
        if (res.outcome === false) {
          return res;
        }
        if (res.outcome === 'requires_review') {
          sawReview = true;
          lastReason = res.reason;
          ruleRef = res.ruleRef;
        } else if (res.outcome === 'unknown') {
          sawUnknown = true;
          lastReason = res.reason;
        }
      }
      if (sawReview) {
        return { outcome: 'requires_review', reason: lastReason, ruleRef };
      }
      if (sawUnknown) {
        return { outcome: 'unknown', reason: lastReason };
      }
      return { outcome: true, reason: lastReason };
    }
    case 'any': {
      let sawUnknown = false;
      let sawReview = false;
      let lastReason = 'No branch satisfied.';
      let ruleRef: string | undefined;
      for (const child of expr.exprs) {
        const res = evaluateBooleanExpr(child, ctx);
        if (res.outcome === true) {
          return res;
        }
        if (res.outcome === 'requires_review') {
          sawReview = true;
          lastReason = res.reason;
          ruleRef = res.ruleRef;
        } else if (res.outcome === 'unknown') {
          sawUnknown = true;
          lastReason = res.reason;
        }
      }
      if (sawReview) {
        return { outcome: 'requires_review', reason: lastReason, ruleRef };
      }
      if (sawUnknown) {
        return { outcome: 'unknown', reason: lastReason };
      }
      return { outcome: false, reason: lastReason };
    }
  }
}

/**
 * Deterministic conditional requirement evaluator.
 * Unknown or pending-approval conditions are NEVER silently coerced to completed or optional.
 */
export function evaluateRequirementApplicability(params: {
  applicabilityCondition: ConditionExpression;
  requiredCondition: ConditionExpression;
  context: ConditionEvaluationContext;
}): ConditionEvaluationResult {
  const applicable = evaluateBooleanExpr(params.applicabilityCondition, params.context);

  if (applicable.outcome === false) {
    return {
      applicability: 'not_applicable',
      reason: applicable.reason,
      ruleRef: applicable.ruleRef,
    };
  }
  if (applicable.outcome === 'requires_review') {
    return {
      applicability: 'requires_review',
      reason: applicable.reason,
      ruleRef: applicable.ruleRef,
    };
  }
  if (applicable.outcome === 'unknown') {
    return {
      applicability: 'unknown',
      reason: applicable.reason,
    };
  }

  const required = evaluateBooleanExpr(params.requiredCondition, params.context);
  let applicability: ApplicabilityResult;
  if (required.outcome === true) {
    applicability = 'required';
  } else if (required.outcome === false) {
    applicability = 'optional';
  } else if (required.outcome === 'requires_review') {
    applicability = 'requires_review';
  } else {
    applicability = 'unknown';
  }

  return {
    applicability,
    reason: required.reason,
    ruleRef: required.ruleRef,
  };
}
