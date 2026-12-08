/**
 * PulseBoard MVP — Client Data Model & Persistence Types
 * Aligned with docs/prd.md (US-1 through US-4)
 */

export type TimerStatus = 'idle' | 'active' | 'paused' | 'completed';

export type TimerPresetMinutes = 15 | 25 | 50;

export type PulseStatus = 'Deep Focus' | 'Available' | 'In Review' | 'Away';

export interface PriorityTask {
  id: string;
  title: string;
  completed: boolean;
  order: number;
  createdAt: number;
}

export interface FocusSession {
  status: TimerStatus;
  presetMinutes: TimerPresetMinutes;
  remainingMs: number;
  targetEndTime: number | null;
  linkedPriorityId: string | null;
  completedSessionsToday: number;
  completedDate: string; // YYYY-MM-DD local date
  autoSyncPulse: boolean;
}

export interface TeamMemberPulse {
  id: string;
  name: string;
  initials: string;
  role: string;
  status: PulseStatus;
  headline: string;
  updatedAt: number;
}

export interface UserPulseCheckIn {
  status: PulseStatus;
  headline: string;
  updatedAt: number;
}

export interface PulseBoardState {
  version: number;
  priorities: PriorityTask[];
  focusSession: FocusSession;
  userPulse: UserPulseCheckIn;
  teammates: TeamMemberPulse[];
}

export interface LoadResult {
  state: PulseBoardState;
  recoveredFromCorruption: boolean;
  storageAvailable: boolean;
}

export interface StorageAdapter {
  load(): LoadResult;
  save(state: PulseBoardState): boolean;
  reset(): PulseBoardState;
}
