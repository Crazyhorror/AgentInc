import { Crosshair, FolderOpen } from 'lucide-react';
import { useCompanyStore } from '../store/useCompanyStore';

const STATE_STAMPS: Record<string, string> = {
  IDLE: 'At Desk',
  WALKING: 'Walking',
  TASK_RECEIVED: 'Briefed',
  THINKING: 'Planning',
  WORKING: 'Drafting',
  COLLABORATING: 'Huddle',
  HAS_QUESTION: 'Needs CEO',
  DELIVERING: 'Delivering!',
  TASK_FINISHED: 'Shipped',
  ERROR: 'Blocked',
};

export function TeamDock() {
  const {
    agents,
    selectedAgentId,
    followSelected,
    selectAgent,
    setFollowSelected,
    setOpenModal,
    openAgentDelivery,
  } = useCompanyStore();

  return (
    <aside className="badge-rack-dock" aria-label="Studio Team Roster">
      <div className="badge-rack-rail">
        <div className="rack-title-group">
          <span className="rack-brass-rivet" aria-hidden="true" />
          <span className="rack-label">STAFF IN-OUT BOARD</span>
        </div>
        <button
          type="button"
          className={`rack-pin-toggle ${followSelected ? 'on' : ''}`}
          onClick={() => setFollowSelected(!followSelected)}
          aria-pressed={followSelected}
          title="Track selected employee with camera"
        >
          <Crosshair size={11} />
          <span>Track</span>
        </button>
      </div>

      <div className="lanyard-cards-list">
        {agents.map((agent) => {
          const isSelected = selectedAgentId === agent.id;
          const isQuestion = agent.visualState === 'HAS_QUESTION';
          const isDelivering = agent.visualState === 'DELIVERING';
          return (
            <button
              key={agent.id}
              type="button"
              className={`staff-id-badge ${isSelected ? 'selected' : ''} ${
                isQuestion ? 'has-question' : ''
              } ${isDelivering ? 'is-delivering' : ''}`}
              onClick={() => {
                selectAgent(agent.id, true);
                if (isQuestion) {
                  setOpenModal('questions');
                } else if (isDelivering) {
                  void openAgentDelivery(agent.id);
                }
              }}
            >
              {/* Colored lanyard edge & clip slot */}
              <span
                className="badge-lanyard-bar"
                style={{ backgroundColor: agent.accentColor }}
                aria-hidden="true"
              />
              <div className="badge-monogram" style={{ backgroundColor: agent.shirtColor }}>
                <span>{agent.name.charAt(0)}</span>
                <span
                  className={`badge-status-dot state-${agent.visualState.toLowerCase()}`}
                  aria-hidden="true"
                />
              </div>

              <div className="badge-info">
                <div className="badge-top-row">
                  <span className="badge-name">{agent.name}</span>
                  <span className={`badge-stamp state-${agent.visualState.toLowerCase()}`}>
                    {isDelivering && <FolderOpen size={10} />}
                    <span>{STATE_STAMPS[agent.visualState] ?? agent.visualState}</span>
                  </span>
                </div>
                <div className="badge-role">{agent.title}</div>
                <div className="badge-detail">{agent.statusDetail}</div>
              </div>
            </button>
          );
        })}
      </div>
    </aside>
  );
}
