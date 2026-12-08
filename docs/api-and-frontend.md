# API Contract & Frontend Structure

## Express Endpoints (`server/index.ts`)
- `GET /api/health` — Public health check (`ok`, `bridge`, `version`, `agyAvailable`, `claudeAvailable`, `modelCount`, `requiresTokenForRemote`).
- `GET /api/snapshot` — Full `CompanySnapshot`.
- `PATCH /api/settings` — Update `CompanySettings` (`runnerMode`, `companyName`, `mission`, `autopilotEnabled`, `heartbeatSeconds`, `dailyStandupTime`, `maxDelegationDepth`, `agyPermissionMode`).
- `PATCH /api/agents/:id` — Update agent `model`, `effort`, `systemPrompt`, `maxDailyRuns`.
- `POST /api/agents/:id/chat` — Start async DM chat turn with an agent.
- `POST /api/tasks` | `POST /api/tasks/:id/run` | `DELETE /api/tasks/:id` — Manage and execute Kanban briefs.
- `POST /api/questions/:id/answer` — Answer pending CEO question and resume agent.
- `POST /api/rituals/standup` | `POST /api/rituals/heartbeat` | `POST /api/rituals/showcase` — Trigger team standup, proactive check-in, or 3D office showcase.
- `POST /api/deliveries/:id/open` — Acknowledge delivery at CEO desk.
- `GET /api/workspace/info` | `GET /api/workspace/browse` | `POST /api/workspace/mkdir` | `POST /api/workspace/pick-native` | `POST /api/workspace/select` — Manage mounted workspace folder.
- `GET /api/workspace/files` | `GET /api/workspace/file` | `GET /api/workspace/raw` | `GET /api/workspace/site/*` — List, preview, and serve workspace files/websites.

## Frontend Modules (`src/`)
- **3D Scene (`src/office/`):**
  - [OfficeScene.tsx](../src/office/OfficeScene.tsx): Orthographic R3F `<Canvas>`, `OrbitControls`, camera tracking (`followSelected`), and 3D-to-DOM projection for agent tags and landmark markers.
  - [OfficeEnvironment.tsx](../src/office/OfficeEnvironment.tsx): Isometric studio geometry, desks, meeting table, coffee lounge, Kanban wall, File Shelf, CEO desk, day/sunset/night lighting.
  - [AgentCharacter.tsx](../src/office/AgentCharacter.tsx): Stylized character animation driven by `visualState` and `targetZone`.
  - [navigation.ts](../src/office/navigation.ts): Waypoints and `getZoneSlot(zone, role)` coordinates for `desk_*`, `task_board`, `meeting_room`, `coffee_lounge`, `ceo_desk`.
- **UI & Modals (`src/components/`):**
  - [TopBar.tsx](../src/components/TopBar.tsx): Workspace plate, File Shelf counter, Inbox deliveries, `Demo` / `Claude` / `agy` runner switcher, `Bridge` modal trigger, `Autopilot` toggle, `Standup`, `Showcase`, `New Brief`, `Decisions`, lighting cycler, Settings.
  - [TeamDock.tsx](../src/components/TeamDock.tsx): Left roster (`STAFF IN-OUT BOARD`) + `Track` camera follow toggle.
  - [InspectorPanel.tsx](../src/components/InspectorPanel.tsx): Right collapsible clipboard (`Dossier`, `Work Board`, `Memo Feed`).
  - [CompanyModals.tsx](../src/components/CompanyModals.tsx): Bridge pairing, New Brief, CEO Questions, Startup & CLI Settings.
  - [WorkspaceSetupModal.tsx](../src/components/WorkspaceSetupModal.tsx), [FileShelfModal.tsx](../src/components/FileShelfModal.tsx), [InteractiveFolder3D.tsx](../src/components/InteractiveFolder3D.tsx), [WorkspaceFilePreview.tsx](../src/components/WorkspaceFilePreview.tsx), [DeliveryHandoffBanner.tsx](../src/components/DeliveryHandoffBanner.tsx).
