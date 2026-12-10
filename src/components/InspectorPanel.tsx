import { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  FileText,
  FolderOpen,
  ListTodo,
  MessagesSquare,
  Pencil,
  Play,
  RefreshCw,
  Send,
  Trash2,
  User,
} from 'lucide-react';
import { EFFORT_LABELS, groupModelFamilies, resolveModelSelection } from '../../shared/models';
import { WORK_STYLES } from '../../shared/company';
import type { EffortLevel, TaskItem, TaskStatus } from '../../shared/types';
import { useCompanyStore } from '../store/useCompanyStore';
import { STATUS_WORDS } from './TeamDock';

const TASK_STATUS_WORDS: Record<TaskStatus, string> = {
  backlog: 'To do',
  assigned: 'To do',
  in_progress: 'Working on it',
  waiting_for_human: 'Needs your answer',
  in_review: 'In review',
  done: 'Done',
};

const TASK_GROUPS: Array<{ id: string; label: string; match: (t: TaskItem) => boolean }> = [
  { id: 'you', label: 'Needs you', match: (t) => t.status === 'waiting_for_human' },
  { id: 'doing', label: 'In progress', match: (t) => t.status === 'in_progress' || t.status === 'in_review' },
  { id: 'todo', label: 'To do', match: (t) => t.status === 'backlog' || t.status === 'assigned' },
  { id: 'done', label: 'Done', match: (t) => t.status === 'done' },
];

const timeOf = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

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
  const [showDone, setShowDone] = useState(false);
  const chatInputId = useId();
  const modelSelectId = useId();
  const threadEndRef = useRef<HTMLDivElement>(null);

  const selectedAgent = agents.find((a) => a.id === selectedAgentId) ?? agents[0] ?? null;
  const agentStreams = selectedAgent ? streamsByAgent[selectedAgent.id] ?? [] : [];
  const nameOf = (id: string | null) =>
    id === 'ceo' ? 'You' : agents.find((a) => a.id === id)?.name.split(' ')[0] ?? 'former teammate';

  // One-to-one conversation between you and the selected person.
  const thread = useMemo(
    () =>
      selectedAgent
        ? messages.filter(
            (m) =>
              (m.fromId === 'ceo' && m.toId === selectedAgent.id) ||
              (m.fromId === selectedAgent.id && m.toId === 'ceo')
          )
        : [],
    [messages, selectedAgent]
  );
  const busy =
    selectedAgent !== null &&
    ['TASK_RECEIVED', 'THINKING', 'WORKING', 'COLLABORATING'].includes(selectedAgent.visualState);
  const lastLine = agentStreams[agentStreams.length - 1];

  useEffect(() => {
    threadEndRef.current?.scrollIntoView({ block: 'end' });
  }, [thread.length, selectedAgent?.id, activeTab]);

  const teamFeed = useMemo(() => messages.filter((m) => m.toId !== 'ceo' && m.fromId !== 'ceo'), [messages]);

  const modelFamilies = useMemo(() => groupModelFamilies(availableModels), [availableModels]);
  const resolvedSpec = useMemo(
    () => (selectedAgent ? resolveModelSelection(modelFamilies, selectedAgent.model, selectedAgent.effort) : null),
    [modelFamilies, selectedAgent]
  );

  const handleModelFamilyChange = (familyId: string) => {
    if (!selectedAgent) return;
    const next = resolveModelSelection(modelFamilies, selectedAgent.model, selectedAgent.effort, familyId);
    void updateAgent(selectedAgent.id, { model: next.model, effort: next.effort });
  };

  const handleEffortChange = (effort: EffortLevel) => {
    if (!selectedAgent || !resolvedSpec?.family) return;
    const next = resolveModelSelection(
      modelFamilies,
      selectedAgent.model,
      selectedAgent.effort,
      resolvedSpec.family.familyId,
      effort
    );
    void updateAgent(selectedAgent.id, { model: next.model, effort: next.effort });
  };

  const sendChat = async () => {
    if (!selectedAgent || !chatText.trim() || sendingChat) return;
    setSendingChat(true);
    try {
      await chatWithAgent(selectedAgent.id, chatText.trim());
      setChatText('');
    } catch (err) {
      setToast(err instanceof Error ? err.message : 'Could not send the message');
    } finally {
      setSendingChat(false);
    }
  };

  if (!panelOpen) {
    return (
      <button type="button" className="clipboard-reopen-tab" onClick={() => setPanelOpen(true)} aria-label="Open side panel">
        <ChevronLeft size={15} />
        <span>Open panel</span>
      </button>
    );
  }

  return (
    <aside className="executive-clipboard" aria-label="Side panel">
      <div className="clipboard-header">
        <div className="index-tab-strip" role="tablist" aria-label="Panel sections">
          {(
            [
              { id: 'agent', label: selectedAgent ? selectedAgent.name.split(' ')[0] : 'Person', icon: User },
              { id: 'board', label: 'Tasks', icon: ListTodo },
              { id: 'feed', label: 'Team chat', icon: MessagesSquare },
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
          aria-label="Hide side panel"
        >
          <ChevronRight size={15} />
        </button>
      </div>

      <div className="clipboard-sheet-body">
        {/* ==================== PERSON: profile + one-to-one chat ==================== */}
        {activeTab === 'agent' && selectedAgent && (
          <div className="dossier-pane person-pane">
            <div className="personnel-card">
              <div className="personnel-seal" style={{ backgroundColor: selectedAgent.shirtColor, boxShadow: `0 0 0 2px ${selectedAgent.accentColor}` }}>
                {selectedAgent.name.charAt(0)}
              </div>
              <div className="personnel-meta">
                <h2>{selectedAgent.name}</h2>
                <p>
                  {selectedAgent.title}
                  {selectedAgent.department ? ` · ${selectedAgent.department}` : ''}
                </p>
                <p className="person-status">
                  <span className={`badge-status-dot inline state-${selectedAgent.visualState.toLowerCase()}`} aria-hidden="true" />
                  {STATUS_WORDS[selectedAgent.visualState] ?? selectedAgent.visualState} — {selectedAgent.statusDetail}
                </p>
              </div>
              <button
                type="button"
                className="studio-icon-btn sm"
                aria-label={`Edit ${selectedAgent.name}'s role`}
                title="Edit role and team"
                onClick={() => setOpenModal('company')}
              >
                <Pencil size={13} />
              </button>
            </div>

            <div className="dossier-quick-row">
              {selectedAgent.visualState === 'HAS_QUESTION' && (
                <button type="button" className="studio-btn alert compact" onClick={() => setOpenModal('questions')}>
                  Answer their question
                </button>
              )}
              {selectedAgent.visualState === 'DELIVERING' && (
                <button type="button" className="studio-btn primary compact" onClick={() => void openAgentDelivery(selectedAgent.id)}>
                  <FolderOpen size={13} />
                  <span>Open what they brought</span>
                </button>
              )}
              <button type="button" className="studio-btn compact" onClick={() => void triggerHeartbeat(selectedAgent.id)} disabled={busy}>
                <RefreshCw size={13} />
                <span>Ask for an update</span>
              </button>
            </div>

            <div className="chat-thread" aria-live="polite">
              {thread.length === 0 && (
                <p className="chat-empty">
                  Ask {selectedAgent.name.split(' ')[0]} anything, or describe something you want done. They'll reply here.
                </p>
              )}
              {thread.map((m) => (
                <div key={m.id} className={`chat-bubble ${m.fromId === 'ceo' ? 'mine' : 'theirs'}`}>
                  <p>{m.content}</p>
                  <time dateTime={m.createdAt}>{timeOf(m.createdAt)}</time>
                </div>
              ))}
              {busy && (
                <div className="chat-bubble theirs typing">
                  <p>{lastLine?.text ? lastLine.text.slice(0, 160) : 'Working…'}</p>
                </div>
              )}
              <div ref={threadEndRef} />
            </div>

            <form
              className="memo-input-form"
              onSubmit={(e) => {
                e.preventDefault();
                void sendChat();
              }}
            >
              <label htmlFor={chatInputId} className="visually-hidden">
                Message {selectedAgent.name}
              </label>
              <textarea
                id={chatInputId}
                rows={2}
                placeholder={`Message ${selectedAgent.name.split(' ')[0]}…`}
                value={chatText}
                onChange={(e) => setChatText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    void sendChat();
                  }
                }}
                enterKeyHint="send"
              />
              <button type="submit" className="studio-btn primary icon-only" disabled={sendingChat || !chatText.trim()} aria-label="Send">
                <Send size={14} />
              </button>
            </form>

            <details className="panel-details">
              <summary>What {selectedAgent.name.split(' ')[0]} is doing (live log)</summary>
              <div className="phosphor-console">
                {agentStreams.length === 0 ? (
                  <div className="console-empty">Nothing yet. Steps appear here while they work.</div>
                ) : (
                  agentStreams.map((line) => (
                    <div key={line.id} className={`console-line kind-${line.kind}`}>
                      <span className="console-ts">{line.timestamp}</span>
                      <span className="console-msg">{line.text}</span>
                    </div>
                  ))
                )}
              </div>
            </details>

            <details className="panel-details">
              <summary>AI settings</summary>
              <div className="spec-plate">
                <div className="spec-field">
                  <label htmlFor={modelSelectId}>Model</label>
                  <select
                    id={modelSelectId}
                    className="studio-select"
                    value={resolvedSpec?.family?.familyId ?? selectedAgent.model}
                    onChange={(e) => handleModelFamilyChange(e.target.value)}
                  >
                    {modelFamilies.map((fam) => (
                      <option key={fam.familyId} value={fam.familyId}>
                        {fam.label}
                      </option>
                    ))}
                    {!resolvedSpec?.family && <option value={selectedAgent.model}>{selectedAgent.model}</option>}
                  </select>
                </div>
                {resolvedSpec?.hasEffortVariants && resolvedSpec.family && (
                  <div className="spec-field">
                    <span>How hard they think</span>
                    <div className="effort-switch-grid" role="group" aria-label="Thinking effort">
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
                  </div>
                )}
                <p className="spec-note">
                  Runs today: {selectedAgent.dailyRuns} of {selectedAgent.maxDailyRuns} · Usage so far:{' '}
                  {selectedAgent.totalTokens.toLocaleString()} tokens · Saves to {WORK_STYLES[selectedAgent.role].folder}/
                </p>
              </div>
            </details>
          </div>
        )}

        {/* ==================== TASKS ==================== */}
        {activeTab === 'board' && (
          <div className="dossier-pane">
            <div className="board-toolbar">
              <span className="board-tally">
                {tasks.filter((t) => t.status !== 'done').length} open · {tasks.filter((t) => t.status === 'done').length} done
              </span>
              <button type="button" className="studio-btn primary compact" onClick={() => setOpenModal('new-task')}>
                + New task
              </button>
            </div>

            {tasks.length === 0 && <p className="chat-empty">No tasks yet. Create one and pick who should do it.</p>}

            {TASK_GROUPS.map((group) => {
              const list = tasks.filter(group.match);
              if (list.length === 0) return null;
              const collapsed = group.id === 'done' && !showDone;
              return (
                <section key={group.id} className="task-group" aria-label={group.label}>
                  <h3 className="task-group-head">
                    {group.id === 'done' ? (
                      <button type="button" className="link-btn" onClick={() => setShowDone(!showDone)} aria-expanded={!collapsed}>
                        {group.label} ({list.length}) {collapsed ? '▸' : '▾'}
                      </button>
                    ) : (
                      <>
                        {group.label} <span>({list.length})</span>
                      </>
                    )}
                  </h3>
                  {!collapsed &&
                    list.map((task) => {
                      const assignee = agents.find((a) => a.id === task.assigneeId);
                      const canRun = task.status === 'backlog' || task.status === 'assigned';
                      return (
                        <article key={task.id} className={`work-order-card status-${task.status}`}>
                          <div className="order-card-head">
                            <span className={`stamp-pill prio-${task.priority}`}>{task.priority}</span>
                            <span className="order-status-label">{TASK_STATUS_WORDS[task.status]}</span>
                          </div>
                          <h4 className="order-title">{task.title}</h4>
                          {task.description && task.description !== task.title && <p className="order-desc">{task.description}</p>}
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
                                  title="Open this file"
                                >
                                  <FileText size={12} />
                                  <span>{p}</span>
                                </button>
                              ))}
                            </div>
                          )}
                          <div className="order-card-foot">
                            {assignee ? (
                              <button type="button" className="assignee-stamp" onClick={() => selectAgent(assignee.id, true)}>
                                <span className="dot" style={{ backgroundColor: assignee.accentColor }} />
                                <span>{assignee.name.split(' ')[0]}</span>
                              </button>
                            ) : (
                              <span className="board-tally">Nobody yet</span>
                            )}
                            <div className="order-actions">
                              {task.status === 'waiting_for_human' && (
                                <button type="button" className="studio-btn alert compact" onClick={() => setOpenModal('questions')}>
                                  Answer
                                </button>
                              )}
                              {canRun && (
                                <button
                                  type="button"
                                  className="studio-btn primary compact"
                                  onClick={() =>
                                    void runTask(task.id).catch((err) =>
                                      setToast(err instanceof Error ? err.message : 'Could not start the task')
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
                                onClick={() => {
                                  if (window.confirm(`Delete the task "${task.title}"?`)) void deleteTask(task.id);
                                }}
                              >
                                <Trash2 size={13} />
                              </button>
                            </div>
                          </div>
                        </article>
                      );
                    })}
                </section>
              );
            })}
          </div>
        )}

        {/* ==================== TEAM CHAT ==================== */}
        {activeTab === 'feed' && (
          <div className="dossier-pane">
            {deliveries.length > 0 && (
              <section className="task-group" aria-label="Recently delivered">
                <h3 className="task-group-head">Recently delivered</h3>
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
                          {del.agentName} · {del.deliverablePaths.length || 1} file{del.deliverablePaths.length === 1 ? '' : 's'}
                        </span>
                      </div>
                      <span className="delivery-open-pill">{del.opened ? 'Open' : 'New'}</span>
                    </button>
                  ))}
                </div>
              </section>
            )}

            <section className="task-group" aria-label="Team conversation">
              <h3 className="task-group-head">What the team is saying</h3>
              {teamFeed.length === 0 && <p className="chat-empty">Quiet so far. Start a task or a team meeting.</p>}
              <div className="memo-feed-list">
                {teamFeed.map((m) => {
                  const from = agents.find((a) => a.id === m.fromId);
                  return (
                    <div key={m.id} className="memo-slip" style={{ borderLeftColor: from?.accentColor }}>
                      <div className="memo-slip-meta">
                        <strong>{m.fromName}</strong>
                        <span>
                          {m.toId ? `to ${nameOf(m.toId)}` : m.channel === 'standup' ? 'team meeting' : 'everyone'} ·{' '}
                          {timeOf(m.createdAt)}
                        </span>
                      </div>
                      <p>{m.content}</p>
                    </div>
                  );
                })}
              </div>
            </section>

            <details className="panel-details">
              <summary>Activity log</summary>
              <div className="ledger-list">
                {[...activities].reverse().slice(0, 40).map((act) => (
                  <div key={act.id} className="ledger-row">
                    <span className="ledger-time">{timeOf(act.timestamp)}</span>
                    <span className="ledger-text">{act.summary}</span>
                  </div>
                ))}
              </div>
            </details>
          </div>
        )}
      </div>
    </aside>
  );
}
