# Bank document extraction

Separate statement and passbook tiles share the bank header extractor. The parser recognizes explicitly labeled bank, branch, holder, account number and currency. It can also recognize a separate mailing address, additional account holder, ownership, SWIFT/BIC and statement date bounds when printed. Account strings preserve leading zeros.

Recognizable transaction headings bound the input to the account header. No transaction histories or balance values are mapped into the draft. Header parsing is heuristic and cannot establish that the account is active or is owned solely by the applicant. The approved bank reference table is needed for authoritative code lookup.
