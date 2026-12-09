import type { AgentProfile, AgentRole, EffortLevel, OfficeZone } from './types';

/** Desks fit 4 in the main room plus an east wing that grows 3 desks per column. */
export const MAX_EMPLOYEES = 12;

/** A "work style" decides an employee's desk props and default output folder, not what they may do. */
export const WORK_STYLES: Record<AgentRole, { label: string; blurb: string; folder: string }> = {
  pm: { label: 'Manager', blurb: 'Plans the work, runs the morning meeting, hands out tasks', folder: 'docs' },
  engineer: { label: 'Developer', blurb: 'Builds websites, apps, scripts and spreadsheets', folder: 'app' },
  designer: { label: 'Designer', blurb: 'Visuals, layouts, logos and brand', folder: 'design' },
  qa: { label: 'Reviewer', blurb: 'Checks quality, tests, proofreads', folder: 'review' },
  writer: { label: 'Writer', blurb: 'Articles, website copy, emails, docs', folder: 'content' },
  analyst: { label: 'Researcher', blurb: 'Research, numbers, reports, comparisons', folder: 'research' },
  marketer: { label: 'Marketing & Sales', blurb: 'Campaigns, social posts, outreach, pricing', folder: 'marketing' },
  support: { label: 'Operations', blurb: 'Customer replies, admin, checklists, processes', folder: 'operations' },
};

export const WORK_STYLE_IDS = Object.keys(WORK_STYLES) as AgentRole[];

export function isWorkStyle(value: unknown): value is AgentRole {
  return typeof value === 'string' && value in WORK_STYLES;
}

export const deskZone = (agentId: string): OfficeZone => `desk:${agentId}`;

export function deskOwner(zone: OfficeZone): string | null {
  return zone.startsWith('desk:') ? zone.slice(5) : null;
}

/** The lead runs standups and receives unassigned work: first Manager, else the first hire. */
export function getLeadAgent<T extends Pick<AgentProfile, 'role'>>(agents: T[]): T | null {
  return agents.find((a) => a.role === 'pm') ?? agents[0] ?? null;
}

/** First employee with the given work style, else the lead. Used by scripted demo flows. */
export function findByStyle<T extends Pick<AgentProfile, 'role'>>(agents: T[], role: AgentRole): T | null {
  return agents.find((a) => a.role === role) ?? getLeadAgent(agents);
}

export interface EmployeeSpec {
  id?: string;
  name: string;
  title: string;
  department: string;
  role: AgentRole;
  responsibilities: string;
}

export interface CompanyTemplate {
  id: string;
  name: string;
  tagline: string;
  companyName: string;
  mission: string;
  employees: EmployeeSpec[];
}

export const COMPANY_TEMPLATES: CompanyTemplate[] = [
  {
    id: 'software',
    name: 'Software studio',
    tagline: 'Plan, design, build and test an app or website',
    companyName: 'AgentInc',
    mission: 'Build PulseBoard — a clean, fast team productivity & focus dashboard MVP.',
    employees: [
      {
        id: 'pm',
        name: 'Maya Chen',
        title: 'Product Manager',
        department: 'Product',
        role: 'pm',
        responsibilities:
          'Own the roadmap, write clear specs in docs/, run standups, and hand well-scoped tasks to the right teammate. Ask the CEO when scope or direction is unclear.',
      },
      {
        id: 'engineer',
        name: 'Liam Brooks',
        title: 'Software Engineer',
        department: 'Engineering',
        role: 'engineer',
        responsibilities:
          'Write clean, working HTML/CSS/TypeScript/Python in the workspace, fix bugs, and hand finished builds to the reviewer.',
      },
      {
        id: 'designer',
        name: 'Sofia Rossi',
        title: 'Product Designer',
        department: 'Design',
        role: 'designer',
        responsibilities:
          'Create layouts, colour palettes, type scales and HTML/SVG mockups in design/. Ask the CEO before locking brand choices.',
      },
      {
        id: 'qa',
        name: 'Noah Kim',
        title: 'QA Engineer',
        department: 'Engineering',
        role: 'qa',
        responsibilities:
          'Write test plans and checklists in review/, verify what others deliver, and file follow-up fix tasks when something is broken.',
      },
    ],
  },
  {
    id: 'marketing',
    name: 'Marketing agency',
    tagline: 'Campaigns, copy, visuals and the numbers behind them',
    companyName: 'Brightline Agency',
    mission: 'Plan and produce a launch campaign for our client, with copy, visuals and a results plan.',
    employees: [
      {
        name: 'Hana Okafor',
        title: 'Account Director',
        department: 'Client Services',
        role: 'pm',
        responsibilities:
          'Turn the client brief into a campaign plan, split it into tasks for the team, and check everything matches the brief before it goes to the CEO.',
      },
      {
        name: 'Diego Marín',
        title: 'Senior Copywriter',
        department: 'Creative',
        role: 'writer',
        responsibilities: 'Write headlines, ad copy, landing page text and email sequences in content/.',
      },
      {
        name: 'Aiko Tanaka',
        title: 'Brand Designer',
        department: 'Creative',
        role: 'designer',
        responsibilities: 'Design ad visuals, social graphics (SVG/HTML) and a simple style guide in design/.',
      },
      {
        name: 'Sam Patel',
        title: 'Growth Marketer',
        department: 'Growth',
        role: 'marketer',
        responsibilities: 'Pick channels, plan the posting schedule and budget, and write the launch checklist in marketing/.',
      },
      {
        name: 'Grace Liu',
        title: 'Data Analyst',
        department: 'Growth',
        role: 'analyst',
        responsibilities: 'Research the audience and competitors and define how we will measure success, in research/.',
      },
    ],
  },
  {
    id: 'content',
    name: 'Content studio',
    tagline: 'Research, write, edit and illustrate articles or newsletters',
    companyName: 'Inkwell Studio',
    mission: 'Publish a weekly newsletter and blog posts that are well researched and a pleasure to read.',
    employees: [
      {
        name: 'Eleanor Brooks',
        title: 'Editor-in-Chief',
        department: 'Editorial',
        role: 'pm',
        responsibilities: 'Plan the editorial calendar, assign stories, and give final approval before anything reaches the CEO.',
      },
      {
        name: 'Kwame Asante',
        title: 'Staff Writer',
        department: 'Editorial',
        role: 'writer',
        responsibilities: 'Draft articles and newsletter issues in content/ in a warm, clear voice.',
      },
      {
        name: 'Priya Nair',
        title: 'Researcher',
        department: 'Research',
        role: 'analyst',
        responsibilities: 'Gather facts, sources and quotes for each story and save research notes in research/.',
      },
      {
        name: 'Tom Becker',
        title: 'Copy Editor',
        department: 'Editorial',
        role: 'qa',
        responsibilities: 'Proofread drafts, check facts against the research notes, and list fixes for the writer.',
      },
      {
        name: 'Lucía Ortega',
        title: 'Illustrator',
        department: 'Design',
        role: 'designer',
        responsibilities: 'Create header images and simple illustrations (SVG) for each piece in design/.',
      },
    ],
  },
  {
    id: 'shop',
    name: 'Online shop',
    tagline: 'Product listings, customer care and promotion for a small store',
    companyName: 'Corner Shop Co.',
    mission: 'Run a friendly online store: great product pages, quick customer replies, and steady promotion.',
    employees: [
      {
        name: 'Rosa Delgado',
        title: 'Store Manager',
        department: 'Management',
        role: 'pm',
        responsibilities: 'Decide what to work on each week, keep the product list organised, and assign tasks to the team.',
      },
      {
        name: 'Ben Carter',
        title: 'Product Copywriter',
        department: 'Catalogue',
        role: 'writer',
        responsibilities: 'Write product titles, descriptions and FAQs in content/.',
      },
      {
        name: 'Mei Wong',
        title: 'Customer Care Lead',
        department: 'Customer Care',
        role: 'support',
        responsibilities: 'Draft replies to customer emails, keep a returns and shipping policy, and log common questions in operations/.',
      },
      {
        name: 'Omar Haddad',
        title: 'Marketing Lead',
        department: 'Marketing',
        role: 'marketer',
        responsibilities: 'Plan promotions, social posts and email campaigns in marketing/.',
      },
    ],
  },
  {
    id: 'research',
    name: 'Research team',
    tagline: 'Investigate a question and deliver a clear, sourced report',
    companyName: 'Northstar Research',
    mission: 'Answer the CEO’s research questions with clear, well-sourced reports and recommendations.',
    employees: [
      {
        name: 'Dr. Ines Kowalski',
        title: 'Research Lead',
        department: 'Research',
        role: 'pm',
        responsibilities: 'Break each question into research tasks, assign them, and combine findings into a final recommendation.',
      },
      {
        name: 'Arjun Mehta',
        title: 'Senior Analyst',
        department: 'Research',
        role: 'analyst',
        responsibilities: 'Collect data, compare options, and write findings with sources in research/.',
      },
      {
        name: 'Chloé Martin',
        title: 'Analyst',
        department: 'Research',
        role: 'analyst',
        responsibilities: 'Look into the market and competitors and summarise what you find in research/.',
      },
      {
        name: 'Felix Wagner',
        title: 'Report Writer',
        department: 'Reporting',
        role: 'writer',
        responsibilities: 'Turn findings into a short, readable report with an executive summary in content/.',
      },
      {
        name: 'Yara Haddad',
        title: 'Fact Checker',
        department: 'Reporting',
        role: 'qa',
        responsibilities: 'Check every claim in the report against its source and list anything unsupported.',
      },
    ],
  },
  {
    id: 'blank',
    name: 'Start from scratch',
    tagline: 'One manager — add the rest of the team yourself',
    companyName: 'My Company',
    mission: 'Describe what your company should achieve.',
    employees: [
      {
        name: 'Alex Morgan',
        title: 'General Manager',
        department: 'Management',
        role: 'pm',
        responsibilities: 'Understand what the CEO wants, plan the work, and do it or hand it to the right teammate.',
      },
    ],
  },
];

/** Default appearance per hire slot so a fresh team looks varied without the user picking colours. */
const LOOKS = [
  { accentColor: '#a78bfa', shirtColor: '#6d28d9', hairColor: '#1f1a24', skinTone: '#f2c6a0' },
  { accentColor: '#38bdf8', shirtColor: '#0284c7', hairColor: '#3f2a1d', skinTone: '#e8bc99' },
  { accentColor: '#fb7185', shirtColor: '#e11d48', hairColor: '#5b2c1a', skinTone: '#f5cfb2' },
  { accentColor: '#34d399', shirtColor: '#059669', hairColor: '#17171d', skinTone: '#efc49e' },
  { accentColor: '#fbbf24', shirtColor: '#b45309', hairColor: '#2b1b12', skinTone: '#8d5a3b' },
  { accentColor: '#f472b6', shirtColor: '#be185d', hairColor: '#0f0f12', skinTone: '#c68863' },
  { accentColor: '#2dd4bf', shirtColor: '#0f766e', hairColor: '#6b4423', skinTone: '#f1d1b5' },
  { accentColor: '#818cf8', shirtColor: '#4338ca', hairColor: '#a3a3a3', skinTone: '#e0ac7e' },
  { accentColor: '#fb923c', shirtColor: '#c2410c', hairColor: '#3b2416', skinTone: '#5c3a24' },
  { accentColor: '#a3e635', shirtColor: '#4d7c0f', hairColor: '#d6a756', skinTone: '#f3c9a5' },
  { accentColor: '#e879f9', shirtColor: '#a21caf', hairColor: '#1c1917', skinTone: '#b07850' },
  { accentColor: '#60a5fa', shirtColor: '#1d4ed8', hairColor: '#7c2d12', skinTone: '#eac0a0' },
];

export function lookForSlot(index: number) {
  return LOOKS[((index % LOOKS.length) + LOOKS.length) % LOOKS.length];
}

/** Short readable id from the first name ("Maya Chen" -> "maya"), suffixed when taken. */
export function makeAgentId(name: string, taken: Set<string>): string {
  const base =
    name
      .toLowerCase()
      .split(/\s+/)
      .find((part) => /[a-z]/.test(part) && !part.endsWith('.'))
      ?.replace(/[^a-z0-9]/g, '') || 'employee';
  let id = base;
  for (let n = 2; taken.has(id) || id === 'ceo' || id === 'all'; n++) id = `${base}${n}`;
  return id;
}

export function buildAgentFromSpec(
  spec: EmployeeSpec,
  slot: number,
  takenIds: Set<string>,
  defaults: { model: string; effort: EffortLevel }
): AgentProfile {
  const id = spec.id && !takenIds.has(spec.id) ? spec.id : makeAgentId(spec.name, takenIds);
  takenIds.add(id);
  return {
    id,
    name: spec.name.trim() || 'New Employee',
    title: spec.title.trim() || WORK_STYLES[spec.role].label,
    department: spec.department.trim(),
    role: spec.role,
    ...lookForSlot(slot),
    model: defaults.model,
    effort: defaults.effort,
    systemPrompt: spec.responsibilities.trim(),
    conversationId: null,
    visualState: 'IDLE',
    targetZone: deskZone(id),
    currentTaskId: null,
    statusDetail: 'Settling in at their desk',
    activeTool: null,
    collaboratingWith: null,
    dailyRuns: 0,
    maxDailyRuns: 30,
    totalTokens: 0,
    lastActiveAt: null,
  };
}

/**
 * Builds the new roster from the designer's list. Employees whose id is kept retain their history,
 * model and look; new hires get a look nobody else is wearing.
 */
export function planTeam(
  before: AgentProfile[],
  specs: EmployeeSpec[],
  defaults: { model: string; effort: EffortLevel }
): AgentProfile[] {
  const taken = new Set<string>();
  const next: AgentProfile[] = specs.map((spec, i) => {
    const prev = spec.id ? before.find((a) => a.id === spec.id) : undefined;
    if (prev && !taken.has(prev.id)) {
      taken.add(prev.id);
      return {
        ...prev,
        name: spec.name.trim() || prev.name,
        title: spec.title.trim() || WORK_STYLES[spec.role].label,
        department: spec.department.trim(),
        role: spec.role,
        systemPrompt: spec.responsibilities.trim(),
      };
    }
    return buildAgentFromSpec({ ...spec, id: undefined }, i, taken, defaults);
  });
  const kept = new Set(before.map((a) => a.id));
  const used = new Set(next.filter((a) => kept.has(a.id)).map((a) => a.shirtColor));
  let slot = 0;
  for (const a of next) {
    if (kept.has(a.id)) continue;
    while (used.has(lookForSlot(slot).shirtColor) && slot < LOOKS.length) slot++;
    Object.assign(a, lookForSlot(slot));
    used.add(a.shirtColor);
    slot++;
  }
  return next;
}

/** Validates an employee spec coming from the network or a template; returns an error string or null. */
export function validateEmployeeSpec(spec: unknown): string | null {
  if (!spec || typeof spec !== 'object') return 'Employee details are missing.';
  const s = spec as Record<string, unknown>;
  if (typeof s.name !== 'string' || !s.name.trim()) return 'Every employee needs a name.';
  if (s.name.length > 60) return 'Names must be 60 characters or fewer.';
  if (typeof s.title !== 'string' || s.title.length > 80) return 'Job titles must be 80 characters or fewer.';
  if (typeof s.department !== 'string' || s.department.length > 60) return 'Departments must be 60 characters or fewer.';
  if (!isWorkStyle(s.role)) return 'Pick a valid work style.';
  if (typeof s.responsibilities !== 'string' || s.responsibilities.length > 4000)
    return 'Responsibilities must be 4000 characters or fewer.';
  return null;
}

/** Roster block shared by every prompt so agents know who they can delegate to. */
export function describeRoster(agents: AgentProfile[]): string {
  return agents
    .map(
      (a) =>
        `- id "${a.id}": ${a.name} — ${a.title}${a.department ? ` (${a.department})` : ''}; ${WORK_STYLES[a.role].label}`
    )
    .join('\n');
}
