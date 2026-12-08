import type { EffortLevel } from './types.js';

export interface RawModelOption {
  id: string;
  label: string;
}

export interface ModelFamily {
  familyId: string;
  label: string;
  /** Maps effort level -> exact agy CLI model ID */
  variants: Partial<Record<EffortLevel, string>>;
  /** Ordered list of supported efforts for this family (empty when model has fixed built-in effort) */
  supportedEfforts: EffortLevel[];
  /** Present when the model does not expose separate effort tiers */
  fixedModelId?: string;
}

export const EFFORT_ORDER: EffortLevel[] = ['low', 'medium', 'high', 'xhigh'];

export const EFFORT_LABELS: Record<EffortLevel, string> = {
  low: 'Low',
  medium: 'Medium',
  high: 'High',
  xhigh: 'XHigh',
};

const ID_EFFORT_RE = /-(low|medium|high|xhigh)$/i;
const LABEL_EFFORT_RE = /\s*\((low|medium|high|xhigh)\)\s*$/i;

export function extractEffortFromModelId(modelId: string): EffortLevel | null {
  const match = modelId.trim().match(ID_EFFORT_RE);
  if (!match) return null;
  return match[1].toLowerCase() as EffortLevel;
}

export function stripEffortFromModelId(modelId: string): string {
  return modelId.trim().replace(ID_EFFORT_RE, '');
}

export function stripEffortFromLabel(label: string): string {
  return label.trim().replace(LABEL_EFFORT_RE, '').trim();
}

/**
 * Groups flat CLI model variants like `gemini-4-hydrogen-low` / `gemini-4-hydrogen-medium`
 * into deduplicated model families with their exact supported effort tiers, eliminating
 * any contradiction between the Model dropdown and Effort control.
 */
export function groupModelFamilies(rawModels: RawModelOption[]): ModelFamily[] {
  const map = new Map<string, ModelFamily>();

  for (const raw of rawModels) {
    const id = raw.id.trim();
    const label = raw.label.trim();
    const idEffort = extractEffortFromModelId(id);
    const labelMatch = label.match(LABEL_EFFORT_RE);
    const effort: EffortLevel | null =
      idEffort ?? (labelMatch ? (labelMatch[1].toLowerCase() as EffortLevel) : null);

    if (effort) {
      const familyId = stripEffortFromModelId(id);
      const familyLabel = stripEffortFromLabel(label) || familyId;
      let fam = map.get(familyId);
      if (!fam) {
        fam = {
          familyId,
          label: familyLabel,
          variants: {},
          supportedEfforts: [],
        };
        map.set(familyId, fam);
      }
      fam.variants[effort] = id;
    } else {
      if (!map.has(id)) {
        map.set(id, {
          familyId: id,
          label,
          variants: {},
          supportedEfforts: [],
          fixedModelId: id,
        });
      }
    }
  }

  const families = Array.from(map.values());
  for (const fam of families) {
    fam.supportedEfforts = EFFORT_ORDER.filter((eff) => Boolean(fam.variants[eff]));
  }
  return families;
}

/**
 * Resolves a canonical `{ family, modelId, effort }` tuple for an agent so
 * `agent.model` and `agent.effort` are always 100% consistent.
 */
export function resolveModelSelection(
  families: ModelFamily[],
  currentModelId: string,
  currentEffort: EffortLevel,
  nextFamilyId?: string,
  nextEffort?: EffortLevel
): {
  family: ModelFamily | null;
  model: string;
  effort: EffortLevel;
  hasEffortVariants: boolean;
} {
  if (families.length === 0) {
    const inferred = extractEffortFromModelId(currentModelId);
    const eff = nextEffort ?? inferred ?? currentEffort ?? 'medium';
    return { family: null, model: currentModelId, effort: eff, hasEffortVariants: Boolean(inferred) };
  }

  // Locate current family
  const currentFamilyId = stripEffortFromModelId(currentModelId);
  let family =
    (nextFamilyId ? families.find((f) => f.familyId === nextFamilyId) : undefined) ??
    families.find((f) => f.familyId === currentFamilyId || f.fixedModelId === currentModelId) ??
    families.find((f) => Object.values(f.variants).includes(currentModelId)) ??
    families[0];

  // Model has no separate effort tiers (e.g. Orchestrator)
  if (family.supportedEfforts.length === 0) {
    return {
      family,
      model: family.fixedModelId ?? family.familyId,
      effort: 'medium',
      hasEffortVariants: false,
    };
  }

  // Pick desired effort, falling back to model's encoded effort, current effort, medium, or first available
  const modelEncodedEffort =
    nextFamilyId && nextFamilyId !== currentFamilyId ? null : extractEffortFromModelId(currentModelId);
  const preferred = nextEffort ?? modelEncodedEffort ?? currentEffort ?? 'medium';

  const chosenEffort: EffortLevel = family.variants[preferred]
    ? preferred
    : family.variants.medium
      ? 'medium'
      : family.variants.high
        ? 'high'
        : family.supportedEfforts[0];

  const resolvedModelId = family.variants[chosenEffort] ?? currentModelId;
  return {
    family,
    model: resolvedModelId,
    effort: chosenEffort,
    hasEffortVariants: true,
  };
}

/**
 * Synchronizes a stored (model, effort) pair so contradictory combinations
 * (like `gemini-4-hydrogen-low` + `effort: 'high'`) are normalized cleanly.
 */
export function normalizeAgentModelAndEffort(
  rawModels: RawModelOption[],
  model: string,
  effort: EffortLevel,
  preferEffortUpdate = false
): { model: string; effort: EffortLevel } {
  const families = groupModelFamilies(rawModels);
  if (preferEffortUpdate) {
    const res = resolveModelSelection(families, model, effort, undefined, effort);
    return { model: res.model, effort: res.effort };
  }
  const encoded = extractEffortFromModelId(model);
  if (encoded) {
    const res = resolveModelSelection(families, model, encoded);
    return { model: res.model, effort: res.effort };
  }
  const res = resolveModelSelection(families, model, effort);
  return { model: res.model, effort: res.effort };
}
