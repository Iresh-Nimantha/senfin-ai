# Notification Preferences — Phase 16

## Policy (`server/notifications/notification-preferences.ts`)
- `inAppEnabled` is locked `true` server-side so authoritative application updates and security notices cannot be silenced.
- `emailEnabled`, `smsEnabled`, and `browserPushEnabled` remain forced `false` whenever their respective `externalChannelsConfigured` flags are `false`.
- Applicants can configure `optionalAnnouncementsEnabled` and `preferredLanguage` (`en`, `si`, `ta`).

## UI Presentation (`src/components/notifications/NotificationCenter.tsx`)
- Dedicated **Preferences** tab displays mandatory in-app status notice, in-app alert category toggles, and disabled external channel controls clearly labeled `"Disabled until an approved provider is configured."`
- Verified unclipped on desktop (`1440×900`) and mobile (`390×844`) via Playwright.
