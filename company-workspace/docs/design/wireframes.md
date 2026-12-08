# PulseBoard MVP — Core Dashboard Wireframes & Widget States

**Owner:** Sofia Rossi (Lead Product Designer)  
**Date:** 2026-12-08  
**Status:** v1.0 MVP Wireframe Spec (Aligned with `docs/prd.md` & `design/design-system.md`)

---

## 1. Main Dashboard Grid

### 1.1 Desktop Layout (`>= 1024px`, max-width `1120px`)
Two-row layout: top workspace splits `7fr / 5fr` between the **Focus Timer** and **Today's Top-3 Priorities**, anchored below by the full-width **Async Team Pulse Strip**.

```text
+---------------------------------------------------------------------------------------------------+
|  [●] PulseBoard   Tue, Dec 8  •  2 sessions today        [● Deep Focus ▾]   [ ↺ Reset Demo Data ] |
+---------------------------------------------------------------------------------------------------+
|                                                                                                   |
|  +------------------------------------------------------+  +-----------------------------------+  |
|  | FOCUS TIMER                           [ Idle ]       |  | TODAY'S TOP 3           1 / 3     |  |
|  |                                                      |  |-----------------------------------|  |
|  |  Presets:  [ 15m Sprint ] [●25m Pomodoro] [ 50m Deep]|  |  [✓] 1. Finalize API schema  [⋮] |  |
|  |                                                      |  |         (strikethrough, muted)    |  |
|  |                     25:00                            |  |                                   |  |
|  |           [==========================]               |  |  [ ] 2. Review dashboard tokens   |  |
|  |                                                      |  |         [🎯 Focus] [↑][↓][✎][✕]   |  |
|  |  Linked Priority:                                    |  |                                   |  |
|  |  [ 🎯 Review dashboard tokens                    ▾ ] |  |  [ ] 3. Prep QA smoke checklist   |  |
|  |                                                      |  |         [🎯 Focus] [↑][↓][✎][✕]   |  |
|  |  [  ▶ Start Focus (Space)  ]    [ ↺ Reset (R) ]      |  |                                   |  |
|  |                                                      |  |  + Add priority (slots full: 3/3) |  |
|  |  [✓] Auto-switch my Pulse to Deep Focus on start     |  |  Tip: Click text to inline-edit   |  |
|  +------------------------------------------------------+  +-----------------------------------+  |
|                                                                                                   |
|  +---------------------------------------------------------------------------------------------+  |
|  | ASYNC TEAM PULSE                                                      4 teammates active    |  |
|  |---------------------------------------------------------------------------------------------|  |
|  |  MY CHECK-IN: [● Deep Focus ▾]  [ Working on: Review dashboard tokens...        ] [Update]  |  |
|  |---------------------------------------------------------------------------------------------|  |
|  |  +--------------------+ +--------------------+ +--------------------+ +------------------+  |  |
|  |  | [MC] Maya Chen     | | [LB] Liam Brooks   | | [SR] Sofia Rossi   | | [NK] Noah Kim    |  |  |
|  |  | ● Available        | | ● Deep Focus       | | ● In Review        | | ● Away           |  |  |
|  |  | Finalizing v1 PRD  | | LocalStorage model | | Checking AA tokens | | Lunch break      |  |  |
|  |  | 4m ago             | | 12m ago            | | 2m ago             | | 28m ago          |  |  |
|  |  +--------------------+ +--------------------+ +--------------------+ +------------------+  |  |
|  +---------------------------------------------------------------------------------------------+  |
+---------------------------------------------------------------------------------------------------+
```

### 1.2 Narrow / Mobile Layout (`< 768px`, single column)
Vertical stack preserves the user's primary workflow: **Timer -> Priorities -> Team Pulse**.

```text
+----------------------------------------+
| [●] PulseBoard         [↺ Reset Demo]  |
| Tue, Dec 8  •  2 sessions today        |
+----------------------------------------+
| FOCUS TIMER                   [ Idle ] |
| [ 15m ]  [● 25m ]  [ 50m ]             |
|                                        |
|                 25:00                  |
|       [========================]       |
| Linked: [ 🎯 Review dashboard...   ▾ ] |
| [        ▶ Start Focus         ]       |
| [           ↺ Reset            ]       |
| [✓] Auto-switch Pulse to Deep Focus    |
+----------------------------------------+
| TODAY'S TOP 3                    1 / 3 |
| [✓] 1. Finalize API schema         [✕] |
| [ ] 2. Review dashboard tokens  [🎯][✕]|
| [ ] 3. Prep QA smoke checklist  [🎯][✕]|
| [ + Add a priority...        ] [ Add ] |
+----------------------------------------+
| ASYNC TEAM PULSE           4 teammates |
| My Status: [● Deep Focus ▾]            |
| [ Focus headline...        ] [Update]  |
|----------------------------------------|
| [MC] Maya Chen          ● Available    |
| Finalizing v1 PRD               4m ago |
|----------------------------------------|
| [LB] Liam Brooks       ● Deep Focus    |
| LocalStorage model             12m ago |
|----------------------------------------|
| [SR] Sofia Rossi        ● In Review    |
| Checking AA tokens              2m ago |
|----------------------------------------|
| [NK] Noah Kim               ● Away     |
| Lunch break                    28m ago |
+----------------------------------------+
```

---

## 2. Focus Timer Widget States (US-1)

All 4 states share the same card footprint (no vertical layout shift when transitioning between states).

### 2.1 `idle` State
- **Badge:** `Idle` (`--pb-status-away-bg` / `--pb-status-away-text`)
- **Card Border:** `--pb-border-default`
- **Presets:** Enabled (`15m`, `25m`, `50m`); clicking switches duration immediately.
- **Progress Bar:** `0%` filled (`--pb-bg-subtle` track).
- **Controls:** Primary button **`▶ Start Focus`** (`--pb-accent-primary`), Secondary button **`↺ Reset`** (disabled when already at full preset duration).

```text
+------------------------------------------------------+
| FOCUS TIMER                                [ Idle ]  |
| [ 15m Sprint ]  [● 25m Pomodoro ]  [ 50m Deep Work ] |
|                                                      |
|                        25:00                         |
|   [----------------------------------------------]   |
|   Linked: [ 🎯 Review dashboard tokens           ▾ ] |
|                                                      |
|   [   ▶ Start Focus   ]        [ ↺ Reset ] (muted)   |
+------------------------------------------------------+
```

### 2.2 `active` (Focusing) State
- **Badge:** `● Focusing` (`--pb-status-focus-bg` / `--pb-status-focus-text` with subtle dot pulse)
- **Card Border:** `1.5px solid var(--pb-accent-border)` + subtle top accent stripe (`3px solid var(--pb-accent-primary)`).
- **Presets:** Disabled (muted) while timer is running to prevent accidental reset.
- **Progress Bar:** Smoothly fills left-to-right in `--pb-accent-primary`.
- **Controls:** Primary button **`⏸ Pause`** (outlined/soft indigo so it feels calm while focusing), Secondary button **`↺ Reset`**.
- **Side Effect:** If "Auto-switch Pulse to Deep Focus" is checked, user's Team Pulse status switches to `Deep Focus` and headline updates to the linked priority title.

```text
+======================================================+ <-- 3px Indigo top stripe
| FOCUS TIMER                           [ ● Focusing ] |
| [ 15m ]  [● 25m ]  [ 50m ]  (locked while running)   |
|                                                      |
|                        18:42                         |
|   [=============---------------------------------]   |
|   Focusing on: 🎯 Review dashboard tokens            |
|                                                      |
|   [     ⏸ Pause     ]          [ ↺ Reset ]           |
+------------------------------------------------------+
```

### 2.3 `paused` State
- **Badge:** `⏸ Paused` (`--pb-status-review-bg` / `--pb-status-review-text`)
- **Card Border:** `1px solid #FDE68A` (soft amber border)
- **Progress Bar:** Frozen at current percentage in `#F59E0B` (amber).
- **Controls:** Primary button **`▶ Resume`** (`--pb-accent-primary`), Secondary button **`↺ Reset`**.
- **Presets:** Remain locked until Reset is pressed (or clicking a preset prompts/resets cleanly—default: locked until Reset for simplicity).

```text
+------------------------------------------------------+
| FOCUS TIMER                             [ ⏸ Paused ] |
| [ 15m ]  [● 25m ]  [ 50m ]  (reset to change)        |
|                                                      |
|                        18:42                         |
|   [=============---------------------------------]   |
|   Paused on: 🎯 Review dashboard tokens              |
|                                                      |
|   [     ▶ Resume     ]         [ ↺ Reset ]           |
+------------------------------------------------------+
```

### 2.4 `completed` State
- **Badge:** `✓ Session Complete` (`--pb-status-available-bg` / `--pb-status-available-text`)
- **Card Border:** `1.5px solid #A7F3D0` (soft emerald)
- **Progress Bar:** `100%` filled in `#10B981`.
- **Feedback Banner:** Inline emerald celebration strip: *"Nice work! Session #3 logged today."* with optional quick button **`✓ Mark linked priority done`** (if linked priority is still incomplete).
- **Controls:** Primary button **`▶ Start Another (25m)`**, Secondary button **`↺ Reset to Idle`**.
- **Side Effect:** Increments today's completed session count in header & persistence; updates user's Team Pulse status to `Available` (with note *"Finished focus session"* or previous note).

```text
+------------------------------------------------------+
| FOCUS TIMER                   [ ✓ Session Complete ] |
|                                                      |
|                        00:00                         |
|   [==============================================]   |
|   +----------------------------------------------+   |
|   | ✓ Session #3 logged!                         |   |
|   |   [ ✓ Mark "Review dashboard tokens" done ]  |   |
|   +----------------------------------------------+   |
|                                                      |
|   [  ▶ Start Another (25m)  ]     [ ↺ Done / Idle ]  |
+------------------------------------------------------+
```

---

## 3. Today's Top-3 Priorities States (US-2)

### 3.1 Populated State (1–3 items)
- Each slot shows:
  1. **Checkbox** (`aria-label="Mark [title] complete"`)
  2. **Rank badge** (`1`, `2`, `3`)
  3. **Title** — clicking opens inline text input (`Enter` saves, `Esc` cancels)
  4. **Quick Actions** (visible on hover/focus-within on desktop, always visible compactly on narrow viewports):
     - `🎯` Link to Focus Timer (highlighted in `--pb-accent-soft` when currently linked)
     - `↑` / `↓` Reorder priority
     - `✕` Delete priority
- **Soft Cap of 3:** When 3 priorities exist, the `+ Add priority` input shows a calm helper label: *"Top 3 set — complete or remove one to add another"* (preventing clutter while keeping the rule transparent).

### 3.2 Empty State (0 priorities)
```text
+-----------------------------------+
| TODAY'S TOP 3               0 / 3 |
|-----------------------------------|
|                                   |
|        [ ◎ ]  No priorities yet   |
|   Pick up to 3 high-impact tasks  |
|   to anchor your focus today.     |
|                                   |
|  [ What matters most today?  ]    |
|  [      + Add Priority #1     ]   |
|                                   |
+-----------------------------------+
```

### 3.3 All-3-Completed Celebration State
```text
+-----------------------------------+
| TODAY'S TOP 3         ✓ 3 / 3 Done|
|-----------------------------------|
|  +-----------------------------+  |
|  | ✓ All 3 priorities complete!|  |
|  |   Great focus today.        |  |
|  +-----------------------------+  |
|  [✓] 1. Finalize API schema   [✕] |
|  [✓] 2. Review dashboard...   [✕] |
|  [✓] 3. Prep QA smoke...      [✕] |
+-----------------------------------+
```

---

## 4. Async Team Pulse Strip States (US-3)

- **My Status Check-In Bar:**
  - Status dropdown/segmented selector: `Deep Focus` (Indigo), `Available` (Emerald), `In Review` (Amber), `Away` (Slate).
  - Short 1-line focus headline input (`maxLength={80}`, placeholder: *"What are you focusing on?"*).
  - Changes persist immediately on blur/Enter or clicking **`Update`**, showing a subtle `"Saved"` confirmation (`1.5s`).
- **Teammate Cards:**
  - 4 seeded teammates (`Maya Chen`, `Liam Brooks`, `Sofia Rossi`, `Noah Kim`) plus an optional `"You"` card or highlighted check-in header.
  - Each card displays: 32px circular initials avatar, Full Name, Status Pill (`● Deep Focus`), 1–2 line truncated focus headline, and relative timestamp (`12m ago`).
  - **Empty/No-Note Fallback:** If a teammate has no focus headline, render muted italic *"No focus note set"*.

---

## 5. System, Loading & Recovery States (US-4)

### 5.1 Initial Hydration / Loading Skeleton
Because PulseBoard is local-first, initial paint is near-instant. If hydration takes >100ms, show static pulse-free skeleton bars matching exact card heights (prevents Cumulative Layout Shift):
- Timer card: `25:00` skeleton block + 2 pill skeletons.
- Priorities card: 3 horizontal row skeletons (`48px` height each).
- Team Pulse card: 4 teammate card skeletons.

### 5.2 Corrupted `localStorage` Recovery Banner
If stored JSON is malformed on load, automatically fall back to clean demo seed data and display a dismissible non-blocking banner at the top of the canvas:
```text
+---------------------------------------------------------------------------------------------------+
| ⚠ Saved workspace data couldn't be read — restored clean demo defaults.              [ Dismiss ] |
+---------------------------------------------------------------------------------------------------+
```

### 5.3 Reset Demo Data Confirmation (Header Action)
Clicking **`↺ Reset Demo Data`** opens a lightweight inline confirmation popover (or two-step button: `Reset Demo Data` -> `Confirm Reset? [Yes] [Cancel]`) so users cannot accidentally wipe their priorities with a stray click.

---

## 6. Keyboard & Accessibility Handoff (for Engineering & QA)

| Flow | Keyboard Interaction | Screen Reader / ARIA Requirement |
|---|---|---|
| Focus Timer | `Space` toggles Start/Pause (when not typing in an input); `R` resets timer | `role="timer"` with `aria-live="polite"` announcing state changes (`Focus session started`, `Paused`, `Session complete`) — **do not** announce every second tick |
| Presets | Arrow keys or `Tab` between `15m`, `25m`, `50m` | `role="radiogroup"` or `aria-pressed` on preset buttons |
| Top-3 Priorities | `Tab` through checkbox, title, Focus link, reorder, delete; `Enter` edits/saves; `Escape` cancels inline edit | Ordered list `<ol>` with descriptive button `aria-label`s (e.g., `Move priority 2 up`) |
| Team Pulse Status | `Tab` to status selector & headline input; `Enter` saves | `aria-live="polite"` status region announcing `"Status updated to Deep Focus"` |
| Demo Reset | `Tab` + `Enter` opens confirm; `Escape` cancels | Focus moves to confirm button and returns to trigger on cancel |
