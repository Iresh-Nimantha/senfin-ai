# Accessibility Checklist

Target standard: **WCAG 2.2 AA** equivalent principles applied across Phase 03 components.

## Implemented Safeguards

- [x] **Semantic landmarks**: `<aside>` sidebar, `<header>` top bar, `<main>` reading canvas, `<form>` composer and generative forms.
- [x] **Keyboard navigation**: Tab traversal across sidebar controls, header actions, prompt cards, composer, and dialogs via Radix UI primitives (`Dialog`, `DropdownMenu`, `Popover`, `Tooltip`).
- [x] **Focus visibility**: Explicit `focus-visible:outline-2 focus-visible:outline-ring` styling across interactive elements.
- [x] **Form labeling & errors**: Explicit `<label htmlFor>` bindings on `ExtractedFieldsForm`, `MissingInformationForm`, and `ConsentCard`; validation messages use `role="alert"`.
- [x] **Consent safety**: All `ConsentCard` checkboxes start unchecked and require explicit user interaction.
- [x] **Color contrast**: Primary `#087968` on white, dark `#17221F` text on white, and `#edf2f0` on `#111816` dark background maintain strong text contrast; official Senfin logo rests on a solid white rounded frame in both themes.
- [x] **Touch targets**: Minimum `44px` hit areas on primary buttons, checkboxes, and mobile controls where practical.
- [x] **Reduced motion**: Subtle `120–220ms` animations respect system `prefers-reduced-motion` preferences.
- [x] **Internationalization**: `Inter`, `Noto Sans Sinhala`, and `Noto Sans Tamil` loaded cleanly; EN/SI/TA dictionaries maintain complete key parity.

## Items Requiring Ongoing Audit Once Live Backend Connects

- [ ] Screen-reader announcement tuning for real-time SSE token streaming (`aria-live="polite"` throttling).
- [ ] Manual keyboard-only verification of live OAuth redirect recovery and SMS OTP resend timers.
- [ ] Real PDF/image viewer keyboard controls and alt-text fallback descriptions.
