import { Crosshair, FolderOpen, UsersRound } from 'lucide-react';
import { useCompanyStore } from '../store/useCompanyStore';

export const STATUS_WORDS: Record<string, string> = {
  IDLE: 'Available',
  WALKING: 'On the move',
  TASK_RECEIVED: 'Starting',
  THINKING: 'Thinking',
  WORKING: 'Working',
  COLLABORATING: 'In a meeting',
  HAS_QUESTION: 'Needs you',
  DELIVERING: 'Bringing work',
  TASK_FINISHED: 'Done',
  ERROR: 'Stuck',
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
    <aside className="badge-rack-dock" aria-label="Team">
      <div className="badge-rack-rail">
        <div className="rack-title-group">
          <span className="rack-label">Team · {agents.length}</span>
        </div>
        <div className="rack-actions">
          <button
            type="button"
            className={`rack-pin-toggle ${followSelected ? 'on' : ''}`}
            onClick={() => setFollowSelected(!followSelected)}
            aria-pressed={followSelected}
            title="Keep the camera on the selected person"
          >
            <Crosshair size={11} />
            <span>Follow</span>
          </button>
          <button type="button" className="rack-pin-toggle" onClick={() => setOpenModal('company')} title="Add, remove or change people">
            <UsersRound size={11} />
            <span>Edit team</span>
          </button>
        </div>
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
                    <span>{STATUS_WORDS[agent.visualState] ?? agent.visualState}</span>
                  </span>
                </div>
                <div className="badge-role">
                  {agent.title}
                  {agent.department ? ` · ${agent.department}` : ''}
                </div>
                <div className="badge-detail">{agent.statusDetail}</div>
              </div>
            </button>
          );
        })}
      </div>
    </aside>
  );
}
