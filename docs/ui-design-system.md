# Senfin AI CDS Onboarding Assistant — UI Design System

## Runtime Disclosure

- **Active framework**: Vite 8 + React 19 + Express 4 (`server.ts`) with Tailwind CSS v4. The container runtime does not host Next.js App Router; all Phase 03 design tokens, components, and layouts preserve this architecture without breaking the build container.
- **Design methodology**: Equivalent production design-system, visual hierarchy, and WCAG 2.2 AA accessibility principles are applied directly. The optional `UI/UX Pro Max` skill is not installed in this environment and is not claimed as installed.

## Brand Identity

- **Official logo**: `/public/senfin-logo.png` (151 × 148 px, 2,675 bytes) supplied by the project owner. Rendered by `SenfinMark` inside a crisp white rounded container (`bg-white border border-border rounded-lg p-0.5`) so contrast and original brand colors remain intact in both light and dark themes.

## Semantic Color Tokens (`src/index.css`)

| Token | Light Mode | Dark Mode | Purpose |
| --- | --- | --- | --- |
| `--primary` | `#087968` | `#16a08b` | Primary actions, focus rings, brand accents |
| `--primary-dark` | `#103D35` | `#103D35` | Hover/deep brand emphasis |
| `--primary-soft` / `--accent` | `#E8F5EF` | `#16332c` | Soft interactive selection tint |
| `--background` | `#FFFFFF` | `#111816` | Main conversation canvas |
| `--surface` | `#F7F8FA` | `#17211e` | Sidebar and secondary surfaces |
| `--surface-elevated` | `#FFFFFF` | `#1c2824` | Cards, dialogs, composer shell |
| `--foreground` | `#17221F` | `#edf2f0` | Primary body and heading text |
| `--muted-foreground` | `#64748B` | `#9bb0aa` | Secondary labels, hints, metadata |
| `--border` | `#E2E8E5` | `#273531` | Subtle structural dividers |

## Appearance Modes

- `light`, `dark`, and `system` modes are supported via `useTheme` (`localStorage` key `senfin_theme_preference`), responding dynamically to `prefers-color-scheme: dark` when `system` is selected.

## Typography

Loaded via Google Fonts in `index.html`:
- **English**: `Inter`
- **Sinhala**: `Noto Sans Sinhala`
- **Tamil**: `Noto Sans Tamil`

Type scale:
- Welcome heading: `26–32px` semibold with balanced wrapping.
- Body text: `14–16px` with generous line height (`1.6–1.7`).
- Secondary labels / metadata: `12–13px`.

## Layout Geometry & Motion

- Desktop sidebar width: `260px` (collapsible).
- Header height: `56–60px`.
- Conversation reading column max width: `800px`.
- Component corner radius: `10–16px`.
- Composer corner radius: `24px` with safe-area bottom inset padding.
- Minimum touch target: `44px` on interactive controls where practical.
- Transitions: subtle `120–220ms` fades and slides; respects `prefers-reduced-motion`.
