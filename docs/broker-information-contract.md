# Broker Information Contract — Phase 16

## Source of Truth (`server/broker/broker-information-service.ts`)
- Maps directly to the existing shared `broker_companies` and `broker_branches` tables.
- Exposes only authorized public/assigned broker details (`companyName`, `branchName`, `officialPhone`, `officialEmail`, `supportNote`, `configured`).

## Honest Unconfigured Rendering (`BrokerInformationCard`)
- When broker directory data is absent or live backend is unconfigured, renders `"Broker company not yet assigned"` with an explanation that contact details load from the shared Supabase backend once connected.
- Never fabricates phone numbers, street addresses, or email addresses.
