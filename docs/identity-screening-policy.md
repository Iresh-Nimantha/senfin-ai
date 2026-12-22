# Identity Screening Policy (Phase 19)

Authoritative module: `server/identity/selfie-screening-policy.ts`

## Core Commitments
1. **Quality First, Plain Guidance**: Checks face presence (`faceCount === 1`), image clarity, adequate lighting, and full-face visibility. Poor photos return `retake_requested` with calm, everyday tips.
2. **Probabilistic Risk Screening Only**: When an external image-forensics provider is configured in production, any synthetic/AI-generated image score is classified strictly as `probabilistic_risk_screening`. No forensics provider is mocked or faked in this codebase.
3. **Never Auto-Reject on Uncertain Scores**: `autoRejected` is unconditionally `false`. Elevated scores (`>= 0.45`) route calmly to `escalated_human_review` (`requiresHumanReview: true`).
4. **No False Liveness or Authenticity Claims**: Both `livenessProven` and `authenticityProven` are unconditionally `false`. Automated checks never claim to prove live presence or legal identity authenticity.
5. **WhatsApp Video Call Preserved**: `whatsappVideoVerificationRequired` is unconditionally `true`, honoring Senfin's stakeholder verification requirement.

## Applicant-Facing Outcomes
| Outcome | Human Review | Auto-Rejected | WhatsApp Video Call |
| --- | --- | --- | --- |
| `retake_requested` | No (retake first) | No | Required |
| `ready_for_human_review` | Yes | No | Required |
| `escalated_human_review` | Yes (elevated check) | No | Required |
