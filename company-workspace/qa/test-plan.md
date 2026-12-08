# PulseBoard MVP — Quality, Edge-Case & Test Plan

**Owner:** Noah Kim (QA Engineer)  
**Date:** 2026-12-08  
**Reference Spec:** [docs/prd.md](../docs/prd.md) (`v1.0 MVP Prototype` — Local-First Focus & Async Team Pulse)  
**Target Artifact:** `qa/test-plan.md`

---

## 1. Purpose & Scope

This test plan defines the functional, edge-case, accessibility (WCAG 2.1 AA), and performance verification criteria for the **PulseBoard v1.0 MVP**.  
Per the approved PRD, PulseBoard is a local-first, zero-auth web application backed by `localStorage` and seeded teammate data, comprising:
- **US-1:** Deep-Work Focus Timer (`25m` / `50m` / `15m` presets, task linking, state transitions, session counter)
- **US-2:** Daily Top-3 Priorities (CRUD, ordering, soft cap of 3 primary slots, empty/completed states)
- **US-3:** Async Team Pulse Strip (user status check-in, seeded team feed, timer auto-sync)
- **US-4:** Demo Reset & Accessibility (one-click reset to seed state, full keyboard operability, WCAG AA contrast)

Out-of-scope items (auth, WebSocket sync, third-party integrations, manager analytics, native apps) are excluded from v1.0 test execution.

---

## 2. Test Matrix & Preconditions

| Dimension | Baseline Coverage |
|---|---|
| **Viewports** | Desktop (`1280×800`, `1440×900`) and Narrow/Mobile (`375×812`) |
| **Browsers** | Latest Chromium, Firefox, and Safari/WebKit |
| **Storage States** | 1. Clean session (no `localStorage` keys)<br>2. Seeded demo state<br>3. User-modified state across reload<br>4. Corrupted / malformed `localStorage` payload |

---

## 3. Functional & Edge-Case Verification Checklist

### 3.1 US-1: Deep-Work Focus Timer
- [ ] **Presets & Controls:** Selecting `25m`, `50m`, or `15m` sets the countdown accurately when `idle`. **Start**, **Pause**, **Resume**, and **Reset** transition states cleanly (`idle` → `active` → `paused` → `idle` / `completed`).
- [ ] **Preset Switching Guard:** Switching presets while `active` or `paused` either prompts/resets cleanly or locks preset changes until reset—no mixed/corrupted duration state.
- [ ] **Task Linking:** User can link an active or idle timer to one of the Daily Top-3 Priorities and unlink/change it without resetting the clock unexpectedly.
- [ ] **Deleted/Completed Linked Task:** If the linked priority is deleted or marked complete while the timer is `active` or `paused`, the timer continues running gracefully and clears or updates the stale task reference without throwing.
- [ ] **Session Completion:** Reaching `00:00` transitions to `completed`, increments today's completed-session counter by 1, and triggers the configured Team Pulse update.
- [ ] **Timer Drift & Tab Backgrounding:** Timer relies on wall-clock delta (`Date.now()` / target end timestamp) rather than raw `setInterval` tick counting, so backgrounded/throttled browser tabs stay accurate.
- [ ] **Reload Persistence:** Refreshing the page mid-session or while paused preserves remaining time (or elapsed state) and linked priority without losing today's completed-session count.

### 3.2 US-2: Daily Top-3 Priorities
- [ ] **CRUD & Ordering:** Add, inline-edit, toggle complete/incomplete, delete, and reorder priorities; state updates immediately in UI and `localStorage`.
- [ ] **Soft Cap (Top 3):** Adding up to 3 primary priorities works seamlessly; attempting to add a 4th respects the soft-cap UX (clear visual hierarchy or cap prompt without silent data loss).
- [ ] **Empty & All-Completed States:** Deleting all tasks shows the clean empty-state prompt; completing all 3 primary tasks shows the subtle completion summary/celebration state.
- [ ] **Input Validation & Sanitization:**
  - Empty or whitespace-only titles cannot be saved (trimmed before validation).
  - Long strings (e.g., 200+ chars or unbroken tokens without spaces) wrap or truncate cleanly without breaking card layout.
  - HTML/script-like strings (e.g., `<script>alert(1)</script>`) render as plain text.
  - Rapid double-click / double-Enter on **Add** does not create duplicate tasks.
- [ ] **Inline Edit Cancel:** Pressing `Escape` or blurring during inline edit behaves predictably without leaving orphaned edit inputs.

### 3.3 US-3: Async Team Pulse Strip
- [ ] **User Status Check-In:** User can switch between `Deep Focus`, `Available`, `In Review`, and `Away` and set a 1-line focus headline.
- [ ] **Seeded Team Feed:** Displays 4–5 realistic seeded teammates (e.g., Maya, Liam, Sofia, Noah) with avatar initials, status indicator, focus note, and relative timestamp.
- [ ] **Auto-Sync with Timer:** Starting a Focus Timer with auto-sync enabled updates the user's own pulse status to `Deep Focus` and sets the linked priority title as their headline (or sensible fallback if unlinked).
- [ ] **Edge Cases:**
  - Empty headline or very long headline (120+ chars) truncates cleanly with ellipsis and does not overflow the strip.
  - Manually changing status while timer is running does not crash or revert unexpectedly.
  - Relative timestamps (`just now`, `12m ago`, etc.) format cleanly and never show negative values or `NaN`.

### 3.4 US-4: Demo Reset & `localStorage` Resilience
- [ ] **Demo Reset:** Clicking **Reset Demo Data** restores seeded priorities, resets timer to `idle` (and clears/resets session count per spec), and restores seeded Team Pulse state.
- [ ] **Reload After Reset:** Refreshing immediately after Demo Reset keeps the clean seed state (does not resurrect deleted user data).
- [ ] **Corrupted Storage Recovery:** Manually setting invalid JSON (e.g., `{bad_json`), wrong types (`null`, `[]`, string instead of object), or missing fields in `localStorage` recovers safely to default seed state without a blank screen or uncaught console errors.
- [ ] **Storage Unavailable / Quota Exceeded:** If `localStorage.setItem` throws (e.g., private browsing / quota error), the app degrades gracefully in-memory without crashing.

---

## 4. Accessibility Verification Criteria (WCAG 2.1 AA)

- [ ] **Full Keyboard Operability:** Every interactive control (timer presets, Start/Pause/Resume/Reset, priority add/edit/toggle/reorder/delete, status selector, headline input, Demo Reset) is reachable and operable via keyboard alone (`Tab`, `Shift+Tab`, `Enter`, `Space`, `Escape`, Arrow keys where appropriate).
- [ ] **Visible Focus Indicators:** All focusable elements display a clear, high-contrast focus ring (`>= 3:1` contrast against adjacent colors); no `outline: none` without a custom `:focus-visible` replacement.
- [ ] **No Keyboard Traps:** Focus never gets trapped in inline edit fields, dropdowns, or confirmation dialogs.
- [ ] **Color Contrast:**
  - Normal body text and labels meet `>= 4.5:1` contrast ratio.
  - Large text, icons, and interactive control borders/focus rings meet `>= 3.0:1`.
  - Status states (`Deep Focus`, `Available`, `In Review`, `Away`, `idle`/`active`/`paused`/`completed`) are communicated with text/icon/label—never by color alone.
- [ ] **Semantics & Screen Reader Support:**
  - Logical heading hierarchy (`h1` → `h2` → `h3`) and landmark regions (`main`, `header`, `section`).
  - Icon-only buttons (delete, reorder, edit, reset) have descriptive `aria-label` attributes.
  - Timer state changes / completion announcements use polite `aria-live` regions without spamming every second tick.

---

## 5. Performance & Responsiveness Criteria

- [ ] **Load Speed:** Initial render completes in `< 1.0s` on local/production bundle with zero blocking network dependencies.
- [ ] **Interaction Latency:** Timer start/pause, priority toggle, and status updates reflect in the DOM within `< 50ms`.
- [ ] **Layout Stability (CLS):** Timer countdown ticks (`tabular-nums` / fixed-width numerals) do not cause horizontal jitter or layout shift in surrounding widgets.
- [ ] **Responsive Layout:** At `375px` width, all panels stack cleanly with zero horizontal page scroll (`scrollWidth <= clientWidth`) and touch targets `>= 44×44px` where practical.
- [ ] **Console Cleanliness:** Zero uncaught exceptions, React/framework warnings, or failed asset requests during full end-to-end walkthrough.

---

## 6. Defect Severity & MVP Exit Criteria

### Defect Classification
- **P0 (Blocker):** App crash, blank screen, data loss on normal reload, unrecoverable `localStorage` error, or core user story completely non-functional.
- **P1 (Critical):** Acceptance criterion failure, keyboard trap / WCAG AA contrast failure on primary controls, timer drift/incorrect session count, or broken layout at `375px` / `1280px`.
- **P2 (Minor):** Non-blocking visual polish, minor spacing/alignment mismatch, or low-frequency edge case with easy workaround.

### MVP Exit Gate (per `docs/prd.md`)
1. All 4 user stories (**US-1** through **US-4**) pass acceptance criteria in a clean session and across browser reload.
2. **Zero P0/P1 defects** remain open in QA verification.
3. WCAG 2.1 AA contrast and full keyboard operability are verified across all core flows.
