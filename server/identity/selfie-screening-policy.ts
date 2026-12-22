/**
 * Selfie & Identity Screening Policy — Phase 19
 *
 * Enforces calm, honest, regulatory-safe handling of selfie/identity captures:
 * - Basic image quality checks (single face, clear lighting, unobstructed framing)
 * - Optional AI-generated image risk score is treated STRICTLY as `probabilistic_risk_screening`
 * - NEVER auto-rejects an applicant solely on an uncertain AI-generated image score
 * - NEVER claims an automated selfie or VLM check proves liveness or identity authenticity
 * - Explicitly preserves Senfin's stakeholder requirement for a live WhatsApp video call
 */

export type SelfieScreeningOutcome =
  | 'retake_requested'
  | 'ready_for_human_review'
  | 'escalated_human_review';

export interface SelfieCaptureObservation {
  faceCount: number;
  imageClear: boolean;
  lightingAdequate: boolean;
  faceFullyVisible: boolean;
  /**
   * Optional probabilistic score in [0, 1] from a future external image-forensics provider
   * indicating estimated likelihood of synthetic/AI generation. Must remain `null` when
   * no real forensics provider is configured.
   */
  syntheticRiskScore?: number | null;
}

export interface SelfieScreeningDecision {
  outcome: SelfieScreeningOutcome;
  /** Fixed compliance classification for any automated synthetic-media check. */
  riskScreeningClassification: 'probabilistic_risk_screening';
  /** Automated checks never prove live presence or document authenticity. */
  livenessProven: false;
  authenticityProven: false;
  /** Always true per stakeholder policy: Senfin verifies identity via WhatsApp video call. */
  whatsappVideoVerificationRequired: true;
  /** Whether a human reviewer must inspect the capture before proceeding. */
  requiresHumanReview: boolean;
  /** Safe to reject automatically? Always false for uncertain probabilistic risk scores. */
  autoRejected: false;
  /** Friendly, non-technical message safe to show to applicants. */
  applicantMessage: string;
  /** Specific plain-language quality tips when a retake is requested. */
  retakeReasons: string[];
}

export function evaluateSelfieScreeningPolicy(
  obs: SelfieCaptureObservation,
): SelfieScreeningDecision {
  const retakeReasons: string[] = [];

  if (obs.faceCount === 0) {
    retakeReasons.push('No clear face was detected. Please face the camera straight on.');
  } else if (obs.faceCount > 1) {
    retakeReasons.push('Multiple faces appear in the photo. Please take the selfie alone.');
  }
  if (!obs.imageClear) {
    retakeReasons.push('The photo looks blurry. Please hold the camera steady and try again.');
  }
  if (!obs.lightingAdequate) {
    retakeReasons.push('The lighting looks dim or backlit. Please move to a brighter area.');
  }
  if (!obs.faceFullyVisible) {
    retakeReasons.push(
      'Please make sure your full face is visible without sunglasses, masks, or shadows.',
    );
  }

  if (retakeReasons.length > 0) {
    return {
      outcome: 'retake_requested',
      riskScreeningClassification: 'probabilistic_risk_screening',
      livenessProven: false,
      authenticityProven: false,
      whatsappVideoVerificationRequired: true,
      requiresHumanReview: false,
      autoRejected: false,
      applicantMessage:
        'Please retake your selfie so our team can review it clearly before your WhatsApp video verification call.',
      retakeReasons,
    };
  }

  const hasValidScore =
    typeof obs.syntheticRiskScore === 'number' &&
    Number.isFinite(obs.syntheticRiskScore) &&
    obs.syntheticRiskScore >= 0 &&
    obs.syntheticRiskScore <= 1;

  // High or uncertain synthetic-media score routes to human review; NEVER auto-rejects.
  if (hasValidScore && (obs.syntheticRiskScore as number) >= 0.45) {
    return {
      outcome: 'escalated_human_review',
      riskScreeningClassification: 'probabilistic_risk_screening',
      livenessProven: false,
      authenticityProven: false,
      whatsappVideoVerificationRequired: true,
      requiresHumanReview: true,
      autoRejected: false,
      applicantMessage:
        "We've saved your selfie for a quick check by our team. You'll also complete a short WhatsApp video call to confirm your identity.",
      retakeReasons: [],
    };
  }

  return {
    outcome: 'ready_for_human_review',
    riskScreeningClassification: 'probabilistic_risk_screening',
    livenessProven: false,
    authenticityProven: false,
    whatsappVideoVerificationRequired: true,
    requiresHumanReview: true,
    autoRejected: false,
    applicantMessage:
      'Your selfie looks clear and has been saved for review. Our team will confirm your identity during your WhatsApp video call.',
    retakeReasons: [],
  };
}
