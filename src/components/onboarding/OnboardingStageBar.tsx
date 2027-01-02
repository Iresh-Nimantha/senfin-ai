import { motion } from 'motion/react';
import { AlertTriangle, Check, Clock, Lock, Pause, Play, X } from 'lucide-react';
import type { UiDictionary } from '@/src/lib/i18n/dictionaries';
import {
  UI_ONBOARDING_STAGES,
  type OnboardingSessionState,
} from '@/src/lib/onboarding/stage-mapping';
import type { UiOnboardingStageId } from '@/src/lib/validation/schemas';
import { cn } from '@/src/lib/utils';

export interface AuthoritativeStageProgressView {
  stageId: UiOnboardingStageId;
  state: 'not_started' | 'in_progress' | 'waiting' | 'completed' | 'requires_attention' | 'blocked';
  requiredCount: number;
  completedCount: number;
}

export interface AuthoritativeWorkflowBarData {
  rulesVersion: string;
  percentage: number;
  stages: AuthoritativeStageProgressView[];
}

interface OnboardingStageBarProps {
  state: OnboardingSessionState;
  workflowData?: AuthoritativeWorkflowBarData | null;
  t?: UiDictionary;
  onSelectStage: (stageId: UiOnboardingStageId) => void;
  onTogglePause: () => void;
  onClose: () => void;
  onOpenQuestionnaire?: () => void;
  onOpenReadiness?: () => void;
}

/**
 * Shown strictly ONLY during an active or paused CDS registration journey.
 * Maps the 5 user-facing stages safely onto the 3 authoritative DB stages:
 * verify, complete, and review.
 */
export function OnboardingStageBar({
  state,
  workflowData,
  t,
  onSelectStage,
  onTogglePause,
  onClose,
  onOpenQuestionnaire,
  onOpenReadiness,
}: OnboardingStageBarProps) {
  if (state.status === 'idle') {
    return null;
  }

  const activeIndex = UI_ONBOARDING_STAGES.findIndex(
    (stage) => stage.id === state.currentUiStage,
  );
  const currentDefinition = UI_ONBOARDING_STAGES[Math.max(0, activeIndex)];
  const labels = t?.onboardingStages;
  const stageShortLabel =
    labels?.shortLabels[currentDefinition.id] ?? currentDefinition.shortLabel;

  const progressMap = new Map(
    (workflowData?.stages ?? []).map((entry) => [entry.stageId, entry]),
  );

  return (
    <motion.section
      initial={{ opacity: 0, y: -6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
      aria-label="CDS registration progress"
      className="border-b border-border bg-surface/80 backdrop-blur-sm"
    >
      <div className="mx-auto max-w-3xl px-4 py-2.5 sm:px-6">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-semibold text-foreground">
              <span className="sm:hidden">
                {state.status === 'paused'
                  ? `${labels?.pausedTitle ?? 'Paused'} · ${currentDefinition.order}/5`
                  : `${currentDefinition.order}/5 · ${stageShortLabel}`}
              </span>
              <span className="hidden sm:inline">
                {state.status === 'paused'
                  ? `${labels?.pausedTitle ?? 'Registration paused'} — Step ${currentDefinition.order} of 5`
                  : `${labels?.barTitle ?? 'CDS Registration'} — Step ${currentDefinition.order} of 5: ${stageShortLabel}`}
              </span>
            </p>
            {workflowData ? (
              <p className="mt-0.5 truncate text-[11px] text-muted-foreground tabular-nums">
                {workflowData.percentage}% complete
              </p>
            ) : null}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {onOpenQuestionnaire && (
              <button
                type="button"
                onClick={onOpenQuestionnaire}
                className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border bg-background px-2.5 text-xs font-medium text-foreground transition-colors hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring whitespace-nowrap cursor-pointer"
              >
                {labels?.openQuestionnaire ?? 'Questionnaire'}
              </button>
            )}
            {onOpenReadiness && (
              <button
                type="button"
                onClick={onOpenReadiness}
                className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border bg-background px-2.5 text-xs font-medium text-foreground transition-colors hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring whitespace-nowrap cursor-pointer"
              >
                {labels?.openReadiness ?? 'Readiness'}
              </button>
            )}
            <button
              type="button"
              onClick={onTogglePause}
              className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border bg-background px-2.5 text-xs font-medium text-foreground transition-colors hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring whitespace-nowrap cursor-pointer"
            >
              {state.status === 'paused' ? (
                <>
                  <Play className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                  {labels?.resume ?? 'Resume'}
                </>
              ) : (
                <>
                  <Pause className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
                  {labels?.pause ?? 'Pause'}
                </>
              )}
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label={labels?.closeGuide ?? 'Close onboarding guide'}
              className="inline-flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring cursor-pointer"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* 5-stage selector — scrollable internally on narrow screens without causing page overflow */}
        <ol className="senfin-scroll mt-2 flex items-center gap-1 overflow-x-auto pb-0.5">
          {UI_ONBOARDING_STAGES.map((stage, index) => {
            const isCurrent = stage.id === state.currentUiStage;
            const stageProgress = progressMap.get(stage.id);
            const authoritativeState = stageProgress?.state;
            const isCompleted = authoritativeState === 'completed' || (!authoritativeState && index < activeIndex);
            const needsAttention = authoritativeState === 'requires_attention';
            const isWaiting = authoritativeState === 'waiting';
            const isBlocked = authoritativeState === 'blocked';
            const shortLabel = labels?.shortLabels[stage.id] ?? stage.shortLabel;

            return (
              <li key={stage.id} className="min-w-0 shrink-0 sm:flex-1">
                <button
                  type="button"
                  onClick={() => onSelectStage(stage.id)}
                  aria-current={isCurrent ? 'step' : undefined}
                  className={cn(
                    'flex w-full items-center gap-1.5 rounded-md px-2 py-1.5 text-left text-[11px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-ring whitespace-nowrap cursor-pointer',
                    isCurrent
                      ? 'bg-accent text-accent-foreground'
                      : isCompleted
                        ? 'text-foreground hover:bg-muted'
                        : needsAttention
                          ? 'text-warning-foreground hover:bg-muted'
                          : 'text-muted-foreground hover:bg-muted hover:text-foreground',
                  )}
                >
                  <span
                    className={cn(
                      'inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-[10px] font-semibold tabular-nums',
                      isCurrent
                        ? 'bg-primary text-primary-foreground'
                        : isCompleted
                          ? 'bg-primary/15 text-primary'
                          : needsAttention
                            ? 'bg-warning-surface text-warning'
                            : 'bg-muted text-muted-foreground',
                    )}
                  >
                    {isCompleted ? (
                      <Check className="h-2.5 w-2.5" aria-hidden="true" />
                    ) : needsAttention ? (
                      <AlertTriangle className="h-2.5 w-2.5" aria-hidden="true" />
                    ) : isWaiting ? (
                      <Clock className="h-2.5 w-2.5" aria-hidden="true" />
                    ) : isBlocked ? (
                      <Lock className="h-2.5 w-2.5" aria-hidden="true" />
                    ) : (
                      stage.order
                    )}
                  </span>
                  <span className="truncate">{shortLabel}</span>
                </button>
              </li>
            );
          })}
        </ol>

      </div>
    </motion.section>
  );
}
