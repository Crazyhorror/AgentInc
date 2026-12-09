# API Contract & Frontend Structure

## Express Endpoints (`server/index.ts`)
- `GET /api/health` — Public health check (`ok`, `bridge`, `version`, `agyAvailable`, `claudeAvailable`, `modelCount`, `requiresTokenForRemote`).
- `GET /api/snapshot` — Full `CompanySnapshot`.
- `PATCH /api/settings` — Update `CompanySettings` (`runnerMode`, `companyName`, `mission`, `autopilotEnabled`, `heartbeatSeconds`, `dailyStandupTime`, `maxDelegationDepth`, `agyPermissionMode`).
- `PATCH /api/agents/:id` — Update an employee (`name`, `title`, `department`, `role`, `systemPrompt`, colours, `model`, `effort`, `maxDailyRuns`); 400 on invalid input.
- `POST /api/agents` — Hire one employee (`EmployeeSpec`). `DELETE /api/agents/:id` — Remove one (409 if busy or last); their open tasks go to the lead.
- `PUT /api/company` — Replace company name, goal and whole team in one go (`{ companyName, mission, employees }`); kept ids keep their history. Refused while anyone is working.
- `POST /api/agents/:id/chat` — Start async DM chat turn; the reply is a DM back to `ceo`. 409 if that person is busy.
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
  - [navigation.ts](../src/office/navigation.ts): `buildOfficeLayout(agentIds)` gives every employee a desk (4 in the main room, then an east wing in columns of 3, up to 12); `getZoneSlot(zone, slotIndex, layout)` places people at `desk:<agentId>`, `task_board`, `meeting_room`, `coffee_lounge`, `ceo_desk`. A* grid cached per desk count.
- **UI & Modals (`src/components/`):**
  - [TopBar.tsx](../src/components/TopBar.tsx): Company name + engine chip (opens Settings), work folder, Team, Files, Inbox, "Work on their own" (autopilot), Team meeting, Questions, New task, lighting, Settings. Engine choice, connection and the demo live in Settings.
  - [TeamDock.tsx](../src/components/TeamDock.tsx): Left team list with plain status words (`STATUS_WORDS`), Follow camera toggle and Edit team.
  - [InspectorPanel.tsx](../src/components/InspectorPanel.tsx): Right panel: person tab (profile, one-to-one chat thread, live log and AI settings folded away), Tasks grouped by Needs you / In progress / To do / Done, Team chat + activity log.
  - [CompanyModals.tsx](../src/components/CompanyModals.tsx): Connect, New task (assign by person), Questions, Settings (engine, permissions, schedule).
  - [CompanyDesigner.tsx](../src/components/CompanyDesigner.tsx): Templates, company name/goal, and an editable team (name, job title, department, kind of work, duties); saves via `rebuildCompany`.
  - [WorkspaceSetupModal.tsx](../src/components/WorkspaceSetupModal.tsx), [FileShelfModal.tsx](../src/components/FileShelfModal.tsx), [InteractiveFolder3D.tsx](../src/components/InteractiveFolder3D.tsx), [WorkspaceFilePreview.tsx](../src/components/WorkspaceFilePreview.tsx), [DeliveryHandoffBanner.tsx](../src/components/DeliveryHandoffBanner.tsx).
