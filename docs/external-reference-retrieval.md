# Reference coverage

The existing bank and branch matchers depend on approved directories. The shipped default lists are empty. Keep the supplied bank name for review when the directory is unavailable. Scope a branch match to its bank and ask for clarification when ambiguous. Never invent a routing code.

The Test Bank fixture demonstrates display only. No live directory import or delegated lookup was performed. Import a versioned approved source and verify exact, alias, unknown and ambiguous matches before enabling automated completion. See [bank matching](bank-reference-matching.md).

![Reference coverage](phase28/bank.png)

[Browser comparisons](phase-28-visual-verification.md) · [Verification report](phase-28-verification-report.md)
