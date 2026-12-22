# Accessibility Audit

**Date:** 2026-12-22  
**Method:** Headless Chromium (`playwright-cli`) DOM & landmark inspection, keyboard focus review, responsive viewport audit across 8 sizes (`320px`–`1920px`), and visual screenshot review in light and dark modes.

## Verified Passing Checks

- **Skip navigation & main landmark:** A keyboard-focusable skip-to-main-content link targets `<main id="main-content" tabIndex={-1}>`.
- **Document language:** `<html lang="en">` is present by default and updates dynamically to match the selected locale (`en`, `si`, `ta`).
- **Typography & multilingual script support:** Sinhala and Tamil font fallbacks are configured, and dark mode includes subtle optical letter-spacing compensation (`.dark body { letter-spacing: 0.005em; }`) to preserve glyph clarity on dark surfaces.
- **Scroll padding & sticky composer clearance:** `scroll-padding-bottom: 7rem` keeps focused controls and chat anchors from being obscured beneath the bottom message composer.
- **Semantic landmarks & labels:** Single page `<h1>`, semantic `<header>`, `<aside>`, `<main>`, and `<form>` landmarks, plus explicit `aria-label` attributes on interactive controls including sidebar toggle, composer controls, notifications, and profile menu.
- **Profile & privacy navigation:** `ProfileMenu` exposes keyboard-accessible `Profile settings` and `Privacy settings` items wired to the corresponding `SettingsDialog` tabs.
- **Keyboard dismissal & dialog focus:** Radix-based dialogs trap focus while open and close cleanly on `Escape`.
- **Contextual clutter reduction:** Guest/welcome composer hides the attachment control when document uploads are not yet active (`hasAttachmentInGuestWelcome: false`), reducing irrelevant tab stops.
- **Responsive layout & touch targets:** Zero horizontal overflow and zero header overflow across all 8 tested viewports:
  - `320x568` (`56px` header)
  - `375x812` (`56px` header)
  - `390x844` (`56px` header)
  - `430x932` (`56px` header)
  - `768x1024` (`58px` header)
  - `1024x768` (`58px` header)
  - `1440x900` (`58px` header)
  - `1920x1080` (`58px` header)
- **Visual contrast & theme parity:** Light (`p19-desktop-light.png`) and dark (`p19-desktop-dark.png`, `p19-mobile-dark.png`) modes render cleanly with crisp contrast and visible keyboard focus rings.
- **Runtime console health:** `0` console errors and `0` console warnings.

## Honest Limitations & Manual Audits Required

Full WCAG 2.2 AA certification **cannot** be claimed from automated headless checks alone. The following remain required before formal accessibility sign-off:

- Manual screen-reader walkthroughs using **NVDA** (Windows), **VoiceOver** (macOS/iOS), and **TalkBack** (Android) across Google sign-in, chat streaming, questionnaire forms, document upload, and OTP verification.
- Sinhala (`si`) and Tamil (`ta`) pronunciation and reading-order verification with native assistive-technology users.
- Automated `axe-core` audit across authenticated onboarding flows and every dialog state once live database/OAuth testing is completed in a standalone browser.
- Real-user testing with keyboard-only and zoomed (`200%`–`400%`) browser settings.
