/** Represents a candidate synced from an ATS */
export interface AtsCandidate {
  /** External id. Optional: candidates are matched by email within a tenant. */
  atsId?: string;
  email: string;
  name: string;
  phone?: string;
  pipelineAtsId?: string;
  currentStage?: string;
  appliedAt?: Date;
  /** Last time the recruiter contacted the candidate (starts the deadline clock). */
  lastContactAt?: Date;
  /** Closed status, when the source already knows the outcome. */
  status?: ClosedStatus;
  /** ATS id of the recruiter responsible for this candidate. Anti-ghosting
   *  nudges are sent to this recruiter, not to the candidate. */
  assignedRecruiterAtsId?: string;
  /** Alternative to assignedRecruiterAtsId when the source only knows emails (CSV). */
  assignedRecruiterEmail?: string;
  metadata?: Record<string, unknown>;
}

/** Recruiter synced from an ATS — the person we nudge to keep candidates engaged */
export interface AtsRecruiter {
  /** External id. Optional: recruiters are matched by email within a tenant. */
  atsId?: string;
  email: string;
  name?: string;
  metadata?: Record<string, unknown>;
}

/** Represents a pipeline/job synced from an ATS */
export interface AtsPipeline {
  atsId: string;
  name: string;
  stages: AtsStage[];
  metadata?: Record<string, unknown>;
}

export interface AtsStage {
  atsId: string;
  name: string;
  /** Position in the pipeline. Omit to keep the existing order (new stages go last). */
  order?: number;
}

/** Result of syncing data from an ATS */
export interface AtsSyncResult {
  pipelines: AtsPipeline[];
  recruiters: AtsRecruiterWithManager[];
  candidates: AtsCandidate[];
  errors: AtsSyncError[];
}

export interface AtsSyncError {
  entity: string;
  atsId?: string;
  message: string;
}

/** Recruiter synced from an ATS may name their manager (escalation owner). */
export interface AtsRecruiterWithManager extends AtsRecruiter {
  managerEmail?: string;
}

// ---------------------------------------------------------------------------
// Canonical events (push): produced by webhooks / adapters' parseWebhook().
// A snapshot (AtsSyncResult) says "this is the full state"; an event says
// "this one thing changed".
// ---------------------------------------------------------------------------

/** Identifies a candidate by external ATS id or by email. */
export type CandidateRef = { atsId: string } | { email: string };

/** Identifies a pipeline by external ATS id or by name. */
export type PipelineRef = { atsId: string } | { name: string };

/** Closed outcomes a source system can report. */
export type ClosedStatus = "HIRED" | "REJECTED" | "WITHDRAWN";

interface AtsEventBase {
  /** Optional id from the source system, echoed back in results. */
  eventId?: string;
  /** When the change happened in the source system. Defaults to now. */
  occurredAt?: string | Date;
}

/** Create or update a candidate and place them in a pipeline stage. */
export interface CandidateUpsertedEvent extends AtsEventBase {
  type: "candidate.upserted";
  candidate: {
    email: string;
    name: string;
    phone?: string;
    atsId?: string;
  };
  pipeline: PipelineRef;
  stage: string;
  recruiter?: { email: string; name?: string; atsId?: string };
}

/** Candidate moved to another stage. Resets the response deadline. */
export interface StageChangedEvent extends AtsEventBase {
  type: "stage.changed";
  candidate: CandidateRef;
  pipeline?: PipelineRef;
  /** Stage name (or ATS stage id) the candidate moved to. */
  stage: string;
}

/** Process closed in the source system. Stops all notifications. */
export interface StatusChangedEvent extends AtsEventBase {
  type: "status.changed";
  candidate: CandidateRef;
  pipeline?: PipelineRef;
  status: ClosedStatus;
}

/** Recruiter contacted the candidate. Resets the response deadline. */
export interface RecruiterRepliedEvent extends AtsEventBase {
  type: "recruiter.replied";
  candidate: CandidateRef;
  pipeline?: PipelineRef;
}

export type AtsEvent =
  | CandidateUpsertedEvent
  | StageChangedEvent
  | StatusChangedEvent
  | RecruiterRepliedEvent;

export const ATS_EVENT_TYPES: ReadonlyArray<AtsEvent["type"]> = [
  "candidate.upserted",
  "stage.changed",
  "status.changed",
  "recruiter.replied",
];

/** Finding produced by an adapter's configuration audit (see ROADMAP). */
export interface AuditFinding {
  code: string;
  severity: "info" | "warning" | "critical";
  message: string;
  entity?: string;
}

/** Recruiter-facing nudge dispatched by a channel. */
export interface FollowUpMessage {
  to: {
    email?: string;
    slackId?: string;
  };
  subject?: string;
  body: string;
  recruiterName?: string;
  candidateName: string;
  candidateEmail: string;
  pipelineName: string;
  stageName: string;
  daysSilent: number;
  attemptNumber: number;
}

/** Result of sending a message through a channel */
export interface ChannelSendResult {
  success: boolean;
  messageId?: string;
  error?: string;
}
