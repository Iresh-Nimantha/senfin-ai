# Human vs. AI Message Presentation — Phase 16

## Separation of Voices
- Human staff messages render through `HumanMessageCard` and `BrokerMessageList` with explicit sender name, role label, and `"(Human staff)"` attribution.
- AI assistant messages never impersonate broker staff or present speculative explanations as authoritative staff instructions.

## Multilingual Support
- UI strings for `NotificationCenter`, `NotificationBell`, `BrokerMessagesDialog`, and dictionaries (`src/lib/i18n/dictionaries.ts`) maintain full key parity across English (`en`), Sinhala (`si`), and Tamil (`ta`).

## Generative UI Registry
- Phase 16 registered 8 new allowlisted blocks (`BrokerMessageList`, `BrokerReplyComposer`, `ReplyPreviewCard`, `ApplicationUpdateCard`, `BrokerInformationCard`, `UnreadMessagesCard`, `NotificationPreferencesCard`, `RealtimeConnectionIndicator`), bringing the strictly Zod-validated allowlist from 41 to **49 components**.
