# Applicant UI audit

The original chat and onboarding form competed for the same scroll area. Opening the application now hides the welcome area and transcript. Back to chat restores the conversation. The composer remains available for changes.

## Measurements from browser accessibility trees

| Synthetic state | Before | After |
|---|---|---|
| Address evidence | 3 Confirm, 3 Reject, 4 textboxes | 3 Review, 1 textbox |
| Bank evidence | 3 Confirm, 2 Reject, 3 textboxes | 3 Review, 1 textbox |
| Extracted draft | 13 Confirm | 10 Confirm |
| Seeded full draft | 6 Confirm | 6 Confirm |

Counts include the composer and offscreen accessible controls. Exact button names exclude group confirmations. Individual review now takes an extra click to open. The full draft still has repeated controls. In the missing-information fixture, 18 entries include document and staff checks. These are not 18 questions for the applicant.

No participant timings, device completion rates, extraction accuracy percentages or database failure rates were measured.

![Previous address review](phase28/before-address.png)

![Applicant UI audit](phase28/address.png)

[Browser comparisons](phase-28-visual-verification.md) · [Verification report](phase-28-verification-report.md)
