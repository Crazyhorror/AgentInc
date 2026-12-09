import { Bell, FolderOpen, Inbox, Library, Moon, Plus, Settings, Sun, Sunrise, Users, UsersRound } from 'lucide-react';
import { useCompanyStore } from '../store/useCompanyStore';
import { AgentIncLogo } from './AgentIncLogo';

const ENGINE_NAMES = { claude: 'Claude', agy: 'Antigravity', demo: 'Preview mode' } as const;

export function TopBar() {
  const {
    connectionMode,
    connected,
    settings,
    agents,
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
    setToast,
  } = useCompanyStore();

  const pendingQuestions = questions.filter((q) => q.status === 'pending');
  const unopenedDeliveries = deliveries.filter((d) => !d.opened);
  const live = connectionMode === 'bridge' && connected;
  const engine = live && settings ? ENGINE_NAMES[settings.runnerMode] : 'Preview mode';

  const toggleAutopilot = async () => {
    if (!settings) return;
    const next = !settings.autopilotEnabled;
    await updateSettings({ autopilotEnabled: next });
    setToast(next ? 'The team will now pick up tasks on their own.' : 'The team will wait for you to start tasks.');
  };

  return (
    <header className="studio-desk-rail">
      <div className="rail-brand-group">
        <div className="brand-seal-wrap">
          <AgentIncLogo size={36} />
          <div className="brand-engrave">
            <div className="brand-name-row">
              <span className="brand-wordmark">{settings?.companyName ?? 'AgentInc'}</span>
            </div>
            <button
              type="button"
              className="brand-tagline engine-chip"
              onClick={() => setOpenModal('settings')}
              title="Change how the team runs"
            >
              <span className={`studio-led ${live ? (settings?.runnerMode === 'demo' ? 'sandbox' : 'online') : connectionMode === 'sandbox' ? 'sandbox' : 'offline'}`} />
              {connectionMode === 'connecting' ? 'Reconnecting…' : engine}
            </button>
          </div>
        </div>

        <button
          type="button"
          className="workspace-folder-plate"
          onClick={() => setOpenModal('workspace')}
          title={workspaceInfo?.currentPath ?? 'Choose the folder your team works in'}
        >
          <FolderOpen size={14} className="plate-ico" />
          <div className="plate-text">
            <span className="plate-kicker">Working in</span>
            <strong className="plate-name">{workspaceInfo?.displayName || 'Choose a folder…'}</strong>
          </div>
        </button>
      </div>

      <div className="rail-instruments">
        <button type="button" className="desk-instrument" onClick={() => setOpenModal('company')} title="Add, remove or change people">
          <UsersRound size={14} />
          <span>Team ({agents.length})</span>
        </button>

        <button type="button" className="desk-instrument" onClick={() => setOpenModal('shelf')} title="Everything your team has made">
          <Library size={14} />
          <span>Files</span>
          <span className="brass-counter">{workspaceFiles.length}</span>
        </button>

        {deliveries.length > 0 && (
          <button
            type="button"
            className={`desk-instrument ${unopenedDeliveries.length > 0 ? 'has-new' : ''}`}
            onClick={() => void openDeliveryFolder(unopenedDeliveries[0] ?? deliveries[0])}
            title="Work handed to you"
          >
            <Inbox size={14} />
            <span>Inbox</span>
            {unopenedDeliveries.length > 0 && <span className="brass-counter glow">{unopenedDeliveries.length}</span>}
          </button>
        )}

        <div className="rail-brass-divider" aria-hidden="true" />

        <button
          type="button"
          className={`brass-toggle-switch ${settings?.autopilotEnabled ? 'on' : ''}`}
          onClick={() => void toggleAutopilot()}
          aria-pressed={Boolean(settings?.autopilotEnabled)}
          title="When on, people start their tasks and suggest new ones without waiting for you"
        >
          <span className="toggle-track" aria-hidden="true">
            <span className="toggle-thumb" />
          </span>
          <span className="toggle-caption">Work on their own</span>
        </button>

        <button type="button" className="desk-instrument" onClick={() => void triggerStandup()} title="Gather everyone to plan the day">
          <Users size={14} />
          <span>Team meeting</span>
        </button>

        <button
          type="button"
          className={`desk-instrument ${pendingQuestions.length > 0 ? 'alert-bell' : ''}`}
          onClick={() => setOpenModal('questions')}
          title="Questions waiting for your answer"
        >
          <Bell size={14} />
          <span>Questions</span>
          {pendingQuestions.length > 0 && <span className="brass-counter alert">{pendingQuestions.length}</span>}
        </button>

        <button type="button" className="work-ticket-btn" onClick={() => setOpenModal('new-task')}>
          <Plus size={14} />
          <span>New task</span>
        </button>

        <button
          type="button"
          className="studio-icon-btn"
          onClick={cycleLighting}
          aria-label={`Change office lighting (now: ${lighting})`}
          title="Change office lighting"
        >
          {lighting === 'day' && <Sun size={15} />}
          {lighting === 'sunset' && <Sunrise size={15} />}
          {lighting === 'night' && <Moon size={15} />}
        </button>

        <button type="button" className="studio-icon-btn" onClick={() => setOpenModal('settings')} aria-label="Settings" title="Settings">
          <Settings size={15} />
        </button>
      </div>
    </header>
  );
}
