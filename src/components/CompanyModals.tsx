import { useEffect, useId, useState } from 'react';
import { Check, Copy, Play, Unplug, UsersRound } from 'lucide-react';
import type { CompanySettings, RunnerMode, TaskPriority } from '../../shared/types';
import { getLeadAgent } from '../../shared/company';
import { useCompanyStore, type BridgeTestResult } from '../store/useCompanyStore';
import { ModalDialog } from './ModalDialog';

const PRIORITY_WORDS: Record<TaskPriority, string> = {
  low: 'Whenever',
  medium: 'Normal',
  high: 'Soon',
  urgent: 'Urgent',
};

const PERMISSION_OPTIONS: Array<{ id: CompanySettings['agyPermissionMode']; label: string; hint: string }> = [
  { id: 'plan', label: 'Look only', hint: 'They can read files and plan, but not change anything.' },
  { id: 'accept-edits', label: 'Edit files (recommended)', hint: 'They can create and edit files in the work folder.' },
  { id: 'auto', label: 'Full access', hint: 'They can also run programs. Only use with folders you trust them with.' },
];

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
    agyAvailable,
    claudeAvailable,
    createTask,
    answerQuestion,
    updateSettings,
    testBridgeConnection,
    connectBridge,
    disconnectBridge,
    triggerShowcase,
    setToast,
  } = useCompanyStore();

  // New task form
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [assigneeId, setAssigneeId] = useState<string>('');
  const [priority, setPriority] = useState<TaskPriority>('medium');
  const [startNow, setStartNow] = useState(true);
  const [submittingTask, setSubmittingTask] = useState(false);

  // Question answers
  const [answersById, setAnswersById] = useState<Record<string, string>>({});
  const [submittingQuestionId, setSubmittingQuestionId] = useState<string | null>(null);

  // Settings form
  const [runnerMode, setRunnerMode] = useState<RunnerMode>(settings?.runnerMode ?? 'demo');
  const [heartbeatMinutes, setHeartbeatMinutes] = useState(Math.round((settings?.heartbeatSeconds ?? 90) / 60) || 2);
  const [dailyStandupTime, setDailyStandupTime] = useState(settings?.dailyStandupTime ?? '09:00');
  const [permissionMode, setPermissionMode] = useState<CompanySettings['agyPermissionMode']>(
    settings?.agyPermissionMode ?? 'accept-edits'
  );
  const [maxDelegationDepth, setMaxDelegationDepth] = useState(settings?.maxDelegationDepth ?? 2);

  // Connect form
  const [inputBridgeUrl, setInputBridgeUrl] = useState(bridgeUrl || 'http://localhost:3001');
  const [inputBridgeToken, setInputBridgeToken] = useState(bridgeToken || '');
  const [testingBridge, setTestingBridge] = useState(false);
  const [connectingBridge, setConnectingBridge] = useState(false);
  const [bridgeTest, setBridgeTest] = useState<BridgeTestResult | null>(null);
  const [copiedCmd, setCopiedCmd] = useState(false);

  const taskTitleId = useId();
  const taskDescId = useId();
  const startNowId = useId();
  const heartbeatId = useId();
  const standupId = useId();
  const depthId = useId();
  const bridgeUrlId = useId();
  const bridgeTokenId = useId();

  useEffect(() => {
    if (settings) {
      setRunnerMode(settings.runnerMode);
      setHeartbeatMinutes(Math.max(1, Math.round(settings.heartbeatSeconds / 60)));
      setDailyStandupTime(settings.dailyStandupTime);
      setPermissionMode(settings.agyPermissionMode);
      setMaxDelegationDepth(settings.maxDelegationDepth);
    }
  }, [settings, openModal]);

  useEffect(() => {
    if (openModal === 'new-task' && !agents.some((a) => a.id === assigneeId)) {
      setAssigneeId(getLeadAgent(agents)?.id ?? '');
    }
  }, [openModal, agents, assigneeId]);

  useEffect(() => {
    if (openModal === 'connect') {
      setInputBridgeUrl(bridgeUrl || 'http://localhost:3001');
      setInputBridgeToken(bridgeToken || '');
      setBridgeTest(null);
    }
  }, [openModal, bridgeUrl, bridgeToken]);

  const pendingQuestions = questions.filter((q) => q.status === 'pending');
  const live = connectionMode === 'bridge';
  const currentOrigin = typeof window !== 'undefined' ? window.location.origin : '';
  const bridgeCommand = `HOSTED_UI_URL=${currentOrigin} npm run bridge`;

  const handleCopyCommand = async () => {
    try {
      await navigator.clipboard.writeText(bridgeCommand);
      setCopiedCmd(true);
      setTimeout(() => setCopiedCmd(false), 1800);
    } catch {
      setToast('Copy failed — select the command and copy it by hand.');
    }
  };

  const handleTestBridge = async () => {
    setTestingBridge(true);
    setBridgeTest(null);
    try {
      setBridgeTest(await testBridgeConnection(inputBridgeUrl, inputBridgeToken));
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
        message: err instanceof Error ? err.message : 'Could not connect.',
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
      setToast(err instanceof Error ? err.message : 'Could not create the task');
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
      if (pendingQuestions.length <= 1) setOpenModal(null);
    } catch (err) {
      setToast(err instanceof Error ? err.message : 'Could not send your answer');
    } finally {
      setSubmittingQuestionId(null);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    const patch: Partial<CompanySettings> = {
      heartbeatSeconds: Math.max(1, Number(heartbeatMinutes) || 2) * 60,
      dailyStandupTime,
      agyPermissionMode: permissionMode,
      maxDelegationDepth: Math.max(1, Math.min(5, Number(maxDelegationDepth) || 2)),
    };
    if (live && runnerMode !== settings?.runnerMode) patch.runnerMode = runnerMode;
    try {
      await updateSettings(patch);
      setToast('Settings saved');
      setOpenModal(null);
    } catch (err) {
      setToast(err instanceof Error ? err.message : 'Could not save settings');
    }
  };

  const engines: Array<{ id: RunnerMode; label: string; hint: string; available: boolean }> = [
    {
      id: 'claude',
      label: 'Claude',
      hint: claudeAvailable ? 'Real work, using your Claude account on this computer.' : 'Install and sign in to Claude Code to use this.',
      available: live && claudeAvailable,
    },
    {
      id: 'agy',
      label: 'Antigravity',
      hint: agyAvailable ? 'Real work, using your Google Antigravity account.' : 'Install and sign in to the agy tool to use this.',
      available: live && agyAvailable,
    },
    {
      id: 'demo',
      label: 'Preview mode',
      hint: 'Pretend work for trying things out. Free and instant, but nothing real gets made.',
      available: true,
    },
  ];

  return (
    <>
      {/* ==================== CONNECT TO THIS COMPUTER ==================== */}
      <ModalDialog
        open={openModal === 'connect'}
        onClose={() => setOpenModal(null)}
        title="Connect to your computer"
        subtitle="Your team does real work through a small helper running on your computer. Your files and accounts never leave it."
      >
        <div className="bridge-modal-body">
          <div className="bridge-step-box">
            <p className="bridge-help-text">
              <strong>1.</strong> If you use the AgentInc desktop app, this is already done for you. Otherwise, open a
              terminal in the AgentInc folder and run:
            </p>
            <div className="cmd-copy-row">
              <code>{bridgeCommand}</code>
              <button type="button" className="icon-btn" aria-label="Copy command" onClick={() => void handleCopyCommand()}>
                {copiedCmd ? <Check size={14} /> : <Copy size={14} />}
              </button>
            </div>
          </div>

          <form className="studio-form" onSubmit={(e) => void handleConnectBridge(e)}>
            <div className="field">
              <label htmlFor={bridgeUrlId}>2. Helper address</label>
              <input
                id={bridgeUrlId}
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
                Pairing code <span className="muted-count">(shown in the terminal)</span>
              </label>
              <input
                id={bridgeTokenId}
                type="text"
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                value={inputBridgeToken}
                onChange={(e) => setInputBridgeToken(e.target.value)}
              />
            </div>

            {(bridgeTest || bridgeError) && (
              <div
                role="status"
                aria-live="polite"
                className={`bridge-status-banner ${bridgeTest?.authorized ? 'ok' : bridgeTest?.reachable ? 'warn' : 'err'}`}
              >
                {bridgeTest ? bridgeTest.message : bridgeError}
              </div>
            )}

            <div className="dialog-actions spread">
              <div>
                {live && (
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
                <button type="button" className="pill-btn" disabled={testingBridge} onClick={() => void handleTestBridge()}>
                  {testingBridge ? 'Checking…' : 'Check'}
                </button>
                <button type="submit" className="pill-btn primary" disabled={connectingBridge}>
                  {connectingBridge ? 'Connecting…' : 'Connect'}
                </button>
              </div>
            </div>
          </form>
        </div>
      </ModalDialog>

      {/* ==================== NEW TASK ==================== */}
      <ModalDialog
        open={openModal === 'new-task'}
        onClose={() => setOpenModal(null)}
        title="New task"
        subtitle="Describe what you want in plain words. The person you pick will do it and bring the result to your desk."
      >
        <form className="studio-form" onSubmit={(e) => void handleCreateTask(e)}>
          <div className="field">
            <label htmlFor={taskTitleId}>What needs doing?</label>
            <input
              id={taskTitleId}
              type="text"
              required
              minLength={3}
              maxLength={200}
              autoFocus
              placeholder="e.g. Write a welcome email for new customers"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
          </div>

          <div className="field">
            <label htmlFor={taskDescId}>
              Details <span className="muted-count">(optional)</span>
            </label>
            <textarea
              id={taskDescId}
              rows={3}
              placeholder="Anything that helps: who it's for, the tone, examples, where to save it…"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>

          <fieldset className="radio-fieldset">
            <legend>Who should do it?</legend>
            <div className="radio-grid">
              {agents.map((a) => (
                <label key={a.id} className={`radio-card ${assigneeId === a.id ? 'checked' : ''}`}>
                  <input
                    type="radio"
                    name="assigneeId"
                    value={a.id}
                    checked={assigneeId === a.id}
                    onChange={() => setAssigneeId(a.id)}
                  />
                  <span className="dot" style={{ backgroundColor: a.accentColor }} />
                  <span>
                    <strong>{a.name.split(' ')[0]}</strong> · {a.title}
                  </span>
                </label>
              ))}
            </div>
          </fieldset>

          <fieldset className="radio-fieldset">
            <legend>How soon?</legend>
            <div className="radio-row">
              {(['low', 'medium', 'high', 'urgent'] as const).map((p) => (
                <label key={p} className={`radio-pill ${priority === p ? 'checked' : ''}`}>
                  <input type="radio" name="priority" value={p} checked={priority === p} onChange={() => setPriority(p)} />
                  <span>{PRIORITY_WORDS[p]}</span>
                </label>
              ))}
            </div>
          </fieldset>

          <div className="checkbox-row">
            <input id={startNowId} type="checkbox" checked={startNow} onChange={(e) => setStartNow(e.target.checked)} />
            <label htmlFor={startNowId}>Start right away</label>
          </div>

          <div className="dialog-actions">
            <button type="button" className="pill-btn" onClick={() => setOpenModal(null)}>
              Cancel
            </button>
            <button type="submit" className="pill-btn primary" disabled={submittingTask || !assigneeId}>
              {submittingTask ? 'Adding…' : startNow ? 'Add and start' : 'Add task'}
            </button>
          </div>
        </form>
      </ModalDialog>

      {/* ==================== QUESTIONS ==================== */}
      <ModalDialog
        open={openModal === 'questions'}
        onClose={() => setOpenModal(null)}
        title="Questions for you"
        subtitle="Your team stops and asks when they need a decision. Pick an option or write your own answer, and they'll carry on."
      >
        {pendingQuestions.length === 0 ? (
          <div className="empty-modal-state">
            <p>No questions right now. When someone needs you, they'll walk to your desk and this button will light up.</p>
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
                    <strong>{agent?.name ?? 'Former teammate'}</strong>
                    {agent && <span className="muted-count">{agent.title}</span>}
                    {q.urgency === 'high' && <span className="prio-pill prio-urgent">Urgent</span>}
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
                      Your answer to {agent?.name ?? 'this question'}
                    </label>
                    <input
                      id={`reply-${q.id}`}
                      type="text"
                      placeholder="Or write your own answer…"
                      value={customVal}
                      onChange={(e) => setAnswersById((prev) => ({ ...prev, [q.id]: e.target.value }))}
                    />
                    <button type="submit" className="pill-btn primary" disabled={!customVal.trim() || submittingQuestionId === q.id}>
                      Send
                    </button>
                  </form>
                </section>
              );
            })}
          </div>
        )}
      </ModalDialog>

      {/* ==================== SETTINGS ==================== */}
      <ModalDialog
        open={openModal === 'settings'}
        onClose={() => setOpenModal(null)}
        title="Settings"
        subtitle="How your team runs and what they're allowed to do."
      >
        <form className="studio-form" onSubmit={(e) => void handleSaveSettings(e)}>
          <fieldset className="radio-fieldset">
            <legend>Who does the work</legend>
            <div className="choice-stack">
              {engines.map((eng) => (
                <label
                  key={eng.id}
                  className={`choice-card ${runnerMode === eng.id ? 'checked' : ''} ${eng.available ? '' : 'disabled'}`}
                >
                  <input
                    type="radio"
                    name="runnerMode"
                    value={eng.id}
                    disabled={!eng.available}
                    checked={runnerMode === eng.id}
                    onChange={() => setRunnerMode(eng.id)}
                  />
                  <span>
                    <strong>{eng.label}</strong>
                    <small>{eng.hint}</small>
                  </span>
                </label>
              ))}
            </div>
            {!live && (
              <p className="field-note">
                You're in preview mode in the browser.{' '}
                <button type="button" className="link-btn" onClick={() => setOpenModal('connect')}>
                  Connect to your computer
                </button>{' '}
                to use Claude or Antigravity.
              </p>
            )}
          </fieldset>

          <fieldset className="radio-fieldset">
            <legend>What they're allowed to do in your folder</legend>
            <div className="choice-stack">
              {PERMISSION_OPTIONS.map((opt) => (
                <label key={opt.id} className={`choice-card ${permissionMode === opt.id ? 'checked' : ''}`}>
                  <input
                    type="radio"
                    name="permissionMode"
                    value={opt.id}
                    checked={permissionMode === opt.id}
                    onChange={() => setPermissionMode(opt.id)}
                  />
                  <span>
                    <strong>{opt.label}</strong>
                    <small>{opt.hint}</small>
                  </span>
                </label>
              ))}
            </div>
          </fieldset>

          <div className="two-col">
            <div className="field">
              <label htmlFor={standupId}>Daily team meeting at</label>
              <input id={standupId} type="time" value={dailyStandupTime} onChange={(e) => setDailyStandupTime(e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor={heartbeatId}>When working on their own, check in every (minutes)</label>
              <input
                id={heartbeatId}
                type="number"
                min={1}
                max={240}
                value={heartbeatMinutes}
                onChange={(e) => setHeartbeatMinutes(Number(e.target.value))}
              />
            </div>
          </div>

          <div className="field">
            <label htmlFor={depthId}>How many times work can be passed on without you (1–5)</label>
            <input
              id={depthId}
              type="number"
              min={1}
              max={5}
              value={maxDelegationDepth}
              onChange={(e) => setMaxDelegationDepth(Number(e.target.value))}
            />
          </div>

          <div className="settings-links">
            <button type="button" className="pill-btn" onClick={() => setOpenModal('company')}>
              <UsersRound size={14} />
              <span>Company name, goal &amp; team</span>
            </button>
            <button
              type="button"
              className="pill-btn"
              onClick={() => {
                setOpenModal(null);
                void triggerShowcase();
              }}
            >
              <Play size={13} />
              <span>Play the office demo</span>
            </button>
            {live ? (
              <button type="button" className="pill-btn" onClick={() => setOpenModal('connect')}>
                <Unplug size={14} />
                <span>Connection</span>
              </button>
            ) : null}
          </div>

          <div className="dialog-actions">
            <button type="button" className="pill-btn" onClick={() => setOpenModal(null)}>
              Cancel
            </button>
            <button type="submit" className="pill-btn primary">
              Save
            </button>
          </div>
        </form>
      </ModalDialog>
    </>
  );
}
