import type {
  ValidationOutcomeStatus,
  ValidationRuleAuthority,
  ValidationRuleLifecycleStatus,
  ValidationSeverity,
} from './types';

/**
 * Centralized severity precedence ordering — highest priority first.
 */
export const SEVERITY_PRECEDENCE: Readonly<Record<ValidationSeverity, number>> = {
  blocking: 100,
  system_unavailable: 90,
  requires_staff_review: 80,
  pending: 60,
  warning: 40,
  informational: 10,
};

/**
 * Only approved regulatory, approved broker, or technical rules in 'active' lifecycle
 * can authoritatively block confirmation or submission readiness.
 * Proposed or pending_approval rules NEVER silently act as production blockers.
 */
export function isAuthoritativeEnforceableRule(
  authority: ValidationRuleAuthority,
  lifecycleStatus: ValidationRuleLifecycleStatus,
): boolean {
  if (lifecycleStatus !== 'active') return false;
  return (
    authority === 'approved_regulatory' ||
    authority === 'approved_broker' ||
    authority === 'technical'
  );
}

/**
 * Resolves effective severity & blocking flags deterministically from rule metadata
 * and runtime outcome status.
 */
export function resolveEffectiveSeverity(params: {
  authority: ValidationRuleAuthority;
  lifecycleStatus: ValidationRuleLifecycleStatus;
  defaultSeverity: ValidationSeverity;
  status: ValidationOutcomeStatus;
  ruleBlocksConfirmation: boolean;
  ruleBlocksReadiness: boolean;
}): {
  severity: ValidationSeverity;
  blocksCategoryConfirmation: boolean;
  blocksFinalReadiness: boolean;
} {
  const enforceable = isAuthoritativeEnforceableRule(
    params.authority,
    params.lifecycleStatus,
  );

  if (params.status === 'passed' || params.status === 'not_applicable') {
    return {
      severity: 'informational',
      blocksCategoryConfirmation: false,
      blocksFinalReadiness: false,
    };
  }

  if (params.status === 'unavailable') {
    return {
      severity: 'system_unavailable',
      blocksCategoryConfirmation: enforceable && params.ruleBlocksConfirmation,
      blocksFinalReadiness: true,
    };
  }

  if (params.status === 'pending') {
    return {
      severity: 'pending',
      blocksCategoryConfirmation: enforceable && params.ruleBlocksConfirmation,
      blocksFinalReadiness: enforceable && params.ruleBlocksReadiness,
    };
  }

  if (params.status === 'requires_review') {
    return {
      severity: 'requires_staff_review',
      blocksCategoryConfirmation: enforceable && params.ruleBlocksConfirmation,
      blocksFinalReadiness: true,
    };
  }

  if (params.status === 'warning') {
    return {
      severity: 'warning',
      blocksCategoryConfirmation: false,
      blocksFinalReadiness: false,
    };
  }

  // status === 'failed'
  if (!enforceable) {
    return {
      severity: 'pending',
      blocksCategoryConfirmation: false,
      blocksFinalReadiness: false,
    };
  }

  return {
    severity: params.defaultSeverity,
    blocksCategoryConfirmation: params.ruleBlocksConfirmation && params.defaultSeverity === 'blocking',
    blocksFinalReadiness: params.ruleBlocksReadiness && params.defaultSeverity === 'blocking',
  };
}

export function compareSeverityDesc(a: ValidationSeverity, b: ValidationSeverity): number {
  return SEVERITY_PRECEDENCE[b] - SEVERITY_PRECEDENCE[a];
}

export function shouldAllowCategoryConfirmationForSeverities(
  results: ReadonlyArray<{ blocksCategoryConfirmation: boolean; status: ValidationOutcomeStatus }>,
): boolean {
  return !results.some(
    (r) =>
      r.blocksCategoryConfirmation &&
      (r.status === 'failed' || r.status === 'requires_review' || r.status === 'unavailable'),
  );
}
