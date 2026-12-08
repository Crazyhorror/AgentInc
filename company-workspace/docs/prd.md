# PulseBoard MVP — Product Requirements Document (PRD)

**Owner:** Maya Chen (PM)  
**Date:** 2026-12-08  
**Status:** Approved Scope (Local-First Focus & Async Team Pulse)  
**Target Milestone:** v1.0 MVP Prototype

---

## 1. Overview & Product Goal
**PulseBoard** is a clean, fast team productivity and focus dashboard designed to help small teams protect deep work while staying lightly aligned.  

Per CEO direction, **v1.0 launches as a local-first web application with zero authentication friction**, combining a personal Focus Timer, Daily Top-3 Priorities, and an Async Team Pulse strip backed by local persistence and realistic seeded teammate data.

**Core Principles:**
- **Calm & Fast:** Sub-second load, zero clutter, keyboard-friendly interactions.
- **Actionable State:** Every widget communicates clear live state (idle, focusing, paused, completed).
- **Local-First Reliability:** All user actions persist across page reloads via `localStorage` with a one-click reset to demo defaults.

---

## 2. Core User Stories & Acceptance Criteria

### US-1: Deep-Work Focus Timer
> *As a team member, I want to run structured focus sessions linked to my current priority so I can stay in flow and track completed sessions.*
- **Presets & Controls:** Support `25m` (Pomodoro), `50m` (Deep Work), and `15m` (Sprint) presets with **Start**, **Pause**, **Resume**, and **Reset** controls.
- **Task Linking:** User can optionally attach the active focus session to one of their Daily Priorities.
- **State Feedback:** Distinct visual states for `idle`, `active`, `paused`, and `completed`; completing a session increments today's completed-session counter and updates the user's Team Pulse status.

### US-2: Daily Top-3 Priorities
> *As a team member, I want to define and check off my Top-3 priorities for the day so I stay focused on what matters most.*
- **CRUD & Ordering:** Add, inline-edit, toggle complete, delete, and reorder priorities (soft cap of 3 primary slots with clear visual hierarchy).
- **Empty & Completed States:** Clean empty state prompting the user to set their first priority, plus subtle celebration/summary when all 3 are completed.
- **Persistence:** Task list and completion states survive browser refresh.

### US-3: Async Team Pulse Strip
> *As a teammate, I want to glance at what my team is working on and broadcast my own status without interrupting anyone.*
- **My Status Check-In:** User can set their own status (`Deep Focus`, `Available`, `In Review`, `Away`) and a short 1-line focus headline (e.g., *"Drafting API schema"*).
- **Team Feed:** Displays 4–5 realistic seeded teammates (e.g., Maya, Liam, Sofia, Noah) with avatar initials, status indicator, current focus note, and relative timestamp.
- **Auto-Sync with Timer:** Starting a Focus Timer optionally switches the user's own pulse status to `Deep Focus` with the linked priority as their headline.

### US-4: Demo Reset & Accessibility
> *As a reviewer or user, I want keyboard-accessible controls and a way to restore clean demo data at any time.*
- Full keyboard navigation across timer controls, priority inputs, and status selector; WCAG AA color contrast.
- Settings/header action to **Reset Demo Data** back to initial seed state.

---

## 3. MVP Scope Boundaries

| In Scope (v1.0 MVP) | Out of Scope (Post-MVP / v2+) |
|---|---|
| Local-first SPA (`localStorage` persistence) | User authentication, accounts, & workspaces |
| Focus Timer (presets, task linking, session count) | Real-time WebSocket sync / live backend database |
| Daily Top-3 Priorities list | Third-party integrations (Slack, Linear, Google Calendar) |
| Async Team Pulse strip (user check-in + seeded team) | Manager analytics, team capacity charts, & history reports |
| Responsive layout (desktop + narrow viewport) & WCAG AA | Native desktop/mobile apps & push notifications |

---

## 4. Milestone Plan & Team Ownership

### Milestone 1 — Spec, Visual Direction & Data Architecture
- **PM (Maya):** Publish `docs/prd.md` *(this document)* and align team on v1 scope.
- **Design (Sofia):**
  - `Create PulseBoard Design Tokens & Visual Direction` — Color palette, typography, spacing, surface elevation, and status colors.
  - `Design Core Dashboard Wireframes & Focus Widget States` — Desktop/narrow layout grid, timer states, priorities list, team pulse strip, and empty states.
- **Engineering (Liam):**
  - `Define Client Data Model & Local Persistence Architecture` — TypeScript schema for `PriorityTask`, `FocusSession`, and `TeamMemberPulse`, plus `localStorage` adapter and seed dataset.

### Milestone 2 — Core Interactive Prototype
- **Engineering (Liam):**
  - `Scaffold Core Dashboard Prototype` — Build runnable web app implementing Focus Timer, Daily Top-3 Priorities, Team Pulse strip, local persistence, and Demo Reset using Sofia's tokens/wireframes and the defined data model.
- **QA (Noah):**
  - `Author MVP Quality & Edge-Case Checklist` — Timer drift/reload edge cases, empty/max-length inputs, corrupted `localStorage` recovery.
  - `Set Up Automated Smoke Test Harness & Accessibility Baseline` — Automated smoke tests + keyboard/contrast verification plan.

### Milestone 3 — Verification & v1.0 Ship Readiness
- **QA (Noah):** Execute full smoke test suite and edge-case checklist against Liam's prototype; file any P0/P1 defects.
- **Design (Sofia) & Engineering (Liam):** Visual polish pass and defect fixes.
- **PM (Maya):** Final MVP acceptance walkthrough and CEO demo handoff.

---

## 5. MVP Exit Criteria
1. All 4 user stories (US-1 through US-4) pass acceptance criteria in a clean browser session and after reload.
2. Zero P0/P1 bugs open in QA report; automated smoke tests pass cleanly.
3. Meets WCAG AA contrast and full keyboard operability for core flows.
