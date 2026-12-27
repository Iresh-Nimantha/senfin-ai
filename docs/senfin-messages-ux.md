# Senfin messages and correction requests

Open Messages and expand Correction requests. The inbox reads the authenticated application corrections endpoint and displays applicant-facing explanations, reasons and actions. Failed requests and pending schema return a retry state. An empty successful response shows no active requests. Collapse and reopen to refresh.

The existing private reply endpoint remains separate. A reply does not submit corrected documents or create a revised submission. The screenshot uses a synthetic response. Durable correction storage, staff delivery and secure resubmission need staging verification.

![Senfin messages and correction requests](phase28/corrections.png)

[Browser comparisons](phase-28-visual-verification.md) · [Verification report](phase-28-verification-report.md)

## Staging follow-up

The correction endpoint now denies hidden, missing and unverifiable applications. Two staging accounts verified 200 for the owner and 403 for the other user. A reopened application can display the latest recognized staff correction instructions from the existing message thread. Review application returns the applicant to the current draft. The message cannot grant editing privileges. Staff-driven correction resubmission still requires end-to-end validation.
