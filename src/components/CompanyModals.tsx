import { useEffect, useId, useState } from 'react';
import { Check, Copy, Terminal, Unplug } from 'lucide-react';
import type { AgentRole, TaskPriority } from '../../shared/types';
import { useCompanyStore, type BridgeTestResult } from '../store/useCompanyStore';
import { ModalDialog } from './ModalDialog';

export function CompanyModals() {
  const {
    openModal,
    setOpenModal,
    connectionMode,
    bridgeUrl,
    bridgeToken,
    bridgeError,
    agents,
    questions,
    settings,
    createTask,
    answerQuestion,
    updateSettings,
    testBridgeConnection,
    connectBridge,
    disconnectBridge,
    setToast,
  } = useCompanyStore();

  // New Task form state
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [assigneeId, setAssigneeId] = useState<AgentRole>('pm');
  const [priority, setPriority] = useState<TaskPriority>('high');
  const [startNow, setStartNow] = useState(true);
  const [submittingTask, setSubmittingTask] = useState(false);

  // Question answer state
  const [answersById, setAnswersById] = useState<Record<string, string>>({});
  const [submittingQuestionId, setSubmittingQuestionId] = useState<string | null>(null);

  // Settings form state
  const [companyName, setCompanyName] = useState(settings?.companyName ?? 'AgentInc');
  const [mission, setMission] = useState(settings?.mission ?? '');
  const [heartbeatSeconds, setHeartbeatSeconds] = useState(settings?.heartbeatSeconds ?? 90);
  const [dailyStandupTime, setDailyStandupTime] = useState(settings?.dailyStandupTime ?? '09:00');
  const [agyPermissionMode, setAgyPermissionMode] = useState<'plan' | 'accept-edits' | 'auto'>(
    settings?.agyPermissionMode ?? 'accept-edits'
  );
  const [maxDelegationDepth, setMaxDelegationDepth] = useState(settings?.maxDelegationDepth ?? 2);

  // Connect Local Antigravity Bridge form state
  const [inputBridgeUrl, setInputBridgeUrl] = useState(bridgeUrl || 'http://localhost:3001');
  const [inputBridgeToken, setInputBridgeToken] = useState(bridgeToken || '');
  const [testingBridge, setTestingBridge] = useState(false);
  const [connectingBridge, setConnectingBridge] = useState(false);
  const [bridgeTest, setBridgeTest] = useState<BridgeTestResult | null>(null);
  const [copiedCmd, setCopiedCmd] = useState(false);

  const taskTitleId = useId();
  const taskDescId = useId();
  const startNowId = useId();
  const companyNameId = useId();
  const missionId = useId();
  const heartbeatId = useId();
  const standupId = useId();
  const depthId = useId();
  const bridgeUrlId = useId();
  const bridgeTokenId = useId();

  useEffect(() => {
    if (settings) {
      setCompanyName(settings.companyName);
      setMission(settings.mission);
      setHeartbeatSeconds(settings.heartbeatSeconds);
      setDailyStandupTime(settings.dailyStandupTime);
      setAgyPermissionMode(settings.agyPermissionMode);
      setMaxDelegationDepth(settings.maxDelegationDepth);
    }
  }, [settings, openModal]);

  useEffect(() => {
    if (openModal === 'connect') {
      setInputBridgeUrl(bridgeUrl || 'http://localhost:3001');
      setInputBridgeToken(bridgeToken || '');
      setBridgeTest(null);
    }
  }, [openModal, bridgeUrl, bridgeToken]);

  const pendingQuestions = questions.filter((q) => q.status === 'pending');

  const currentOrigin = typeof window !== 'undefined' ? window.location.origin : '';
  const bridgeCommand = `HOSTED_UI_URL=${currentOrigin} npm run bridge`;

  const handleCopyCommand = async () => {
    try {
      await navigator.clipboard.writeText(bridgeCommand);
      setCopiedCmd(true);
      setTimeout(() => setCopiedCmd(false), 1800);
    } catch {
      setToast('Copy failed — select the command text manually.');
    }
  };

  const handleTestBridge = async () => {
    setTestingBridge(true);
    setBridgeTest(null);
    try {
      const res = await testBridgeConnection(inputBridgeUrl, inputBridgeToken);
      setBridgeTest(res);
    } finally {
      setTestingBridge(false);
    }
  };

  const handleConnectBridge = async (e: React.FormEvent) => {
    e.preventDefault();
    if (connectingBridge) return;
    setConnectingBridge(true);
    try {
      await connectBridge(inputBridgeUrl, inputBridgeToken);
      setOpenModal(null);
    } catch (err) {
      setBridgeTest({
        reachable: false,
        authorized: false,
        agyAvailable: false,
        claudeAvailable: false,
        modelCount: 0,
        message: err instanceof Error ? err.message : 'Failed to connect to bridge.',
      });
    } finally {
      setConnectingBridge(false);
    }
  };

  const handleCreateTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || submittingTask) return;
    setSubmittingTask(true);
    try {
      await createTask({
        title: title.trim(),
        description: description.trim() || title.trim(),
        assigneeId,
        priority,
        startNow,
      });
      setTitle('');
      setDescription('');
      setOpenModal(null);
    } catch (err) {
      setToast(err instanceof Error ? err.message : 'Failed to create task');
    } finally {
      setSubmittingTask(false);
    }
  };

  const handleAnswerQuestion = async (questionId: string, overrideAnswer?: string) => {
    const val = (overrideAnswer ?? answersById[questionId] ?? '').trim();
    if (!val || submittingQuestionId) return;
    setSubmittingQuestionId(questionId);
    try {
      await answerQuestion(questionId, val);
      setAnswersById((prev) => ({ ...prev, [questionId]: '' }));
      if (pendingQuestions.length <= 1) {
        setOpenModal(null);
      }
    } catch (err) {
      setToast(err instanceof Error ? err.message : 'Failed to answer question');
    } finally {
      setSubmittingQuestionId(null);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    await updateSettings({
      companyName: companyName.trim() || 'AgentInc',
      mission: mission.trim(),
      heartbeatSeconds: Math.max(20, Number(heartbeatSeconds) || 90),
      dailyStandupTime,
      agyPermissionMode,
      maxDelegationDepth: Math.max(1, Math.min(5, Number(maxDelegationDepth) || 2)),
    });
    setToast('Company settings updated');
    setOpenModal(null);
  };

  return (
    <>
      {/* ==================== CONNECT LOCAL ANTIGRAVITY DIALOG ==================== */}
      <ModalDialog
        open={openModal === 'connect'}
        onClose={() => setOpenModal(null)}
        kicker="LOCAL COMPANION BRIDGE"
        title="Connect Your Local CLI Bridge"
        subtitle="Run AgentInc on your own Claude Code (claude) or Google Antigravity (agy) account privately — your credentials and local workspace stay on your machine."
      >
        <div className="bridge-modal-body">
          <div className="bridge-step-box">
            <div className="bridge-step-title">
              <Terminal size={14} />
              <span>Step 1 · Start the local companion bridge on your computer</span>
            </div>
            <p className="bridge-help-text">
              Make sure you are signed into <code>claude</code> or <code>agy</code> locally, then start the
              AgentInc companion bridge. It prints your one-time <strong>Pairing Token</strong> and an auto-pair URL:
            </p>
            <div className="cmd-copy-row">
              <code>{bridgeCommand}</code>
              <button
                type="button"
                className="icon-btn"
                aria-label="Copy bridge command"
                onClick={() => void handleCopyCommand()}
              >
                {copiedCmd ? <Check size={14} /> : <Copy size={14} />}
              </button>
            </div>
          </div>

          <form className="studio-form" onSubmit={(e) => void handleConnectBridge(e)}>
            <div className="field">
              <label htmlFor={bridgeUrlId}>Step 2 · Local Bridge (or Cloudflare Tunnel) URL</label>
              <input
                id={bridgeUrlId}
                name="bridgeUrl"
                type="url"
                required
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                placeholder="http://localhost:3001"
                value={inputBridgeUrl}
                onChange={(e) => setInputBridgeUrl(e.target.value)}
              />
            </div>

            <div className="field">
              <label htmlFor={bridgeTokenId}>
                Pairing Token <span className="muted-count">(from bridge terminal)</span>
              </label>
              <input
                id={bridgeTokenId}
                name="bridgeToken"
                type="text"
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                placeholder="agy_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx"
                value={inputBridgeToken}
                onChange={(e) => setInputBridgeToken(e.target.value)}
              />
            </div>

            {(bridgeTest || bridgeError) && (
              <div
                role="status"
                aria-live="polite"
                className={`bridge-status-banner ${
                  bridgeTest?.authorized
                    ? 'ok'
                    : bridgeTest?.reachable
                      ? 'warn'
                      : 'err'
                }`}
              >
                {bridgeTest ? bridgeTest.message : bridgeError}
              </div>
            )}

            <div className="dialog-actions spread">
              <div>
                {connectionMode === 'bridge' && (
                  <button
                    type="button"
                    className="pill-btn"
                    onClick={() => {
                      disconnectBridge();
                      setOpenModal(null);
                    }}
                  >
                    <Unplug size={14} />
                    <span>Disconnect</span>
                  </button>
                )}
              </div>
              <div className="dialog-actions-right">
                <button
                  type="button"
                  className="pill-btn"
                  disabled={testingBridge}
                  onClick={() => void handleTestBridge()}
                >
                  {testingBridge ? 'Testing...' : 'Test Connection'}
                </button>
                <button type="submit" className="pill-btn primary" disabled={connectingBridge}>
                  {connectingBridge ? 'Connecting...' : 'Connect & Sync'}
                </button>
              </div>
            </div>
          </form>
        </div>
      </ModalDialog>

      {/* ==================== CREATE TASK DIALOG ==================== */}
      <ModalDialog
        open={openModal === 'new-task'}
        onClose={() => setOpenModal(null)}
        kicker="WORK ORDER BRIEF"
        title="Assign New Studio Brief"
        subtitle="The assigned employee will walk to the Kanban wall, complete the brief, and hand-deliver the 3D folder right to your desk."
      >
        <form className="studio-form" onSubmit={(e) => void handleCreateTask(e)}>
          <div className="field">
            <label htmlFor={taskTitleId}>
              Task Title <span aria-hidden="true">*</span>
            </label>
            <input
              id={taskTitleId}
              name="title"
              type="text"
              required
              minLength={3}
              autoFocus
              placeholder="e.g., Build interactive onboarding checklist"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
          </div>

          <div className="field">
            <label htmlFor={taskDescId}>Details &amp; Acceptance Criteria</label>
            <textarea
              id={taskDescId}
              name="description"
              rows={3}
              placeholder="Describe what file(s) or outcome you expect inside company-workspace/..."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>

          <fieldset className="radio-fieldset">
            <legend>Assign Employee</legend>
            <div className="radio-grid">
              {agents.map((a) => (
                <label key={a.id} className={`radio-card ${assigneeId === a.role ? 'checked' : ''}`}>
                  <input
                    type="radio"
                    name="assigneeId"
                    value={a.role}
                    checked={assigneeId === a.role}
                    onChange={() => setAssigneeId(a.role)}
                  />
                  <span className="dot" style={{ backgroundColor: a.accentColor }} />
                  <span>
                    <strong>{a.name.split(' ')[0]}</strong> · {a.role.toUpperCase()}
                  </span>
                </label>
              ))}
            </div>
          </fieldset>

          <fieldset className="radio-fieldset">
            <legend>Priority</legend>
            <div className="radio-row">
              {(['low', 'medium', 'high', 'urgent'] as const).map((p) => (
                <label key={p} className={`radio-pill ${priority === p ? 'checked' : ''}`}>
                  <input
                    type="radio"
                    name="priority"
                    value={p}
                    checked={priority === p}
                    onChange={() => setPriority(p)}
                  />
                  <span>{p}</span>
                </label>
              ))}
            </div>
          </fieldset>

          <div className="checkbox-row">
            <input
              id={startNowId}
              name="startNow"
              type="checkbox"
              checked={startNow}
              onChange={(e) => setStartNow(e.target.checked)}
            />
            <label htmlFor={startNowId}>Start immediately (wake agent &amp; walk to Kanban board)</label>
          </div>

          <div className="dialog-actions">
            <button type="button" className="pill-btn" onClick={() => setOpenModal(null)}>
              Cancel
            </button>
            <button type="submit" className="pill-btn primary" disabled={submittingTask}>
              {submittingTask ? 'Dispatching...' : 'Create & Dispatch'}
            </button>
          </div>
        </form>
      </ModalDialog>

      {/* ==================== CEO QUESTIONS DIALOG ==================== */}
      <ModalDialog
        open={openModal === 'questions'}
        onClose={() => setOpenModal(null)}
        kicker="EXECUTIVE DECISION TRAY"
        title="CEO Decision Inbox"
        subtitle="Employees waiting at your desk will immediately resume their Antigravity conversation once you reply."
      >
        {pendingQuestions.length === 0 ? (
          <div className="empty-modal-state">
            <p>
              No pending questions right now! When an employee needs a product, design, or technical call, they will
              walk to the CEO desk and wave with a ? badge.
            </p>
          </div>
        ) : (
          <div className="question-stack">
            {pendingQuestions.map((q) => {
              const agent = agents.find((a) => a.id === q.agentId);
              const customVal = answersById[q.id] ?? '';
              return (
                <section key={q.id} className="question-card">
                  <div className="question-meta">
                    <span className="dot" style={{ backgroundColor: agent?.accentColor ?? '#fbbf24' }} />
                    <strong>{agent?.name ?? q.agentId}</strong>
                    <span className="muted-count">({agent?.title})</span>
                    <span className={`prio-pill prio-${q.urgency === 'high' ? 'urgent' : 'medium'}`}>
                      {q.urgency}
                    </span>
                  </div>
                  <p className="question-text">{q.question}</p>

                  {q.options.length > 0 && (
                    <div className="quick-options">
                      {q.options.map((opt) => (
                        <button
                          key={opt}
                          type="button"
                          className="option-choice-btn"
                          disabled={submittingQuestionId === q.id}
                          onClick={() => void handleAnswerQuestion(q.id, opt)}
                        >
                          {opt}
                        </button>
                      ))}
                    </div>
                  )}

                  <form
                    className="question-reply-form"
                    onSubmit={(e) => {
                      e.preventDefault();
                      void handleAnswerQuestion(q.id);
                    }}
                  >
                    <label htmlFor={`reply-${q.id}`} className="visually-hidden">
                      Custom answer for {agent?.name ?? q.agentId}
                    </label>
                    <input
                      id={`reply-${q.id}`}
                      type="text"
                      placeholder="Or type a custom decision for your employee..."
                      value={customVal}
                      onChange={(e) =>
                        setAnswersById((prev) => ({ ...prev, [q.id]: e.target.value }))
                      }
                      onKeyDown={(e) => {
                        if (e.nativeEvent.isComposing) return;
                      }}
                    />
                    <button
                      type="submit"
                      className="pill-btn primary"
                      disabled={!customVal.trim() || submittingQuestionId === q.id}
                    >
                      Reply &amp; Resume
                    </button>
                  </form>
                </section>
              );
            })}
          </div>
        )}
      </ModalDialog>

      {/* ==================== COMPANY SETTINGS DIALOG ==================== */}
      <ModalDialog
        open={openModal === 'settings'}
        onClose={() => setOpenModal(null)}
        kicker="STUDIO CHARTER & SCHEDULE"
        title="Startup & CLI Settings"
        subtitle="Configure your studio mission, proactive cadence, and CLI execution guardrails (Claude Code / Antigravity)."
      >
        <form className="studio-form" onSubmit={(e) => void handleSaveSettings(e)}>
          <div className="field">
            <label htmlFor={companyNameId}>Company Name</label>
            <input
              id={companyNameId}
              name="companyName"
              type="text"
              required
              value={companyName}
              onChange={(e) => setCompanyName(e.target.value)}
            />
          </div>

          <div className="field">
            <label htmlFor={missionId}>Startup Mission &amp; Product Goal</label>
            <textarea
              id={missionId}
              name="mission"
              rows={3}
              required
              value={mission}
              onChange={(e) => setMission(e.target.value)}
            />
          </div>

          <fieldset className="radio-fieldset">
            <legend>CLI Permission Mode (Claude Code / Antigravity)</legend>
            <div className="radio-row">
              {(
                [
                  { id: 'plan', label: 'Plan (Read-only)' },
                  { id: 'accept-edits', label: 'Accept Edits (Recommended)' },
                  { id: 'auto', label: 'Auto (Full Sandbox)' },
                ] as const
              ).map((opt) => (
                <label key={opt.id} className={`radio-pill ${agyPermissionMode === opt.id ? 'checked' : ''}`}>
                  <input
                    type="radio"
                    name="agyPermissionMode"
                    value={opt.id}
                    checked={agyPermissionMode === opt.id}
                    onChange={() => setAgyPermissionMode(opt.id)}
                  />
                  <span>{opt.label}</span>
                </label>
              ))}
            </div>
          </fieldset>

          <div className="two-col">
            <div className="field">
              <label htmlFor={standupId}>Daily Standup Time</label>
              <input
                id={standupId}
                name="dailyStandupTime"
                type="time"
                value={dailyStandupTime}
                onChange={(e) => setDailyStandupTime(e.target.value)}
              />
            </div>

            <div className="field">
              <label htmlFor={heartbeatId}>Heartbeat Interval (sec)</label>
              <input
                id={heartbeatId}
                name="heartbeatSeconds"
                type="text"
                inputMode="numeric"
                pattern="\d+"
                value={String(heartbeatSeconds)}
                onChange={(e) => setHeartbeatSeconds(Number(e.target.value.replace(/\D/g, '')) || 0)}
              />
            </div>
          </div>

          <div className="field">
            <label htmlFor={depthId}>Max Proactive Delegation Depth (1–5)</label>
            <input
              id={depthId}
              name="maxDelegationDepth"
              type="text"
              inputMode="numeric"
              pattern="[1-5]"
              value={String(maxDelegationDepth)}
              onChange={(e) => setMaxDelegationDepth(Number(e.target.value.replace(/\D/g, '')) || 1)}
            />
          </div>

          <div className="dialog-actions">
            <button type="button" className="pill-btn" onClick={() => setOpenModal(null)}>
              Cancel
            </button>
            <button type="submit" className="pill-btn primary">
              Save Changes
            </button>
          </div>
        </form>
      </ModalDialog>
    </>
  );
}
