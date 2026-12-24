# Verifying removal

Draft deletion writes an empty payload under an owner and revision predicate. The row keeps its increasing revision to prevent stale tabs recreating erased data. Single-detail removal lists related fields in the plan. The server reads back the entire remaining payload. Memory removal uses owner, ID and update timestamp, then checks remaining count. Preference changes are read back. Only unlinked personal threads can be hidden.

Independent writes can partly succeed. Completed categories are returned separately. On interruption, reload and prepare a new plan from current state. The request invalidates server caches and the client clears draft proposals, the document queue and active chat state. Other tabs require refresh. No private object is removed and no storage erasure has been verified. Database and storage reconciliation remains gated.
