import {
  Bell,
  BookMarked,
  FolderOpen,
  FolderSync,
  Inbox,
  Link2,
  Moon,
  Play,
  Plus,
  Settings,
  Sun,
  Sunrise,
  Users,
  Zap,
} from 'lucide-react';
import { useCompanyStore } from '../store/useCompanyStore';
import { AgentIncLogo } from './AgentIncLogo';

export function TopBar() {
  const {
    connectionMode,
    connected,
    settings,
    agyAvailable,
    questions,
    deliveries,
    workspaceInfo,
    workspaceFiles,
    lighting,
    cycleLighting,
    updateSettings,
    setOpenModal,
    openDeliveryFolder,
    triggerStandup,
    triggerShowcase,
    setToast,
  } = useCompanyStore();

  const pendingQuestions = questions.filter((q) => q.status === 'pending');
  const unopenedDeliveries = deliveries.filter((d) => !d.opened);

  const handleToggleRunner = async () => {
    if (!settings) return;
    if (connectionMode !== 'bridge') {
      setOpenModal('connect');
      return;
    }
    const next = settings.runnerMode === 'agy' ? 'demo' : 'agy';
    if (next === 'agy' && !agyAvailable) {
      setToast('agy CLI not detected on your bridge machine — staying in Demo Sim mode.');
      return;
    }
    await updateSettings({ runnerMode: next });
    setToast(
      next === 'agy'
        ? 'Switched to Live Antigravity CLI (agy) models!'
        : 'Switched to fast Demo Sim mode (no LLM quota used).'
    );
  };

  const handleToggleAutopilot = async () => {
    if (!settings) return;
    const next = !settings.autopilotEnabled;
    await updateSettings({ autopilotEnabled: next });
    setToast(
      next
        ? 'Proactive Autopilot ON — agents will auto-pickup tasks & run periodic check-ins.'
        : 'Proactive Autopilot paused.'
    );
  };

  return (
    <header className="studio-desk-rail">
      {/* Left: Engraved Brass & Walnut Company Plaque + Mounted Local Folder Plate */}
      <div className="rail-brand-group">
        <div className="brand-seal-wrap">
          <AgentIncLogo size={40} />
          <div className="brand-engrave">
            <div className="brand-name-row">
              <span className="brand-wordmark">{settings?.companyName ?? 'AgentInc'}</span>
              <span
                className={`studio-led ${
                  connectionMode === 'bridge' && connected
                    ? 'online'
                    : connectionMode === 'sandbox'
                      ? 'sandbox'
                      : 'offline'
                }`}
                title={
                  connectionMode === 'bridge' && connected
                    ? 'Connected to Local Antigravity Bridge'
                    : connectionMode === 'sandbox'
                      ? 'Browser Sandbox Mode'
                      : 'Reconnecting to Bridge...'
                }
              />
            </div>
            <div className="brand-tagline">
              {connectionMode === 'bridge' && connected
                ? 'Local Antigravity Studio'
                : 'Autonomous Studio · Sandbox'}
            </div>
          </div>
        </div>

        <button
          type="button"
          className="workspace-folder-plate"
          onClick={() => setOpenModal('workspace')}
          title={`Mounted local workspace: ${workspaceInfo?.currentPath ?? 'Click to select folder'}`}
        >
          <FolderSync size={14} className="plate-ico" />
          <div className="plate-text">
            <span className="plate-kicker">WORK FOLDER</span>
            <strong className="plate-name">
              {workspaceInfo?.displayName || 'Select Folder...'}
            </strong>
          </div>
        </button>
      </div>

      {/* Right: Physical Office Desk Instruments */}
      <div className="rail-instruments">
        {/* Direct access to the Office File Shelf */}
        <button
          type="button"
          className="desk-instrument shelf-trigger"
          onClick={() => setOpenModal('shelf')}
          title="Open the Office File Shelf to inspect all workspace files"
        >
          <BookMarked size={14} />
          <span>File Shelf</span>
          <span className="brass-counter">{workspaceFiles.length}</span>
        </button>

        {/* Delivered Dossiers Waiting on CEO Desk */}
        {deliveries.length > 0 && (
          <button
            type="button"
            className={`desk-instrument delivery-trigger ${unopenedDeliveries.length > 0 ? 'has-new' : ''}`}
            onClick={() => void openDeliveryFolder(unopenedDeliveries[0] ?? deliveries[0])}
            title="Open delivered 3D work folder from your desk"
          >
            <FolderOpen size={14} />
            <span>Inbox</span>
            {unopenedDeliveries.length > 0 && (
              <span className="brass-counter glow">{unopenedDeliveries.length}</span>
            )}
          </button>
        )}

        <div className="rail-brass-divider" aria-hidden="true" />

        {/* Antigravity Bridge / Runner Patch Switch */}
        {connectionMode === 'bridge' ? (
          <>
            <button
              type="button"
              className={`desk-instrument runner-switch ${settings?.runnerMode === 'agy' ? 'live' : 'sim'}`}
              onClick={() => void handleToggleRunner()}
              title="Toggle between live Antigravity CLI (agy) execution and instant Demo Simulation"
            >
              <Zap size={13} />
              <span>{settings?.runnerMode === 'agy' ? 'Live agy' : 'Demo Sim'}</span>
            </button>
            <button
              type="button"
              className="desk-instrument bridge-ok"
              onClick={() => setOpenModal('connect')}
              title="Manage Local Antigravity Companion Bridge"
            >
              <Link2 size={13} />
              <span>Bridge</span>
            </button>
          </>
        ) : (
          <button
            type="button"
            className="desk-instrument runner-switch live"
            onClick={() => setOpenModal('connect')}
            title="Pair with your local Antigravity CLI (agy)"
          >
            <Link2 size={13} />
            <span>Connect agy</span>
          </button>
        )}

        {/* Mechanical Brass Toggle Switch for Autopilot */}
        <button
          type="button"
          className={`brass-toggle-switch ${settings?.autopilotEnabled ? 'on' : ''}`}
          onClick={() => void handleToggleAutopilot()}
          aria-pressed={Boolean(settings?.autopilotEnabled)}
          title="Toggle proactive heartbeats and automatic task dispatch"
        >
          <span className="toggle-track" aria-hidden="true">
            <span className="toggle-thumb" />
          </span>
          <span className="toggle-caption">Autopilot</span>
        </button>

        <div className="rail-brass-divider" aria-hidden="true" />

        {/* Desk Intercom Buttons */}
        <button
          type="button"
          className="desk-instrument"
          onClick={() => void triggerStandup()}
          title="Call the team into the Meeting Room for Daily Standup"
        >
          <Users size={14} />
          <span>Standup</span>
        </button>

        <button
          type="button"
          className="desk-instrument"
          onClick={() => void triggerShowcase()}
          title="Watch a choreographed 3D Office Showcase (including 3D folder handoff!)"
        >
          <Play size={13} />
          <span>Showcase</span>
        </button>

        {/* Perforated Brass Work Ticket Button */}
        <button
          type="button"
          className="work-ticket-btn"
          onClick={() => setOpenModal('new-task')}
        >
          <Plus size={14} />
          <span>New Brief</span>
        </button>

        {/* CEO Desk Decision Bell */}
        <button
          type="button"
          className={`desk-instrument ${pendingQuestions.length > 0 ? 'alert-bell' : ''}`}
          onClick={() => setOpenModal('questions')}
          title="CEO Decision Inbox"
        >
          {pendingQuestions.length > 0 ? <Bell size={14} /> : <Inbox size={14} />}
          <span>Decisions</span>
          {pendingQuestions.length > 0 && (
            <span className="brass-counter alert">{pendingQuestions.length}</span>
          )}
        </button>

        {/* Studio Lamp Dimmer & Settings */}
        <button
          type="button"
          className="studio-icon-btn"
          onClick={cycleLighting}
          aria-label={`Switch studio lighting (current: ${lighting})`}
          title={`Studio Lamp: ${lighting} (click to cycle)`}
        >
          {lighting === 'day' && <Sun size={15} />}
          {lighting === 'sunset' && <Sunrise size={15} />}
          {lighting === 'night' && <Moon size={15} />}
        </button>

        <button
          type="button"
          className="studio-icon-btn"
          onClick={() => setOpenModal('settings')}
          aria-label="Studio settings"
          title="Studio Settings & Schedule"
        >
          <Settings size={15} />
        </button>
      </div>
    </header>
  );
}
