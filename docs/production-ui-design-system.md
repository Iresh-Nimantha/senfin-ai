# Production UI Design System — Senfin AI

## Design Principles

Calm, trustworthy, chat-first financial assistant experience suitable for Sri Lankan CDS onboarding. Zero unnecessary telemetry chrome, zero fake sample user records, zero decorative clutter, single-level surface elevation, and clear separation between ordinary AI chat and active registration steps.

## Brand & Theme Tokens (`src/index.css`)

Tailwind CSS v4 with `@custom-variant dark (&:where(.dark, .dark *));` supporting **Light**, **Dark**, and **System** themes:

| Token | Light | Dark | Purpose |
|---|---|---|---|
| `--primary` | `#087968` | `#20a38e` | Primary CTAs, active selections, focus accents |
| `--primary-dark` | `#103d35` | `#103d35` | Brand accent foreground / deep green |
| `--accent` | `#e8f5ef` | `#18362e` | Soft green active surface |
| `--background` | `#ffffff` | `#111816` | Main canvas |
| `--surface` | `#f7f8fa` | `#17211e` | Sidebar and secondary surfaces |
| `--foreground` | `#17221f` | `#eaf1ee` | Primary body/heading text |
| `--border` | `#e2e8e5` | `#273531` | Subtle hairline dividers |

## Typography & Multilingual Support

- Primary font stack: `"Inter", "Noto Sans Sinhala", "Noto Sans Tamil", system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`.
- Tabular figures (`font-variant-numeric: tabular-nums`) on tables, guest counters, and numeric readouts.
- Headline containment with `text-wrap: balance` on welcome headings.
- Subtle optical letter-spacing compensation (`0.005em`) in dark mode for crisp legibility.

## Key UI Components

- **Google Sign-In Controls**: Official 4-color Google "G" SVG mark (`src/components/brand/GoogleIcon.tsx`) in `TopBar`, `AuthDialog`, `ProfileMenu`, and `SettingsDialog`.
- **Smooth Sidebar**: `motion/react` animated desktop collapse/expand (`260px` ↔ `0px`) and mobile slide-in drawer (`x: -100%` ↔ `0%`, `0.28s` ease `[0.22, 1, 0.36, 1]`).
- **Contextual Composer**: Document attachment trigger renders only when registration is active, an application exists, or uploads are explicitly enabled — keeping ordinary conversations minimal.
- **Profile Menu**: Displays real Google avatar (with initials fallback on error), display name, email + verification status, phone verification status, language selector, theme toggle, **Profile settings**, **Privacy settings**, and **Log out**.
- **Production Cleanliness**: Dev-only `UI gallery (21)` tab and `Security & readiness` shortcut in `SettingsDialog` are gated behind `import.meta.env.DEV`. Raw OAuth callback URLs appear only when Supabase Auth is not yet configured.
