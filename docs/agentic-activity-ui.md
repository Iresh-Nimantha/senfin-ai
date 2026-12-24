# Agent activity

AgentActivity renders pending, running, completed, cancelled and failed steps. The summary button reports expansion state. Active lists open automatically. The chat remounts the group on the terminal transition so the user can reopen a compact history. Tool categories map to fixed labels. Call identifiers, model output and tool arguments never supply display text.

The timeline belongs to the current response. Reopening older stored conversations may omit transient steps. An interrupted stream without a terminal tool event shows a stopped activity. This does not attest to server-side cancellation.
