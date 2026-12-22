import { isApplicationStatusEditableByApplicant } from '../../src/lib/onboarding/stage-mapping';
import type {
  NextActionResolution,
  WorkflowInputState,
  WorkflowTask,
} from './types';

/**
 * Deterministic NextActionResolver selecting the highest-priority valid task
 * while surfacing independent parallel actions (e.g. fill details while OCR runs).
 */
export function resolveNextAction(params: {
  state: WorkflowInputState;
  tasks: WorkflowTask[];
}): NextActionResolution {
  const { state, tasks } = params;
  const blockedActions: NextActionResolution['blockedActions'] = [];

  if (!state.featureGates.documentUploadsEnabled) {
    blockedActions.push({
      action: 'upload_documents',
      reasonCode: 'PHASE_10_UPLOAD_PENDING',
      message: 'Secure document upload pipeline is scheduled for Phase 10.',
    });
  }
  if (!state.featureGates.extractionPipelineEnabled) {
    blockedActions.push({
      action: 'run_extraction',
      reasonCode: 'PHASE_11_EXTRACTION_PENDING',
      message: 'OCR and vision extraction pipeline is scheduled for Phase 11.',
    });
  }
  if (!state.featureGates.finalSubmissionEnabled) {
    blockedActions.push({
      action: 'submit_application',
      reasonCode: 'PHASE_15_SUBMISSION_PENDING',
      message: 'Final consent recording and submission are scheduled for Phase 15.',
    });
  }
  if (state.application && !isApplicationStatusEditableByApplicant(state.application.status)) {
    blockedActions.push({
      action: 'edit_application',
      reasonCode: 'APPLICATION_LOCKED',
      message: `Application in '${state.application.status}' status cannot be edited directly by the applicant.`,
    });
  }

  const actionable = tasks.filter((t) => t.state === 'pending' || t.state === 'in_progress');
  const waiting = tasks.filter((t) => t.state === 'waiting');
  const blocked = tasks.filter((t) => t.state === 'blocked');

  const recommendedTask = actionable[0] ?? waiting[0] ?? blocked[0] ?? null;

  const parallelPermittedTasks = recommendedTask
    ? tasks
        .filter(
          (t) =>
            t.taskId !== recommendedTask.taskId &&
            t.canRunInParallel &&
            (t.state === 'pending' || t.state === 'in_progress'),
        )
        .slice(0, 6)
    : [];

  const allowedSet = new Set<string>(['ask_general_questions']);
  for (const task of tasks) {
    if (task.state !== 'blocked') {
      for (const act of task.allowedActions) {
        allowedSet.add(act);
      }
    }
  }
  if (state.application) {
    allowedSet.add('view_application_status');
  }

  return {
    recommendedTask,
    parallelPermittedTasks,
    allowedActions: [...allowedSet],
    blockedActions,
  };
}
