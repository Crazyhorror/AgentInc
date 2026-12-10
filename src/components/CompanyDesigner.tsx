import { useEffect, useId, useMemo, useState } from 'react';
import { ChevronDown, ChevronUp, Plus, Trash2 } from 'lucide-react';
import type { AgentRole } from '../../shared/types';
import {
  COMPANY_TEMPLATES,
  getLeadAgent,
  lookForSlot,
  MAX_EMPLOYEES,
  WORK_STYLE_IDS,
  WORK_STYLES,
  type CompanyTemplate,
  type EmployeeSpec,
} from '../../shared/company';
import { useCompanyStore } from '../store/useCompanyStore';
import { ModalDialog } from './ModalDialog';

interface DraftEmployee extends EmployeeSpec {
  key: string;
  accent: string;
}

// Friendly default names for new hires; the user can rename them on the spot.
const NAME_POOL = [
  'Jordan Lee', 'Amara Osei', 'Mateo Silva', 'Leila Rahimi', 'Kenji Mori', 'Freya Lund', 'Ravi Kapoor',
  'Zoe Adams', 'Tariq Aziz', 'Elena Petrova', 'Nia Johnson', 'Lucas Moreau', 'Sana Iqbal', 'Hugo Weber',
];

let keySeq = 0;
const nextKey = () => `e${++keySeq}`;

function fromTemplate(t: CompanyTemplate): DraftEmployee[] {
  return t.employees.map((e, i) => ({ ...e, id: undefined, key: nextKey(), accent: lookForSlot(i).accentColor }));
}

export function CompanyDesigner() {
  const { openModal, setOpenModal, agents, settings, rebuildCompany } = useCompanyStore();
  const open = openModal === 'company';

  const [companyName, setCompanyName] = useState('');
  const [mission, setMission] = useState('');
  const [team, setTeam] = useState<DraftEmployee[]>([]);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const nameId = useId();
  const missionId = useId();
  const deptListId = useId();

  // Load the live company each time the designer opens.
  useEffect(() => {
    if (!open) return;
    setCompanyName(settings?.companyName ?? '');
    setMission(settings?.mission ?? '');
    setTeam(
      agents.map((a) => ({
        id: a.id,
        key: nextKey(),
        name: a.name,
        title: a.title,
        department: a.department,
        role: a.role,
        responsibilities: a.systemPrompt,
        accent: a.accentColor,
      }))
    );
    setExpanded(null);
    setError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- snapshot on open only, so live updates don't wipe edits
  }, [open]);

  const departments = useMemo(
    () => [...new Set(team.map((e) => e.department.trim()).filter(Boolean))].sort(),
    [team]
  );
  const leadKey = getLeadAgent(team)?.key;

  const patch = (key: string, changes: Partial<DraftEmployee>) =>
    setTeam((prev) => prev.map((e) => (e.key === key ? { ...e, ...changes } : e)));

  const applyTemplate = (t: CompanyTemplate) => {
    setCompanyName(t.companyName);
    setMission(t.mission);
    setTeam(fromTemplate(t));
    setExpanded(null);
    setError(null);
  };

  const hire = (role: AgentRole) => {
    if (team.length >= MAX_EMPLOYEES) return;
    const used = new Set(team.map((e) => e.name));
    const key = nextKey();
    setTeam((prev) => [
      ...prev,
      {
        key,
        name: NAME_POOL.find((n) => !used.has(n)) ?? `New hire ${prev.length + 1}`,
        title: WORK_STYLES[role].label,
        department: '',
        role,
        responsibilities: WORK_STYLES[role].blurb + '.',
        accent: lookForSlot(prev.length).accentColor,
      },
    ]);
    setExpanded(key);
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    setError(null);
    try {
      await rebuildCompany({
        companyName,
        mission,
        employees: team.map(({ key: _key, accent: _accent, ...spec }) => spec),
      });
      setOpenModal(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save the company.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalDialog
      open={open}
      onClose={() => setOpenModal(null)}
      title="Your company"
      subtitle="Pick a starting point, then shape the team around the work you need done."
      wide
    >
      <form className="studio-form cd-form" onSubmit={(e) => void save(e)}>
        <section aria-labelledby="cd-templates">
          <h2 id="cd-templates" className="cd-heading">
            Start from a template
          </h2>
          <div className="cd-template-grid">
            {COMPANY_TEMPLATES.map((t) => (
              <button key={t.id} type="button" className="cd-template" onClick={() => applyTemplate(t)}>
                <strong>{t.name}</strong>
                <span>{t.tagline}</span>
                <span className="cd-template-count">
                  {t.employees.length} {t.employees.length === 1 ? 'person' : 'people'}
                </span>
              </button>
            ))}
          </div>
        </section>

        <div className="two-col">
          <div className="field">
            <label htmlFor={nameId}>Company name</label>
            <input
              id={nameId}
              required
              maxLength={80}
              value={companyName}
              onChange={(e) => setCompanyName(e.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor={missionId}>What should the company achieve?</label>
            <textarea
              id={missionId}
              required
              rows={2}
              maxLength={2000}
              value={mission}
              onChange={(e) => setMission(e.target.value)}
            />
          </div>
        </div>

        <section aria-labelledby="cd-team">
          <div className="cd-team-head">
            <h2 id="cd-team" className="cd-heading">
              Team <span className="cd-muted">{team.length} of {MAX_EMPLOYEES} desks</span>
            </h2>
          </div>

          <datalist id={deptListId}>
            {departments.map((d) => (
              <option key={d} value={d} />
            ))}
          </datalist>

          <ul className="cd-team-list">
            {team.map((emp) => {
              const isOpen = expanded === emp.key;
              return (
                <li key={emp.key} className="cd-person" style={{ '--person': emp.accent } as React.CSSProperties}>
                  <div className="cd-person-row">
                    <span className="cd-avatar" aria-hidden="true">
                      {emp.name.trim().charAt(0).toUpperCase() || '?'}
                    </span>
                    <label className="cd-cell">
                      <span>Name</span>
                      <input
                        required
                        maxLength={60}
                        value={emp.name}
                        onChange={(e) => patch(emp.key, { name: e.target.value })}
                      />
                    </label>
                    <label className="cd-cell">
                      <span>Job title</span>
                      <input
                        maxLength={80}
                        value={emp.title}
                        placeholder={WORK_STYLES[emp.role].label}
                        onChange={(e) => patch(emp.key, { title: e.target.value })}
                      />
                    </label>
                    <label className="cd-cell">
                      <span>Department</span>
                      <input
                        maxLength={60}
                        list={deptListId}
                        value={emp.department}
                        placeholder="e.g. Marketing"
                        onChange={(e) => patch(emp.key, { department: e.target.value })}
                      />
                    </label>
                    <label className="cd-cell">
                      <span>Kind of work</span>
                      <select
                        value={emp.role}
                        onChange={(e) => patch(emp.key, { role: e.target.value as AgentRole })}
                      >
                        {WORK_STYLE_IDS.map((r) => (
                          <option key={r} value={r}>
                            {WORK_STYLES[r].label}
                          </option>
                        ))}
                      </select>
                    </label>
                    <div className="cd-person-actions">
                      {emp.key === leadKey && <span className="cd-lead-badge">Team lead</span>}
                      <button
                        type="button"
                        className="pill-btn small icon-only"
                        aria-expanded={isOpen}
                        aria-label={`${isOpen ? 'Hide' : 'Edit'} what ${emp.name || 'this person'} does`}
                        onClick={() => setExpanded(isOpen ? null : emp.key)}
                      >
                        {isOpen ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                      </button>
                      <button
                        type="button"
                        className="pill-btn small icon-only"
                        aria-label={`Remove ${emp.name || 'this person'}`}
                        disabled={team.length <= 1}
                        onClick={() => setTeam((prev) => prev.filter((p) => p.key !== emp.key))}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                  {isOpen ? (
                    <label className="cd-cell cd-duties">
                      <span>What they do (in your own words)</span>
                      <textarea
                        rows={3}
                        maxLength={4000}
                        value={emp.responsibilities}
                        onChange={(e) => patch(emp.key, { responsibilities: e.target.value })}
                      />
                    </label>
                  ) : (
                    <p className="cd-duties-preview">{emp.responsibilities || WORK_STYLES[emp.role].blurb}</p>
                  )}
                </li>
              );
            })}
          </ul>

          <div className="cd-hire">
            <span className="cd-muted">
              {team.length >= MAX_EMPLOYEES ? 'The office is full.' : 'Add someone:'}
            </span>
            {WORK_STYLE_IDS.map((r) => (
              <button
                key={r}
                type="button"
                className="pill-btn small"
                disabled={team.length >= MAX_EMPLOYEES}
                title={WORK_STYLES[r].blurb}
                onClick={() => hire(r)}
              >
                <Plus size={12} />
                <span>{WORK_STYLES[r].label}</span>
              </button>
            ))}
          </div>
        </section>

        {error && (
          <p className="cd-error" role="alert">
            {error}
          </p>
        )}

        <div className="dialog-actions">
          <span className="cd-muted cd-footnote">
            People you keep hold on to their history. Open tasks from people you remove go to the team lead.
          </span>
          <button type="button" className="pill-btn" onClick={() => setOpenModal(null)}>
            Cancel
          </button>
          <button type="submit" className="pill-btn primary" disabled={saving}>
            {saving ? 'Saving…' : 'Save company'}
          </button>
        </div>
      </form>
    </ModalDialog>
  );
}
