# Investment Adviser Integration — Phase 16

## Assignment Lookup (`server/broker/adviser-information-service.ts`)
- Backed by shared `broker_application_assignments`, `investment_advisers`, `broker_branches`, and `broker_companies` tables.
- `resolveAssignmentRoutingContext` (`server/broker/assignment-context-service.ts`) sets `routingQueue` to `'assigned_adviser'` only when `investmentAdviserId` exists; otherwise `'unassigned_review_queue'`.

## Honest Unassigned State
- In `BrokerMessagesDialog`, unassigned applications display `"No adviser assigned yet"` explaining that Senfin assigns an adviser after review begins.
- Permitted actions (`getAvailableBrokerContactActions`) dynamically adjust labels between `"Message adviser"` and `"Message Senfin review team"`.
