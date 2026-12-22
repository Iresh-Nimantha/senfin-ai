# Responsive Design Guide

## Target Viewport Matrix

The UI is designed mobile-first and checked for zero horizontal overflow, clean wrapping, and usable touch targets across 8 widths:

| Width (px) | Class | Key Layout Behavior |
| --- | --- | --- |
| `320` | Narrow mobile | Drawer sidebar, single-column prompt cards, compact header & composer |
| `375` | Standard mobile | Drawer sidebar, single-column prompt cards, truncated composer placeholder |
| `390` | Modern mobile | Drawer sidebar, balanced vertical rhythm, safe-area bottom inset |
| `430` | Large mobile | Drawer sidebar, comfortable reading column padding |
| `768` | Tablet portrait | Two-column starter prompt grid, generous composer spacing |
| `1024` | Small desktop | Persistent collapsible `260px` sidebar, `800px` max chat width |
| `1440` | Standard desktop | Centered `800px` reading canvas balanced with `260px` sidebar |
| `1920` | Wide desktop | No stretched text lines; content remains anchored at `800px` max width |

## Multilingual Layout Safety (EN / SI / TA)

Sinhala (`Noto Sans Sinhala`) and Tamil (`Noto Sans Tamil`) glyphs are frequently wider and taller than English `Inter` text. Interactive rows, headings, prompt cards, and composer controls avoid fixed heights or aggressive clipping so localized labels wrap cleanly without overflowing on `320–390px` screens.

## Safe-Area & Keyboard Support

- Composer applies bottom padding incorporating `env(safe-area-inset-bottom)` for notched mobile devices.
- Scrollable conversation container preserves bottom clearance so messages and focus rings are never hidden behind the sticky composer.
