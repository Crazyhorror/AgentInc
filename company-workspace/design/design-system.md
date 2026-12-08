# PulseBoard — Design Tokens & Visual Direction

**Owner:** Sofia Rossi (Lead Product Designer)  
**Date:** 2026-12-08  
**Status:** v1.0 MVP Specification (Aligned with `docs/prd.md`)  
**Companion Files:** `design/tokens.css` (CSS custom properties), `docs/design/wireframes.md` (layout & widget states)

---

## 1. Visual Direction: "Calm Precision"

PulseBoard is a focus tool first and a team awareness tool second. Its aesthetic avoids noisy dashboards, heavy shadows, and aggressive gamification in favor of **Calm Precision**:

1. **Daylight-First Clarity:** A soft cool-neutral canvas (`#F8FAFC`) paired with crisp white cards (`#FFFFFF`) and hairline borders (`#E2E8F0`) keeps cognitive load near zero.
2. **State Over Decoration:** Color is reserved strictly for actionable controls, active timer progress, and team presence statuses (`Deep Focus`, `Available`, `In Review`, `Away`).
3. **Swiss Typographic Rhythm:** Clean geometric sans (`Inter`) for UI paired with monospace tabular numerals (`JetBrains Mono` / `tabular-nums`) so countdown digits never jitter horizontally.
4. **Accessible by Default:** Every text/surface pair meets or exceeds **WCAG 2.1 AA** (`>= 4.5:1` for body text, `>= 3:1` for UI controls and large numerals), with unmistakable keyboard focus rings.

---

## 2. Color Palette & Semantic Tokens

### 2.1 Surfaces & Borders
| Token | Hex | Usage |
|---|---|---|
| `--pb-bg-canvas` | `#F8FAFC` | Page background canvas |
| `--pb-bg-surface` | `#FFFFFF` | Primary widget cards (Focus Timer, Top-3 Priorities, Team Pulse) |
| `--pb-bg-subtle` | `#F1F5F9` | Inset panels, preset pill tracks, hover rows, completed slot fill |
| `--pb-border-default` | `#E2E8F0` | Card outlines, dividers, secondary button borders |
| `--pb-border-strong` | `#CBD5E1` | Input borders, interactive hover borders |

### 2.2 Text Hierarchy
| Token | Hex | Usage |
|---|---|---|
| `--pb-text-primary` | `#0F172A` | Headings, timer display, priority titles, primary labels |
| `--pb-text-secondary` | `#475569` | Descriptions, teammate focus notes, button labels |
| `--pb-text-muted` | `#64748B` | Relative timestamps, keyboard hints, empty-state helper copy |
| `--pb-text-inverse` | `#FFFFFF` | Text on filled primary/destructive buttons |

### 2.3 Brand & Action Accent
| Token | Hex | Usage |
|---|---|---|
| `--pb-accent-primary` | `#4F46E5` | Primary CTA (`Start Focus`, `Resume`, active progress arc) |
| `--pb-accent-hover` | `#4338CA` | Primary button hover, active link text |
| `--pb-accent-soft` | `#EEF2FF` | Active preset pill fill, linked priority highlight, focus banner |
| `--pb-accent-border` | `#C7D2FE` | Border for active/linked cards and focus-active ring highlight |
| `--pb-focus-ring` | `#4F46E5` | Keyboard `:focus-visible` outline (`2px solid`, `2px` offset) |

### 2.4 Semantic & Team Pulse Status Tokens
Every status pairs a high-contrast text color, a soft badge surface, and a vibrant 8px indicator dot.

| Status / State | Text Token | Text Hex | Surface Token | Surface Hex | Dot / Accent Hex |
|---|---|---|---|---|---|
| **Deep Focus** / Timer Active | `--pb-status-focus-text` | `#4338CA` | `--pb-status-focus-bg` | `#EEF2FF` | `#4F46E5` |
| **Available** / Completed | `--pb-status-available-text` | `#047857` | `--pb-status-available-bg` | `#ECFDF5` | `#10B981` |
| **In Review** / Timer Paused | `--pb-status-review-text` | `#B45309` | `--pb-status-review-bg` | `#FFFBEB` | `#F59E0B` |
| **Away** / Idle / Muted | `--pb-status-away-text` | `#475569` | `--pb-status-away-bg` | `#F1F5F9` | `#94A3B8` |
| **Destructive** (Delete / Reset) | `--pb-danger-text` | `#B91C1C` | `--pb-danger-bg` | `#FEF2F2` | `#DC2626` |

### 2.5 WCAG AA Contrast Verification Matrix
| Foreground | Background | Ratio | Rating |
|---|---|---|---|
| `#0F172A` (`text-primary`) | `#FFFFFF` (`bg-surface`) | **17.8 : 1** | AAA |
| `#475569` (`text-secondary`) | `#F8FAFC` (`bg-canvas`) | **7.2 : 1** | AAA |
| `#64748B` (`text-muted`) | `#FFFFFF` (`bg-surface`) | **4.75 : 1** | AA Pass |
| `#64748B` (`text-muted`) | `#F8FAFC` (`bg-canvas`) | **4.54 : 1** | AA Pass |
| `#FFFFFF` (`text-inverse`) | `#4F46E5` (`accent-primary`) | **6.29 : 1** | AA Pass |
| `#4338CA` (`status-focus-text`) | `#EEF2FF` (`status-focus-bg`) | **7.3 : 1** | AAA |
| `#047857` (`status-available-text`) | `#ECFDF5` (`status-available-bg`) | **5.2 : 1** | AA Pass |
| `#B45309` (`status-review-text`) | `#FFFBEB` (`status-review-bg`) | **5.0 : 1** | AA Pass |
| `#475569` (`status-away-text`) | `#F1F5F9` (`status-away-bg`) | **7.0 : 1** | AAA |
| `#FFFFFF` (`text-inverse`) | `#DC2626` (`danger-fill`) | **4.8 : 1** | AA Pass |

---

## 3. Typography Scale

### Font Stacks
- **UI Sans (`--pb-font-sans`):** `'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif`
- **Timer & Numeric Mono (`--pb-font-mono`):** `'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace`

> **Rule:** All countdown numerals, session counters, and timestamps MUST apply `font-variant-numeric: tabular-nums;` so digits stay aligned as seconds tick.

### Type Ramp
| Token | Size / Line-Height | Weight | Tracking | Usage |
|---|---|---|---|---|
| `--pb-text-timer` | `3.5rem` (56px) / `1.05` | `600` | `-0.03em` | Main Focus Timer countdown (`25:00`) |
| `--pb-text-h1` | `1.375rem` (22px) / `1.25` | `700` | `-0.02em` | Brand title / page greeting |
| `--pb-text-h2` | `1rem` (16px) / `1.35` | `600` | `-0.01em` | Card section headings (`Focus Timer`, `Today's Top 3`, `Team Pulse`) |
| `--pb-text-body` | `0.9375rem` (15px) / `1.5` | `400` / `500` | `0` | Priority titles, teammate names, inputs |
| `--pb-text-sm` | `0.8125rem` (13px) / `1.45` | `400` / `500` | `0` | Focus notes, secondary buttons, helper text |
| `--pb-text-xs` | `0.75rem` (12px) / `1.3` | `500` / `600` | `0.02em` | Status pills, timestamps, keyboard badges (`Space`, `R`), section kickers |

---

## 4. Spacing, Elevation & Radius

### Spacing Scale (4px base, 8px primary rhythm)
| Token | Value | Common Usage |
|---|---|---|
| `--pb-space-1` | `4px` | Icon-to-label gap, tight badge padding |
| `--pb-space-2` | `8px` | Control group gap, inline element spacing |
| `--pb-space-3` | `12px` | Compact card inner padding, priority row gap |
| `--pb-space-4` | `16px` | Standard element spacing, narrow viewport page gutter |
| `--pb-space-5` | `20px` | Card internal padding (compact) |
| `--pb-space-6` | `24px` | Primary card padding, desktop grid gap |
| `--pb-space-8` | `32px` | Section vertical separation, desktop page padding |

### Radii & Elevation
| Token | Value | Usage |
|---|---|---|
| `--pb-radius-sm` | `6px` | Inputs, keyboard shortcut chips, small icon buttons |
| `--pb-radius-md` | `10px` | Primary/secondary buttons, priority slot rows |
| `--pb-radius-lg` | `16px` | Dashboard widget cards |
| `--pb-radius-full` | `9999px` | Status pills, preset segmented pills, avatar badges |
| `--pb-shadow-card` | `0 1px 2px rgba(15, 23, 42, 0.04), 0 1px 3px rgba(15, 23, 42, 0.03)` | Subtle lift on white widget cards |
| `--pb-shadow-elevated` | `0 8px 24px rgba(15, 23, 42, 0.08)` | Confirmation popover (`Reset Demo Data`) or toast |

---

## 5. Layout Principles & Responsive Grid

1. **Max Width & Breathing Room:** Main container caps at `1120px` (`--pb-container-max`), centered with `24px` horizontal padding on desktop and `16px` on narrow viewports.
2. **Asymmetric Two-Column Desktop Grid (`>= 1024px`):**
   - **Row 1 (Primary Workspace):** `grid-template-columns: minmax(0, 7fr) minmax(320px, 5fr); gap: 24px;`
     - Left column (`7fr`): **Focus Timer Widget** (hero focal point).
     - Right column (`5fr`): **Today's Top-3 Priorities** (immediately adjacent so linking a priority to the timer is effortless).
   - **Row 2 (Full-Width Strip):** **Async Team Pulse Strip** spanning both columns (`1fr`) with My Status Check-In on top and a responsive 4-column teammate card grid (`repeat(auto-fit, minmax(220px, 1fr))`) below.
3. **Tablet (`768px – 1023px`):** Two equal columns (`1fr 1fr`) for Timer + Priorities; 2-column teammate grid in Team Pulse.
4. **Narrow / Mobile (`< 768px`):** Single-column stack in priority order:
   1. Compact Top Bar
   2. Focus Timer Widget
   3. Today's Top-3 Priorities
   4. Async Team Pulse Strip (My Status Check-In + stacked teammate cards)

---

## 6. Interaction, Motion & Accessibility Rules

- **Focus Ring:** Never suppress outlines. Apply `outline: 2px solid var(--pb-focus-ring); outline-offset: 2px;` on `:focus-visible`.
- **Hit Targets:** Minimum `36px × 36px` (`40px` preferred on narrow viewports) for all buttons, checkboxes, and status selectors.
- **Motion:**
  - Micro-transitions: `150ms cubic-bezier(0.2, 0, 0, 1)` for hover, status color, and progress bar updates.
  - Active Timer indicator: subtle `2.4s` opacity pulse on the `Deep Focus` dot only (no distracting spinning animations).
  - Honor `@media (prefers-reduced-motion: reduce)` by disabling pulse animations and shortening transitions to `0.01ms`.
- **Non-Color Redundancy:** Every status (`Deep Focus`, `Available`, `In Review`, `Away`) and timer state (`Idle`, `Focusing`, `Paused`, `Completed`) pairs color with an explicit text label and icon/symbol so color-blind users get 100% parity.
