export type RequirementCategory = "Functional" | "Non-Functional" | "Technical" | "Compliance" | "Business";
export type MoscowPriority = "Must Have" | "Should Have" | "Could Have" | "Won't Have";
export type VerificationStatus = "Passed" | "In Dev" | "Not Tested" | "Blocked";

export interface BARequirementTask {
  id: string;
  title: string;
  done: boolean;
  clickUpTask?: {
    id: string;
    url: string;
    listId: string;
    listName: string;
  };
}

export interface BARequirement {
  id: string;
  createdAt: string;
  updatedAt: string;
  statement: string;
  featureName: string;
  complexity: string;
  implementationStatus: string;
  technicalFeature: string;
  testCaseId: string;
  mappingStatus: string;
  businessImpact: string;
  category: RequirementCategory;
  priority: MoscowPriority | "";
  userStory: string;
  acceptanceCriteria: string;
  testCase: string;
  verification: VerificationStatus;
  tasks: BARequirementTask[];
}

export interface BAWorkItem {
  id: string;
  [field: string]: string;
}

export interface BAPhase {
  name: string;
  startDate: string;
  targetDate: string;
  deliverables: Array<{ label: string; done: boolean }>;
}

export interface BADocument {
  id: string;
  title: string;
  kind: string;
  content: string;
  updatedAt: string;
}

/**
 * Project type. General, Procurement and IT Governance share the lighter layout (overview, timeline,
 * updates, tasks, reports) with their own phases and detail fields; IT Development keeps the delivery layout.
 */
export type BAProjectTemplate = "general" | "dev" | "procurement" | "governance";

export type BAProjectStatus = "Not started" | "On track" | "At risk" | "Off track" | "On hold" | "Done";

/** Core facts every project has (the project brief / charter). */
export interface BABrief {
  objective: string;
  scope: string;
  outOfScope: string;
  owner: string;
  sponsor: string;
  startDate: string;
  targetDate: string;
  priority: "" | "High" | "Medium" | "Low";
  status: BAProjectStatus;
}

/** A project-specific detail, e.g. "PO number" or "Framework / standard". */
export interface BADetail {
  id: string;
  label: string;
  value: string;
}

/** A dated status update: done since last time, next steps, blockers, overall status. */
export interface BAUpdate {
  id: string;
  date: string;
  status: BAProjectStatus;
  done: string;
  next: string;
  blockers: string;
  createdAt: string;
}

export interface BAProject {
  id: string;
  name: string;
  template: BAProjectTemplate;
  description: string;
  discoveryNotes: string;
  requirements: BARequirement[];
  sprintBacklog: BAWorkItem[];
  systemDesign: BAWorkItem[];
  endToEndProcess: BAWorkItem[];
  deployments: BAWorkItem[];
  phases: BAPhase[];
  /** General-project tasks / action items and timeline (kept when switching type). */
  generalTasks: BAWorkItem[];
  generalPhases: BAPhase[];
  procurementPhases: BAPhase[];
  governancePhases: BAPhase[];
  /** Procurement: items to buy and the vendor quotations received (kept when switching type). */
  procurementItems: BAWorkItem[];
  quotations: BAWorkItem[];
  /** IT Governance: findings / controls with risk rating, owner, due date and status. */
  findings: BAWorkItem[];
  /** RAID log (every type): risks, assumptions, issues and decisions. */
  raid: BAWorkItem[];
  /** Archived meetings linked to this project (meeting IDs). */
  meetingIds: string[];
  brief: BABrief;
  details: BADetail[];
  updates: BAUpdate[];
  documents: BADocument[];
  createdAt: string;
  updatedAt: string;
}

export interface BAWorkspaceState {
  projects: BAProject[];
  tableColumnWidths: number[];
}
