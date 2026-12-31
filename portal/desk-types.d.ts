// Client-side projections only. These are neither server schemas nor new API fields.
export type CivilDay = string;
export interface TaskDates {
  start?: CivilDay;
  due?: CivilDay;
}
export interface UnassignedDraft extends TaskDates {
  creator?: string;
  privateMessage?: boolean;
  plan?: LocalPlan;
  id: string;
  project?: string;
  title: string;
  description: string;
}
export interface Assignment extends TaskDates {
  id: string;
  requestKey?: string;
  studioId?: string;
  studioSupervisor?: string;
  studioAssignees?: string[];
  project: string;
  owner: string;
  title: string;
  phase: string;
  priority: string;
  description?: string;
  blocked?: string;
  checks?: [string, boolean][];
  department?: string;
  group?: string;
  file?: string;
  version?: number;
  review?: string;
  extensions?: { id: string; status: string; by: string; to: string }[];
}
export interface LocalPlan {
  supervisor?: string;
  description?: string;
  stageOwner?: string;
  requestedBy?: string;
  requestedAt?: number;
  decision?: "Accepted" | "Declined" | "";
  handoffs?: {
    by: string;
    at: number;
    from?: string;
    decision: "Accepted" | "Declined";
    stage?: string;
    next?: string;
  }[];
  credits?: StageCredit[];
  parent?: string;
  helpers?: string[];
  handoff?: string;
  type?: string;
  stage?: string;
  color?: string;
  level?: string;
  progress?: number | string;
  hours?: number | string;
  cost?: number | string;
  seconds?: number | string;
  history?: {
    at: number;
    from?: string;
    to?: string;
    by?: string;
    people?: string[];
    seconds?: number;
  }[];
}
export interface Attempt {
  id: string;
  date: CivilDay;
  due: CivilDay;
}
export interface Adjustment {
  by?: string;
  at?: number;
  log?: { by: string; at: number; note: string; final: number | null }[];
  due?: CivilDay;
  exclude?: string[];
  override?: number | string;
  note?: string;
}
export interface ScoreLine {
  title: string;
  owner: string;
  override?: number | string;
  values: (Attempt & { value: number; excluded: boolean })[];
  final: number | null;
}
export interface WatchRule {
  id: string;
  source: string;
  thread?: string;
  contains: string;
  destination?: string;
}
export interface ImportItem {
  key: string;
  title: string;
  due: string;
  owner: string;
  done: boolean;
}
export interface BoardCard {
  id: string;
  kind: string;
  source: string;
  title: string;
  parent: string;
  date: string;
  x: number;
  y: number;
}
export interface PersonalBoard {
  id: string;
  title: string;
  cards: BoardCard[];
  edges: [string, string][];
}
export interface CalendarMarker {
  id: string;
  date: CivilDay;
  calendar: string;
  title: string;
  project?: string;
  remind: boolean;
  time?: string;
}

export interface StageCredit {
  index: number;
  at: number;
  by: string;
  stage: string;
  level: string;
  people: string[];
  seconds: number;
  hours: number;
  cost: number;
}
export interface ReviewTicket {
  id: string;
  task: string;
  project: string;
  by: string;
  to: string;
  at: number;
  type:
    | "Edit description"
    | "Add a teammate"
    | "Change stage"
    | "Task change"
    | "Review"
    | "Final approval";
  reason: string;
  value?: string;
  previous?: string;
  status: "Pending" | "Approved" | "Returned";
  decision?: { at: number; by: string; note: string };
}
export interface DelegationRecord {
  to: string;
  by: string;
  at: number;
}
export interface ProposedRange {
  request: string;
  fromStart: CivilDay;
  start: CivilDay;
  to: CivilDay;
}
export interface BudgetTotals {
  project: string;
  amount: number;
  pending: number;
  unpriced: number;
  labor: number;
  revision: number;
  at: number;
}
export interface WorkspaceRecord<T> {
  kind: string;
  key: string;
  value: T;
  project?: string;
  actor: string;
  at: number;
  token: string;
}
export interface ChangeSet {
  actor: string;
  at: number;
  label: string;
  token: string;
  edits: {
    id: string;
    before?: WorkspaceRecord<unknown>;
    after?: WorkspaceRecord<unknown>;
  }[];
}
export interface WorkspaceDocument {
  rows: Record<string, WorkspaceRecord<unknown>>;
  history: ChangeSet[];
  redo: ChangeSet[];
}
export interface PersonalBackup {
  format: "qboard-personal-1";
  user: string;
  boards: PersonalBoard[];
  markers: CalendarMarker[];
  saved: string[];
  rules: WatchRule[];
  favorites: string[];
}
export interface ProjectTransfer {
  format: "qboard-plans-1";
  project: string;
  tasks: { id: string; title: string; plan: LocalPlan }[];
}
