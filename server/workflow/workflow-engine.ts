import { isApplicationStatusEditableByApplicant } from '../../src/lib/onboarding/stage-mapping';
import { resolveNextAction } from './next-action-resolver';
import { calculateWorkflowProgress } from './progress-calculator';
import { evaluateSubmissionReadiness } from './readiness-service';
import { resolveWorkflowRequirements } from './requirement-resolver';
import { generateRegistrationTasks } from './task-manager';
import {
  WORKFLOW_RULES_VERSION,
  type RegistrationWorkflowSnapshot,
  type WorkflowInputState,
} from './types';

/**
 * Pure deterministic workflow engine assembling the authoritative registration snapshot.
 * Never depends on LLM output to decide requirement completion, permissions, or readiness.
 */
export function evaluateRegistrationWorkflow(
  state: WorkflowInputState,
): RegistrationWorkflowSnapshot {
  const evaluatedAtIso = state.nowIso ?? new Date().toISOString();
  const { documents, fields, categories, unknownRuleCount, pendingApprovalCount } =
    resolveWorkflowRequirements(state);

  const tasks = generateRegistrationTasks({
    state,
    documents,
    fields,
    categories,
  });

  const progress = calculateWorkflowProgress({
    state,
    documents,
    fields,
    categories,
  });

  const nextAction = resolveNextAction({
    state,
    tasks,
  });

  const readiness = evaluateSubmissionReadiness({
    state,
    documents,
    fields,
    categories,
  });

  const isEditableByApplicant = state.application
    ? isApplicationStatusEditableByApplicant(state.application.status)
    : false;

  return {
    rulesVersion: WORKFLOW_RULES_VERSION,
    evaluatedAtIso,
    hasApplication: Boolean(state.application),
    requiresApplicationSelection: state.multipleApplicationsCount > 1 && !state.application,
    multipleApplicationsCount: state.multipleApplicationsCount,
    application: state.application,
    stageId: progress.currentUiStage,
    mappedDbStage: progress.mappedDbStage,
    isEditableByApplicant,
    requirements: {
      documents,
      fields,
      unknownRuleCount,
      pendingApprovalCount,
    },
    categories,
    tasks,
    nextAction,
    progress,
    readiness,
    capabilityBoundaries: {
      documentUploadsOperational: state.featureGates.documentUploadsEnabled,
      extractionPipelineOperational: state.featureGates.extractionPipelineEnabled,
      adaptiveFormsOperational: state.featureGates.adaptiveFormsEnabled,
      finalSubmissionOperational: state.featureGates.finalSubmissionEnabled,
      securityAuditVerified: state.featureGates.securityAuditVerified,
    },
  };
}
