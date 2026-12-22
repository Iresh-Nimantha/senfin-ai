# Registration Progress Calculation

Implemented in `server/workflow/progress-calculator.ts`.

Each of the five UI stages reports an explicit state: `not_started`, `in_progress`, `waiting`, `completed`, `requires_attention`, or `blocked`, plus `requiredCount`, `completedCount`, and `blockingReasons`.

Progress percentage is strictly computed from `requiredRequirementsCompleted / requiredRequirementsTotal` across actual applicable requirements — never from chat message count or visited UI tabs.
