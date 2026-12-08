import { useId, useMemo, useState } from 'react';
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Cpu,
  FileCode2,
  FolderOpen,
  Kanban,
  MessageSquare,
  Play,
  Send,
  Sparkles,
  Terminal,
  Trash2,
  UserCheck,
} from 'lucide-react';
import {
  EFFORT_LABELS,
  groupModelFamilies,
  resolveModelSelection,
} from '../../shared/models';
import type { EffortLevel } from '../../shared/types';
import { useCompanyStore } from '../store/useCompanyStore';

export function InspectorPanel() {
  const {
    agents,
    tasks,
    messages,
    activities,
    deliveries,
    availableModels,
    streamsByAgent,
    selectedAgentId,
    activeTab,
    panelOpen,
    setActiveTab,
    setPanelOpen,
    selectAgent,
    updateAgent,
    runTask,
    deleteTask,
    chatWithAgent,
    triggerHeartbeat,
    openFileInFolder,
    openDeliveryFolder,
    openAgentDelivery,
    setOpenModal,
    setToast,
  } = useCompanyStore();

  const [chatText, setChatText] = useState('');
  const [sendingChat, setSendingChat] = useState(false);
  const chatInputId = useId();
  const modelSelectId = useId();

  const selectedAgent = agents.find((a) => a.id === selectedAgentId) ?? agents[0] ?? null;
  const agentStreams = selectedAgent ? streamsByAgent[selectedAgent.id] ?? [] : [];

  // Deduplicated model families so Model & Effort NEVER contradict each other!
  const modelFamilies = useMemo(() => groupModelFamilies(availableModels), [availableModels]);
  const resolvedSpec = useMemo(() => {
    if (!selectedAgent) return null;
    return resolveModelSelection(modelFamilies, selectedAgent.model, selectedAgent.effort);
  }, [modelFamilies, selectedAgent]);

  const handleModelFamilyChange = (nextFamilyId: string) => {
    if (!selectedAgent) return;
    const next = resolveModelSelection(
      modelFamilies,
      selectedAgent.model,
      selectedAgent.effort,
      nextFamilyId
    );
    void updateAgent(selectedAgent.id, { model: next.model, effort: next.effort });
  };

  const handleEffortChange = (nextEffort: EffortLevel) => {
    if (!selectedAgent || !resolvedSpec?.family) return;
    const next = resolveModelSelection(
      modelFamilies,
      selectedAgent.model,
      selectedAgent.effort,
      resolvedSpec.family.familyId,
      nextEffort
    );
    void updateAgent(selectedAgent.id, { model: next.model, effort: next.effort });
  };

  const handleChatSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedAgent || !chatText.trim() || sendingChat) return;
    setSendingChat(true);
    try {
      await chatWithAgent(selectedAgent.id, chatText.trim());
      setChatText('');
    } catch (err) {
      setToast(err instanceof Error ? err.message : 'Failed to message agent');
    } finally {
      setSendingChat(false);
    }
  };

  if (!panelOpen) {
    return (
      <button
        type="button"
        className="clipboard-reopen-tab"
        onClick={() => setPanelOpen(true)}
        aria-label="Open executive clipboard"
      >
        <ChevronLeft size={15} />
        <ClipboardList size={15} />
        <span>Desk Folio</span>
      </button>
    );
  }

  return (
    <aside className="executive-clipboard" aria-label="Executive Studio Clipboard">
      {/* Physical Brushed Brass Clipboard Clamp */}
      <div className="clipboard-brass-clamp" aria-hidden="true">
        <span className="clamp-hinge" />
      </div>

      {/* Manila Index Divider Tabs (Files tab removed -> replaced by 3D Office File Shelf!) */}
      <div className="clipboard-header">
        <div className="index-tab-strip" role="tablist" aria-label="Clipboard sections">
          {(
            [
              { id: 'agent', label: 'Dossier', icon: UserCheck },
              { id: 'board', label: 'Work Board', icon: Kanban },
              { id: 'feed', label: 'Memo Feed', icon: MessageSquare },
            ] as const
          ).map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={activeTab === id}
              className={`index-divider-tab ${activeTab === id ? 'active' : ''}`}
              onClick={() => setActiveTab(id)}
            >
              <Icon size={13} />
              <span>{label}</span>
            </button>
          ))}
        </div>

        <button
          type="button"
          className="studio-icon-btn sm"
          onClick={() => setPanelOpen(false)}
          aria-label="Hide executive clipboard"
          title="Collapse clipboard"
        >
          <ChevronRight size={15} />
        </button>
      </div>

      <div className="clipboard-sheet-body">
        {/* ==================== AGENT PERSONNEL DOSSIER TAB ==================== */}
        {activeTab === 'agent' && selectedAgent && (
          <div className="dossier-pane">
            <div className="personnel-card">
              <div
                className="personnel-seal"
                style={{
                  backgroundColor: selectedAgent.shirtColor,
                  boxShadow: `0 0 0 2px ${selectedAgent.accentColor}`,
                }}
              >
                {selectedAgent.name.charAt(0)}
              </div>
              <div className="personnel-meta">
                <h2>{selectedAgent.name}</h2>
                <p>{selectedAgent.title}</p>
                <div className="personnel-metrics">
                  <span>Runs {selectedAgent.dailyRuns}/{selectedAgent.maxDailyRuns}</span>
                  <span>·</span>
                  <span>{selectedAgent.totalTokens.toLocaleString()} tok</span>
                </div>
              </div>
            </div>

            {/* Unified, Non-Contradictory Model & Effort Specification Plate */}
            <div className="spec-plate">
              <div className="spec-plate-head">
                <Cpu size={13} />
                <span>MODEL SPECIFICATION</span>
              </div>

              <div className="spec-field">
                <label htmlFor={modelSelectId}>Model Family</label>
                <select
                  id={modelSelectId}
                  name="modelFamily"
                  className="studio-select"
                  value={resolvedSpec?.family?.familyId ?? selectedAgent.model}
                  onChange={(e) => handleModelFamilyChange(e.target.value)}
                >
                  {modelFamilies.map((fam) => (
                    <option key={fam.familyId} value={fam.familyId}>
                      {fam.label}
                    </option>
                  ))}
                  {!resolvedSpec?.family && (
                    <option value={selectedAgent.model}>{selectedAgent.model}</option>
                  )}
                </select>
              </div>

              <div className="spec-field">
                <div className="spec-effort-label-row">
                  <span>Reasoning Effort</span>
                  <code className="resolved-model-code" title="Exact CLI model target">
                    {resolvedSpec?.model ?? selectedAgent.model}
                  </code>
                </div>

                {resolvedSpec && resolvedSpec.hasEffortVariants && resolvedSpec.family ? (
                  <div className="effort-switch-grid" role="group" aria-label="Reasoning effort">
                    {resolvedSpec.family.supportedEfforts.map((eff) => (
                      <button
                        key={eff}
                        type="button"
                        className={`effort-key ${resolvedSpec.effort === eff ? 'active' : ''}`}
                        aria-pressed={resolvedSpec.effort === eff}
                        onClick={() => handleEffortChange(eff)}
                      >
                        {EFFORT_LABELS[eff]}
                      </button>
                    ))}
                  </div>
                ) : (
                  <div className="effort-fixed-badge">
                    Built-in Effort (Fixed by {resolvedSpec?.family?.label ?? 'model'})
                  </div>
                )}
              </div>
            </div>

            <div className="dossier-quick-row">
              <button
                type="button"
                className="studio-btn compact"
                onClick={() => void triggerHeartbeat(selectedAgent.id)}
              >
                <Sparkles size={13} />
                <span>Check-In</span>
              </button>

              {selectedAgent.visualState === 'DELIVERING' && (
                <button
                  type="button"
                  className="studio-btn primary compact"
                  onClick={() => void openAgentDelivery(selectedAgent.id)}
                >
                  <FolderOpen size={13} />
                  <span>Take 3D File</span>
                </button>
              )}

              {selectedAgent.visualState === 'HAS_QUESTION' && (
                <button
                  type="button"
                  className="studio-btn alert compact"
                  onClick={() => setOpenModal('questions')}
                >
                  Answer CEO Question
                </button>
              )}
            </div>

            <div className="studio-section-heading">
              <Terminal size={12} />
              <span>LIVE DESK TELEMETRY</span>
            </div>

            <div className="phosphor-console" aria-live="polite">
              {agentStreams.length === 0 ? (
                <div className="console-empty">
                  Dispatch a brief or leave a memo below to watch {selectedAgent.name.split(' ')[0]} think and craft files in real time.
                </div>
              ) : (
                agentStreams.map((line) => (
                  <div key={line.id} className={`console-line kind-${line.kind}`}>
                    <span className="console-ts">{line.timestamp}</span>
                    <span className="console-tag">{line.kind}</span>
                    <span className="console-msg">{line.text}</span>
                  </div>
                ))
              )}
            </div>

            <form className="memo-input-form" onSubmit={(e) => void handleChatSubmit(e)}>
              <label htmlFor={chatInputId} className="visually-hidden">
                Send memo to {selectedAgent.name}
              </label>
              <input
                id={chatInputId}
                type="text"
                placeholder={`Leave a desk memo for ${selectedAgent.name.split(' ')[0]}...`}
                value={chatText}
                onChange={(e) => setChatText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.nativeEvent.isComposing) return;
                }}
                enterKeyHint="send"
              />
              <button
                type="submit"
                className="studio-btn primary icon-only"
                disabled={sendingChat}
                aria-label="Send memo"
              >
                <Send size={14} />
              </button>
            </form>
          </div>
        )}

        {/* ==================== WORK ORDER KANBAN BOARD TAB ==================== */}
        {activeTab === 'board' && (
          <div className="dossier-pane">
            <div className="board-toolbar">
              <span className="board-tally">{tasks.length} studio briefs</span>
              <button
                type="button"
                className="studio-btn primary compact"
                onClick={() => setOpenModal('new-task')}
              >
                + New Brief
              </button>
            </div>

            <div className="work-orders-list">
              {tasks.map((task) => {
                const assignee = agents.find((a) => a.id === task.assigneeId);
                const canRun = task.status === 'backlog' || task.status === 'assigned';
                return (
                  <article key={task.id} className={`work-order-card status-${task.status}`}>
                    <div className="order-card-head">
                      <span className={`stamp-pill prio-${task.priority}`}>{task.priority}</span>
                      <span className="order-status-label">{task.status.replace(/_/g, ' ')}</span>
                    </div>
                    <h3 className="order-title">{task.title}</h3>
                    <p className="order-desc">{task.description}</p>
                    {task.resultSummary && (
                      <div className="order-summary-strip">
                        <CheckCircle2 size={13} />
                        <span>{task.resultSummary}</span>
                      </div>
                    )}
                    {task.deliverablePaths.length > 0 && (
                      <div className="order-deliverables">
                        {task.deliverablePaths.map((p) => (
                          <button
                            key={p}
                            type="button"
                            className="deliverable-folder-chip"
                            onClick={() => openFileInFolder(p, { title: task.title })}
                            title="Inspect inside 3D interactive folder"
                          >
                            <FileCode2 size={12} />
                            <span>{p}</span>
                          </button>
                        ))}
                      </div>
                    )}
                    <div className="order-card-foot">
                      {assignee ? (
                        <button
                          type="button"
                          className="assignee-stamp"
                          onClick={() => selectAgent(assignee.id, true)}
                        >
                          <span className="dot" style={{ backgroundColor: assignee.accentColor }} />
                          <span>{assignee.name.split(' ')[0]}</span>
                        </button>
                      ) : (
                        <span className="board-tally">Unassigned</span>
                      )}
                      <div className="order-actions">
                        {task.status === 'waiting_for_human' && (
                          <button
                            type="button"
                            className="studio-btn alert compact"
                            onClick={() => setOpenModal('questions')}
                          >
                            Decide
                          </button>
                        )}
                        {canRun && (
                          <button
                            type="button"
                            className="studio-btn primary compact"
                            onClick={() =>
                              void runTask(task.id).catch((err) =>
                                setToast(err instanceof Error ? err.message : 'Unable to run task')
                              )
                            }
                          >
                            <Play size={11} />
                            <span>Start</span>
                          </button>
                        )}
                        <button
                          type="button"
                          className="studio-icon-btn sm danger"
                          aria-label={`Delete ${task.title}`}
                          onClick={() => void deleteTask(task.id)}
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          </div>
        )}

        {/* ==================== OFFICE MEMO FEED & RECENT HANDOFFS TAB ==================== */}
        {activeTab === 'feed' && (
          <div className="dossier-pane">
            {deliveries.length > 0 && (
              <>
                <div className="studio-section-heading">
                  <FolderOpen size={12} />
                  <span>RECENT DELIVERED FOLDERS</span>
                </div>
                <div className="recent-deliveries-list">
                  {deliveries.slice(0, 5).map((del) => (
                    <button
                      key={del.id}
                      type="button"
                      className={`delivery-feed-row ${del.opened ? '' : 'unopened'}`}
                      onClick={() => void openDeliveryFolder(del)}
                    >
                      <span className="dot" style={{ backgroundColor: del.agentAccent }} />
                      <div className="delivery-feed-meta">
                        <strong>{del.taskTitle}</strong>
                        <span>
                          {del.agentName} · {del.deliverablePaths.length || 1} doc
                        </span>
                      </div>
                      <span className="delivery-open-pill">Open 3D</span>
                    </button>
                  ))}
                </div>
              </>
            )}

            <div className="studio-section-heading">
              <MessageSquare size={12} />
              <span>STUDIO MEMOS &amp; HANDOFFS</span>
            </div>
            <div className="memo-feed-list">
              {messages.map((m) => (
                <div key={m.id} className={`memo-slip ${m.fromId === 'ceo' ? 'from-ceo' : ''}`}>
                  <div className="memo-slip-meta">
                    <strong>{m.fromName}</strong>
                    <span>{m.toId ? `→ ${m.toId.toUpperCase()}` : `#${m.channel}`}</span>
                  </div>
                  <p>{m.content}</p>
                </div>
              ))}
            </div>

            <div className="studio-section-heading" style={{ marginTop: '0.5rem' }}>
              <Sparkles size={12} />
              <span>OFFICE LEDGER</span>
            </div>
            <div className="ledger-list">
              {[...activities].reverse().slice(0, 22).map((act) => (
                <div key={act.id} className="ledger-row">
                  <span className={`ledger-kind kind-${act.kind}`}>{act.kind}</span>
                  <span className="ledger-text">{act.summary}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </aside>
  );
}
